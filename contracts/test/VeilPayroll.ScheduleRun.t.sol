// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

/// executeSchedule: timing, chunking, access, pause/inactive/operator gates, skipped lines, endAt, catch-up.
contract VeilPayrollScheduleRunTest is VeilPayrollBase {
    // ------------------------------------------------------------- due checks

    function test_cannotRunBeforeNextDue() public {
        uint256 id = _simple(1, 0, T0 + 1 days, 2, 1e6, true);
        assertFalse(payroll.isScheduleDue(owner, id));
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(owner, id, 10);
        vm.warp(T0 + 1 days - 1);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(agent, id, 10);

        vm.warp(T0 + 1 days);
        assertTrue(payroll.isScheduleDue(owner, id));
        _exec(agent, id, 10);
        assertEq(_bal(rs[0]), 1e6);
        assertEq(_bal(rs[1]), 1e6);
    }

    function test_onceScheduleRunsExactlyOnceAndEmitsChunkAndRun() public {
        uint256 id = _simple(0, 0, T0, 3, 2e6, true);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleChunk(owner, id, 0, 3);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleRun(owner, id, T0, 1);
        _exec(owner, id, 10);

        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertFalse(m.active);
        assertEq(m.runsDone, 1);
        assertEq(m.cursor, 0);
        assertEq(m.nextDue, T0);

        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 10);
        skip(30 days);
        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 10);
        for (uint256 i = 0; i < 3; i++) {
            assertEq(_bal(rs[i]), 2e6);
        }
    }

    function test_recurringOccurrenceCannotRunTwice() public {
        uint256 id = _simple(1, 0, T0, 2, 3e6, true);
        _exec(owner, id, 10);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(owner, id, 10);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(agent, id, 10);
        assertEq(_bal(rs[0]), 3e6);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_meta(id).nextDue, T0 + 1 days);

        vm.warp(T0 + 1 days);
        _exec(owner, id, 10);
        assertEq(_bal(rs[0]), 6e6);
    }

    function test_runCreatesOnePaymentPerLineWithSubmitter() public {
        uint256 id = _simple(1, 0, T0, 3, 1e6, true);
        uint256 c = payroll.paymentCount();
        _exec(agent, id, 10);
        assertEq(payroll.paymentCount(), c + 3);
        for (uint256 i = 0; i < 3; i++) {
            (address o, address submitter, address recipient, uint256 pid,,,,) = payroll.getPayment(c + 1 + i);
            assertEq(o, owner);
            assertEq(submitter, agent);
            assertEq(recipient, rs[i]);
            assertEq(pid, policyId);
        }
        assertEq(_bal(owner), OWNER_FUNDS - 3e6);
        assertEq(_bal(address(payroll)), 0);
    }

    // --------------------------------------------------------------- chunking

    function test_chunkedRunUsesCursorAndAdvancesDueOnlyWhenFinished() public {
        uint256 id = _simple(1, 0, T0, 5, 1e6, true);

        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleChunk(owner, id, 0, 2);
        _exec(agent, id, 2);
        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertEq(m.cursor, 2);
        assertEq(m.runsDone, 0);
        assertEq(m.nextDue, T0);
        assertEq(_bal(rs[1]), 1e6);
        assertEq(_bal(rs[2]), 0);

        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleChunk(owner, id, 2, 4);
        _exec(agent, id, 2);
        assertEq(_meta(id).cursor, 4);
        assertEq(_meta(id).runsDone, 0);

        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleChunk(owner, id, 4, 5);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleRun(owner, id, T0, 1);
        _exec(agent, id, 2);
        m = _meta(id);
        assertEq(m.cursor, 0);
        assertEq(m.runsDone, 1);
        assertEq(m.nextDue, T0 + 1 days);

        for (uint256 i = 0; i < 5; i++) {
            assertEq(_bal(rs[i]), 1e6, "each line paid exactly once");
        }
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(agent, id, 2);
    }

    function test_chunkSizeLargerThanRemainingIsClamped() public {
        uint256 id = _simple(1, 0, T0, 3, 1e6, true);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleChunk(owner, id, 0, 3);
        _exec(owner, id, 10);
        assertEq(_meta(id).runsDone, 1);
    }

    function test_maxLinesBounds() public {
        uint256 id = _simple(1, 0, T0, 3, 1e6, true);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        _exec(owner, id, 0);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        _exec(owner, id, 11);
        _exec(owner, id, 10);
        assertEq(_meta(id).runsDone, 1);
    }

    function test_twentyFiveLinesRunInThreeChunks() public {
        address[] memory r = new address[](25);
        for (uint256 i = 0; i < 25; i++) r[i] = alice;
        uint256 id = _sched(Sched("big", 1, 0, T0, 0, true), r, _fill(1e6, 25));
        _exec(agent, id, 10);
        assertEq(_meta(id).cursor, 10);
        _exec(agent, id, 10);
        assertEq(_meta(id).cursor, 20);
        _exec(agent, id, 10);
        assertEq(_meta(id).cursor, 0);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_bal(alice), 25e6);
    }

    // ----------------------------------------------------------------- access

    function test_onlyOwnerOrApprovedAgentCanRun() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _exec(stranger, id, 10);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _exec(admin, id, 10);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _exec(stranger, id + 7, 10); // authorisation is checked before existence

        vm.prank(owner);
        payroll.setAgent(agent, false);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _exec(agent, id, 10);
        assertEq(_meta(id).runsDone, 0);

        _exec(owner, id, 10);
        assertEq(_meta(id).runsDone, 1);
    }

    function test_agentOfAnotherOwnerCannotRun() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        (address other,) = _newOwner("other", 1e6);
        vm.prank(other);
        payroll.setAgent(stranger, true);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _exec(stranger, id, 10);
    }

    function test_runUnknownScheduleReverts() public {
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        _exec(owner, 1, 10);
    }

    // ------------------------------------------------------------------ gates

    function test_ownerPauseBlocksRunAndLeavesStateUnchanged() public {
        uint256 id = _simple(1, 0, T0, 2, 1e6, true);
        _exec(owner, id, 1);
        vm.prank(owner);
        payroll.setPaused(true);
        vm.expectRevert(VeilPayroll.OwnerPaused.selector);
        _exec(agent, id, 10);
        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertEq(m.cursor, 1);
        assertEq(m.nextDue, T0);

        vm.prank(owner);
        payroll.setPaused(false);
        _exec(agent, id, 10);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_bal(rs[0]), 1e6);
        assertEq(_bal(rs[1]), 1e6);
    }

    function test_inactivePolicyBlocksRun() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.prank(owner);
        payroll.setPolicyActive(policyId, false);
        vm.expectRevert(VeilPayroll.PolicyInactive.selector);
        _exec(agent, id, 10);
        assertEq(_meta(id).nextDue, T0);

        vm.prank(owner);
        payroll.setPolicyActive(policyId, true);
        _exec(agent, id, 10);
        assertEq(_meta(id).runsDone, 1);
    }

    function test_removedOperatorRevertsAndKeepsNextDueAndCursor() public {
        uint256 id = _simple(1, 0, T0, 4, 1e6, true);
        _exec(agent, id, 2);
        vm.prank(owner);
        token.setOperator(address(payroll), 0);
        skip(1);
        VeilPayroll.ScheduleMeta memory before = _meta(id);
        vm.expectRevert(VeilPayroll.NotOperator.selector);
        _exec(agent, id, 2);
        VeilPayroll.ScheduleMeta memory after_ = _meta(id);
        assertEq(after_.cursor, before.cursor);
        assertEq(after_.nextDue, before.nextDue);
        assertEq(after_.runsDone, before.runsDone);

        vm.prank(owner);
        token.setOperator(address(payroll), type(uint48).max);
        _exec(agent, id, 2);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_bal(rs[3]), 1e6);
    }

    // ----------------------------------------------------------- skipped lines

    function test_removedRecipientLineIsSkippedOthersPaid() public {
        uint256 id = _simple(1, 0, T0, 3, 5e6, true);
        vm.prank(owner);
        payroll.setRecipient(policyId, rs[1], false);
        uint256 c = payroll.paymentCount();

        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.LineSkipped(owner, id, 1);
        _exec(agent, id, 10);

        assertEq(payroll.paymentCount(), c + 2);
        assertEq(_bal(rs[0]), 5e6);
        assertEq(_bal(rs[1]), 0);
        assertEq(_bal(rs[2]), 5e6);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_meta(id).nextDue, T0 + 1 days);
    }

    function test_removedRecipientInLaterChunkIsSkipped() public {
        uint256 id = _simple(1, 0, T0, 4, 1e6, true);
        _exec(agent, id, 2);
        vm.prank(owner);
        payroll.setRecipient(policyId, rs[3], false);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.LineSkipped(owner, id, 3);
        _exec(agent, id, 2);
        assertEq(_bal(rs[2]), 1e6);
        assertEq(_bal(rs[3]), 0);
        assertEq(_meta(id).runsDone, 1);
    }

    // ------------------------------------------------- limits and threshold

    function test_scheduleLinesFollowPolicyLimitsWithoutReverting() public {
        policyId = _newPolicy(owner, 100e6, WEEK_LIMIT, NO_THRESHOLD, _allRecipients());
        uint256 id = _simple(1, 0, T0, 3, 60e6, true); // 60 fits, next two do not
        _exec(agent, id, 10);
        assertEq(_bal(rs[0]), 60e6);
        assertEq(_bal(rs[1]), 0);
        assertEq(_bal(rs[2]), 0);
        (uint64 day,) = _spent(owner, policyId);
        assertEq(day, 60e6);
        assertEq(_meta(id).runsDone, 1);
    }

    function test_scheduleLineAboveThresholdIsHeldForApproval() public {
        policyId = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, 50e6, _allRecipients());
        uint256 id = _simple(1, 0, T0, 2, 80e6, true);
        uint256 c = payroll.paymentCount();
        _exec(agent, id, 10);
        assertEq(_bal(rs[0]), 0);
        assertEq(_pending(c + 1), 80e6);
        vm.prank(owner);
        payroll.approvePayment(c + 1);
        assertEq(_bal(rs[0]), 80e6);
    }

    function test_insufficientOwnerBalanceSettlesZeroAndScheduleStillAdvances() public {
        (address poor, uint256 pid) = _newOwner("poor", 5e6);
        vm.prank(poor);
        payroll.setAgent(agent, true);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(poor, _fill(4e6, 2));
        vm.prank(poor);
        uint256 id = payroll.createSchedule(pid, "p", 1, 0, T0, 0, true, _rs(2), ext, proof);
        vm.prank(agent);
        payroll.executeSchedule(poor, id, 10);
        assertEq(_bal(rs[0]), 4e6);
        assertEq(_bal(rs[1]), 0); // only 1e6 left
        assertEq(payroll.getSchedule(poor, id).runsDone, 1);
    }

    // -------------------------------------------------- endAt and catch-up

    function test_endAtIsInclusiveAndStopsTheSchedule() public {
        uint256 id = _sched(Sched("e", 1, 0, T0, T0 + 2 days, true), _rs(1), _fill(1e6, 1));
        _exec(owner, id, 10);
        vm.warp(T0 + 1 days);
        _exec(owner, id, 10);
        assertTrue(_meta(id).active);
        vm.warp(T0 + 2 days); // occurrence due exactly at endAt still runs
        _exec(owner, id, 10);
        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertEq(m.runsDone, 3);
        assertFalse(m.active);
        assertFalse(payroll.isScheduleDue(owner, id));
        vm.warp(T0 + 9 days);
        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 10);
        assertEq(_bal(rs[0]), 3e6);
    }

    function test_endAtBoundsOccurrenceDueTimeNotExecutionTime() public {
        uint256 id = _sched(Sched("e", 1, 0, T0, T0 + 2 days, true), _rs(1), _fill(1e6, 1));
        vm.warp(T0 + 10 days); // keeper was down for ten days
        _exec(owner, id, 10);
        _exec(owner, id, 10);
        _exec(owner, id, 10);
        assertEq(_meta(id).runsDone, 3);
        assertFalse(_meta(id).active);
        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 10);
        assertEq(_bal(rs[0]), 3e6);
    }

    function test_catchUpTrueRunsEveryMissedOccurrence() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.warp(T0 + 3 days + 12 hours);
        for (uint256 i = 0; i < 4; i++) {
            _exec(agent, id, 10);
        }
        assertEq(_meta(id).runsDone, 4);
        assertEq(_meta(id).nextDue, T0 + 4 days);
        assertEq(_bal(rs[0]), 4e6);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(agent, id, 10);
    }

    function test_catchUpFalseRunsOnceAndSkipsAhead() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, false);
        vm.warp(T0 + 3 days + 12 hours);
        _exec(agent, id, 10);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_meta(id).nextDue, T0 + 4 days);
        assertEq(_bal(rs[0]), 1e6);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(agent, id, 10);
    }

    function test_catchUpFalseOnExactBoundarySkipsToNextFutureOccurrence() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, false);
        vm.warp(T0 + 2 days); // exactly on a later occurrence
        _exec(agent, id, 10);
        assertEq(_meta(id).nextDue, T0 + 3 days);
        assertGt(_meta(id).nextDue, block.timestamp);
    }

    function test_catchUpFalseOnTimeRunAdvancesByOneInterval() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, false);
        _exec(agent, id, 10);
        assertEq(_meta(id).nextDue, T0 + 1 days);
    }

    function test_catchUpFalseAfterVeryLongDowntimeStillSkipsInOneCall() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, false);
        vm.warp(T0 + 1000 days + 3 hours);
        _exec(agent, id, 10);
        assertEq(_meta(id).nextDue, T0 + 1001 days);
    }

    function test_catchUpFalseWithEndAtDeactivatesWhenSkipPassesEnd() public {
        uint256 id = _sched(Sched("e", 1, 0, T0, T0 + 2 days, false), _rs(1), _fill(1e6, 1));
        vm.warp(T0 + 5 days);
        _exec(agent, id, 10);
        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertEq(m.runsDone, 1);
        assertFalse(m.active);
    }
}
