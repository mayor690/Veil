// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The deployed ERC-7984 wrapper interface used by VeilRelay.
interface IVeilRelayToken {
    /// @notice Transfer a proved external handle and return the amount actually moved.
    function confidentialTransferFrom(address from, address to, bytes32 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32);

    /// @notice Transfer an encrypted amount already accessible to the caller.
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);

    /// @notice Transfer an encrypted amount from the caller's balance.
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);

    /// @notice Return a holder's encrypted balance handle.
    function confidentialBalanceOf(address holder) external view returns (euint64);

    /// @notice Return whether spender currently has operator permission for holder.
    function isOperator(address holder, address spender) external view returns (bool);

    /// @notice Request an unwrap using an external encrypted handle and its proof.
    function unwrap(address from, address to, bytes32 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32);

    /// @notice Wrap public underlying for the recipient.
    function wrap(address to, uint256 amount) external returns (bytes32);
    /// @notice Return the public underlying token address.
    function underlying() external view returns (address);
    /// @notice Return the wrapper's underlying conversion rate.
    function rate() external view returns (uint256);
}

/// @notice The fee configuration read by both relay send paths.
interface IVeilFeeVault {
    /// @notice Return the confidential token whose fees the vault collects.
    function TOKEN() external view returns (address);

    /// @notice Return the current platform fee in basis points.
    function feeBps() external view returns (uint16);

    /// @notice Count a fee-bearing send at most once per block; further calls in that block do nothing.
    function recordSend() external;
}

/// @title VeilRelay
/// @notice Ownerless relay for confidential sends, signed shields and self-only unshields.
/// @dev EIP-712 domain: name "VeilRelay", version "2", current chain and this address.
/// Owners encrypt inputs for (TOKEN, address(this)) and separately grant token operator
/// permission or underlying allowance. Anyone may submit an unchanged signed request.
/// Fees are only released in totals covering at least the vault's MIN_SWEEP_SENDS fee-bearing
/// sends, counted at most once per block, regardless of the number of recipients in each batch.
/// This stops one transaction or one block from standing in for many sends, but does not
/// protect against someone who controls every other contributing send.
/// There is no rescue function: unsolicited token transfers cannot be prevented or recovered.
contract VeilRelay is ZamaBscConfig, EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice The fixed confidential wrapper.
    address public immutable TOKEN;
    /// @notice The fixed public token read from the wrapper during construction.
    address public immutable UNDERLYING;
    /// @notice The fixed fee configuration and confidential fee collector.
    address public immutable VAULT;

    uint256 public constant MAX_BATCH = 10;
    uint256 public constant MAX_TTL = 1 hours;

    bytes32 public constant SEND_TYPEHASH = keccak256(
        "Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint16 maxFeeBps,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant SHIELD_TYPEHASH =
        keccak256("Shield(address owner,uint256 amount,uint256 nonce,uint256 deadline)");
    bytes32 public constant UNSHIELD_TYPEHASH =
        keccak256("Unshield(address owner,bytes32 amount,bytes inputProof,uint256 nonce,uint256 deadline)");

    /// @notice Unordered nonces shared by all three signed actions and cancellation.
    mapping(address owner => mapping(uint256 nonce => bool)) public usedNonce;

    /// @notice A batch was executed; direct sends report nonce zero without consuming it.
    /// @dev The confidential token may have moved zero.
    event Sent(address indexed owner, uint256 indexed nonce, uint256 count, uint16 feeBps);
    /// @notice Public underlying was wrapped; amount is the actual rounded amount pulled.
    event Shielded(address indexed owner, uint256 indexed nonce, uint256 amount);
    /// @notice An unwrap was requested with the owner recorded as the public-token payee.
    event Unshielded(address indexed owner, uint256 indexed nonce, bytes32 requestId);
    /// @notice The caller permanently consumed one of their own nonces.
    event Cancelled(address indexed owner, uint256 indexed nonce);

    error DeadlineExpired(uint256 deadline, uint256 timestamp);
    error DeadlineTooFar(uint256 deadline, uint256 maxDeadline);
    error InvalidToken(address token);
    error InvalidUnderlying(address underlying);
    error InvalidVault(address vault);
    error VaultTokenMismatch(address vaultToken, address token);
    error FeeCapExceeded(uint16 feeBps, uint16 maxFeeBps);
    error InvalidOwner(address owner);
    error InvalidAmount(uint256 amount);
    error InvalidBatchSize(uint256 recipients, uint256 amounts);
    error InvalidRecipient(address recipient);
    error InvalidRate(uint256 rate);
    error AmountTooSmall(uint256 amount, uint256 rate);
    error UnderlyingBalanceMismatch(uint256 expected, uint256 actual);
    error NonceUsed(address owner, uint256 nonce);
    error InvalidSignature(address owner);

    /// @param token The deployed confidential wrapper; its underlying is fixed here.
    /// @param vault The deployed fee vault for token; its rate read must succeed on every send.
    constructor(address token, address vault) EIP712("VeilRelay", "2") {
        if (token == address(0) || token.code.length == 0) revert InvalidToken(token);
        if (vault == address(0) || vault.code.length == 0) revert InvalidVault(vault);
        address vaultToken = IVeilFeeVault(vault).TOKEN();
        if (vaultToken != token) revert VaultTokenMismatch(vaultToken, token);
        address underlyingToken = IVeilRelayToken(token).underlying();
        if (underlyingToken == address(0) || underlyingToken.code.length == 0) revert InvalidUnderlying(underlyingToken);
        TOKEN = token;
        UNDERLYING = underlyingToken;
        VAULT = vault;
    }

    /// @notice Execute an owner-signed batch of 1..10 confidential transfers in signed order.
    /// @dev Arrays use EIP-712 hashes of concatenated 32-byte element encodings, and
    /// inputProof uses keccak256(inputProof). Memory parameters preserve the requested ABI
    /// while reducing stack pressure. External input handles and proofs reach the token unchanged.
    /// @param owner The signer and source of all confidential transfers.
    /// @param recipients Signed recipients, excluding zero, the owner and this relay.
    /// @param amounts Signed encrypted gross handles, one per recipient.
    /// @param inputProof One signed encrypted-input proof covering all handles.
    /// @param maxFeeBps The highest fee rate the signer accepts.
    /// @param nonce An unused unordered nonce belonging to owner.
    /// @param deadline Inclusive deadline, at most MAX_TTL ahead at execution.
    /// @param sig An EOA or ERC-1271 signature over the complete Send typed message.
    function send(
        address owner,
        address[] memory recipients,
        bytes32[] memory amounts,
        bytes memory inputProof,
        uint16 maxFeeBps,
        uint256 nonce,
        uint256 deadline,
        bytes memory sig
    ) public nonReentrant {
        _validateBatch(owner, recipients, amounts);
        _checkDeadlineAndConsumeNonce(owner, nonce, deadline);
        bytes32 structHash = keccak256(
            abi.encode(
                SEND_TYPEHASH,
                owner,
                keccak256(abi.encodePacked(recipients)),
                keccak256(abi.encodePacked(amounts)),
                keccak256(inputProof),
                maxFeeBps,
                nonce,
                deadline
            )
        );
        _verify(owner, structHash, sig);

        uint16 bps = _send(owner, recipients, amounts, inputProof, maxFeeBps);
        emit Sent(owner, nonce, recipients.length, bps);
    }

    /// @notice Send 1..10 confidential gross amounts from msg.sender without signing or using a nonce.
    /// @param recipients Recipients, excluding zero, msg.sender and this relay.
    /// @param amounts Encrypted gross handles, one per recipient.
    /// @param inputProof The encrypted-input proof covering all handles, encrypted for (TOKEN, this relay).
    /// @param maxFeeBps The highest current platform rate the caller accepts.
    function sendDirect(
        address[] memory recipients,
        bytes32[] memory amounts,
        bytes memory inputProof,
        uint16 maxFeeBps
    ) external nonReentrant {
        _validateBatch(msg.sender, recipients, amounts);
        uint16 bps = _send(msg.sender, recipients, amounts, inputProof, maxFeeBps);
        emit Sent(msg.sender, 0, recipients.length, bps);
    }

    /// @notice Pull the signed public amount rounded down to rate(), then wrap it to owner.
    /// @dev The signature covers the original amount, not its rounded value. The exact
    /// rounded approval is cleared after wrapping. Balance checks preserve any prior
    /// unsolicited balance and prevent this operation from leaving new underlying behind.
    function shield(address owner, uint256 amount, uint256 nonce, uint256 deadline, bytes calldata sig)
        external
        nonReentrant
    {
        if (owner == address(0)) revert InvalidOwner(owner);
        if (amount == 0) revert InvalidAmount(amount);
        _checkDeadlineAndConsumeNonce(owner, nonce, deadline);
        _verify(owner, keccak256(abi.encode(SHIELD_TYPEHASH, owner, amount, nonce, deadline)), sig);

        uint256 tokenRate = IVeilRelayToken(TOKEN).rate();
        if (tokenRate == 0) revert InvalidRate(tokenRate);
        uint256 rounded = amount - amount % tokenRate;
        if (rounded == 0) revert AmountTooSmall(amount, tokenRate);

        IERC20 underlyingToken = IERC20(UNDERLYING);
        uint256 balanceBefore = underlyingToken.balanceOf(address(this));
        underlyingToken.safeTransferFrom(owner, address(this), rounded);
        uint256 afterPull = underlyingToken.balanceOf(address(this));
        if (afterPull != balanceBefore + rounded) revert UnderlyingBalanceMismatch(balanceBefore + rounded, afterPull);
        underlyingToken.forceApprove(TOKEN, rounded);
        IVeilRelayToken(TOKEN).wrap(owner, rounded);
        underlyingToken.forceApprove(TOKEN, 0);
        uint256 afterWrap = underlyingToken.balanceOf(address(this));
        if (afterWrap != balanceBefore) revert UnderlyingBalanceMismatch(balanceBefore, afterWrap);

        emit Shielded(owner, nonce, rounded);
    }

    /// @notice Request an owner-signed unwrap, always from owner to owner.
    /// @dev Anyone may later call the token's permissionless finalizeUnwrap directly;
    /// this relay neither finalizes nor redirects the resulting public-token payment.
    function unshield(
        address owner,
        bytes32 amount,
        bytes calldata inputProof,
        uint256 nonce,
        uint256 deadline,
        bytes calldata sig
    ) external nonReentrant {
        if (owner == address(0)) revert InvalidOwner(owner);
        _checkDeadlineAndConsumeNonce(owner, nonce, deadline);
        bytes32 structHash =
            keccak256(abi.encode(UNSHIELD_TYPEHASH, owner, amount, keccak256(inputProof), nonce, deadline));
        _verify(owner, structHash, sig);

        bytes32 requestId = IVeilRelayToken(TOKEN).unwrap(owner, owner, amount, inputProof);
        emit Unshielded(owner, nonce, requestId);
    }

    /// @notice Burn one of the caller's unused nonces, invalidating any request using it.
    function cancel(uint256 nonce) external nonReentrant {
        _consumeNonce(msg.sender, nonce);
        emit Cancelled(msg.sender, nonce);
    }

    /// @notice Return the EIP-712 domain separator for this contract on the current chain.
    function DOMAIN_SEPARATOR() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    function _validateBatch(address owner, address[] memory recipients, bytes32[] memory amounts) private view {
        uint256 count = recipients.length;
        if (owner == address(0)) revert InvalidOwner(owner);
        if (count == 0 || count > MAX_BATCH || amounts.length != count) revert InvalidBatchSize(count, amounts.length);
        for (uint256 i = 0; i < count; i++) {
            address recipient = recipients[i];
            if (recipient == address(0) || recipient == owner || recipient == address(this)) {
                revert InvalidRecipient(recipient);
            }
        }
    }

    /// @dev Snapshot the vault rate once; a failed read propagates instead of waiving the fee.
    /// The token must grant this relay access to the actual-moved handle it returns.
    /// Both send paths request a send count after transferring the summed fee, at most once per block.
    /// Fees are only released in totals covering at least the vault's MIN_SWEEP_SENDS counted sends.
    /// This stops one transaction or one block from standing in for many sends, but does not
    /// protect against someone who controls every other contributing send.
    function _send(
        address owner,
        address[] memory recipients,
        bytes32[] memory amounts,
        bytes memory inputProof,
        uint16 maxFeeBps
    ) private returns (uint16 bps) {
        bps = IVeilFeeVault(VAULT).feeBps();
        if (bps > maxFeeBps) revert FeeCapExceeded(bps, maxFeeBps);
        IVeilRelayToken token = IVeilRelayToken(TOKEN);
        if (bps == 0) {
            for (uint256 i = 0; i < recipients.length; i++) {
                token.confidentialTransferFrom(owner, recipients[i], amounts[i], inputProof);
            }
        } else {
            euint64 total = FHE.asEuint64(0);
            for (uint256 i = 0; i < recipients.length; i++) {
                euint64 pulled = euint64.wrap(token.confidentialTransferFrom(owner, address(this), amounts[i], inputProof));
                // Divide first: each fee is bounded by its actual pull without uint64 multiplication overflow.
                euint64 fee = FHE.mul(FHE.div(pulled, uint64(10_000) + uint64(bps)), uint64(bps));
                euint64 net = FHE.sub(pulled, fee);
                FHE.allowTransient(net, TOKEN);
                token.confidentialTransfer(recipients[i], net);
                total = FHE.add(total, fee);
            }
            FHE.allowTransient(total, TOKEN);
            token.confidentialTransfer(VAULT, total);
            IVeilFeeVault(VAULT).recordSend();
        }
    }

    /// @dev Consume before signature checking, including any ERC-1271 external staticcall.
    /// Every later revert rolls back consumption and all preceding effects atomically.
    function _checkDeadlineAndConsumeNonce(address owner, uint256 nonce, uint256 deadline) private {
        if (deadline < block.timestamp) revert DeadlineExpired(deadline, block.timestamp);
        if (deadline - block.timestamp > MAX_TTL) revert DeadlineTooFar(deadline, block.timestamp + MAX_TTL);
        _consumeNonce(owner, nonce);
    }

    function _consumeNonce(address owner, uint256 nonce) private {
        if (usedNonce[owner][nonce]) revert NonceUsed(owner, nonce);
        usedNonce[owner][nonce] = true;
    }

    function _verify(address owner, bytes32 structHash, bytes memory sig) private view {
        if (!SignatureChecker.isValidSignatureNow(owner, _hashTypedDataV4(structHash), sig)) {
            revert InvalidSignature(owner);
        }
    }
}
