// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayBase} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";
import {FeeUnderlying} from "./mocks/MockUnderlying.sol";
import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

/// @dev Every revert path of send / shield / unshield / cancel.
contract VeilRelayRevertTest is VeilRelayBase {
    function _sigErr() internal view returns (bytes memory) {
        return abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner);
    }

    // ---------------------------------------------------------------- deadline

    function test_Send_RevertsIfDeadlineExpired() public {
        SendReq memory r = _sendReq(1, 1);
        r.deadline = block.timestamp - 1;
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.DeadlineExpired.selector, r.deadline, block.timestamp));
        _sendWith(r, sig);
    }

    function test_Send_RevertsIfDeadlineExpiredAfterWarp() public {
        SendReq memory r = _sendReq(1, 1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.warp(r.deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.DeadlineExpired.selector, r.deadline, block.timestamp));
        _sendWith(r, sig);
    }

    function test_Send_RevertsIfDeadlineMoreThanOneHourAhead() public {
        SendReq memory r = _sendReq(1, 1);
        r.deadline = block.timestamp + 1 hours + 1;
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(VeilRelay.DeadlineTooFar.selector, r.deadline, block.timestamp + 1 hours)
        );
        _sendWith(r, sig);
    }

    function test_Shield_RevertsIfDeadlineExpired() public {
        ShieldReq memory r = _shieldReq(10, 1);
        r.deadline = block.timestamp - 1;
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.DeadlineExpired.selector, r.deadline, block.timestamp));
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfDeadlineTooFar() public {
        ShieldReq memory r = _shieldReq(10, 1);
        r.deadline = block.timestamp + 1 hours + 1;
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(VeilRelay.DeadlineTooFar.selector, r.deadline, block.timestamp + 1 hours)
        );
        _shieldWith(r, sig);
    }

    function test_Unshield_RevertsIfDeadlineExpired() public {
        UnshieldReq memory r = _unshieldReq(1);
        r.deadline = block.timestamp - 1;
        bytes memory sig = _signUnshield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.DeadlineExpired.selector, r.deadline, block.timestamp));
        _unshieldWith(r, sig);
    }

    function test_Unshield_RevertsIfDeadlineTooFar() public {
        UnshieldReq memory r = _unshieldReq(1);
        r.deadline = block.timestamp + 1 hours + 1;
        bytes memory sig = _signUnshield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(VeilRelay.DeadlineTooFar.selector, r.deadline, block.timestamp + 1 hours)
        );
        _unshieldWith(r, sig);
    }

    // ------------------------------------------------------------------ nonces

    function test_Send_RevertsOnReusedNonce() public {
        SendReq memory r = _sendReq(1, 5);
        bytes memory sig = _signSend(ownerPk, r);
        _sendWith(r, sig);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 5));
        _sendWith(r, sig);
        assertEq(token.transferCount(), 1);
    }

    function test_Shield_RevertsOnReusedNonce() public {
        ShieldReq memory r = _shieldReq(10e6, 5);
        bytes memory sig = _signShield(ownerPk, r);
        _shieldWith(r, sig);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 5));
        _shieldWith(r, sig);
        assertEq(token.wrapped(owner), 10e6);
    }

    function test_Unshield_RevertsOnReusedNonce() public {
        UnshieldReq memory r = _unshieldReq(5);
        bytes memory sig = _signUnshield(ownerPk, r);
        _unshieldWith(r, sig);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 5));
        _unshieldWith(r, sig);
        assertEq(token.unwrapCount(), 1);
    }

    /// @dev Nonce space is shared: any first action blocks any second action with the same nonce.
    function test_NonceReuseAcrossAllActionPairs() public {
        uint256 nonce = 100;
        for (uint8 a = 0; a < 3; a++) {
            for (uint8 b = 0; b < 3; b++) {
                _doAction(a, nonce);
                bytes memory data = _actionData(b, nonce); // signed + valid, only the nonce is spent
                vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, nonce));
                (bool ok,) = address(relay).call(data);
                ok;
                nonce++;
            }
        }
    }

    function test_RevertedCallDoesNotConsumeNonce() public {
        SendReq memory r = _sendReq(1, 9);
        bytes memory sig = _signSend(ownerPk, r);
        vm.prank(owner);
        token.setOperator(address(relay), false);
        vm.expectRevert(abi.encodeWithSelector(MockVeilWrapper.NotOperator.selector, owner, address(relay)));
        _sendWith(r, sig);
        assertFalse(relay.usedNonce(owner, 9), "nonce rolled back");

        vm.prank(owner);
        token.setOperator(address(relay), true);
        _sendWith(r, sig); // retry works
        assertTrue(relay.usedNonce(owner, 9));
    }

    // -------------------------------------------------------------- signatures

    function test_Send_RevertsOnBadSignature() public {
        SendReq memory r = _sendReq(1, 1);
        vm.expectRevert(_sigErr());
        _sendWith(r, hex"1234");
    }

    function test_Send_RevertsOnEmptySignature() public {
        SendReq memory r = _sendReq(1, 1);
        vm.expectRevert(_sigErr());
        _sendWith(r, "");
    }

    function test_Shield_RevertsOnBadSignature() public {
        ShieldReq memory r = _shieldReq(10, 1);
        vm.expectRevert(_sigErr());
        _shieldWith(r, new bytes(65));
    }

    function test_Unshield_RevertsOnBadSignature() public {
        UnshieldReq memory r = _unshieldReq(1);
        vm.expectRevert(_sigErr());
        _unshieldWith(r, abi.encodePacked(bytes32(uint256(1)), bytes32(uint256(2)), uint8(27)));
    }

    function test_RevertsOnSignatureFromDifferentSigner() public {
        SendReq memory s = _sendReq(1, 1);
        bytes memory ss = _signSend(otherPk, s); // `other` signs a request naming `owner`
        vm.expectRevert(_sigErr());
        _sendWith(s, ss);

        ShieldReq memory h = _shieldReq(10, 2);
        bytes memory hs = _signShield(otherPk, h);
        vm.expectRevert(_sigErr());
        _shieldWith(h, hs);

        UnshieldReq memory u = _unshieldReq(3);
        bytes memory us = _signUnshield(otherPk, u);
        vm.expectRevert(_sigErr());
        _unshieldWith(u, us);
    }

    /// @dev A valid signature by `other` for other's own request cannot be re-pointed at `owner`.
    function test_RevertsWhenOwnerFieldSwappedToAnotherOwner() public {
        SendReq memory s = _sendReq(1, 1);
        s.owner = other;
        bytes memory sig = _signSend(otherPk, s); // valid for `other`
        s.owner = owner; // submitter swaps the owner
        vm.expectRevert(_sigErr());
        _sendWith(s, sig);
        assertEq(token.transferCount(), 0);
    }

    function test_Send_RevertsOnTamperedRecipientsAmountsProofDeadline() public {
        SendReq memory r = _sendReq(3, 1);
        bytes memory sig = _signSend(ownerPk, r);

        SendReq memory t = _sendReq(3, 1);
        t.recipients[1] = stranger; // changed recipient
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        t = _sendReq(3, 1);
        (t.recipients[0], t.recipients[2]) = (t.recipients[2], t.recipients[0]); // reordered
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        t = _sendReq(3, 1);
        t.amounts[2] = keccak256("other-handle"); // changed handle
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        t = _sendReq(3, 1);
        (t.amounts[0], t.amounts[1]) = (t.amounts[1], t.amounts[0]); // reordered handles
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        t = _sendReq(3, 1);
        t.proof = hex"deadbeef0103"; // changed proof
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        t = _sendReq(3, 1);
        t.deadline += 1; // changed deadline
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);

        assertEq(token.transferCount(), 0);
        assertFalse(relay.usedNonce(owner, 1));
    }

    function test_Send_RevertsOnDroppedRecipient() public {
        SendReq memory r = _sendReq(3, 1);
        bytes memory sig = _signSend(ownerPk, r);
        SendReq memory t = _sendReq(2, 1); // a signed 3-batch cut to 2
        vm.expectRevert(_sigErr());
        _sendWith(t, sig);
    }

    function test_Shield_RevertsOnTamperedAmountOrDeadline() public {
        ShieldReq memory r = _shieldReq(100, 1);
        bytes memory sig = _signShield(ownerPk, r);

        ShieldReq memory t = _shieldReq(101, 1);
        vm.expectRevert(_sigErr());
        _shieldWith(t, sig);

        t = _shieldReq(100, 1);
        t.deadline += 1;
        vm.expectRevert(_sigErr());
        _shieldWith(t, sig);
    }

    function test_Unshield_RevertsOnTamperedAmountProofDeadline() public {
        UnshieldReq memory r = _unshieldReq(1);
        bytes memory sig = _signUnshield(ownerPk, r);

        UnshieldReq memory t = _unshieldReq(1);
        t.amount = keccak256("different");
        vm.expectRevert(_sigErr());
        _unshieldWith(t, sig);

        t = _unshieldReq(1);
        t.proof = hex"c0ffef";
        vm.expectRevert(_sigErr());
        _unshieldWith(t, sig);

        t = _unshieldReq(1);
        t.deadline += 1;
        vm.expectRevert(_sigErr());
        _unshieldWith(t, sig);
    }

    function test_RevertsOnSignatureForWrongActionType() public {
        // A Shield signature cannot authorise an Unshield even with matching-looking fields.
        ShieldReq memory h = _shieldReq(100, 1);
        bytes memory sig = _signShield(ownerPk, h);
        UnshieldReq memory u = _unshieldReq(1);
        u.deadline = h.deadline;
        vm.expectRevert(_sigErr());
        _unshieldWith(u, sig);
    }

    // ------------------------------------------------------------- send inputs

    function test_Send_RevertsOnZeroRecipient() public {
        SendReq memory r = _sendReq(2, 1);
        r.recipients[1] = address(0);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, address(0)));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnSelfRecipient() public {
        SendReq memory r = _sendReq(2, 1);
        r.recipients[0] = owner;
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, owner));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnRelayRecipient() public {
        SendReq memory r = _sendReq(2, 1);
        r.recipients[1] = address(relay);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, address(relay)));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnEmptyBatch() public {
        SendReq memory r = _sendReq(0, 1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 0, 0));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnBatchOfEleven() public {
        SendReq memory r = _sendReq(11, 1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 11, 11));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnMismatchedLengths() public {
        SendReq memory r = _sendReq(2, 1);
        r.amounts = new bytes32[](1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 2, 1));
        _sendWith(r, sig);

        r = _sendReq(1, 2);
        r.amounts = new bytes32[](3);
        sig = _signSend(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 1, 3));
        _sendWith(r, sig);
    }

    function test_Send_RevertsOnZeroOwner() public {
        SendReq memory r = _sendReq(1, 1);
        r.owner = address(0);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidOwner.selector, address(0)));
        _sendWith(r, hex"00");
    }

    function test_Send_RevertsIfRelayNotOperator() public {
        SendReq memory r = _sendReq(1, 1);
        bytes memory sig = _signSend(ownerPk, r);
        vm.prank(owner);
        token.setOperator(address(relay), false);
        vm.expectRevert(abi.encodeWithSelector(MockVeilWrapper.NotOperator.selector, owner, address(relay)));
        _sendWith(r, sig);
    }

    // ----------------------------------------------------------- shield inputs

    function test_Shield_RevertsOnZeroOwner() public {
        ShieldReq memory r = _shieldReq(10, 1);
        r.owner = address(0);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidOwner.selector, address(0)));
        _shieldWith(r, hex"00");
    }

    function test_Shield_RevertsOnZeroAmount() public {
        ShieldReq memory r = _shieldReq(0, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidAmount.selector, 0));
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfAmountBelowRate() public {
        token.setRate(1000);
        ShieldReq memory r = _shieldReq(999, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.AmountTooSmall.selector, 999, 1000));
        _shieldWith(r, sig);
        assertFalse(relay.usedNonce(owner, 1));
    }

    function test_Shield_RevertsIfRateIsZero() public {
        token.setRate(0);
        ShieldReq memory r = _shieldReq(999, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRate.selector, 0));
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfOwnerHasNotApprovedUnderlying() public {
        vm.prank(owner);
        usdc.approve(address(relay), 0);
        ShieldReq memory r = _shieldReq(100, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(relay), 0, 100)
        );
        _shieldWith(r, sig);
        assertFalse(relay.usedNonce(owner, 1));
    }

    function test_Shield_RevertsIfAllowanceCoversOnlyPartOfRoundedAmount() public {
        token.setRate(1000);
        vm.prank(owner);
        usdc.approve(address(relay), 11_999); // short of the rounded 12_000
        ShieldReq memory r = _shieldReq(12_345, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, address(relay), 11_999, 12_000)
        );
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfOwnerBalanceTooLow() public {
        ShieldReq memory r = _shieldReq(1_000_000_000e6 + 1, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(
            abi.encodeWithSelector(
                IERC20Errors.ERC20InsufficientBalance.selector, owner, 1_000_000_000e6, 1_000_000_000e6 + 1
            )
        );
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfUnderlyingChargesFee() public {
        FeeUnderlying fee = new FeeUnderlying();
        token = new MockVeilWrapper(address(fee), 1);
        relay = new VeilRelay(address(token));
        usdc = fee;
        _fund(owner);
        ShieldReq memory r = _shieldReq(100, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.UnderlyingBalanceMismatch.selector, 100, 99));
        _shieldWith(r, sig);
    }

    function test_Shield_RevertsIfWrapLeavesUnderlyingInRelay() public {
        token.setWrapMode(1); // wrap() pulls nothing
        ShieldReq memory r = _shieldReq(100, 1);
        bytes memory sig = _signShield(ownerPk, r);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.UnderlyingBalanceMismatch.selector, 0, 100));
        _shieldWith(r, sig);
        assertEq(usdc.balanceOf(address(relay)), 0, "reverted atomically");
    }

    // --------------------------------------------------------- unshield inputs

    function test_Unshield_RevertsOnZeroOwner() public {
        UnshieldReq memory r = _unshieldReq(1);
        r.owner = address(0);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidOwner.selector, address(0)));
        _unshieldWith(r, hex"00");
    }

    function test_Unshield_RevertsIfRelayNotOperator() public {
        UnshieldReq memory r = _unshieldReq(1);
        bytes memory sig = _signUnshield(ownerPk, r);
        vm.prank(owner);
        token.setOperator(address(relay), false);
        vm.expectRevert(abi.encodeWithSelector(MockVeilWrapper.NotOperator.selector, owner, address(relay)));
        _unshieldWith(r, sig);
        assertEq(token.unwrapCount(), 0);
    }
}
