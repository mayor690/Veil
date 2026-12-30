// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayBase} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";
import {ReenteringWrapper, ReenteringUnderlying} from "./mocks/MaliciousMocks.sol";

/// @dev Cross-deployment / cross-chain replay and reentrancy attempts.
contract VeilRelaySecurityTest is VeilRelayBase {
    // ------------------------------------------------------------------ replay

    function test_Replay_OnSecondRelayDeploymentFails() public {
        SendReq memory s = _sendReq(1, 1);
        ShieldReq memory h = _shieldReq(10e6, 2);
        UnshieldReq memory u = _unshieldReq(3);
        bytes memory ss = _signSend(ownerPk, s);
        bytes memory hs = _signShield(ownerPk, h);
        bytes memory us = _signUnshield(ownerPk, u);

        VeilRelay relay2 = new VeilRelay(address(token));
        vm.startPrank(owner);
        usdc.approve(address(relay2), type(uint256).max);
        token.setOperator(address(relay2), true);
        vm.stopPrank();
        assertTrue(relay2.DOMAIN_SEPARATOR() != relay.DOMAIN_SEPARATOR());

        bytes memory err = abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner);
        vm.expectRevert(err);
        relay2.send(s.owner, s.recipients, s.amounts, s.proof, s.nonce, s.deadline, ss);
        vm.expectRevert(err);
        relay2.shield(h.owner, h.amount, h.nonce, h.deadline, hs);
        vm.expectRevert(err);
        relay2.unshield(u.owner, u.amount, u.proof, u.nonce, u.deadline, us);

        // and a signature for relay2 works on relay2 only
        bytes memory sig2 = _rsv(ownerPk, _digest(address(relay2), block.chainid, _sendHash(s)));
        relay2.send(s.owner, s.recipients, s.amounts, s.proof, s.nonce, s.deadline, sig2);
        vm.expectRevert(err);
        relay.send(s.owner, s.recipients, s.amounts, s.proof, s.nonce, s.deadline, sig2);
    }

    function test_Replay_OnAnotherChainIdFails() public {
        SendReq memory s = _sendReq(1, 1);
        bytes memory sig = _signSend(ownerPk, s); // signed for the current chain id
        vm.chainId(block.chainid + 1);
        assertEq(relay.DOMAIN_SEPARATOR(), _domainSep(address(relay), block.chainid));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner));
        _sendWith(s, sig);

        // a signature produced for the new chain id is accepted
        bytes memory sig2 = _signSend(ownerPk, s);
        _sendWith(s, sig2);
        assertEq(token.transferCount(), 1);
    }

    function test_Replay_SignatureForForeignChainIdRejected() public {
        SendReq memory s = _sendReq(1, 1);
        bytes memory foreign = _rsv(ownerPk, _digest(address(relay), 56, _sendHash(s)));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner));
        _sendWith(s, foreign);
    }

    // ------------------------------------------------------------- reentrancy

    function _reenterFixture(uint256 rate) internal returns (ReenteringWrapper rw) {
        rw = new ReenteringWrapper(address(usdc), rate);
        token = rw;
        relay = new VeilRelay(address(rw));
        _fund(owner);
    }

    function _guardErr() internal pure returns (bytes4) {
        return ReentrancyGuard.ReentrancyGuardReentrantCall.selector;
    }

    function test_Reentrancy_WrapperReentersSendDuringTransfer() public {
        ReenteringWrapper rw = _reenterFixture(1);
        SendReq memory inner = _sendReq(1, 2); // a second validly signed request
        rw.arm(
            address(relay),
            abi.encodeCall(
                relay.send,
                (inner.owner, inner.recipients, inner.amounts, inner.proof, inner.nonce, inner.deadline,
                    _signSend(ownerPk, inner))
            ),
            rw.ON_TRANSFER()
        );
        SendReq memory outer = _sendReq(1, 1);
        _sendWith(outer, _signSend(ownerPk, outer));

        assertEq(rw.attackCount(), 1);
        assertFalse(rw.lastAttackOk());
        assertEq(bytes4(rw.lastAttackRet()), _guardErr());
        assertEq(token.transferCount(), 1, "only the outer transfer happened");
        assertFalse(relay.usedNonce(owner, 2), "inner nonce untouched");
    }

    function test_Reentrancy_WrapperReplaysSameSendDuringTransfer() public {
        ReenteringWrapper rw = _reenterFixture(1);
        SendReq memory r = _sendReq(2, 1);
        bytes memory sig = _signSend(ownerPk, r);
        rw.arm(
            address(relay),
            abi.encodeCall(relay.send, (r.owner, r.recipients, r.amounts, r.proof, r.nonce, r.deadline, sig)),
            rw.ON_TRANSFER()
        );
        _sendWith(r, sig);
        assertFalse(rw.lastAttackOk());
        assertEq(token.transferCount(), 2, "exactly one batch of two, no double spend");
    }

    function test_Reentrancy_WrapperReentersShieldDuringWrap() public {
        ReenteringWrapper rw = _reenterFixture(1);
        ShieldReq memory inner = _shieldReq(500e6, 2);
        rw.arm(
            address(relay),
            abi.encodeCall(relay.shield, (inner.owner, inner.amount, inner.nonce, inner.deadline,
                _signShield(ownerPk, inner))),
            rw.ON_WRAP()
        );
        ShieldReq memory outer = _shieldReq(100e6, 1);
        uint256 before = usdc.balanceOf(owner);
        _shieldWith(outer, _signShield(ownerPk, outer));

        assertFalse(rw.lastAttackOk());
        assertEq(bytes4(rw.lastAttackRet()), _guardErr());
        assertEq(before - usdc.balanceOf(owner), 100e6, "owner charged once");
        assertEq(token.wrapped(owner), 100e6);
        assertEq(usdc.balanceOf(address(relay)), 0);
        assertFalse(relay.usedNonce(owner, 2));
    }

    function test_Reentrancy_WrapperReentersUnshieldDuringUnwrap() public {
        ReenteringWrapper rw = _reenterFixture(1);
        UnshieldReq memory inner = _unshieldReq(2);
        rw.arm(
            address(relay),
            abi.encodeCall(relay.unshield, (inner.owner, inner.amount, inner.proof, inner.nonce, inner.deadline,
                _signUnshield(ownerPk, inner))),
            rw.ON_UNWRAP()
        );
        UnshieldReq memory outer = _unshieldReq(1);
        _unshieldWith(outer, _signUnshield(ownerPk, outer));

        assertFalse(rw.lastAttackOk());
        assertEq(bytes4(rw.lastAttackRet()), _guardErr());
        assertEq(token.unwrapCount(), 1);
        assertFalse(relay.usedNonce(owner, 2));
    }

    function test_Reentrancy_CrossFunctionShieldDuringSend() public {
        ReenteringWrapper rw = _reenterFixture(1);
        ShieldReq memory inner = _shieldReq(500e6, 2);
        rw.arm(
            address(relay),
            abi.encodeCall(relay.shield, (inner.owner, inner.amount, inner.nonce, inner.deadline,
                _signShield(ownerPk, inner))),
            rw.ON_TRANSFER()
        );
        SendReq memory outer = _sendReq(1, 1);
        _sendWith(outer, _signSend(ownerPk, outer));
        assertFalse(rw.lastAttackOk());
        assertEq(token.wrapCount(), 0);
        assertEq(token.transferCount(), 1);
    }

    function test_Reentrancy_WrapperCannotCancelDuringCall() public {
        ReenteringWrapper rw = _reenterFixture(1);
        rw.arm(address(relay), abi.encodeCall(relay.cancel, (7)), rw.ON_TRANSFER());
        SendReq memory outer = _sendReq(1, 1);
        _sendWith(outer, _signSend(ownerPk, outer));
        assertFalse(rw.lastAttackOk());
        assertEq(bytes4(rw.lastAttackRet()), _guardErr());
        assertFalse(relay.usedNonce(address(rw), 7));
    }

    function test_Reentrancy_UnderlyingReentersShieldDuringTransferFrom() public {
        ReenteringUnderlying ru = new ReenteringUnderlying();
        usdc = ru;
        token = new MockVeilWrapper(address(ru), 1);
        relay = new VeilRelay(address(token));
        _fund(owner);

        ShieldReq memory inner = _shieldReq(500e6, 2);
        ru.arm(
            address(relay),
            abi.encodeCall(relay.shield, (inner.owner, inner.amount, inner.nonce, inner.deadline,
                _signShield(ownerPk, inner)))
        );
        ShieldReq memory outer = _shieldReq(100e6, 1);
        uint256 before = ru.balanceOf(owner);
        _shieldWith(outer, _signShield(ownerPk, outer));

        assertEq(ru.attackCount(), 1);
        assertFalse(ru.lastAttackOk());
        assertEq(bytes4(ru.lastAttackRet()), _guardErr());
        assertEq(before - ru.balanceOf(owner), 100e6, "no double pull");
        assertEq(token.wrapped(owner), 100e6, "no double credit");
        assertEq(ru.balanceOf(address(relay)), 0);
        assertFalse(relay.usedNonce(owner, 2));
    }

    // -------------------------------------------------------------------- fuzz

    function testFuzz_NonceUsableExactlyOnce(uint256 nonce) public {
        SendReq memory r = _sendReq(1, nonce);
        bytes memory sig = _signSend(ownerPk, r);
        assertFalse(relay.usedNonce(owner, nonce));
        _sendWith(r, sig);
        assertTrue(relay.usedNonce(owner, nonce));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, nonce));
        _sendWith(r, sig);
    }

    function testFuzz_NoncesAreIndependentAcrossOwnersAndValues(uint256 a, uint256 b) public {
        vm.assume(a != b);
        vm.prank(owner);
        relay.cancel(a);
        assertTrue(relay.usedNonce(owner, a));
        assertFalse(relay.usedNonce(owner, b));
        assertFalse(relay.usedNonce(other, a));
    }

    function testFuzz_DeadlineWithinWindowAccepted(uint256 delta) public {
        delta = bound(delta, 0, 1 hours);
        ShieldReq memory r = _shieldReq(10, 1);
        r.deadline = block.timestamp + delta;
        _shieldWith(r, _signShield(ownerPk, r));
        assertTrue(relay.usedNonce(owner, 1));
    }

    function testFuzz_DeadlineBeyondWindowRejected(uint256 delta) public {
        delta = bound(delta, 1 hours + 1, type(uint128).max);
        ShieldReq memory r = _shieldReq(10, 1);
        r.deadline = block.timestamp + delta;
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(VeilRelay.DeadlineTooFar.selector, r.deadline, block.timestamp + 1 hours)
        );
        _shieldWith(r, sig);
    }

    function testFuzz_DeadlineInPastRejected(uint256 ago) public {
        ago = bound(ago, 1, block.timestamp);
        ShieldReq memory r = _shieldReq(10, 1);
        r.deadline = block.timestamp - ago;
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.DeadlineExpired.selector, r.deadline, block.timestamp));
        _shieldWith(r, sig);
    }

    function testFuzz_ShieldRounding(uint256 rate, uint256 amount) public {
        rate = bound(rate, 1, 1e12);
        amount = bound(amount, 1, 1e30);
        token.setRate(rate);
        usdc.mint(owner, amount);
        ShieldReq memory r = _shieldReq(amount, 1);
        bytes memory sig = _signShield(ownerPk, r);
        uint256 rounded = amount - (amount % rate);
        if (rounded == 0) {
            vm.expectRevert(abi.encodeWithSelector(VeilRelay.AmountTooSmall.selector, amount, rate));
            _shieldWith(r, sig);
            return;
        }
        uint256 before = usdc.balanceOf(owner);
        _shieldWith(r, sig);
        assertEq(before - usdc.balanceOf(owner), rounded);
        assertEq(token.wrapped(owner), rounded / rate);
        assertEq(usdc.balanceOf(address(relay)), 0);
        assertEq(usdc.allowance(address(relay), address(token)), 0);
    }

    function testFuzz_SendOrderPreserved(uint8 n, uint256 seed) public {
        n = uint8(bound(n, 1, 10));
        SendReq memory r = _sendReq(n, seed);
        for (uint256 i = 0; i < n; i++) {
            r.recipients[i] = address(uint160(uint256(keccak256(abi.encode(seed, i))) | 0x10000));
            r.amounts[i] = keccak256(abi.encode("amt", seed, i));
        }
        _sendWith(r, _signSend(ownerPk, r));
        assertEq(token.transferCount(), n);
        for (uint256 i = 0; i < n; i++) {
            assertEq(token.transferAt(i).to, r.recipients[i]);
            assertEq(token.transferAt(i).handle, r.amounts[i]);
        }
    }

    function testFuzz_ArbitrarySignerNeverSucceeds(uint256 pk) public {
        pk = bound(pk, 1, 115792089237316195423570985008687907852837564279074904382605163141518161494336);
        vm.assume(vm.addr(pk) != owner);
        SendReq memory r = _sendReq(1, 1);
        bytes memory sig = _signSend(pk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner));
        _sendWith(r, sig);
    }

    function testFuzz_AnySubmitterSameResult(address submitter) public {
        vm.assume(submitter != address(0) && submitter != address(vm));
        SendReq memory r = _sendReq(2, 1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.prank(submitter);
        relay.send(r.owner, r.recipients, r.amounts, r.proof, r.nonce, r.deadline, sig);
        assertEq(token.transferCount(), 2);
        assertEq(token.transferAt(0).from, owner);
        assertEq(token.transferAt(0).caller, address(relay));
    }
}
