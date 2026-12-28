// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

contract VeilPayrollFeeTest is VeilPayrollBase {
    function _unauthorized(address who) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, who);
    }

    function _fee(uint64 amount, uint16 bps) internal pure returns (uint64) {
        return (amount / 10_000) * bps;
    }

    /// @dev A fresh owner holding exactly `funds`, with a wide-open policy 1.
    function _poor(uint64 funds) internal returns (address who, uint256 pid) {
        return _newOwner("poor", funds);
    }

    // ------------------------------------------------------------ configuration

    function test_defaultFeeIsZeroAndUnset() public view {
        assertEq(payroll.feeBps(), 0);
        assertEq(payroll.feeRecipient(), address(0));
        (uint16 bps, address to, uint64 at) = payroll.pendingFee();
        assertEq(bps, 0);
        assertEq(to, address(0));
        assertEq(at, 0);
        assertEq(payroll.MAX_FEE_BPS(), 100);
        assertEq(payroll.FEE_DELAY(), FEE_DELAY);
    }

    function test_noFeeIsChargedByDefault() public {
        _pay(owner, alice, 1000e6);
        assertEq(_bal(alice), 1000e6);
        assertEq(_bal(owner), OWNER_FUNDS - 1000e6);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_proposeFeeOnlyAdmin() public {
        address[3] memory callers = [owner, stranger, agent];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(callers[i]);
            vm.expectRevert(_unauthorized(callers[i]));
            payroll.proposeFee(50, feeTo);
        }
        vm.prank(admin);
        payroll.proposeFee(50, feeTo);
    }

    function test_applyFeeOnlyAdmin() public {
        vm.prank(admin);
        payroll.proposeFee(50, feeTo);
        skip(FEE_DELAY);
        vm.prank(owner);
        vm.expectRevert(_unauthorized(owner));
        payroll.applyFee();
        vm.prank(stranger);
        vm.expectRevert(_unauthorized(stranger));
        payroll.applyFee();
        vm.prank(admin);
        payroll.applyFee();
        assertEq(payroll.feeBps(), 50);
    }

    function test_proposeFeeStoresPendingAndEmits() public {
        uint64 effectiveAt = uint64(block.timestamp) + FEE_DELAY;
        vm.expectEmit(false, false, false, true, address(payroll));
        emit VeilPayroll.FeeProposed(75, feeTo, effectiveAt);
        vm.prank(admin);
        payroll.proposeFee(75, feeTo);
        (uint16 bps, address to, uint64 at) = payroll.pendingFee();
        assertEq(bps, 75);
        assertEq(to, feeTo);
        assertEq(at, effectiveAt);
        assertEq(payroll.feeBps(), 0); // not live yet
    }

    function test_applyFeeRespectsDelayThenEmitsAndClearsPending() public {
        vm.prank(admin);
        payroll.proposeFee(75, feeTo);
        skip(FEE_DELAY - 1);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.FeeNotReady.selector);
        payroll.applyFee();

        skip(1); // exactly effectiveAt
        vm.expectEmit(false, false, false, true, address(payroll));
        emit VeilPayroll.FeeApplied(75, feeTo);
        vm.prank(admin);
        payroll.applyFee();
        assertEq(payroll.feeBps(), 75);
        assertEq(payroll.feeRecipient(), feeTo);
        (uint16 bps, address to, uint64 at) = payroll.pendingFee();
        assertEq(bps, 0);
        assertEq(to, address(0));
        assertEq(at, 0);
    }

    function test_applyFeeWithoutProposalReverts() public {
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NoPendingFee.selector);
        payroll.applyFee();

        _setFee(40, feeTo);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NoPendingFee.selector); // already applied
        payroll.applyFee();
    }

    function test_newProposalReplacesOldAndRestartsTheDelay() public {
        vm.prank(admin);
        payroll.proposeFee(10, feeTo);
        skip(FEE_DELAY - 10);
        vm.prank(admin);
        payroll.proposeFee(20, stranger);
        skip(FEE_DELAY - 1); // the first proposal would be ripe by now, the second is not
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.FeeNotReady.selector);
        payroll.applyFee();
        skip(1);
        vm.prank(admin);
        payroll.applyFee();
        assertEq(payroll.feeBps(), 20);
        assertEq(payroll.feeRecipient(), stranger);
    }

    function test_feeIsCappedAtOnePercent() public {
        vm.startPrank(admin);
        payroll.proposeFee(100, feeTo); // at the cap is fine
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.proposeFee(101, feeTo);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.proposeFee(type(uint16).max, feeTo);
        vm.stopPrank();
    }

    function test_feeRecipientCannotBeZeroOrThePayrollContract() public {
        vm.startPrank(admin);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.proposeFee(1, address(0));
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.proposeFee(1, address(payroll));
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.proposeFee(100, address(payroll));
        vm.stopPrank();
    }

    function test_zeroFeeMayHaveZeroRecipient() public {
        _setFee(50, feeTo);
        _setFee(0, address(0)); // switch the fee off again
        assertEq(payroll.feeBps(), 0);
        assertEq(payroll.feeRecipient(), address(0));
    }

    function test_deploymentWithZeroDelayAppliesImmediately() public {
        VeilPayroll z = new VeilPayroll(address(token), admin, 0);
        assertEq(z.FEE_DELAY(), 0);
        vm.startPrank(admin);
        z.proposeFee(25, feeTo);
        z.applyFee(); // same block
        vm.stopPrank();
        assertEq(z.feeBps(), 25);
        assertEq(z.feeRecipient(), feeTo);
    }

    function test_deploymentWithLongDelayHonoursItExactly() public {
        VeilPayroll d = new VeilPayroll(address(token), admin, 7 days);
        assertEq(d.FEE_DELAY(), 7 days);
        vm.prank(admin);
        d.proposeFee(25, feeTo);
        skip(7 days - 1);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.FeeNotReady.selector);
        d.applyFee();
        skip(1);
        vm.prank(admin);
        d.applyFee();
        assertEq(d.feeBps(), 25);
    }

    function test_pendingFeeDoesNotAffectPaymentsBeforeItIsApplied() public {
        vm.prank(admin);
        payroll.proposeFee(100, feeTo);
        _pay(owner, alice, 1000e6);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(owner), OWNER_FUNDS - 1000e6);
    }

    // ------------------------------------------------------------------ charging

    function test_payChargesFeeOnTopToTheOwner() public {
        _setFee(100, feeTo); // 1%
        uint256 id = _pay(owner, alice, 1000e6);
        assertEq(_bal(alice), 1000e6); // recipient gets exactly the amount
        assertEq(_bal(feeTo), 10e6);
        assertEq(_bal(owner), OWNER_FUNDS - 1010e6);
        assertEq(_bal(address(payroll)), 0);
        assertEq(_sent(id), 1000e6);
    }

    function test_payByAgentChargesTheOwnerNeverTheAgent() public {
        token.mintTo(agent, 5000e6);
        _setFee(100, feeTo);
        _pay(agent, alice, 1000e6);
        assertEq(_bal(agent), 5000e6);
        assertEq(_bal(owner), OWNER_FUNDS - 1010e6);
        assertEq(_bal(feeTo), 10e6);
        assertEq(_bal(alice), 1000e6);
    }

    function test_payManyChargesTheFeeOnEveryLine() public {
        _setFee(50, feeTo);
        address[] memory r = new address[](3);
        r[0] = alice;
        r[1] = bob;
        r[2] = carol;
        uint64[] memory a = new uint64[](3);
        a[0] = 1000e6;
        a[1] = 2000e6;
        a[2] = 3000e6;
        uint256[] memory ids = _payMany(agent, r, a);
        assertEq(_bal(alice), 1000e6);
        assertEq(_bal(bob), 2000e6);
        assertEq(_bal(carol), 3000e6);
        uint64 fees = _fee(1000e6, 50) + _fee(2000e6, 50) + _fee(3000e6, 50);
        assertEq(fees, 30e6);
        assertEq(_bal(feeTo), fees);
        assertEq(_bal(owner), OWNER_FUNDS - 6000e6 - fees);
        assertEq(_bal(address(payroll)), 0);
        assertEq(_sent(ids[2]), 3000e6);
    }

    function test_scheduleLinesChargeTheFeeToTheOwner() public {
        _setFee(100, feeTo);
        uint256 id = _simple(1, 0, uint64(block.timestamp), 3, 100e6, true);
        _exec(agent, id, 10);
        for (uint256 i = 0; i < 3; i++) {
            assertEq(_bal(rs[i]), 100e6);
        }
        assertEq(_bal(feeTo), 3e6);
        assertEq(_bal(owner), OWNER_FUNDS - 303e6);
        assertEq(_bal(agent), 0);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_scheduleChunksChargeTheFeeOncePerLine() public {
        _setFee(100, feeTo);
        uint256 id = _simple(1, 0, uint64(block.timestamp), 4, 100e6, true);
        _exec(agent, id, 1);
        assertEq(_bal(feeTo), 1e6);
        _exec(agent, id, 3);
        assertEq(_bal(feeTo), 4e6);
        assertEq(_bal(owner), OWNER_FUNDS - 404e6);
    }

    function test_feeRoundsDownBecauseItDividesFirst() public {
        _setFee(50, feeTo);
        _pay(owner, alice, 9999); // below 10_000 base units: fee floors to 0
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(alice), 9999);
        _pay(owner, bob, 19_999); // (19999 / 10000) * 50 = 50
        assertEq(_bal(feeTo), 50);
        assertEq(_bal(bob), 19_999);
    }

    // ------------------------------------------------------------------- atomicity

    function test_balanceCoversPrincipalButNotFeeSettlesBothToZero() public {
        _setFee(100, feeTo);
        (address who, uint256 pid) = _poor(1000e6); // exactly the principal, not principal + 1%
        uint256 id = _payAs(who, who, pid, alice, 1000e6);
        assertEq(_bal(alice), 0);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(who), 1000e6);
        assertEq(_bal(address(payroll)), 0);
        assertEq(_sent(id), 0);
        (uint64 day, uint64 week) = _spent(who, pid);
        assertEq(day, 0);
        assertEq(week, 0);
    }

    function test_balanceCoveringPrincipalPlusFeeExactlySettlesBoth() public {
        _setFee(100, feeTo);
        (address who, uint256 pid) = _poor(1010e6);
        uint256 id = _payAs(who, who, pid, alice, 1000e6);
        assertEq(_bal(alice), 1000e6);
        assertEq(_bal(feeTo), 10e6);
        assertEq(_bal(who), 0);
        assertEq(_bal(address(payroll)), 0);
        assertEq(_sent(id), 1000e6);
    }

    function test_oneUnitShortOfPrincipalPlusFeeSettlesBothToZero() public {
        _setFee(100, feeTo);
        (address who, uint256 pid) = _poor(1010e6 - 1);
        _payAs(who, who, pid, alice, 1000e6);
        assertEq(_bal(alice), 0);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(who), 1010e6 - 1);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_payManyLinesAreEachAtomicWhenFundsRunOut() public {
        _setFee(100, feeTo);
        (address who, uint256 pid) = _poor(1500e6);
        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = bob;
        uint256[] memory ids = _payManyAs(who, who, pid, r, _fill(1000e6, 2));
        assertEq(_bal(alice), 1000e6);
        assertEq(_bal(bob), 0); // 490e6 left cannot cover 1010e6
        assertEq(_bal(feeTo), 10e6);
        assertEq(_bal(who), 490e6);
        assertEq(_sent(ids[1]), 0);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_noFeeIsTakenWhenALimitRefusesThePayment() public {
        _setFee(100, feeTo);
        uint256 pid = _newPolicy(owner, 500e6, WEEK_LIMIT, NO_THRESHOLD, _allRecipients());
        uint256 id = _payAs(owner, owner, pid, alice, 600e6);
        assertEq(_bal(alice), 0);
        assertEq(_bal(feeTo), 0);
        assertEq(_sent(id), 0);
        assertEq(_bal(owner), OWNER_FUNDS);
    }

    // ------------------------------------------------------- counters and records

    function test_spendCountersIncludeTheFee() public {
        _setFee(100, feeTo);
        _pay(owner, alice, 1000e6);
        (uint64 day, uint64 week) = _spent(owner, policyId);
        assertEq(day, 1010e6);
        assertEq(week, 1010e6);
        _pay(agent, bob, 200e6);
        (day, week) = _spent(owner, policyId);
        assertEq(day, 1010e6 + 202e6);
        assertEq(week, 1010e6 + 202e6);
    }

    function test_limitAppliesToPrincipalPlusFee() public {
        _setFee(100, feeTo);
        uint256 pid = _newPolicy(owner, 1000e6, WEEK_LIMIT, NO_THRESHOLD, _allRecipients());
        // 1000 + 10 fee > 1000 daily limit: refused as a whole, no revert
        uint256 refused = _payAs(owner, owner, pid, alice, 1000e6);
        assertEq(_sent(refused), 0);
        assertEq(_bal(alice), 0);
        assertEq(_bal(feeTo), 0);
        // 990 + 9.9 = 999.9 fits
        uint256 ok = _payAs(owner, owner, pid, alice, 990e6);
        assertEq(_sent(ok), 990e6);
        assertEq(_bal(feeTo), 9.9e6);
        (uint64 day,) = _spent(owner, pid);
        assertEq(day, 999.9e6);
    }

    function test_weeklyLimitAlsoCoversTheFee() public {
        _setFee(100, feeTo);
        uint256 pid = _newPolicy(owner, DAY_LIMIT, 1000e6, NO_THRESHOLD, _allRecipients());
        uint256 refused = _payAs(owner, owner, pid, alice, 1000e6);
        assertEq(_sent(refused), 0);
        assertEq(_bal(feeTo), 0);
    }

    function test_paymentSentExcludesTheFee() public {
        _setFee(100, feeTo);
        uint256 id = _pay(owner, alice, 400e6);
        assertEq(_sent(id), 400e6);
        assertEq(_pending(id), 0);
    }

    function test_heldPaymentIsChargedTheFeeOnlyWhenApproved() public {
        uint256 pid = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, 50e6, _allRecipients());
        _setFee(100, feeTo);
        uint256 id = _payAs(owner, owner, pid, alice, 80e6);
        assertEq(_pending(id), 80e6);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(owner), OWNER_FUNDS);

        vm.prank(owner);
        payroll.approvePayment(id);
        assertEq(_bal(alice), 80e6);
        assertEq(_bal(feeTo), 0.8e6);
        assertEq(_bal(owner), OWNER_FUNDS - 80.8e6);
        assertEq(_sent(id), 80e6);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_declinedHeldPaymentCostsNoFee() public {
        uint256 pid = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, 50e6, _allRecipients());
        _setFee(100, feeTo);
        uint256 id = _payAs(owner, owner, pid, alice, 80e6);
        vm.prank(owner);
        payroll.declinePayment(id);
        assertEq(_bal(feeTo), 0);
        assertEq(_bal(owner), OWNER_FUNDS);
    }

    function test_payrollHoldsNothingAfterEveryKindOfCallWithFees() public {
        _setFee(100, feeTo);
        _pay(owner, alice, 100e6);
        assertEq(_bal(address(payroll)), 0);
        _payMany(agent, _rs(5), _fill(10e6, 5));
        assertEq(_bal(address(payroll)), 0);
        uint256 id = _simple(1, 0, uint64(block.timestamp), 5, 7e6, true);
        _exec(agent, id, 5);
        assertEq(_bal(address(payroll)), 0);
        // total fee: 1 + 5 + 5 payments at 1%
        assertEq(_bal(feeTo), 1e6 + 5 * 0.1e6 + 5 * 0.07e6);
    }

    function test_feeChangeOnlyAffectsLaterPayments() public {
        _setFee(100, feeTo);
        _pay(owner, alice, 1000e6);
        assertEq(_bal(feeTo), 10e6);
        _setFee(0, address(0));
        _pay(owner, alice, 1000e6);
        assertEq(_bal(feeTo), 10e6);
        _setFee(20, stranger);
        _pay(owner, bob, 1000e6);
        assertEq(_bal(stranger), 2e6);
        assertEq(_bal(feeTo), 10e6);
    }
}
