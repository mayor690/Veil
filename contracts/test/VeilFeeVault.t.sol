// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {VeilRelayBase} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";

/// @dev Vault construction, relay binding, send counting and fee proposal lifecycle.
contract VeilFeeVaultTest is VeilRelayBase {
    address internal feeTo = makeAddr("feeTo");
    address internal feeTo2 = makeAddr("feeTo2");

    function _unauth(address who) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, who);
    }

    function _propose(uint16 bps, address to) internal {
        vm.prank(admin);
        vault.proposeFee(bps, to);
    }

    function _apply() internal {
        vm.prank(admin);
        vault.applyFee();
    }

    /// @dev Propose, wait out the delay and apply.
    function _live(uint16 bps, address to) internal {
        _propose(bps, to);
        skip(FEE_DELAY);
        _apply();
    }

    // ------------------------------------------------------------ constructor

    function test_Constructor_InitialState() public view {
        assertEq(vault.TOKEN(), address(token));
        assertEq(vault.FEE_DELAY(), FEE_DELAY);
        assertEq(vault.MIN_SWEEP_SENDS(), MIN_SENDS);
        assertEq(vault.MAX_FEE_BPS(), 100);
        assertEq(vault.owner(), admin);
        assertEq(vault.feeBps(), 0);
        assertEq(vault.feeRecipient(), address(0));
        assertFalse(vault.proposed());
        assertEq(vault.sendsSinceSweep(), 0);
        assertEq(vault.lastCountedBlock(), 0);
        (uint16 bps, address to, uint256 at) = vault.pendingFee();
        assertEq(bps, 0);
        assertEq(to, address(0));
        assertEq(at, 0);
    }

    function test_Constructor_RevertsIfDelayAboveSevenDays() public {
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeDelay.selector, 7 days + 1));
        new VeilFeeVault(address(token), admin, 7 days + 1, 1);
    }

    function test_Constructor_AcceptsBoundaryDelays() public {
        assertEq(new VeilFeeVault(address(token), admin, 7 days, 1).FEE_DELAY(), 7 days);
        assertEq(new VeilFeeVault(address(token), admin, 0, 1).FEE_DELAY(), 0);
    }

    function test_Constructor_RevertsOnTokenWithoutCode() public {
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidToken.selector, stranger));
        new VeilFeeVault(stranger, admin, 1 days, 1);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidToken.selector, address(0)));
        new VeilFeeVault(address(0), admin, 1 days, 1);
    }

    function test_Constructor_RevertsOnZeroMinSweepSends() public {
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidMinSweepSends.selector, 0));
        new VeilFeeVault(address(token), admin, 1 days, 0);
    }

    function test_Constructor_RevertsOnZeroAdmin() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new VeilFeeVault(address(token), address(0), 1 days, 1);
    }

    // -------------------------------------------------------------- bindRelay

    function test_BindRelay_BoundByDeployStack() public view {
        assertEq(vault.relay(), address(relay));
    }

    function test_BindRelay_OwnerOnlyOneTimeAndEmits() public {
        VeilFeeVault v = _newVault(address(token));
        VeilRelay r = new VeilRelay(address(token), address(v));

        vm.prank(stranger);
        vm.expectRevert(_unauth(stranger));
        v.bindRelay(address(r));

        vm.expectEmit(true, false, false, true, address(v));
        emit VeilFeeVault.RelayBound(address(r));
        vm.prank(admin);
        v.bindRelay(address(r));
        assertEq(v.relay(), address(r));

        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.RelayAlreadyBound.selector);
        v.bindRelay(address(r));

        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.RelayAlreadyBound.selector);
        v.bindRelay(address(0)); // the already-bound check comes first
    }

    function test_BindRelay_RejectsZeroSelfAndEoa() public {
        VeilFeeVault v = _newVault(address(token));
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidRelay.selector, address(0)));
        v.bindRelay(address(0));
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidRelay.selector, address(v)));
        v.bindRelay(address(v));
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidRelay.selector, stranger));
        v.bindRelay(stranger);
        vm.stopPrank();
        assertEq(v.relay(), address(0), "failed binds leave it open");
    }

    function test_BindRelay_RejectsRelayOnAnotherToken() public {
        VeilFeeVault v = _newVault(address(token));
        MockVeilWrapper t2 = new MockVeilWrapper(address(usdc), 1);
        VeilFeeVault v2 = _newVault(address(t2));
        VeilRelay r = new VeilRelay(address(t2), address(v2));
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.RelayMismatch.selector, address(r)));
        v.bindRelay(address(r));
    }

    function test_BindRelay_RejectsRelayPointingAtAnotherVault() public {
        VeilFeeVault v = _newVault(address(token));
        VeilFeeVault v2 = _newVault(address(token)); // same token, different vault
        VeilRelay r = new VeilRelay(address(token), address(v2));
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.RelayMismatch.selector, address(r)));
        v.bindRelay(address(r));
    }

    function test_BindRelay_RejectsContractThatIsNotARelay() public {
        VeilFeeVault v = _newVault(address(token));
        vm.prank(admin);
        vm.expectRevert();
        v.bindRelay(address(usdc));
    }

    // ------------------------------------------------------------ recordSend

    function test_RecordSend_NonRelayReverts() public {
        address[4] memory who = [stranger, admin, address(vault), owner];
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(who[i]);
            vm.expectRevert(VeilFeeVault.NotRelay.selector);
            vault.recordSend();
        }
        assertEq(vault.sendsSinceSweep(), 0);
    }

    function test_RecordSend_UnboundVaultRejectsEveryone() public {
        VeilFeeVault v = _newVault(address(token));
        vm.prank(address(relay));
        vm.expectRevert(VeilFeeVault.NotRelay.selector);
        v.recordSend();
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NotRelay.selector);
        v.recordSend();
    }

    function test_RecordSend_CountsAtMostOncePerBlock() public {
        vm.startPrank(address(relay));
        vault.recordSend();
        assertEq(vault.sendsSinceSweep(), 1);
        assertEq(vault.lastCountedBlock(), block.number);
        vault.recordSend();
        vault.recordSend();
        assertEq(vault.sendsSinceSweep(), 1, "same block counts once");

        vm.roll(block.number + 1);
        vault.recordSend();
        assertEq(vault.sendsSinceSweep(), 2);
        vm.roll(block.number + 7);
        vault.recordSend();
        vault.recordSend();
        assertEq(vault.sendsSinceSweep(), 3);
        vm.stopPrank();
    }

    // ------------------------------------------------------------ proposeFee

    function test_ProposeFee_OwnerOnly() public {
        address[3] memory who = [stranger, address(relay), owner];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(who[i]);
            vm.expectRevert(_unauth(who[i]));
            vault.proposeFee(50, feeTo);
        }
        _propose(50, feeTo);
    }

    function test_ProposeFee_FirstRateIsDelayedAndStored() public {
        uint256 at = block.timestamp + FEE_DELAY;
        vm.expectEmit(false, true, false, true, address(vault));
        emit VeilFeeVault.FeeProposed(75, feeTo, at);
        _propose(75, feeTo);
        (uint16 bps, address to, uint256 eff) = vault.pendingFee();
        assertEq(bps, 75);
        assertEq(to, feeTo);
        assertEq(eff, at);
        assertTrue(vault.proposed());
        assertEq(vault.feeBps(), 0, "not live yet");
        assertEq(vault.feeRecipient(), address(0));
    }

    function test_ApplyFee_TooEarlyRevertsThenSucceedsAtExactTime() public {
        _propose(75, feeTo);
        (,, uint256 at) = vault.pendingFee();
        skip(FEE_DELAY - 1);
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.FeeNotReady.selector, at));
        vault.applyFee();

        skip(1);
        vm.expectEmit(false, true, false, true, address(vault));
        emit VeilFeeVault.FeeApplied(75, feeTo);
        _apply();
        assertEq(vault.feeBps(), 75);
        assertEq(vault.feeRecipient(), feeTo);
        assertFalse(vault.proposed());
        (uint16 bps, address to, uint256 eff) = vault.pendingFee();
        assertEq(bps, 0);
        assertEq(to, address(0));
        assertEq(eff, 0);
    }

    function test_ApplyFee_OwnerOnly() public {
        _propose(75, feeTo);
        skip(FEE_DELAY);
        vm.prank(stranger);
        vm.expectRevert(_unauth(stranger));
        vault.applyFee();
        _apply();
        assertEq(vault.feeBps(), 75);
    }

    function test_ApplyFee_RevertsWhenNothingPending() public {
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector);
        vault.applyFee();
        _live(40, feeTo);
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector); // already applied
        vault.applyFee();
    }

    function test_ProposeFee_DecreaseWithSameRecipientAppliesAtOnce() public {
        _live(80, feeTo);
        vm.expectEmit(false, true, false, true, address(vault));
        emit VeilFeeVault.FeeApplied(20, feeTo);
        _propose(20, feeTo);
        assertEq(vault.feeBps(), 20);
        assertFalse(vault.proposed());
        _propose(20, feeTo); // an unchanged rate is also instant
        _propose(0, feeTo); // zero stops the fee at once
        assertEq(vault.feeBps(), 0);
        assertEq(vault.feeRecipient(), feeTo);
    }

    function test_ProposeFee_InstantDecreaseClearsAPendingIncrease() public {
        _live(40, feeTo);
        _propose(90, feeTo); // pending increase
        assertTrue(vault.proposed());
        _propose(30, feeTo); // instant decrease
        assertEq(vault.feeBps(), 30);
        assertFalse(vault.proposed());
        (uint16 bps,, uint256 eff) = vault.pendingFee();
        assertEq(bps, 0);
        assertEq(eff, 0);
        skip(FEE_DELAY);
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector);
        vault.applyFee();
        assertEq(vault.feeBps(), 30, "the stale increase never lands");
    }

    function test_ProposeFee_IncreaseAndRecipientChangesAreDelayed() public {
        _live(40, feeTo);
        _propose(41, feeTo); // increase
        assertEq(vault.feeBps(), 40);
        assertTrue(vault.proposed());
        _propose(10, feeTo2); // lower rate but new recipient
        assertEq(vault.feeBps(), 40);
        assertEq(vault.feeRecipient(), feeTo);
        _propose(40, feeTo2); // same rate, new recipient
        assertEq(vault.feeRecipient(), feeTo);
        (uint16 bps, address to,) = vault.pendingFee();
        assertEq(bps, 40);
        assertEq(to, feeTo2);
        skip(FEE_DELAY);
        _apply();
        assertEq(vault.feeRecipient(), feeTo2);
    }

    function test_ProposeFee_NewProposalReplacesOldAndRestartsDelay() public {
        _propose(10, feeTo);
        skip(FEE_DELAY - 10);
        _propose(20, feeTo2);
        skip(FEE_DELAY - 1); // the first would be ripe by now
        (,, uint256 at) = vault.pendingFee();
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.FeeNotReady.selector, at));
        vault.applyFee();
        skip(1);
        _apply();
        assertEq(vault.feeBps(), 20);
        assertEq(vault.feeRecipient(), feeTo2);
    }

    function test_ProposeFee_RevertsOnRateAboveOneHundred() public {
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeBps.selector, 101));
        vault.proposeFee(101, feeTo);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeBps.selector, type(uint16).max));
        vault.proposeFee(type(uint16).max, feeTo);
        vault.proposeFee(100, feeTo); // the cap itself is fine
        vm.stopPrank();
        assertEq(vault.feeBps(), 0);
    }

    function test_ProposeFee_RevertsOnZeroOrVaultRecipient() public {
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeRecipient.selector, address(0)));
        vault.proposeFee(50, address(0)); // a rate without a recipient
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeRecipient.selector, address(0)));
        vault.proposeFee(0, address(0)); // even a zero rate must name one
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeRecipient.selector, address(vault)));
        vault.proposeFee(50, address(vault));
        vm.stopPrank();
        assertFalse(vault.proposed());
    }

    function test_ProposeFee_CannotUnsetTheRecipientLater() public {
        _live(10, feeTo);
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeRecipient.selector, address(0)));
        vault.proposeFee(0, address(0));
        assertEq(vault.feeRecipient(), feeTo);
    }

    function test_ProposeFee_RejectedInputsDoNotDisturbPendingProposal() public {
        _propose(60, feeTo);
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeBps.selector, 200));
        vault.proposeFee(200, feeTo2);
        (uint16 bps, address to,) = vault.pendingFee();
        assertEq(bps, 60);
        assertEq(to, feeTo);
    }

    function test_ZeroDelayVault_AppliesInTheSameBlock() public {
        VeilFeeVault v = new VeilFeeVault(address(token), admin, 0, 1);
        vm.startPrank(admin);
        v.proposeFee(100, feeTo);
        v.applyFee();
        vm.stopPrank();
        assertEq(v.feeBps(), 100);
        assertEq(v.feeRecipient(), feeTo);
    }

    // ------------------------------------------------------------- cancelFee

    function test_CancelFee_DropsPendingAndEmits() public {
        _live(10, feeTo);
        _propose(90, feeTo2);
        vm.expectEmit(address(vault));
        emit VeilFeeVault.FeeCancelled();
        vm.prank(admin);
        vault.cancelFee();
        assertFalse(vault.proposed());
        (uint16 bps, address to, uint256 at) = vault.pendingFee();
        assertEq(bps, 0);
        assertEq(to, address(0));
        assertEq(at, 0);
        skip(FEE_DELAY);
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector);
        vault.applyFee();
        assertEq(vault.feeBps(), 10);
        assertEq(vault.feeRecipient(), feeTo);
    }

    function test_CancelFee_OwnerOnlyAndNeedsAProposal() public {
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector);
        vault.cancelFee();
        _propose(10, feeTo);
        vm.prank(stranger);
        vm.expectRevert(_unauth(stranger));
        vault.cancelFee();
        vm.prank(admin);
        vault.cancelFee();
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.NoPendingFee.selector); // second cancel
        vault.cancelFee();
    }

    // -------------------------------------------------------------- ownership

    function test_Ownership_TwoStepTransfer() public {
        address newAdmin = makeAddr("newAdmin");
        vm.prank(stranger);
        vm.expectRevert(_unauth(stranger));
        vault.transferOwnership(newAdmin);

        vm.prank(admin);
        vault.transferOwnership(newAdmin);
        assertEq(vault.owner(), admin, "still the old admin until accepted");
        assertEq(vault.pendingOwner(), newAdmin);
        vm.prank(newAdmin);
        vm.expectRevert(_unauth(newAdmin)); // pending owner has no power yet
        vault.proposeFee(5, feeTo);

        vm.prank(stranger);
        vm.expectRevert(_unauth(stranger));
        vault.acceptOwnership();

        vm.prank(newAdmin);
        vault.acceptOwnership();
        assertEq(vault.owner(), newAdmin);
        assertEq(vault.pendingOwner(), address(0));

        vm.prank(admin);
        vm.expectRevert(_unauth(admin));
        vault.proposeFee(5, feeTo);
        vm.prank(newAdmin);
        vault.proposeFee(5, feeTo);
    }

    function test_Ownership_RenounceAlwaysReverts() public {
        vm.prank(admin);
        vm.expectRevert(VeilFeeVault.RenounceOwnershipDisabled.selector);
        vault.renounceOwnership();
        vm.prank(stranger);
        vm.expectRevert(VeilFeeVault.RenounceOwnershipDisabled.selector);
        vault.renounceOwnership();
        assertEq(vault.owner(), admin);
    }

    // ------------------------------------------------------------------ fuzz

    function testFuzz_RateAboveCapAlwaysRejected(uint16 bps, address to) public {
        bps = uint16(bound(bps, 101, type(uint16).max));
        vm.assume(to != address(0));
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeilFeeVault.InvalidFeeBps.selector, bps));
        vault.proposeFee(bps, to);
    }

    function testFuzz_RateNeverExceedsCapAcrossProposals(uint16 a, uint16 b, uint16 c) public {
        uint16[3] memory rates = [a, b, c];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(admin);
            try vault.proposeFee(rates[i], feeTo) {} catch {}
            skip(FEE_DELAY);
            vm.prank(admin);
            try vault.applyFee() {} catch {}
            assertLe(vault.feeBps(), 100);
        }
    }

    function testFuzz_IncreaseNeverLandsBeforeTheDelay(uint16 bps, uint256 wait) public {
        bps = uint16(bound(bps, 1, 100));
        wait = bound(wait, 0, FEE_DELAY - 1);
        _propose(bps, feeTo);
        skip(wait);
        vm.prank(admin);
        vm.expectRevert();
        vault.applyFee();
        assertEq(vault.feeBps(), 0);
    }
}
