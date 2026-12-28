// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

/// createSchedule validation, setScheduleActive, schedulesPaused and deleteSchedule.
contract VeilPayrollScheduleManageTest is VeilPayrollBase {
    uint64 internal due;

    function setUp() public override {
        super.setUp();
        due = T0 + 1 days;
    }

    function _raw(Sched memory s, address[] memory r, uint64[] memory a) internal returns (uint256) {
        return _rawFor(policyId, s, r, a);
    }

    function _rawFor(uint256 pid, Sched memory s, address[] memory r, uint64[] memory a) internal returns (uint256 id) {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, a);
        vm.prank(owner);
        id = payroll.createSchedule(pid, s.name, s.cadence, s.anchorDay, s.firstDue, s.endAt, s.catchUp, r, ext, proof);
    }

    function _s(uint8 cadence, uint8 anchor, uint64 first, uint64 end) internal pure returns (Sched memory) {
        return Sched("Friday payroll", cadence, anchor, first, end, true);
    }

    // ----------------------------------------------------------------- create

    function test_createScheduleStoresMetaAndLines() public {
        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = bob;
        uint64[] memory a = new uint64[](2);
        a[0] = 11e6;
        a[1] = 22e6;
        uint256 id = _sched(Sched("Friday payroll", 2, 0, due, due + 30 days, false), r, a);
        assertEq(id, 1);
        assertEq(payroll.scheduleCount(owner), 1);

        VeilPayroll.ScheduleMeta memory m = _meta(id);
        assertTrue(m.exists);
        assertTrue(m.active);
        assertFalse(m.catchUp);
        assertEq(m.cadence, 2);
        assertEq(m.cursor, 0);
        assertEq(m.runsDone, 0);
        assertEq(m.nextDue, due);
        assertEq(m.endAt, due + 30 days);
        assertEq(m.policyId, policyId);
        assertEq(m.name, "Friday payroll");

        (address[] memory rr, euint64[] memory amounts) = payroll.getScheduleLines(owner, id);
        assertEq(rr.length, 2);
        assertEq(rr[0], alice);
        assertEq(rr[1], bob);
        assertEq(_clear(amounts[0]), 11e6);
        assertEq(_clear(amounts[1]), 22e6);
    }

    function test_createScheduleEmitsEventAndIdsIncrement() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(1e6, 1));
        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.ScheduleCreated(owner, 1, policyId, 1, due);
        vm.prank(owner);
        uint256 a = payroll.createSchedule(policyId, "n", 1, 0, due, 0, true, _rs(1), ext, proof);
        uint256 b = _simple(1, 0, due, 1, 1e6, true);
        assertEq(a, 1);
        assertEq(b, 2);
        assertEq(payroll.scheduleCount(owner), 2);
    }

    function test_createScheduleAmountsAreHiddenFromAgent() public {
        uint256 id = _simple(1, 0, due, 1, 9e6, true);
        (, euint64[] memory amounts) = payroll.getScheduleLines(owner, id);
        assertTrue(FHE.isAllowed(amounts[0], owner));
        assertFalse(FHE.isAllowed(amounts[0], agent));
        assertFalse(FHE.isAllowed(amounts[0], stranger));
    }

    function test_createScheduleRejectsUnknownPolicy() public {
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        this.rawFor(99, _s(1, 0, due, 0), _rs(1), _fill(1, 1));
    }

    function rawFor(uint256 pid, Sched memory s, address[] memory r, uint64[] memory a) external returns (uint256) {
        return _rawFor(pid, s, r, a);
    }

    function rawEmpty(bytes memory proof) external {
        vm.prank(owner);
        payroll.createSchedule(policyId, "n", 1, 0, due, 0, true, new address[](0), new externalEuint64[](0), proof);
    }

    function test_createScheduleNameBounds() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, Sched("", 1, 0, due, 0, true), _rs(1), _fill(1, 1));

        bytes memory long65 = new bytes(65);
        for (uint256 i = 0; i < 65; i++) long65[i] = "a";
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, Sched(string(long65), 1, 0, due, 0, true), _rs(1), _fill(1, 1));

        bytes memory ok64 = new bytes(64);
        for (uint256 i = 0; i < 64; i++) ok64[i] = "a";
        uint256 id = _raw(Sched(string(ok64), 1, 0, due, 0, true), _rs(1), _fill(1, 1));
        assertEq(bytes(_meta(id).name).length, 64);
    }

    function test_createScheduleCadenceAndTimeBounds() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(5, 0, due, 0), _rs(1), _fill(1, 1)); // cadence out of range

        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(1, 0, T0 - 5 minutes - 1, 0), _rs(1), _fill(1, 1)); // too far in the past

        uint256 id = _raw(_s(1, 0, T0 - 5 minutes, 0), _rs(1), _fill(1, 1)); // exactly 5 minutes grace
        assertEq(_meta(id).nextDue, T0 - 5 minutes);

        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(1, 0, due, due - 1), _rs(1), _fill(1, 1)); // endAt before firstDue

        id = _raw(_s(0, 0, due, due), _rs(1), _fill(1, 1)); // endAt == firstDue is fine
        assertEq(_meta(id).endAt, due);
    }

    function test_createScheduleMonthlyAnchorValidation() public {
        uint64 jan15 = _ts(2024, 1, 15);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(4, 0, jan15, 0), _rs(1), _fill(1, 1)); // anchor 0
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(4, 29, _ts(2024, 1, 29), 0), _rs(1), _fill(1, 1)); // anchor 29 not allowed
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(4, 14, jan15, 0), _rs(1), _fill(1, 1)); // firstDue not on anchor day

        uint256 id = _raw(_s(4, 15, jan15 + 9 hours, 0), _rs(1), _fill(1, 1)); // time of day is free
        assertEq(_meta(id).anchorDay, 15);
        id = _raw(_s(4, 28, _ts(2024, 1, 28), 0), _rs(1), _fill(1, 1));
        assertEq(_meta(id).anchorDay, 28);
        id = _raw(_s(4, 1, _ts(2024, 2, 1), 0), _rs(1), _fill(1, 1));
        assertEq(_meta(id).anchorDay, 1);
    }

    function test_createScheduleLineCountBounds() public {
        (, bytes memory proof) = _enc(owner, _fill(1, 1));
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawEmpty(proof);

        address[] memory r26 = new address[](26);
        for (uint256 i = 0; i < 26; i++) r26[i] = alice;
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(1, 0, due, 0), r26, _fill(1, 26));

        address[] memory r25 = new address[](25);
        for (uint256 i = 0; i < 25; i++) r25[i] = alice;
        uint256 id = _raw(_s(1, 0, due, 0), r25, _fill(1, 25));
        (address[] memory got,) = payroll.getScheduleLines(owner, id);
        assertEq(got.length, 25);
    }

    function test_createScheduleRejectsLengthMismatch() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(1, 0, due, 0), _rs(2), _fill(1, 3));
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        this.rawFor(policyId, _s(1, 0, due, 0), _rs(3), _fill(1, 2));
    }

    function test_createScheduleRejectsRecipientNotOnPolicy() public {
        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = stranger;
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, stranger));
        this.rawFor(policyId, _s(1, 0, due, 0), r, _fill(1, 2));
    }

    function test_createScheduleBlockedWhileCreationPaused() public {
        vm.prank(admin);
        payroll.setScheduleCreationPaused(true);
        vm.expectRevert(VeilPayroll.ScheduleCreationIsPaused.selector);
        this.rawFor(policyId, _s(1, 0, due, 0), _rs(1), _fill(1, 1));

        vm.prank(admin);
        payroll.setScheduleCreationPaused(false);
        assertEq(_simple(1, 0, due, 1, 1e6, true), 1);
    }

    function test_creationPauseDoesNotStopExistingSchedulesOrManagement() public {
        uint256 id = _simple(1, 0, T0, 2, 5e6, true);
        vm.expectEmit(false, false, false, true, address(payroll));
        emit VeilPayroll.ScheduleCreationPaused(true);
        vm.prank(admin);
        payroll.setScheduleCreationPaused(true);
        assertTrue(payroll.schedulesPaused());

        _exec(agent, id, 10); // still runs
        assertEq(_bal(rs[0]), 5e6);
        assertEq(_meta(id).runsDone, 1);

        vm.startPrank(owner);
        payroll.setScheduleActive(id, false); // still manageable
        payroll.setScheduleActive(id, true);
        vm.stopPrank();
    }

    function test_onlyAdminCanPauseScheduleCreation() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, owner));
        payroll.setScheduleCreationPaused(true);
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        payroll.setScheduleCreationPaused(true);
    }

    // ------------------------------------------------------- setScheduleActive

    function test_setScheduleActivePausesAndResumes() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleActiveSet(owner, id, false);
        vm.prank(owner);
        payroll.setScheduleActive(id, false);
        assertFalse(_meta(id).active);
        assertFalse(payroll.isScheduleDue(owner, id));

        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 1);

        vm.prank(owner);
        payroll.setScheduleActive(id, true);
        assertTrue(payroll.isScheduleDue(owner, id));
        _exec(owner, id, 1);
        assertEq(_bal(rs[0]), 1e6);
    }

    function test_setScheduleActiveRevertsForUnknownAndForeignSchedules() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.setScheduleActive(id + 1, false);
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.setScheduleActive(id, false);
        vm.prank(agent);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.setScheduleActive(id, false);
        assertTrue(_meta(id).active);
    }

    function test_completedOnceScheduleCannotBeResumed() public {
        uint256 id = _simple(0, 0, T0, 1, 1e6, true);
        _exec(owner, id, 10);
        assertFalse(_meta(id).active);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NothingToDo.selector);
        payroll.setScheduleActive(id, true);
    }

    function test_endedScheduleCannotBeResumed() public {
        uint256 id = _sched(Sched("p", 1, 0, T0, T0, true), _rs(1), _fill(1e6, 1));
        _exec(owner, id, 10); // next occurrence T0+1d > endAt
        assertFalse(_meta(id).active);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NothingToDo.selector);
        payroll.setScheduleActive(id, true);
    }

    // ----------------------------------------------------------------- delete

    function test_ownerCanDeleteAndEmitsEvent() public {
        uint256 id = _simple(1, 0, T0, 2, 1e6, true);
        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.ScheduleDeleted(owner, id);
        vm.prank(owner);
        payroll.deleteSchedule(id);

        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.getSchedule(owner, id);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.getScheduleLines(owner, id);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.isScheduleDue(owner, id);
    }

    function test_agentAdminAndStrangerCannotDelete() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        address[3] memory who = [agent, admin, stranger];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(who[i]);
            vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
            payroll.deleteSchedule(id);
        }
        assertTrue(_meta(id).exists);
        assertTrue(_meta(id).active);
    }

    function test_deletedScheduleCannotRunOrResume() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.prank(owner);
        payroll.deleteSchedule(id);

        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        _exec(owner, id, 1);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        _exec(agent, id, 1);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.setScheduleActive(id, true);
        assertEq(_bal(rs[0]), 0);
    }

    function test_deleteMidRunDiscardsRemainingLines() public {
        uint256 id = _simple(1, 0, T0, 5, 4e6, true);
        _exec(agent, id, 2); // lines 0 and 1 paid, cursor = 2
        assertEq(_meta(id).cursor, 2);
        vm.prank(owner);
        payroll.deleteSchedule(id);

        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        _exec(agent, id, 10);
        assertEq(_bal(rs[0]), 4e6); // payments already made stay
        assertEq(_bal(rs[1]), 4e6);
        assertEq(_bal(rs[2]), 0);
        assertEq(_bal(rs[4]), 0);
    }

    function test_deletedIdIsNeverReused() public {
        uint256 first = _simple(1, 0, T0, 1, 1e6, true);
        vm.prank(owner);
        payroll.deleteSchedule(first);
        uint256 second = _simple(1, 0, T0, 1, 1e6, true);
        assertEq(first, 1);
        assertEq(second, 2);
        assertEq(payroll.scheduleCount(owner), 2);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.getSchedule(owner, first);
    }

    function test_deleteTwiceReverts() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.startPrank(owner);
        payroll.deleteSchedule(id);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.deleteSchedule(id);
        vm.stopPrank();
    }

    function test_deleteUnknownIdReverts() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.deleteSchedule(1);
    }

    function test_deleteWorksWhilePausedOrPolicyInactiveOrOwnerPaused() public {
        uint256 id = _simple(1, 0, T0, 1, 1e6, true);
        vm.startPrank(owner);
        payroll.setScheduleActive(id, false);
        payroll.setPaused(true);
        payroll.setPolicyActive(policyId, false);
        payroll.deleteSchedule(id);
        vm.stopPrank();
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.getSchedule(owner, id);
    }

    function test_deleteOnlyAffectsTheCallersSchedule() public {
        (address other, uint256 opid) = _newOwner("other", 10e6);
        vm.prank(other);
        payroll.setRecipient(opid, alice, true);
        uint256 mine = _simple(1, 0, T0, 1, 1e6, true);

        // other owner has no schedule with that id; deleting reverts and leaves mine intact
        vm.prank(other);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.deleteSchedule(mine);
        assertTrue(_meta(mine).exists);
    }
}
