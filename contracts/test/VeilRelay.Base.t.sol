// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {MockUnderlying} from "./mocks/MockUnderlying.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";

/// @dev Shared fixture + independent EIP-712 builders (typehashes and encodings are re-derived
/// here, NOT read from the relay). No test functions live here.
abstract contract VeilRelayBase is Test {
    struct SendReq {
        address owner;
        address[] recipients;
        bytes32[] amounts;
        bytes proof;
        uint256 nonce;
        uint256 deadline;
    }

    struct ShieldReq {
        address owner;
        uint256 amount;
        uint256 nonce;
        uint256 deadline;
    }

    struct UnshieldReq {
        address owner;
        bytes32 amount;
        bytes proof;
        uint256 nonce;
        uint256 deadline;
    }

    uint8 internal constant K_SEND = 0;
    uint8 internal constant K_SHIELD = 1;
    uint8 internal constant K_UNSHIELD = 2;

    bytes32 internal constant T_DOMAIN =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant T_SEND = keccak256(
        "Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint256 nonce,uint256 deadline)"
    );
    bytes32 internal constant T_SHIELD = keccak256("Shield(address owner,uint256 amount,uint256 nonce,uint256 deadline)");
    bytes32 internal constant T_UNSHIELD =
        keccak256("Unshield(address owner,bytes32 amount,bytes inputProof,uint256 nonce,uint256 deadline)");

    uint256 internal constant T0 = 1_700_000_000;

    VeilRelay internal relay;
    MockVeilWrapper internal token;
    MockUnderlying internal usdc;

    address internal owner;
    uint256 internal ownerPk;
    address internal other;
    uint256 internal otherPk;
    address internal stranger = makeAddr("stranger");
    address internal alice = makeAddr("alice");

    function setUp() public virtual {
        vm.warp(T0);
        (owner, ownerPk) = makeAddrAndKey("owner");
        (other, otherPk) = makeAddrAndKey("other");
        usdc = new MockUnderlying();
        token = new MockVeilWrapper(address(usdc), 1);
        relay = new VeilRelay(address(token));
        _fund(owner);
    }

    /// @dev Mint underlying, approve the current relay, and grant it operator rights on the current token.
    function _fund(address who) internal {
        usdc.mint(who, 1_000_000_000e6);
        vm.startPrank(who);
        usdc.approve(address(relay), type(uint256).max);
        token.setOperator(address(relay), true);
        vm.stopPrank();
    }

    // ---------------------------------------------------------------- digests

    function _domainSep(address verifying, uint256 chainId) internal pure returns (bytes32) {
        return keccak256(abi.encode(T_DOMAIN, keccak256("VeilRelay"), keccak256("1"), chainId, verifying));
    }

    function _digest(address verifying, uint256 chainId, bytes32 structHash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked(hex"1901", _domainSep(verifying, chainId), structHash));
    }

    function _sendHash(SendReq memory r) internal pure returns (bytes32) {
        bytes memory rec;
        bytes memory amt;
        for (uint256 i = 0; i < r.recipients.length; i++) {
            rec = bytes.concat(rec, bytes32(uint256(uint160(r.recipients[i]))));
        }
        for (uint256 i = 0; i < r.amounts.length; i++) {
            amt = bytes.concat(amt, r.amounts[i]);
        }
        return keccak256(
            abi.encode(T_SEND, r.owner, keccak256(rec), keccak256(amt), keccak256(r.proof), r.nonce, r.deadline)
        );
    }

    function _shieldHash(ShieldReq memory r) internal pure returns (bytes32) {
        return keccak256(abi.encode(T_SHIELD, r.owner, r.amount, r.nonce, r.deadline));
    }

    function _unshieldHash(UnshieldReq memory r) internal pure returns (bytes32) {
        return keccak256(abi.encode(T_UNSHIELD, r.owner, r.amount, keccak256(r.proof), r.nonce, r.deadline));
    }

    function _rsv(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _signSend(uint256 pk, SendReq memory r) internal view returns (bytes memory) {
        return _rsv(pk, _digest(address(relay), block.chainid, _sendHash(r)));
    }

    function _signShield(uint256 pk, ShieldReq memory r) internal view returns (bytes memory) {
        return _rsv(pk, _digest(address(relay), block.chainid, _shieldHash(r)));
    }

    function _signUnshield(uint256 pk, UnshieldReq memory r) internal view returns (bytes memory) {
        return _rsv(pk, _digest(address(relay), block.chainid, _unshieldHash(r)));
    }

    // --------------------------------------------------------------- builders

    function _sendReq(uint256 n, uint256 nonce) internal view returns (SendReq memory r) {
        r.owner = owner;
        r.recipients = new address[](n);
        r.amounts = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            r.recipients[i] = address(uint160(0xA000 + i));
            r.amounts[i] = keccak256(abi.encode("handle", i));
        }
        r.proof = hex"deadbeef0102";
        r.nonce = nonce;
        r.deadline = block.timestamp + 30 minutes;
    }

    function _shieldReq(uint256 amount, uint256 nonce) internal view returns (ShieldReq memory) {
        return ShieldReq(owner, amount, nonce, block.timestamp + 30 minutes);
    }

    function _unshieldReq(uint256 nonce) internal view returns (UnshieldReq memory) {
        return UnshieldReq(owner, keccak256("unshield-handle"), hex"c0ffee", nonce, block.timestamp + 30 minutes);
    }

    // ---------------------------------------------------------------- submits

    function _sendWith(SendReq memory r, bytes memory sig) internal {
        relay.send(r.owner, r.recipients, r.amounts, r.proof, r.nonce, r.deadline, sig);
    }

    function _shieldWith(ShieldReq memory r, bytes memory sig) internal {
        relay.shield(r.owner, r.amount, r.nonce, r.deadline, sig);
    }

    function _unshieldWith(UnshieldReq memory r, bytes memory sig) internal {
        relay.unshield(r.owner, r.amount, r.proof, r.nonce, r.deadline, sig);
    }

    /// @dev Sign (as `owner`) and submit a valid default action of the given kind.
    function _doAction(uint8 kind, uint256 nonce) internal {
        (bool ok,) = address(relay).call(_actionData(kind, nonce));
        require(ok, "action failed");
    }

    /// @dev Calldata for a validly signed default action of `kind`, signed by `owner`.
    function _actionData(uint8 kind, uint256 nonce) internal view returns (bytes memory) {
        if (kind == K_SEND) {
            SendReq memory s = _sendReq(1, nonce);
            return abi.encodeCall(
                relay.send, (s.owner, s.recipients, s.amounts, s.proof, s.nonce, s.deadline, _signSend(ownerPk, s))
            );
        }
        if (kind == K_SHIELD) {
            ShieldReq memory h = _shieldReq(1000e6, nonce);
            return abi.encodeCall(relay.shield, (h.owner, h.amount, h.nonce, h.deadline, _signShield(ownerPk, h)));
        }
        UnshieldReq memory u = _unshieldReq(nonce);
        return abi.encodeCall(
            relay.unshield, (u.owner, u.amount, u.proof, u.nonce, u.deadline, _signUnshield(ownerPk, u))
        );
    }
}
