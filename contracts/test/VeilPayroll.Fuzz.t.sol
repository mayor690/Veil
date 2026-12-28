// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

/// @dev Fee-math edge cases (fresh owner funded with exactly type(uint64).max, wide-open policy).
contract VeilPayrollFeeMathTest is VeilPayrollBase {
    uint64 internal constant MAX = type(uint64).max;

    address internal who;
    uint256 internal pid;

    function setUp() public override {
        super.setUp();
        (who, pid) = _newOwner("edge", MAX);
    }

    /// @dev Sets the fee, pays `amount` once and checks every property of the result.
    function _checkOne(uint64 amount, uint16 bps) internal {
        _setFee(bps, feeTo);
        uint256 id = _payAs(who, who, pid, alice, amount);

        uint64 fee = (amount / 10_000) * bps;
        bool fits = uint256(amount) + uint256(fee) <= uint256(MAX);

        uint64 got = _bal(alice);
        uint64 feeGot = _bal(feeTo);
        uint64 left = _bal(who);

        if (fits) {
            assertEq(got, amount, "recipient gets exactly the principal");
            assertEq(feeGot, fee, "fee = floor(amount/10000)*bps");
            assertEq(left, MAX - amount - fee, "owner pays principal + fee");
        } else {
            assertEq(got, 0, "principal + fee does not fit: nothing moves");
            assertEq(feeGot, 0, "no fee without a payment");
            assertEq(left, MAX, "owner untouched");
        }
        // conservation, and nothing rests in the payroll contract
        assertEq(uint256(got) + uint256(feeGot) + uint256(left), uint256(MAX));
        assertEq(_bal(address(payroll)), 0);
        // payment.sent excludes the fee, spend counters include it
        assertEq(_sent(id), got);
        (uint64 day, uint64 week) = _spent(who, pid);
        assertEq(uint256(day), uint256(got) + uint256(feeGot));
        assertEq(uint256(week), uint256(got) + uint256(feeGot));
        // the fee never exceeds 1% of the principal
        assertLe(uint256(feeGot) * 100, uint256(got));
    }

    function _sweepBps(uint64 amount) internal {
        for (uint16 bps = 0; bps <= 100; bps++) {
            uint256 snap = vm.snapshotState();
            _checkOne(amount, bps);
            vm.revertToState(snap);
        }
    }

    function test_feeEdgeAmountZeroForEveryBps() public {
        _sweepBps(0);
    }

    function test_feeEdgeAmountOneForEveryBps() public {
        _sweepBps(1);
    }

    function test_feeEdgeAmount9999ForEveryBps() public {
        _sweepBps(9999);
    }

    function test_feeEdgeAmount10000ForEveryBps() public {
        _sweepBps(10_000);
    }

    function test_feeEdgeAmountMaxUint64ForEveryBps() public {
        _sweepBps(MAX);
    }

    function test_maxAmountWithoutFeeMovesEverythingAndWithFeeMovesNothing() public {
        _checkOne(MAX, 0);
        assertEq(_bal(alice), MAX);
    }

    function test_maxAmountWithAFeeIsRefusedNotReverted() public {
        _checkOne(MAX, 1);
        assertEq(_bal(alice), 0);
        assertEq(_bal(who), MAX);
    }

    function testFuzz_feeMathNeverOverflowsOrReverts(uint64 amount, uint16 bpsSeed, uint8 sel) public {
        uint16 bps = uint16(bound(bpsSeed, 0, 100));
        uint64[6] memory edges = [uint64(0), 1, 9999, 10_000, MAX, MAX - 1];
        uint64 a = sel % 8 < 6 ? edges[sel % 8] : amount;
        _checkOne(a, bps);
    }

    function testFuzz_feeFloorsPerPaymentAndSplitIsIndependentOfBatching(uint64 amount, uint16 bpsSeed) public {
        uint16 bps = uint16(bound(bpsSeed, 1, 100));
        amount = uint64(bound(amount, 0, 1_000_000_000e6));
        _setFee(bps, feeTo);
        // two payments of `amount` charge 2 * floor(amount/10000)*bps, not floor(2*amount/10000)*bps
        _payAs(who, who, pid, alice, amount);
        _payAs(who, who, pid, bob, amount);
        uint64 fee = (amount / 10_000) * bps;
        assertEq(_bal(feeTo), 2 * fee);
        assertEq(_bal(alice), amount);
        assertEq(_bal(bob), amount);
        assertEq(_bal(address(payroll)), 0);
    }
}

/// @dev Stateful: after arbitrary pay / payMany / executeSchedule / fee changes, the payroll
/// contract never rests on confidential tokens and the owner's funds are conserved.
contract VeilPayrollRestInvariantTest is VeilPayrollBase {
    uint256 internal scheduleId;

    function setUp() public override {
        super.setUp();
        scheduleId = _simple(1, 0, T0, 5, 7e6, true); // daily, 5 lines, catch-up on

        targetContract(address(this));
        bytes4[] memory sels = new bytes4[](4);
        sels[0] = this.act_pay.selector;
        sels[1] = this.act_payMany.selector;
        sels[2] = this.act_executeSchedule.selector;
        sels[3] = this.act_setFee.selector;
        targetSelector(FuzzSelector({addr: address(this), selectors: sels}));
    }

    // ------------------------------------------------------------ actions

    function act_pay(uint8 recipientSeed, uint64 amount, bool byAgent) external {
        amount = uint64(bound(amount, 0, 3_000e6));
        address caller = byAgent ? agent : owner;
        address to = _allRecipients()[recipientSeed % 13];
        EncIn memory e = _encOne(caller, amount);
        vm.prank(caller);
        try payroll.pay(owner, policyId, to, e.ext, e.proof) {} catch {}
    }

    function act_payMany(uint8 countSeed, uint64 amountSeed, bool byAgent) external {
        uint256 n = bound(countSeed, 1, 10);
        address caller = byAgent ? agent : owner;
        uint64[] memory amts = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            amts[i] = uint64(bound(uint256(keccak256(abi.encode(amountSeed, i))), 0, 2_000e6));
        }
        (externalEuint64[] memory ext, bytes memory proof) = _enc(caller, amts);
        vm.prank(caller);
        try payroll.payMany(owner, policyId, _rs(n), ext, proof) {} catch {}
    }

    function act_executeSchedule(uint8 maxLinesSeed, bool nextDay) external {
        if (nextDay) skip(1 days);
        uint256 maxLines = bound(maxLinesSeed, 1, 10);
        vm.prank(agent);
        try payroll.executeSchedule(owner, scheduleId, maxLines) {} catch {}
    }

    function act_setFee(uint16 bpsSeed) external {
        uint16 bps = uint16(bound(bpsSeed, 0, 100));
        _setFee(bps, feeTo);
    }

    /// @dev Guards against a vacuous invariant: the actions really move funds (no silent reverts).
    function test_actionsReallyMoveFunds() public {
        this.act_setFee(100);
        this.act_pay(0, 100e6, false); // alice
        assertEq(_bal(alice), 100e6);
        assertEq(_bal(feeTo), 1e6);

        this.act_payMany(0, 7, true);
        assertGt(_bal(rs[0]), 0);

        this.act_executeSchedule(10, true);
        assertEq(_meta(scheduleId).runsDone, 1);
        assertGe(_bal(rs[4]), 7e6);
        assertEq(_bal(address(payroll)), 0);
    }

    // --------------------------------------------------------------- invariants

    /// forge-config: default.invariant.runs = 24
    /// forge-config: default.invariant.depth = 24
    function invariant_PayrollHoldsNoConfidentialTokensAtRest() public {
        assertEq(_bal(address(payroll)), 0);
    }

    /// forge-config: default.invariant.runs = 24
    /// forge-config: default.invariant.depth = 24
    function invariant_OwnerFundsAreConservedAcrossOwnerRecipientsAndFeeRecipient() public {
        uint256 total = uint256(_bal(owner)) + _bal(feeTo) + _bal(agent) + _bal(address(payroll));
        address[] memory r = _allRecipients();
        for (uint256 i = 0; i < r.length; i++) {
            total += _bal(r[i]);
        }
        assertEq(total, OWNER_FUNDS);
    }

    // ------------------------------------------------------------------ helper

    struct EncIn {
        externalEuint64 ext;
        bytes proof;
    }

    function _encOne(address caller, uint64 amount) internal returns (EncIn memory e) {
        (e.ext, e.proof) = encryptUint64(amount, address(payroll), caller);
    }
}
