// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The confidential token operations used by the fee collector.
interface IVeilFeeVaultToken {
    /// @notice Return a holder's encrypted token balance handle.
    function confidentialBalanceOf(address holder) external view returns (euint64);

    /// @notice Transfer an encrypted amount from the caller's token balance.
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
}

/// @notice The relay configuration checked before binding it to the fee vault.
interface IVeilFeeVaultRelay {
    /// @notice Return the confidential token used by the relay.
    function TOKEN() external view returns (address);

    /// @notice Return the relay's fee vault.
    function VAULT() external view returns (address);
}

/// @title VeilFeeVault
/// @notice Delayed platform fee configuration and permissionless whole-balance fee collection.
/// @dev No per-fee disclosure, arbitrary-amount transfer, upgrade or recovery function is provided.
/// Fees are only released in totals covering at least MIN_SWEEP_SENDS fee-bearing sends,
/// counted at most once per block. This stops one transaction or one block from standing in
/// for many sends, but does not protect against someone who controls every other contributing
/// send. No ciphertext access is granted to the admin here.
contract VeilFeeVault is ZamaBscConfig, Ownable2Step, ReentrancyGuard {
    struct FeeProposal {
        uint16 bps;
        address to;
        uint256 effectiveAt;
    }

    /// @notice The fixed confidential token whose accumulated balance can be swept.
    address public immutable TOKEN;
    /// @notice The immutable delay for rate increases and all recipient changes, at most seven days.
    uint256 public immutable FEE_DELAY;
    /// @notice The minimum fee-bearing sends required per sweep, counted at most once per block.
    uint256 public immutable MIN_SWEEP_SENDS;
    /// @notice The maximum platform fee: one percent.
    uint16 public constant MAX_FEE_BPS = 100;

    /// @notice The current fee rate, initially zero.
    uint16 public feeBps;
    /// @notice The current sweep recipient, initially unset.
    address public feeRecipient;
    /// @notice The replacement settings and their earliest application timestamp.
    FeeProposal public pendingFee;
    /// @notice Whether pendingFee contains a live proposal, including proposals with zero delay.
    bool public proposed;
    /// @notice The relay authorized to record sends, bound once by the owner.
    address public relay;
    /// @notice Fee-bearing sends since the last successful sweep, counted at most once per block.
    uint256 public sendsSinceSweep;
    /// @notice The last block in which a fee-bearing send was counted; not reset by a sweep.
    uint256 public lastCountedBlock;

    event FeeProposed(uint16 bps, address indexed to, uint256 effectiveAt);
    event FeeApplied(uint16 bps, address indexed to);
    event FeeCancelled();
    event Swept(address indexed feeRecipient);
    event RelayBound(address indexed relay);

    error InvalidToken(address token);
    error InvalidFeeDelay(uint256 delay);
    error InvalidFeeBps(uint16 bps);
    error InvalidFeeRecipient(address recipient);
    error NoPendingFee();
    error FeeNotReady(uint256 effectiveAt);
    error FeeRecipientUnset();
    error RenounceOwnershipDisabled();
    error InvalidMinSweepSends(uint256 minSweepSends);
    error InvalidRelay(address relay);
    error RelayMismatch(address relay);
    error RelayAlreadyBound();
    error NotRelay();
    error NotEnoughSends(uint256 have, uint256 need);

    /// @notice Initialize a zero-fee vault with no sweep recipient and two-step administration.
    /// @param token The deployed confidential token.
    /// @param admin The initial nonzero owner, validated by OpenZeppelin Ownable.
    /// @param feeDelay Delay for increases and recipient changes; must not exceed seven days.
    /// @param minSweepSends Minimum fee-bearing sends per sweep, counted once per block; must be at least one.
    constructor(address token, address admin, uint256 feeDelay, uint256 minSweepSends) Ownable(admin) {
        if (token.code.length == 0) revert InvalidToken(token);
        if (feeDelay > 7 days) revert InvalidFeeDelay(feeDelay);
        if (minSweepSends == 0) revert InvalidMinSweepSends(minSweepSends);
        TOKEN = token;
        FEE_DELAY = feeDelay;
        MIN_SWEEP_SENDS = minSweepSends;
    }

    /// @notice Permanently bind the deployed relay authorized to record fee-bearing sends.
    /// @param relay_ A nonzero contract other than this vault, using TOKEN and this vault as VAULT.
    function bindRelay(address relay_) external onlyOwner {
        if (relay != address(0)) revert RelayAlreadyBound();
        if (relay_ == address(0) || relay_ == address(this) || relay_.code.length == 0) revert InvalidRelay(relay_);
        if (IVeilFeeVaultRelay(relay_).TOKEN() != TOKEN || IVeilFeeVaultRelay(relay_).VAULT() != address(this)) {
            revert RelayMismatch(relay_);
        }
        relay = relay_;
        emit RelayBound(relay_);
    }

    /// @notice Count a fee-bearing send at most once per block; only the bound relay may call this.
    /// @dev Further calls in the same block do nothing, even after a sweep. This stops one
    /// transaction or one block from standing in for many sends.
    function recordSend() external {
        if (relay == address(0) || msg.sender != relay) revert NotRelay();
        if (block.number == lastCountedBlock) return;
        lastCountedBlock = block.number;
        sendsSinceSweep += 1;
    }

    /// @notice Propose a valid fee and recipient, replacing any previous pending proposal.
    /// @dev Same-recipient decreases (including unchanged rates) apply immediately and clear
    /// any pending change. Every other valid proposal starts the full immutable delay anew.
    /// Even a zero-rate proposal must name a nonzero recipient other than this vault.
    /// @param bps The proposed rate, from zero through MAX_FEE_BPS inclusive.
    /// @param to The proposed sweep recipient.
    function proposeFee(uint16 bps, address to) external onlyOwner {
        if (bps > MAX_FEE_BPS) revert InvalidFeeBps(bps);
        if (to == address(0) || to == address(this)) revert InvalidFeeRecipient(to);

        if (to == feeRecipient && bps <= feeBps) {
            _applyFee(bps, to);
        } else {
            uint256 effectiveAt = block.timestamp + FEE_DELAY;
            pendingFee = FeeProposal(bps, to, effectiveAt);
            proposed = true;
            emit FeeProposed(bps, to, effectiveAt);
        }
    }

    /// @notice Apply the pending fee settings once their inclusive effective timestamp is reached.
    function applyFee() external onlyOwner {
        if (!proposed) revert NoPendingFee();
        FeeProposal memory proposal = pendingFee;
        if (block.timestamp < proposal.effectiveAt) revert FeeNotReady(proposal.effectiveAt);
        _applyFee(proposal.bps, proposal.to);
    }

    /// @notice Cancel the pending fee settings without changing the current rate or recipient.
    function cancelFee() external onlyOwner {
        if (!proposed) revert NoPendingFee();
        delete pendingFee;
        proposed = false;
        emit FeeCancelled();
    }

    /// @notice Transfer the vault's entire confidential token balance to the current fee recipient.
    /// @dev Fees are only released in totals covering at least MIN_SWEEP_SENDS fee-bearing
    /// sends, counted at most once per block. This stops one transaction or one block from
    /// standing in for many sends, but does not protect against someone who controls every
    /// other contributing send. Anyone may trigger a sweep, but cannot choose a recipient or amount.
    /// Only transient token permission is granted to the balance handle; no decryption permission is granted here.
    function sweep() external nonReentrant {
        address recipient = feeRecipient;
        if (recipient == address(0)) revert FeeRecipientUnset();
        uint256 have = sendsSinceSweep;
        if (have < MIN_SWEEP_SENDS) revert NotEnoughSends(have, MIN_SWEEP_SENDS);
        sendsSinceSweep = 0;
        IVeilFeeVaultToken token = IVeilFeeVaultToken(TOKEN);
        euint64 balance = token.confidentialBalanceOf(address(this));
        FHE.allowTransient(balance, TOKEN);
        token.confidentialTransfer(recipient, balance);
        emit Swept(recipient);
    }

    /// @notice Always revert: administration can rotate through Ownable2Step but cannot be renounced.
    function renounceOwnership() public pure override {
        revert RenounceOwnershipDisabled();
    }

    function _applyFee(uint16 bps, address to) private {
        feeBps = bps;
        feeRecipient = to;
        delete pendingFee;
        proposed = false;
        emit FeeApplied(bps, to);
    }
}
