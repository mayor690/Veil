// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev The slice of an ERC-7984 confidential token that Veil uses.
interface IConfidentialToken {
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
    function isOperator(address holder, address spender) external view returns (bool);
}

/**
 * @title VeilPayroll
 * @notice Confidential payroll and agent payouts on BNB Chain, built on the Zama protocol (FHE).
 *
 * An employer ("owner") writes spending policies and lets an agent pay recipients within them.
 * Everything that matters financially stays encrypted:
 *
 *  - Policy limits (daily, weekly, approval threshold) and the running spend are encrypted.
 *  - Every payment amount is encrypted, and so is the outcome: whether it paid at once, is
 *    waiting for the owner's approval, or was refused by a limit.
 *  - Limits are enforced on ciphertext. A refused payment does not revert, because a revert
 *    would tell an observer that a limit was hit. It settles zero instead.
 *
 * What is public: owner, agent and recipient addresses, policy labels and categories, which
 * policy a payment used, timestamps, and the fact that a payment was submitted.
 * Schedule names, recipients, cadence, due times, cursors and run counts are also public;
 * schedule amounts remain encrypted, readable only by the owner and this contract.
 *
 * Who can decrypt (see {grantPaymentAudit} and {grantPolicyAudit} for selective disclosure):
 *  - The owner: limits, spend and the outcome of every payment.
 *  - The recipient: only the confidential token balance, through the token itself.
 *  - The agent: nothing. It can submit payments but cannot read limits or outcomes.
 *  - An auditor: only the handles the owner explicitly grants. ACL grants cannot be revoked.
 *
 * Share expiry is advisory: expiresAt is recorded publicly onchain and enforced by the app.
 * Zama permissions cannot be revoked; previously granted handles and decrypted values remain
 * available to the auditor even after expiry. Grants cover current handles, not future updates.
 * Deleting a schedule clears its storage, not transaction history or prior FHE permissions.
 *
 * Known limit: an agent that colludes with an allowed recipient can submit chosen amounts and
 * let the recipient watch their token balance, which reveals whether each amount was paid and
 * so leaks bounds on the limits over many probes. Ciphertext access control cannot hide a
 * payout from the person who receives it. Keep recipient lists tight and agents trusted.
 * A nonzero public fee rate also lets the fee recipient infer bounds from its own fee receipts.
 *
 * Funds never rest in this contract. The owner authorises it as an operator on the confidential
 * token. Without fees, payments move directly to the recipient. With fees, principal plus fee
 * are pulled atomically and forwarded within the same call, always from the owner, never the agent.
 * The Ownable2Step owner is the admin: fee settings and new-schedule creation pause only;
 * it has no special rights over any user's policies, schedules, funds or encrypted handles.
 */
contract VeilPayroll is ZamaBscConfig, Ownable2Step, EIP712, ReentrancyGuard {
    // ------------------------------------------------------------------ types

    struct Policy {
        bool exists;
        bool active;
        uint8 category; // 0 employees, 1 contractors, 2 agents, 3 other (display only)
        string label;
        uint64 dayIndex; // block.timestamp / 1 days when spentDay was last reset
        uint64 weekIndex; // block.timestamp / 7 days when spentWeek was last reset
        euint64 dailyLimit;
        euint64 weeklyLimit;
        euint64 threshold; // payments above this wait for approval; type(uint64).max disables it
        euint64 spentDay;
        euint64 spentWeek;
    }

    struct Payment {
        address owner;
        address submitter;
        address recipient;
        uint256 policyId;
        uint64 submittedAt;
        bool resolved; // the owner approved or declined the held part
        euint64 sent; // amount actually transferred so far
        euint64 pending; // amount held for the owner's approval
    }

    struct ScheduleLine {
        address recipient;
        euint64 amount;
    }

    struct Schedule {
        bool exists;
        bool active;
        bool catchUp;
        uint8 cadence; // 0 once, 1 daily, 2 weekly, 3 biweekly, 4 monthly (UTC)
        uint8 anchorDay; // monthly: 1..28
        uint16 cursor;
        uint32 runsDone;
        uint64 nextDue;
        uint64 endAt; // inclusive last occurrence due time; 0 means no end
        uint256 policyId;
        string name;
        ScheduleLine[] lines;
    }

    /// @dev Schedule metadata, without copying encrypted lines into the metadata response.
    struct ScheduleMeta {
        bool exists;
        bool active;
        bool catchUp;
        uint8 cadence;
        uint8 anchorDay;
        uint16 cursor;
        uint32 runsDone;
        uint64 nextDue;
        uint64 endAt;
        uint256 policyId;
        string name;
    }

    struct FeeProposal {
        uint16 bps;
        address to;
        uint64 effectiveAt;
    }

    // ---------------------------------------------------------------- storage

    IConfidentialToken public immutable token;

    uint256 public paymentCount;
    mapping(address owner => uint256) public policyCount;
    mapping(address owner => mapping(uint256 policyId => Policy)) private _policies;
    mapping(address owner => mapping(uint256 policyId => mapping(address recipient => bool))) public isRecipientAllowed;
    mapping(address owner => mapping(address agent => bool)) public isAgent;
    mapping(address owner => bool) public paused;
    // Every recipient ever added to a policy, so a UI can list them. isRecipientAllowed is the truth.
    mapping(address owner => mapping(uint256 policyId => address[])) private _recipientList;
    mapping(address owner => mapping(uint256 policyId => mapping(address recipient => bool))) private _listed;
    mapping(uint256 paymentId => Payment) private _payments;

    uint256 public constant MAX_RECIPIENTS = 50;
    uint256 public constant MAX_LABEL_LENGTH = 64;
    uint256 public constant MAX_BATCH_PAYMENTS = 10;
    uint256 public constant MAX_SCHEDULE_LINES = 25;
    uint256 public constant MAX_AUDIT_PAYMENTS = 50;
    uint16 public constant MAX_FEE_BPS = 100;
    uint64 public immutable FEE_DELAY;

    uint16 public feeBps;
    address public feeRecipient;
    FeeProposal public pendingFee;
    bool private _feeProposed;
    bool public schedulesPaused;
    mapping(address owner => uint256) public scheduleCount;
    mapping(address owner => mapping(uint256 id => Schedule)) private _schedules;
    mapping(address owner => uint256) public shareNonce;
    mapping(uint256 id => mapping(address auditor => uint64)) public proofExpiry;

    /// @notice EIP-712 array values use keccak256(abi.encodePacked(ids)), in their signed order.
    /// Domain: name "VeilPayroll", version "2", current chain id, this contract's address.
    bytes32 public constant GRANT_PAYMENT_AUDITS_TYPEHASH = keccak256(
        "GrantPaymentAudits(address owner,uint256[] ids,address auditor,uint64 expiresAt,uint256 nonce,uint256 deadline)"
    );

    // ----------------------------------------------------------------- events

    event PolicyCreated(address indexed owner, uint256 indexed policyId, string label, uint8 category);
    event PolicyUpdated(address indexed owner, uint256 indexed policyId, string label, uint8 category);
    event PolicyActiveSet(address indexed owner, uint256 indexed policyId, bool active);
    event RecipientSet(address indexed owner, uint256 indexed policyId, address indexed recipient, bool allowed);
    event AgentSet(address indexed owner, address indexed agent, bool allowed);
    event PausedSet(address indexed owner, bool paused);
    event PaymentSubmitted(
        uint256 indexed paymentId,
        address indexed owner,
        uint256 indexed policyId,
        address recipient,
        address submitter
    );
    event PaymentResolved(uint256 indexed paymentId, address indexed owner, bool approved);
    /// @dev Same signature as v1, so existing proof discovery keeps working unchanged.
    event AuditGranted(address indexed owner, address indexed auditor, uint256 indexed id, bool isPayment);
    /// @dev Emitted with AuditGranted for payments. 0 means the share has no expiry. Enforced by the app, not the ACL.
    event AuditExpiry(address indexed owner, address indexed auditor, uint256 indexed id, uint64 expiresAt);
    event ScheduleCreated(address indexed owner, uint256 indexed id, uint256 indexed policyId, uint8 cadence, uint64 nextDue);
    event ScheduleActiveSet(address indexed owner, uint256 indexed id, bool active);
    event ScheduleDeleted(address indexed owner, uint256 indexed id);
    event ScheduleChunk(address indexed owner, uint256 indexed id, uint16 fromLine, uint16 toLine);
    event ScheduleRun(address indexed owner, uint256 indexed id, uint64 dueAt, uint32 runsDone);
    event LineSkipped(address indexed owner, uint256 indexed id, uint16 lineIndex);
    event FeeProposed(uint16 bps, address to, uint64 effectiveAt);
    event FeeApplied(uint16 bps, address to);
    event ScheduleCreationPaused(bool paused);

    // ----------------------------------------------------------------- errors

    error NotAuthorized();
    error OwnerPaused();
    error UnknownPolicy();
    error UnknownPayment();
    error PolicyInactive();
    error RecipientNotAllowed(address recipient);
    error NotOperator();
    error AlreadyResolved();
    error InvalidArgument();
    error UnknownSchedule();
    error ScheduleInactive();
    error ScheduleNotDue();
    error ScheduleCreationIsPaused();
    error NothingToDo();
    error ShareDeadlineExpired();
    error InvalidShareSignature();
    error NoPendingFee();
    error FeeNotReady();

    // ------------------------------------------------------------ constructor

    constructor(address confidentialToken, address admin, uint64 feeDelay) Ownable(admin) EIP712("VeilPayroll", "2") {
        if (confidentialToken.code.length == 0 || admin == address(0) || feeDelay > 7 days) revert InvalidArgument();
        token = IConfidentialToken(confidentialToken);
        FEE_DELAY = feeDelay;
    }

    // ------------------------------------------------- owner: policy management

    /// @notice Create a spending policy. Limits arrive encrypted, in the token's base units
    /// (6 decimals for cUSDC). Use type(uint64).max as the threshold to disable approvals.
    function createPolicy(
        string calldata label,
        uint8 category,
        address[] calldata recipients,
        externalEuint64 dailyLimit,
        externalEuint64 weeklyLimit,
        externalEuint64 approvalThreshold,
        bytes calldata inputProof
    ) external returns (uint256 policyId) {
        _checkMeta(label, category);
        if (recipients.length > MAX_RECIPIENTS) revert InvalidArgument();

        policyId = ++policyCount[msg.sender];
        Policy storage p = _policies[msg.sender][policyId];
        p.exists = true;
        p.active = true;
        p.label = label;
        p.category = category;
        p.dayIndex = _day();
        p.weekIndex = _week();
        p.dailyLimit = FHE.fromExternal(dailyLimit, inputProof);
        p.weeklyLimit = FHE.fromExternal(weeklyLimit, inputProof);
        p.threshold = FHE.fromExternal(approvalThreshold, inputProof);
        p.spentDay = FHE.asEuint64(0);
        p.spentWeek = FHE.asEuint64(0);
        _shareWithOwner(p, msg.sender);

        for (uint256 i = 0; i < recipients.length; i++) {
            _setRecipient(msg.sender, policyId, recipients[i], true);
        }
        emit PolicyCreated(msg.sender, policyId, label, category);
    }

    /// @notice Replace a policy's label and encrypted limits. Spend so far is kept.
    function updatePolicy(
        uint256 policyId,
        string calldata label,
        uint8 category,
        externalEuint64 dailyLimit,
        externalEuint64 weeklyLimit,
        externalEuint64 approvalThreshold,
        bytes calldata inputProof
    ) external {
        Policy storage p = _policy(msg.sender, policyId);
        _checkMeta(label, category);
        p.label = label;
        p.category = category;
        p.dailyLimit = FHE.fromExternal(dailyLimit, inputProof);
        p.weeklyLimit = FHE.fromExternal(weeklyLimit, inputProof);
        p.threshold = FHE.fromExternal(approvalThreshold, inputProof);
        _shareWithOwner(p, msg.sender);
        emit PolicyUpdated(msg.sender, policyId, label, category);
    }

    function setPolicyActive(uint256 policyId, bool active) external {
        _policy(msg.sender, policyId).active = active;
        emit PolicyActiveSet(msg.sender, policyId, active);
    }

    function setRecipient(uint256 policyId, address recipient, bool allowed) external {
        _policy(msg.sender, policyId);
        _setRecipient(msg.sender, policyId, recipient, allowed);
    }

    /// @notice Let an agent submit payments on your behalf, or take that right away.
    function setAgent(address agent, bool allowed) external {
        if (agent == address(0)) revert InvalidArgument();
        isAgent[msg.sender][agent] = allowed;
        emit AgentSet(msg.sender, agent, allowed);
    }

    /// @notice Stop your payments, schedule runs and approvals. Declines remain available.
    function setPaused(bool value) external {
        paused[msg.sender] = value;
        emit PausedSet(msg.sender, value);
    }

    // ---------------------------------------------------------------- payouts

    /// @notice Pay `recipient` an encrypted amount under one of `owner`'s policies.
    /// Callable by the owner or by an agent the owner approved. The amount must be encrypted
    /// by the caller, for this contract. Does not revert when a limit blocks the payment.
    function pay(
        address owner,
        uint256 policyId,
        address recipient,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external nonReentrant returns (uint256 paymentId) {
        _checkPayer(owner, policyId);
        if (!isRecipientAllowed[owner][policyId][recipient]) revert RecipientNotAllowed(recipient);

        paymentId = _pay(owner, policyId, recipient, FHE.fromExternal(encryptedAmount, inputProof));
    }

    /// @notice Pay 1..10 recipients using one encrypted-input proof. Returns ids in input order.
    function payMany(
        address owner,
        uint256 policyId,
        address[] calldata recipients,
        externalEuint64[] calldata amounts,
        bytes calldata inputProof
    ) external nonReentrant returns (uint256[] memory paymentIds) {
        _checkPayer(owner, policyId);
        uint256 length = recipients.length;
        if (length == 0 || length > MAX_BATCH_PAYMENTS || amounts.length != length) revert InvalidArgument();
        // Reject invalid public inputs before making any transfers.
        for (uint256 i = 0; i < length; i++) {
            if (!isRecipientAllowed[owner][policyId][recipients[i]]) revert RecipientNotAllowed(recipients[i]);
        }
        paymentIds = new uint256[](length);
        for (uint256 i = 0; i < length; i++) {
            paymentIds[i] = _pay(owner, policyId, recipients[i], FHE.fromExternal(amounts[i], inputProof));
        }
    }

    /// @notice Release the held amount, rechecking limits, owner pause and the recipient allowlist.
    /// Requires an active policy and token operator approval, even when the held amount is zero.
    function approvePayment(uint256 paymentId) external nonReentrant {
        Payment storage pm = _payment(paymentId);
        if (pm.owner != msg.sender) revert NotAuthorized();
        if (pm.resolved) revert AlreadyResolved();
        _checkPayer(msg.sender, pm.policyId);
        if (!isRecipientAllowed[msg.sender][pm.policyId][pm.recipient]) revert RecipientNotAllowed(pm.recipient);
        Policy storage p = _policies[msg.sender][pm.policyId];

        pm.resolved = true;
        euint64 sentNow = _settle(msg.sender, p, pm.recipient, pm.pending);
        pm.sent = FHE.add(pm.sent, sentNow);
        pm.pending = FHE.asEuint64(0);
        _shareWithOwner(pm, msg.sender);
        emit PaymentResolved(paymentId, msg.sender, true);
    }

    /// @notice Discard the amount held for approval.
    function declinePayment(uint256 paymentId) external {
        Payment storage pm = _payment(paymentId);
        if (pm.owner != msg.sender) revert NotAuthorized();
        if (pm.resolved) revert AlreadyResolved();
        pm.resolved = true;
        pm.pending = FHE.asEuint64(0);
        _shareWithOwner(pm, msg.sender);
        emit PaymentResolved(paymentId, msg.sender, false);
    }

    // --------------------------------------------------------------- schedules

    /// @notice Save 1..25 encrypted lines. Monthly firstDue must fall on anchorDay in UTC.
    /// endAt bounds occurrence due times, not the time an overdue occurrence is executed.
    /// Memory parameters retain the specified ABI while reducing stack pressure for this API.
    function createSchedule(
        uint256 policyId,
        string memory name,
        uint8 cadence,
        uint8 anchorDay,
        uint64 firstDue,
        uint64 endAt,
        bool catchUp,
        address[] memory recipients,
        externalEuint64[] memory amounts,
        bytes memory inputProof
    ) public returns (uint256 id) {
        if (schedulesPaused) revert ScheduleCreationIsPaused();
        _policy(msg.sender, policyId);
        if (bytes(name).length == 0 || bytes(name).length > MAX_LABEL_LENGTH) revert InvalidArgument();
        if (cadence > 4 || uint256(firstDue) + 5 minutes < block.timestamp) revert InvalidArgument();
        if (endAt != 0 && endAt < firstDue) revert InvalidArgument();
        if (cadence == 4) _checkMonthlyAnchor(firstDue, anchorDay);

        id = ++scheduleCount[msg.sender];
        Schedule storage s = _schedules[msg.sender][id];
        s.exists = true;
        s.active = true;
        s.catchUp = catchUp;
        s.cadence = cadence;
        s.anchorDay = anchorDay;
        s.nextDue = firstDue;
        s.endAt = endAt;
        s.policyId = policyId;
        s.name = name;
        _storeScheduleLines(s, recipients, amounts, inputProof);
        emit ScheduleCreated(msg.sender, id, policyId, cadence, firstDue);
    }

    /// @notice Pause/resume your schedule. A completed once-only or ended plan cannot restart.
    function setScheduleActive(uint256 id, bool active) external {
        Schedule storage s = _schedule(msg.sender, id);
        if (active && _scheduleExhausted(s)) revert NothingToDo();
        s.active = active;
        emit ScheduleActiveSet(msg.sender, id, active);
    }

    /// @notice Permanently erase your schedule, including unprocessed lines of an open run.
    /// Already-created payments and historical ciphertext permissions are not erased.
    function deleteSchedule(uint256 id) external {
        _schedule(msg.sender, id);
        delete _schedules[msg.sender][id];
        emit ScheduleDeleted(msg.sender, id);
    }

    /// @notice Execute at most 10 lines of exactly one due occurrence; toLine is exclusive.
    /// Cursor, run count and nextDue are committed before any external token calls.
    function executeSchedule(address owner, uint256 id, uint256 maxLines) external nonReentrant {
        if (msg.sender != owner && !isAgent[owner][msg.sender]) revert NotAuthorized();
        Schedule storage s = _schedule(owner, id);
        if (!s.active) revert ScheduleInactive();
        if (_scheduleExhausted(s)) revert NothingToDo();
        if (block.timestamp < s.nextDue) revert ScheduleNotDue();
        if (maxLines == 0 || maxLines > MAX_BATCH_PAYMENTS) revert InvalidArgument();
        _checkPayer(owner, s.policyId);

        uint16 start = s.cursor;
        uint16 stop = uint16(_min(uint256(start) + maxLines, s.lines.length));
        if (stop <= start) revert NothingToDo();
        uint64 due = s.nextDue;
        bool finished = stop == s.lines.length;
        s.cursor = stop;
        if (finished) {
            s.cursor = 0;
            s.runsDone++;
            if (s.cadence == 0) {
                s.active = false;
            } else {
                s.nextDue = _advanceDue(s, due);
                if (s.endAt != 0 && s.nextDue > s.endAt) s.active = false;
            }
        }

        for (uint16 i = start; i < stop; i++) {
            ScheduleLine storage line = s.lines[i];
            if (isRecipientAllowed[owner][s.policyId][line.recipient]) {
                _pay(owner, s.policyId, line.recipient, line.amount);
            } else {
                emit LineSkipped(owner, id, i);
            }
        }
        emit ScheduleChunk(owner, id, start, stop);
        if (finished) emit ScheduleRun(owner, id, due, s.runsDone);
    }

    // ----------------------------------------------------- selective disclosure

    /// @notice Let `auditor` decrypt how much a payment sent and how much it held.
    /// Access is permanent for these values and cannot be revoked.
    function grantPaymentAudit(uint256 paymentId, address auditor) external {
        _grantPaymentAudit(msg.sender, paymentId, auditor, 0);
    }

    /// @notice Share current payment handles; expiry is advisory and enforced by the app only.
    function grantPaymentAudits(uint256[] calldata ids, address auditor, uint64 expiresAt) external {
        _grantPaymentAudits(msg.sender, ids, auditor, expiresAt);
    }

    /// @notice Submit an owner-signed EIP-712 grant (EOA or ERC-1271). Nonce is shareNonce[owner].
    /// The typed ids array is hashed as keccak256(abi.encodePacked(ids)); deadline is inclusive.
    function grantPaymentAuditsBySig(
        address owner,
        uint256[] calldata ids,
        address auditor,
        uint64 expiresAt,
        uint256 deadline,
        bytes calldata sig
    ) external {
        if (block.timestamp > deadline) revert ShareDeadlineExpired();
        if (owner == address(0) || auditor == address(0) || ids.length == 0 || ids.length > MAX_AUDIT_PAYMENTS) {
            revert InvalidArgument();
        }
        uint256 nonce = shareNonce[owner]++;
        bytes32 structHash = keccak256(
            abi.encode(GRANT_PAYMENT_AUDITS_TYPEHASH, owner, keccak256(abi.encodePacked(ids)), auditor, expiresAt, nonce, deadline)
        );
        if (!SignatureChecker.isValidSignatureNow(owner, _hashTypedDataV4(structHash), sig)) revert InvalidShareSignature();
        _grantPaymentAudits(owner, ids, auditor, expiresAt);
    }

    /// @notice Let `auditor` decrypt a policy's current limits and spend.
    /// Access is permanent for the current values and cannot be revoked.
    function grantPolicyAudit(uint256 policyId, address auditor) external {
        Policy storage p = _policy(msg.sender, policyId);
        if (auditor == address(0)) revert InvalidArgument();
        FHE.allow(p.dailyLimit, auditor);
        FHE.allow(p.weeklyLimit, auditor);
        FHE.allow(p.threshold, auditor);
        FHE.allow(p.spentDay, auditor);
        FHE.allow(p.spentWeek, auditor);
        emit AuditGranted(msg.sender, auditor, policyId, false);
    }

    // ------------------------------------------------------------------ admin

    /// @notice Admin rotation requires the two-step ownership transfer; renunciation is disabled.
    function renounceOwnership() public pure override {
        revert NotAuthorized();
    }

    /// @notice Propose a replacement fee; another proposal restarts the full immutable delay.
    function proposeFee(uint16 bps, address to) external onlyOwner {
        if (bps > MAX_FEE_BPS || (bps != 0 && (to == address(0) || to == address(this)))) revert InvalidArgument();
        uint64 effectiveAt = _timestamp64(block.timestamp + FEE_DELAY);
        pendingFee = FeeProposal(bps, to, effectiveAt);
        _feeProposed = true;
        emit FeeProposed(bps, to, effectiveAt);
    }

    function applyFee() external onlyOwner {
        if (!_feeProposed) revert NoPendingFee();
        FeeProposal memory proposal = pendingFee;
        if (block.timestamp < proposal.effectiveAt) revert FeeNotReady();
        feeBps = proposal.bps;
        feeRecipient = proposal.to;
        delete pendingFee;
        _feeProposed = false;
        emit FeeApplied(proposal.bps, proposal.to);
    }

    /// @notice Only creation is blocked; existing schedules, policies and payments are unaffected.
    function setScheduleCreationPaused(bool value) external onlyOwner {
        schedulesPaused = value;
        emit ScheduleCreationPaused(value);
    }

    // ------------------------------------------------------------------ views

    function getPolicyMeta(
        address owner,
        uint256 policyId
    ) external view returns (bool active, uint8 category, string memory label, uint64 dayIndex, uint64 weekIndex) {
        Policy storage p = _policy(owner, policyId);
        return (p.active, p.category, p.label, p.dayIndex, p.weekIndex);
    }

    /// @notice Encrypted handles of a policy. Only addresses the ACL allows can decrypt them.
    /// spentDay and spentWeek are stale when dayIndex or weekIndex is behind the current window.
    function getPolicyHandles(
        address owner,
        uint256 policyId
    )
        external
        view
        returns (euint64 dailyLimit, euint64 weeklyLimit, euint64 threshold, euint64 spentDay, euint64 spentWeek)
    {
        Policy storage p = _policy(owner, policyId);
        return (p.dailyLimit, p.weeklyLimit, p.threshold, p.spentDay, p.spentWeek);
    }

    function getPayment(
        uint256 paymentId
    )
        external
        view
        returns (
            address owner,
            address submitter,
            address recipient,
            uint256 policyId,
            uint64 submittedAt,
            bool resolved,
            euint64 sent,
            euint64 pending
        )
    {
        Payment storage pm = _payment(paymentId);
        return (pm.owner, pm.submitter, pm.recipient, pm.policyId, pm.submittedAt, pm.resolved, pm.sent, pm.pending);
    }

    /// @notice Recipients currently allowed on a policy. Addresses are public by design.
    function getRecipients(address owner, uint256 policyId) external view returns (address[] memory allowed) {
        _policy(owner, policyId);
        address[] storage list = _recipientList[owner][policyId];
        address[] memory tmp = new address[](list.length);
        uint256 n;
        for (uint256 i = 0; i < list.length; i++) {
            if (isRecipientAllowed[owner][policyId][list[i]]) tmp[n++] = list[i];
        }
        allowed = new address[](n);
        for (uint256 i = 0; i < n; i++) allowed[i] = tmp[i];
    }

    function currentWindow() external view returns (uint64 dayIndex, uint64 weekIndex) {
        return (_day(), _week());
    }

    function getSchedule(address owner, uint256 id) external view returns (ScheduleMeta memory meta) {
        Schedule storage s = _schedule(owner, id);
        meta.exists = s.exists;
        meta.active = s.active;
        meta.catchUp = s.catchUp;
        meta.cadence = s.cadence;
        meta.anchorDay = s.anchorDay;
        meta.cursor = s.cursor;
        meta.runsDone = s.runsDone;
        meta.nextDue = s.nextDue;
        meta.endAt = s.endAt;
        meta.policyId = s.policyId;
        meta.name = s.name;
    }

    function getScheduleLines(
        address owner,
        uint256 id
    ) external view returns (address[] memory recipients, euint64[] memory amounts) {
        Schedule storage s = _schedule(owner, id);
        recipients = new address[](s.lines.length);
        amounts = new euint64[](s.lines.length);
        for (uint256 i = 0; i < s.lines.length; i++) {
            recipients[i] = s.lines[i].recipient;
            amounts[i] = s.lines[i].amount;
        }
    }

    /// @notice Time/active eligibility only; owner pause, policy state and operator approval
    /// are checked by executeSchedule. Deleted/unknown ids revert like the other schedule views.
    function isScheduleDue(address owner, uint256 id) external view returns (bool) {
        Schedule storage s = _schedule(owner, id);
        return s.active && !_scheduleExhausted(s) && block.timestamp >= s.nextDue;
    }

    // --------------------------------------------------------------- internals

    /// @dev The same split/settle/record path is used by pay, payMany and every schedule line.
    function _pay(address owner, uint256 policyId, address recipient, euint64 amount) private returns (uint256 paymentId) {
        Policy storage p = _policies[owner][policyId];
        (euint64 immediate, euint64 held) = _split(p, amount);
        euint64 sent = _settle(owner, p, recipient, immediate);
        paymentId = _record(owner, policyId, recipient, sent, held);
    }

    function _checkPayer(address owner, uint256 policyId) private view {
        if (msg.sender != owner && !isAgent[owner][msg.sender]) revert NotAuthorized();
        if (paused[owner]) revert OwnerPaused();
        if (!_policy(owner, policyId).active) revert PolicyInactive();
        if (!token.isOperator(owner, address(this))) revert NotOperator();
    }

    /// @dev Above the threshold the amount is held for the owner instead of being paid.
    function _split(Policy storage p, euint64 amount) private returns (euint64 immediate, euint64 held) {
        euint64 zero = FHE.asEuint64(0);
        ebool needsApproval = FHE.gt(amount, p.threshold);
        immediate = FHE.select(needsApproval, zero, amount);
        held = FHE.select(needsApproval, amount, zero);
    }

    function _record(
        address owner,
        uint256 policyId,
        address recipient,
        euint64 sent,
        euint64 held
    ) private returns (uint256 paymentId) {
        paymentId = ++paymentCount;
        Payment storage pm = _payments[paymentId];
        pm.owner = owner;
        pm.submitter = msg.sender;
        pm.recipient = recipient;
        pm.policyId = policyId;
        pm.submittedAt = uint64(block.timestamp);
        pm.sent = sent;
        pm.pending = held;
        _shareWithOwner(pm, owner);
        emit PaymentSubmitted(paymentId, owner, policyId, recipient, msg.sender);
    }

    /// @dev Pays at most `amount`, and only if principal PLUS fee fit both encrypted windows.
    /// All-or-nothing principal: a payment that does not fit settles zero without reverting.
    /// Spend counts actual principal and actual fee moved; payment.sent excludes the fee.
    function _settle(
        address owner,
        Policy storage p,
        address recipient,
        euint64 amount
    ) private returns (euint64 sent) {
        _rollWindows(p);
        euint64 zero = FHE.asEuint64(0);

        euint64 left = _remaining(p, zero);
        ebool fits = FHE.le(amount, left);
        uint16 bps = feeBps;
        if (bps != 0) fits = _fitsWithFee(amount, left, fits, bps);
        euint64 toSend = FHE.select(fits, amount, zero);

        euint64 spent;
        if (bps == 0) {
            FHE.allowTransient(toSend, address(token));
            sent = token.confidentialTransferFrom(owner, recipient, toSend);
            spent = sent;
        } else {
            (sent, spent) = _settleWithFee(owner, recipient, toSend, bps);
        }
        // Count what the token really moved. It moves zero if the owner's balance is too low.
        p.spentDay = FHE.add(p.spentDay, spent);
        p.spentWeek = FHE.add(p.spentWeek, spent);
        _shareWithOwner(p, owner);
    }

    function _remaining(Policy storage p, euint64 zero) private returns (euint64) {
        // Clamp at zero when the owner has lowered a limit below existing spend.
        euint64 dayLeft = FHE.select(FHE.ge(p.dailyLimit, p.spentDay), FHE.sub(p.dailyLimit, p.spentDay), zero);
        euint64 weekLeft = FHE.select(FHE.ge(p.weeklyLimit, p.spentWeek), FHE.sub(p.weeklyLimit, p.spentWeek), zero);
        return FHE.min(dayLeft, weekLeft);
    }

    /// @dev The token moves either the full principal plus fee or zero. Forward both in this call.
    function _settleWithFee(
        address owner,
        address recipient,
        euint64 toSend,
        uint16 bps
    ) private returns (euint64 sent, euint64 spent) {
        euint64 fee = FHE.mul(FHE.div(toSend, uint64(10_000)), uint64(bps));
        euint64 total = FHE.add(toSend, fee);
        FHE.allowTransient(total, address(token));
        spent = token.confidentialTransferFrom(owner, address(this), total);
        ebool ok = FHE.ge(spent, total);
        euint64 payAmount = FHE.select(ok, toSend, FHE.asEuint64(0));
        euint64 feeAmt = FHE.select(ok, fee, FHE.asEuint64(0));
        FHE.allowTransient(payAmount, address(token));
        FHE.allowTransient(feeAmt, address(token));
        sent = token.confidentialTransfer(recipient, payAmount);
        token.confidentialTransfer(feeRecipient, feeAmt);
    }

    /// @dev Subtract the clamped principal instead of adding fee to principal: uint64-safe
    /// even at max uint64. Fee arithmetic divides first and cannot overflow with bps <= 100.
    function _fitsWithFee(euint64 amount, euint64 left, ebool fits, uint16 bps) private returns (ebool) {
        euint64 fee = FHE.mul(FHE.div(amount, uint64(10_000)), uint64(bps));
        euint64 room = FHE.sub(left, FHE.min(amount, left));
        return FHE.and(fits, FHE.le(fee, room));
    }

    function _rollWindows(Policy storage p) private {
        uint64 day = _day();
        uint64 week = _week();
        if (p.dayIndex != day) {
            p.dayIndex = day;
            p.spentDay = FHE.asEuint64(0);
        }
        if (p.weekIndex != week) {
            p.weekIndex = week;
            p.spentWeek = FHE.asEuint64(0);
        }
        // _settle shares the final handles after updating spend.
    }

    function _shareWithOwner(Policy storage p, address owner) private {
        _share(p.dailyLimit, owner);
        _share(p.weeklyLimit, owner);
        _share(p.threshold, owner);
        _share(p.spentDay, owner);
        _share(p.spentWeek, owner);
    }

    function _shareWithOwner(Payment storage pm, address owner) private {
        _share(pm.sent, owner);
        _share(pm.pending, owner);
    }

    function _share(euint64 value, address owner) private {
        FHE.allowThis(value);
        FHE.allow(value, owner);
    }

    function _grantPaymentAudits(address owner, uint256[] calldata ids, address auditor, uint64 expiresAt) private {
        if (ids.length == 0 || ids.length > MAX_AUDIT_PAYMENTS || auditor == address(0)) revert InvalidArgument();
        for (uint256 i = 0; i < ids.length; i++) {
            _grantPaymentAudit(owner, ids[i], auditor, expiresAt);
        }
    }

    function _grantPaymentAudit(address owner, uint256 id, address auditor, uint64 expiresAt) private {
        Payment storage pm = _payment(id);
        if (pm.owner != owner) revert NotAuthorized();
        if (auditor == address(0)) revert InvalidArgument();
        proofExpiry[id][auditor] = expiresAt;
        FHE.allow(pm.sent, auditor);
        FHE.allow(pm.pending, auditor);
        emit AuditGranted(owner, auditor, id, true);
        emit AuditExpiry(owner, auditor, id, expiresAt);
    }

    function _storeScheduleLines(
        Schedule storage s,
        address[] memory recipients,
        externalEuint64[] memory amounts,
        bytes memory inputProof
    ) private {
        if (recipients.length == 0 || recipients.length > MAX_SCHEDULE_LINES || recipients.length != amounts.length) {
            revert InvalidArgument();
        }
        for (uint256 i = 0; i < recipients.length; i++) {
            if (!isRecipientAllowed[msg.sender][s.policyId][recipients[i]]) revert RecipientNotAllowed(recipients[i]);
            euint64 amount = FHE.fromExternal(amounts[i], inputProof);
            _share(amount, msg.sender);
            s.lines.push(ScheduleLine(recipients[i], amount));
        }
    }

    function _schedule(address owner, uint256 id) private view returns (Schedule storage s) {
        s = _schedules[owner][id];
        if (!s.exists) revert UnknownSchedule();
    }

    function _scheduleExhausted(Schedule storage s) private view returns (bool) {
        return (s.cadence == 0 && s.runsDone != 0) || (s.endAt != 0 && s.nextDue > s.endAt);
    }

    /// @dev Advance one occurrence with catchUp; otherwise advance directly beyond now.
    /// Constant-time skipping avoids a stale due time even after more than 64 missed periods.
    function _advanceDue(Schedule storage s, uint64 due) private view returns (uint64) {
        if (s.cadence == 4) {
            uint256 next = _nextMonth(due, s.anchorDay);
            if (!s.catchUp && next <= block.timestamp) {
                (uint256 year, uint256 month,) = _dateFromDays(block.timestamp / 1 days);
                next = _daysFromDate(year, month, s.anchorDay) * 1 days + uint256(due) % 1 days;
                if (next <= block.timestamp) next = _nextMonth(_timestamp64(next), s.anchorDay);
            }
            return _timestamp64(next);
        }
        uint256 interval = s.cadence == 1 ? 1 days : (s.cadence == 2 ? 7 days : 14 days);
        uint256 nextDue = uint256(due) + interval;
        if (!s.catchUp && nextDue <= block.timestamp) {
            nextDue += ((block.timestamp - nextDue) / interval + 1) * interval;
        }
        return _timestamp64(nextDue);
    }

    function _checkMonthlyAnchor(uint64 firstDue, uint8 anchorDay) private pure {
        if (anchorDay == 0 || anchorDay > 28) revert InvalidArgument();
        (,, uint256 day) = _dateFromDays(uint256(firstDue) / 1 days);
        if (day != anchorDay) revert InvalidArgument();
    }

    function _nextMonth(uint64 due, uint8 anchorDay) private pure returns (uint256) {
        (uint256 year, uint256 month,) = _dateFromDays(uint256(due) / 1 days);
        if (month == 12) {
            year++;
            month = 1;
        } else {
            month++;
        }
        return _daysFromDate(year, month, anchorDay) * 1 days + uint256(due) % 1 days;
    }

    /// @dev Proleptic Gregorian civil-date arithmetic, using March-based 400-year eras.
    /// Input is nonnegative Unix days (1970 onward); leap days follow the 4/100/400-year rule.
    function _dateFromDays(uint256 daysSinceEpoch) private pure returns (uint256 year, uint256 month, uint256 day) {
        uint256 z = daysSinceEpoch + 719468;
        uint256 era = z / 146097;
        uint256 doe = z % 146097;
        uint256 yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        year = yoe + era * 400;
        uint256 doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        uint256 mp = (5 * doy + 2) / 153;
        day = doy - (153 * mp + 2) / 5 + 1;
        month = mp < 10 ? mp + 3 : mp - 9;
        if (month <= 2) year++;
    }

    function _daysFromDate(uint256 year, uint256 month, uint256 day) private pure returns (uint256) {
        if (month <= 2) year--;
        uint256 era = year / 400;
        uint256 yoe = year % 400;
        uint256 mp = month > 2 ? month - 3 : month + 9;
        uint256 doy = (153 * mp + 2) / 5 + day - 1;
        uint256 doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return era * 146097 + doe - 719468;
    }

    function _timestamp64(uint256 timestamp) private pure returns (uint64) {
        if (timestamp > type(uint64).max) revert InvalidArgument();
        return uint64(timestamp);
    }

    /// @dev Plaintext helper only; no FHE operation is involved.
    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }

    function _setRecipient(address owner, uint256 policyId, address recipient, bool allowed) private {
        if (recipient == address(0) || recipient == address(this)) revert InvalidArgument();
        if (!_listed[owner][policyId][recipient]) {
            if (_recipientList[owner][policyId].length >= MAX_RECIPIENTS) revert InvalidArgument();
            _listed[owner][policyId][recipient] = true;
            _recipientList[owner][policyId].push(recipient);
        }
        isRecipientAllowed[owner][policyId][recipient] = allowed;
        emit RecipientSet(owner, policyId, recipient, allowed);
    }

    function _checkMeta(string calldata label, uint8 category) private pure {
        if (bytes(label).length == 0 || bytes(label).length > MAX_LABEL_LENGTH || category > 3) revert InvalidArgument();
    }

    function _policy(address owner, uint256 policyId) private view returns (Policy storage p) {
        p = _policies[owner][policyId];
        if (!p.exists) revert UnknownPolicy();
    }

    function _payment(uint256 paymentId) private view returns (Payment storage pm) {
        pm = _payments[paymentId];
        if (pm.owner == address(0)) revert UnknownPayment();
    }

    function _day() private view returns (uint64) {
        return uint64(block.timestamp / 1 days);
    }

    function _week() private view returns (uint64) {
        return uint64(block.timestamp / 7 days);
    }
}
