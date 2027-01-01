// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @notice The deployed ERC-7984 wrapper interface used by VeilRelay.
/// @dev Handles and proofs are forwarded unchanged; no FHE library is required here.
interface IVeilRelayTokenV1 {
    function confidentialTransferFrom(address from, address to, bytes32 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32);

    function unwrap(address from, address to, bytes32 encryptedAmount, bytes calldata inputProof)
        external
        returns (bytes32);

    function wrap(address to, uint256 amount) external returns (bytes32);
    function underlying() external view returns (address);
    function rate() external view returns (uint256);
}

/// @title VeilRelay
/// @notice Ownerless relay for signed confidential sends, shields and self-only unshields.
/// @dev EIP-712 domain: name "VeilRelay", version "1", current chain and this address.
/// Owners encrypt inputs for (TOKEN, address(this)) and separately grant token operator
/// permission or underlying allowance. Anyone may submit an unchanged signed request.
/// There is no rescue function: unsolicited token transfers cannot be prevented or recovered.
contract VeilRelayV1 is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice The fixed confidential wrapper.
    address public immutable TOKEN;
    /// @notice The fixed public token read from the wrapper during construction.
    address public immutable UNDERLYING;

    uint256 public constant MAX_BATCH = 10;
    uint256 public constant MAX_TTL = 1 hours;

    bytes32 public constant SEND_TYPEHASH = keccak256(
        "Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant SHIELD_TYPEHASH =
        keccak256("Shield(address owner,uint256 amount,uint256 nonce,uint256 deadline)");
    bytes32 public constant UNSHIELD_TYPEHASH =
        keccak256("Unshield(address owner,bytes32 amount,bytes inputProof,uint256 nonce,uint256 deadline)");

    /// @notice Unordered nonces shared by all three signed actions and cancellation.
    mapping(address owner => mapping(uint256 nonce => bool)) public usedNonce;

    /// @notice A signed batch was executed; the confidential token may have moved zero.
    event Sent(address indexed owner, uint256 indexed nonce, uint256 count);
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
    constructor(address token) EIP712("VeilRelay", "1") {
        if (token == address(0) || token.code.length == 0) revert InvalidToken(token);
        address underlyingToken = IVeilRelayTokenV1(token).underlying();
        if (underlyingToken == address(0) || underlyingToken.code.length == 0) revert InvalidUnderlying(underlyingToken);
        TOKEN = token;
        UNDERLYING = underlyingToken;
    }

    /// @notice Execute an owner-signed batch of 1..10 confidential transfers in signed order.
    /// @dev Arrays use EIP-712 hashes of concatenated 32-byte element encodings, and
    /// inputProof uses keccak256(inputProof). Memory parameters preserve the requested ABI
    /// while reducing stack pressure. No encrypted handle or proof is transformed.
    /// @param owner The signer and source of all confidential transfers.
    /// @param recipients Signed recipients, excluding zero, the owner and this relay.
    /// @param amounts Signed encrypted handles, one per recipient.
    /// @param inputProof One signed encrypted-input proof covering all handles.
    /// @param nonce An unused unordered nonce belonging to owner.
    /// @param deadline Inclusive deadline, at most MAX_TTL ahead at execution.
    /// @param sig An EOA or ERC-1271 signature over the complete Send typed message.
    function send(
        address owner,
        address[] memory recipients,
        bytes32[] memory amounts,
        bytes memory inputProof,
        uint256 nonce,
        uint256 deadline,
        bytes memory sig
    ) public nonReentrant {
        uint256 count = recipients.length;
        if (owner == address(0)) revert InvalidOwner(owner);
        if (count == 0 || count > MAX_BATCH || amounts.length != count) revert InvalidBatchSize(count, amounts.length);
        for (uint256 i = 0; i < count; i++) {
            address recipient = recipients[i];
            if (recipient == address(0) || recipient == owner || recipient == address(this)) {
                revert InvalidRecipient(recipient);
            }
        }

        _checkDeadlineAndConsumeNonce(owner, nonce, deadline);
        bytes32 structHash = keccak256(
            abi.encode(
                SEND_TYPEHASH,
                owner,
                keccak256(abi.encodePacked(recipients)),
                keccak256(abi.encodePacked(amounts)),
                keccak256(inputProof),
                nonce,
                deadline
            )
        );
        _verify(owner, structHash, sig);

        for (uint256 i = 0; i < count; i++) {
            IVeilRelayTokenV1(TOKEN).confidentialTransferFrom(owner, recipients[i], amounts[i], inputProof);
        }
        emit Sent(owner, nonce, count);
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

        uint256 tokenRate = IVeilRelayTokenV1(TOKEN).rate();
        if (tokenRate == 0) revert InvalidRate(tokenRate);
        uint256 rounded = amount - amount % tokenRate;
        if (rounded == 0) revert AmountTooSmall(amount, tokenRate);

        IERC20 underlyingToken = IERC20(UNDERLYING);
        uint256 balanceBefore = underlyingToken.balanceOf(address(this));
        underlyingToken.safeTransferFrom(owner, address(this), rounded);
        uint256 afterPull = underlyingToken.balanceOf(address(this));
        if (afterPull != balanceBefore + rounded) revert UnderlyingBalanceMismatch(balanceBefore + rounded, afterPull);
        underlyingToken.forceApprove(TOKEN, rounded);
        IVeilRelayTokenV1(TOKEN).wrap(owner, rounded);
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

        bytes32 requestId = IVeilRelayTokenV1(TOKEN).unwrap(owner, owner, amount, inputProof);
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
