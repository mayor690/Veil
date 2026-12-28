// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

/// nextDue arithmetic for every cadence: fixed intervals, monthly civil-date math, catch-up on/off.
contract VeilPayrollCadenceTest is VeilPayrollBase {
    uint256 internal constant HALF_DAY = 12 hours;

    /// @dev Create a 1-line schedule at `first` (warping there first), run it once, return its id.
    function _runFirst(uint8 cadence, uint8 anchor, uint64 first, bool catchUp) internal returns (uint256 id) {
        vm.warp(first);
        id = _simple(cadence, anchor, first, 1, 1e6, catchUp);
        _exec(owner, id, 10);
    }

    function _next(uint256 id) internal view returns (uint64) {
        return _meta(id).nextDue;
    }

    /// @dev Run on-time occurrences back to back, return the nextDue after each.
    function _monthlyChain(uint8 anchor, uint64 first, uint256 n) internal returns (uint64[] memory dues) {
        vm.warp(first);
        uint256 id = _simple(4, anchor, first, 1, 1e6, true);
        dues = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            vm.warp(i == 0 ? first : dues[i - 1]);
            _exec(owner, id, 10);
            dues[i] = _next(id);
        }
    }

    function test_tsHelperMatchesKnownTimestamps() public pure {
        assertEq(_ts(2024, 1, 1), 1704067200);
        assertEq(_ts(1970, 1, 1), 0);
        assertEq(_ts(2024, 2, 29), 1709164800);
        assertEq(_ts(2000, 3, 1), 951868800);
    }

    // ---------------------------------------------------- fixed intervals

    function test_dailyAdvancesOneDay() public {
        uint256 id = _runFirst(1, 0, T0 + 6 hours, true);
        assertEq(_next(id), T0 + 6 hours + 1 days);
    }

    function test_weeklyAdvancesSevenDays() public {
        uint256 id = _runFirst(2, 0, T0, true);
        assertEq(_next(id), T0 + 7 days);
    }

    function test_biweeklyAdvancesFourteenDays() public {
        uint256 id = _runFirst(3, 0, T0, true);
        assertEq(_next(id), T0 + 14 days);
    }

    function test_onceNeverSchedulesAnotherOccurrence() public {
        uint256 id = _runFirst(0, 0, T0, true);
        assertEq(_next(id), T0);
        assertFalse(_meta(id).active);
        assertFalse(payroll.isScheduleDue(owner, id));
    }

    function test_catchUpTrueKeepsGridAfterLateRun() public {
        uint8[3] memory cadences = [1, 2, 3];
        uint64[3] memory interval = [uint64(1 days), 7 days, 14 days];
        for (uint256 i = 0; i < 3; i++) {
            vm.warp(T0);
            uint256 id = _simple(cadences[i], 0, T0, 1, 1e6, true);
            vm.warp(T0 + interval[i] * 5 / 2);
            _exec(owner, id, 10);
            assertEq(_next(id), T0 + interval[i], "catch-up advances one interval from the due time");
            assertTrue(payroll.isScheduleDue(owner, id));
        }
    }

    function test_catchUpFalseSkipsToNextFutureGridPoint() public {
        uint8[3] memory cadences = [1, 2, 3];
        uint64[3] memory interval = [uint64(1 days), 7 days, 14 days];
        for (uint256 i = 0; i < 3; i++) {
            vm.warp(T0);
            uint256 id = _simple(cadences[i], 0, T0, 1, 1e6, false);
            vm.warp(T0 + interval[i] * 5 / 2); // between grid points 2 and 3
            _exec(owner, id, 10);
            assertEq(_next(id), T0 + interval[i] * 3);
            assertFalse(payroll.isScheduleDue(owner, id));
        }
    }

    function testFuzz_fixedCadenceNeverRunsEarlyOrTwice(uint8 cadenceSeed, uint32 lead, uint32 late, bool catchUp) public {
        uint8 cadence = uint8(bound(cadenceSeed, 1, 3));
        uint64 interval = cadence == 1 ? 1 days : (cadence == 2 ? 7 days : 14 days);
        uint64 first = T0 + uint64(bound(lead, 0, 30 days));
        uint256 id = _simple(cadence, 0, first, 1, 1e6, catchUp);

        if (first > T0) {
            vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
            _exec(owner, id, 10); // never early
        }
        uint256 lateBy = bound(late, 0, 4 * uint256(interval) + 7);
        vm.warp(first + lateBy);

        uint256 runs;
        for (uint256 i = 0; i < 6 && payroll.isScheduleDue(owner, id); i++) {
            uint64 dueBefore = _next(id);
            assertLe(dueBefore, block.timestamp);
            assertEq((dueBefore - first) % interval, 0);
            _exec(owner, id, 10);
            runs++;
            assertGt(_next(id), dueBefore, "nextDue strictly increases");
        }
        assertFalse(payroll.isScheduleDue(owner, id), "no occurrence left to run");
        assertGt(_next(id), block.timestamp);
        assertEq((_next(id) - first) % interval, 0, "stays on the original grid");
        assertEq(_meta(id).runsDone, runs);
        assertEq(_bal(rs[0]), uint64(runs) * 1e6, "exactly one payment per run");
        if (!catchUp) assertEq(runs, 1);
        else assertEq(runs, lateBy / interval + 1);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(owner, id, 10);
    }

    // ------------------------------------------------------------ monthly

    function test_monthlyKeepsAnchorDayAndTimeOfDay() public {
        uint64 first = _ts(2024, 1, 15) + 9 hours + 30 minutes;
        uint64[] memory d = _monthlyChain(15, first, 3);
        assertEq(d[0], _ts(2024, 2, 15) + 9 hours + 30 minutes);
        assertEq(d[1], _ts(2024, 3, 15) + 9 hours + 30 minutes);
        assertEq(d[2], _ts(2024, 4, 15) + 9 hours + 30 minutes);
    }

    function test_monthlyRollsOverTheYear() public {
        uint64[] memory d = _monthlyChain(10, _ts(2024, 11, 10), 3);
        assertEq(d[0], _ts(2024, 12, 10));
        assertEq(d[1], _ts(2025, 1, 10));
        assertEq(d[2], _ts(2025, 2, 10));
    }

    function test_monthlyDay28InLeapYearGoesToFeb28ThenMar28() public {
        uint64[] memory d = _monthlyChain(28, _ts(2024, 1, 28), 2);
        assertEq(d[0], _ts(2024, 2, 28));
        assertEq(d[1], _ts(2024, 3, 28));
        assertEq(d[1] - d[0], 29 days, "leap February has 29 days");
    }

    function test_monthlyDay28InCommonYearGoesToFeb28ThenMar28() public {
        uint64[] memory d = _monthlyChain(28, _ts(2023, 1, 28), 2);
        assertEq(d[0], _ts(2023, 2, 28));
        assertEq(d[1], _ts(2023, 3, 28));
        assertEq(d[1] - d[0], 28 days);
    }

    function test_monthlyDay1AcrossLeapFebruary() public {
        uint64[] memory d = _monthlyChain(1, _ts(2024, 1, 1), 3);
        assertEq(d[0], _ts(2024, 2, 1));
        assertEq(d[1], _ts(2024, 3, 1));
        assertEq(d[1] - d[0], 29 days);
        assertEq(d[2], _ts(2024, 4, 1));
    }

    function test_monthlyCenturyYearRules() public {
        // 2100 is not a leap year (divisible by 100, not 400): Feb has 28 days.
        uint64[] memory d = _monthlyChain(28, _ts(2100, 2, 28), 1);
        assertEq(d[0], _ts(2100, 3, 28));
        assertEq(d[0] - _ts(2100, 2, 28), 28 days);
        d = _monthlyChain(1, _ts(2100, 2, 1), 1);
        assertEq(d[0] - _ts(2100, 2, 1), 28 days);
        // 2000 was a leap year (divisible by 400): Feb has 29 days.
        d = _monthlyChain(1, _ts(2000, 2, 1), 1);
        assertEq(d[0] - _ts(2000, 2, 1), 29 days);
    }

    function test_monthlyCatchUpTrueRunsEachMissedMonth() public {
        uint64 first = _ts(2024, 1, 15);
        vm.warp(first);
        uint256 id = _simple(4, 15, first, 1, 1e6, true);
        vm.warp(_ts(2024, 4, 20));
        for (uint256 i = 0; i < 4; i++) {
            _exec(owner, id, 10); // Jan, Feb, Mar, Apr
        }
        assertEq(_meta(id).runsDone, 4);
        assertEq(_next(id), _ts(2024, 5, 15));
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(owner, id, 10);
    }

    function test_monthlyCatchUpFalseSkipsToNextFutureMonth() public {
        uint64 first = _ts(2024, 1, 15);
        vm.warp(first);
        uint256 id = _simple(4, 15, first, 1, 1e6, false);
        vm.warp(_ts(2024, 4, 20));
        _exec(owner, id, 10);
        assertEq(_meta(id).runsDone, 1);
        assertEq(_next(id), _ts(2024, 5, 15));
    }

    function test_monthlyCatchUpFalseLandsOnThisMonthIfStillAhead() public {
        uint64 first = _ts(2024, 1, 15);
        vm.warp(first);
        uint256 id = _simple(4, 15, first, 1, 1e6, false);
        vm.warp(_ts(2024, 4, 10));
        _exec(owner, id, 10);
        assertEq(_next(id), _ts(2024, 4, 15));
    }

    function test_monthlyCatchUpFalseExactlyOnAnchorMovesToNextMonth() public {
        uint64 first = _ts(2024, 1, 15);
        vm.warp(first);
        uint256 id = _simple(4, 15, first, 1, 1e6, false);
        vm.warp(_ts(2024, 4, 15));
        _exec(owner, id, 10);
        assertEq(_next(id), _ts(2024, 5, 15));
    }

    function test_monthlyCatchUpFalseAcrossYearEnd() public {
        uint64 first = _ts(2024, 10, 5);
        vm.warp(first);
        uint256 id = _simple(4, 5, first, 1, 1e6, false);
        vm.warp(_ts(2025, 1, 20));
        _exec(owner, id, 10);
        assertEq(_next(id), _ts(2025, 2, 5));
    }

    function test_monthlyEndAtStopsAfterLastMonth() public {
        uint64 first = _ts(2024, 1, 15);
        vm.warp(first);
        uint256 id = _sched(Sched("m", 4, 15, first, _ts(2024, 3, 15), true), _rs(1), _fill(1e6, 1));
        vm.warp(_ts(2024, 6, 1));
        for (uint256 i = 0; i < 3; i++) {
            _exec(owner, id, 10);
        }
        assertEq(_meta(id).runsDone, 3);
        assertFalse(_meta(id).active);
        vm.expectRevert(VeilPayroll.ScheduleInactive.selector);
        _exec(owner, id, 10);
    }

    function testFuzz_monthlyNextDueIsSameAnchorDayNextMonth(uint8 anchorSeed, uint16 yearSeed, uint8 monthSeed, uint32 secs)
        public
    {
        uint8 anchor = uint8(bound(anchorSeed, 1, 28));
        uint256 year = bound(yearSeed, 2024, 2200);
        uint256 month = bound(monthSeed, 1, 12);
        uint64 tod = uint64(bound(secs, 0, 1 days - 1));
        uint64 first = _ts(year, month, anchor) + tod;

        vm.warp(first);
        uint256 id = _simple(4, anchor, first, 1, 1e6, true);
        _exec(owner, id, 10);

        uint256 ny = month == 12 ? year + 1 : year;
        uint256 nm = month == 12 ? 1 : month + 1;
        assertEq(_next(id), _ts(ny, nm, anchor) + tod);
        assertGt(_next(id) - first, 27 days);
        assertLt(_next(id) - first, 32 days);
        assertEq(_meta(id).runsDone, 1);
        vm.expectRevert(VeilPayroll.ScheduleNotDue.selector);
        _exec(owner, id, 10);
    }
}
