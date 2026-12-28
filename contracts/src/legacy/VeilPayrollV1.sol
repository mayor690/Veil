// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @dev The slice of an ERC-7984 confidential token that Veil uses.
interface IConfidentialToken {
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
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
 *
 * Who can decrypt (see {grantPaymentAudit} and {grantPolicyAudit} for selective disclosure):
 *  - The owner: limits, spend and the outcome of every payment.
 *  - The recipient: only the confidential token balance, through the token itself.
 *  - The agent: nothing. It can submit payments but cannot read limits or outcomes.
 *  - An auditor: only the handles the owner explicitly grants. ACL grants cannot be revoked.
 *
 * Known limit: an agent that colludes with an allowed recipient can submit chosen amounts and
 * let the recipient watch their token balance, which reveals whether each amount was paid and
 * so leaks bounds on the limits over many probes. Ciphertext access control cannot hide a
 * payout from the person who receives it. Keep recipient lists tight and agents trusted.
 *
 * Funds never sit in this contract. The owner authorises it as an operator on the confidential
 * token, and each payment is a confidential transfer straight from the owner to the recipient.
 */
contract VeilPayrollV1 is ZamaBscConfig {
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
    event AuditGranted(address indexed owner, address indexed auditor, uint256 indexed id, bool isPayment);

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

    // ------------------------------------------------------------ constructor

    constructor(address confidentialToken) {
        if (confidentialToken == address(0)) revert InvalidArgument();
        token = IConfidentialToken(confidentialToken);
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

    /// @notice Emergency stop for every policy you own.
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
    ) external returns (uint256 paymentId) {
        if (msg.sender != owner && !isAgent[owner][msg.sender]) revert NotAuthorized();
        if (paused[owner]) revert OwnerPaused();
        Policy storage p = _policy(owner, policyId);
        if (!p.active) revert PolicyInactive();
        if (!isRecipientAllowed[owner][policyId][recipient]) revert RecipientNotAllowed(recipient);
        if (!token.isOperator(owner, address(this))) revert NotOperator();

        (euint64 immediate, euint64 held) = _split(p, FHE.fromExternal(encryptedAmount, inputProof));
        euint64 sent = _settle(owner, p, recipient, immediate);
        paymentId = _record(owner, policyId, recipient, sent, held);
    }

    /// @notice Release the amount held for approval. Limits are checked again at this moment.
    /// If the held amount is zero (the payment was not held), this changes nothing.
    function approvePayment(uint256 paymentId) external {
        Payment storage pm = _payment(paymentId);
        if (pm.owner != msg.sender) revert NotAuthorized();
        if (pm.resolved) revert AlreadyResolved();
        if (!token.isOperator(msg.sender, address(this))) revert NotOperator();
        Policy storage p = _policy(msg.sender, pm.policyId);
        if (!p.active) revert PolicyInactive();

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

    // ----------------------------------------------------- selective disclosure

    /// @notice Let `auditor` decrypt how much a payment sent and how much it held.
    /// Access is permanent for these values and cannot be revoked.
    function grantPaymentAudit(uint256 paymentId, address auditor) external {
        Payment storage pm = _payment(paymentId);
        if (pm.owner != msg.sender) revert NotAuthorized();
        if (auditor == address(0)) revert InvalidArgument();
        FHE.allow(pm.sent, auditor);
        FHE.allow(pm.pending, auditor);
        emit AuditGranted(msg.sender, auditor, paymentId, true);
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

    // --------------------------------------------------------------- internals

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

    /// @dev Pays at most `amount`, and only if it fits in what is left of both windows.
    /// All-or-nothing: a payment that does not fit settles zero. Returns what the token moved.
    function _settle(
        address owner,
        Policy storage p,
        address recipient,
        euint64 amount
    ) private returns (euint64 sent) {
        _rollWindows(p, owner);
        euint64 zero = FHE.asEuint64(0);

        // Remaining allowance, clamped at zero in case the owner lowered a limit below the spend.
        euint64 dayLeft = FHE.select(FHE.ge(p.dailyLimit, p.spentDay), FHE.sub(p.dailyLimit, p.spentDay), zero);
        euint64 weekLeft = FHE.select(FHE.ge(p.weeklyLimit, p.spentWeek), FHE.sub(p.weeklyLimit, p.spentWeek), zero);
        ebool fits = FHE.le(amount, FHE.min(dayLeft, weekLeft));
        euint64 toSend = FHE.select(fits, amount, zero);

        FHE.allowTransient(toSend, address(token));
        sent = token.confidentialTransferFrom(owner, recipient, toSend);

        // Count what the token really moved. It moves zero if the owner's balance is too low.
        p.spentDay = FHE.add(p.spentDay, sent);
        p.spentWeek = FHE.add(p.spentWeek, sent);
        _shareWithOwner(p, owner);
    }

    function _rollWindows(Policy storage p, address owner) private {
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
        _shareWithOwner(p, owner);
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

    function _setRecipient(address owner, uint256 policyId, address recipient, bool allowed) private {
        if (recipient == address(0)) revert InvalidArgument();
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
