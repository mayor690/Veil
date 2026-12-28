// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {MockConfidentialToken} from "./mocks/MockConfidentialToken.sol";

/// @dev Shared fixture for the v2 suites. No test functions live here.
abstract contract VeilPayrollBase is TestFhevm {
    struct Sched {
        string name;
        uint8 cadence;
        uint8 anchorDay;
        uint64 firstDue;
        uint64 endAt;
        bool catchUp;
    }

    VeilPayroll internal payroll;
    MockConfidentialToken internal token;

    address internal admin = makeAddr("admin");
    address internal owner;
    uint256 internal ownerPk;
    address internal agent = makeAddr("agent");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal auditor = makeAddr("auditor");
    address internal stranger = makeAddr("stranger");
    address internal feeTo = makeAddr("feeTo");
    address[10] internal rs; // extra recipients r0..r9

    uint64 internal constant DAY_LIMIT = 1_000_000e6;
    uint64 internal constant WEEK_LIMIT = 10_000_000e6;
    uint64 internal constant NO_THRESHOLD = type(uint64).max;
    uint64 internal constant FEE_DELAY = 1 days;
    uint64 internal constant OWNER_FUNDS = 100_000_000e6;
    uint64 internal constant T0 = 1704067200; // 2024-01-01 00:00:00 UTC

    uint256 internal policyId;

    function setUp() public virtual override {
        super.setUp();
        FHE.setCoprocessor(ZamaConfig.getBscCoprocessorConfig());
        disableHCULimits(); // a forge test is one transaction; multi-line runs would exceed the per-tx caps
        vm.warp(T0);

        (owner, ownerPk) = makeAddrAndKey("owner");
        for (uint256 i = 0; i < 10; i++) {
            rs[i] = makeAddr(string.concat("r", vm.toString(i)));
        }

        token = new MockConfidentialToken();
        payroll = new VeilPayroll(address(token), admin, FEE_DELAY);

        token.mintTo(owner, OWNER_FUNDS);
        vm.startPrank(owner);
        token.setOperator(address(payroll), type(uint48).max);
        payroll.setAgent(agent, true);
        vm.stopPrank();

        policyId = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, NO_THRESHOLD, _allRecipients());
    }

    // ---------------------------------------------------------------- helpers

    function _allRecipients() internal view returns (address[] memory r) {
        r = new address[](13);
        r[0] = alice;
        r[1] = bob;
        r[2] = carol;
        for (uint256 i = 0; i < 10; i++) r[3 + i] = rs[i];
    }

    /// @dev First n of rs[] as a memory array.
    function _rs(uint256 n) internal view returns (address[] memory r) {
        r = new address[](n);
        for (uint256 i = 0; i < n; i++) r[i] = rs[i];
    }

    function _fill(uint64 v, uint256 n) internal pure returns (uint64[] memory a) {
        a = new uint64[](n);
        for (uint256 i = 0; i < n; i++) a[i] = v;
    }

    function _newPolicy(address who, uint64 daily, uint64 weekly, uint64 threshold, address[] memory r)
        internal
        returns (uint256 id)
    {
        EncryptedInput memory e = encryptValues(tvUint64(daily), tvUint64(weekly), tvUint64(threshold), address(payroll), who);
        vm.prank(who);
        id = payroll.createPolicy("Team", 0, r, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
    }

    /// @dev A fresh funded owner with the operator approval and a wide-open policy.
    function _newOwner(string memory label, uint64 funds) internal returns (address who, uint256 pid) {
        who = makeAddr(label);
        if (funds != 0) token.mintTo(who, funds);
        vm.prank(who);
        token.setOperator(address(payroll), type(uint48).max);
        pid = _newPolicy(who, type(uint64).max, type(uint64).max, NO_THRESHOLD, _allRecipients());
    }

    function _clear(euint64 h) internal returns (uint64) {
        if (euint64.unwrap(h) == 0) return 0;
        (bool ok, uint64 v) = tryPlaintextOf(h);
        return ok ? v : 0;
    }

    function _bal(address who) internal returns (uint64) {
        return _clear(token.confidentialBalanceOf(who));
    }

    function _enc(address caller, uint64[] memory amts) internal returns (externalEuint64[] memory ext, bytes memory proof) {
        TypedValue[] memory tv = new TypedValue[](amts.length);
        for (uint256 i = 0; i < amts.length; i++) tv[i] = tvUint64(amts[i]);
        EncryptedInput memory e = encryptValues(tv, address(payroll), caller);
        ext = new externalEuint64[](amts.length);
        for (uint256 i = 0; i < amts.length; i++) ext[i] = e.externalEuint64At(i);
        proof = e.inputProof();
    }

    function _payAs(address caller, address who, uint256 pid, address to, uint64 amount) internal returns (uint256 id) {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(amount, address(payroll), caller);
        vm.prank(caller);
        id = payroll.pay(who, pid, to, enc, proof);
    }

    function _pay(address caller, address to, uint64 amount) internal returns (uint256) {
        return _payAs(caller, owner, policyId, to, amount);
    }

    function _payManyAs(address caller, address who, uint256 pid, address[] memory r, uint64[] memory a)
        internal
        returns (uint256[] memory ids)
    {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(caller, a);
        vm.prank(caller);
        ids = payroll.payMany(who, pid, r, ext, proof);
    }

    function _payMany(address caller, address[] memory r, uint64[] memory a) internal returns (uint256[] memory) {
        return _payManyAs(caller, owner, policyId, r, a);
    }

    function _sent(uint256 id) internal returns (uint64) {
        (,,,,,, euint64 sent,) = payroll.getPayment(id);
        return _clear(sent);
    }

    function _pending(uint256 id) internal returns (uint64) {
        (,,,,,,, euint64 pending) = payroll.getPayment(id);
        return _clear(pending);
    }

    function _spent(address who, uint256 pid) internal returns (uint64 day, uint64 week) {
        (,,, euint64 sd, euint64 sw) = payroll.getPolicyHandles(who, pid);
        return (_clear(sd), _clear(sw));
    }

    // -------------------------------------------------------------- schedules

    function _sched(Sched memory s, address[] memory r, uint64[] memory a) internal returns (uint256 id) {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, a);
        vm.prank(owner);
        id = payroll.createSchedule(policyId, s.name, s.cadence, s.anchorDay, s.firstDue, s.endAt, s.catchUp, r, ext, proof);
    }

    /// @dev n lines of `amount` to rs[0..n), no end, catch-up on, anchor day 0 unless monthly.
    function _simple(uint8 cadence, uint8 anchorDay, uint64 firstDue, uint256 n, uint64 amount, bool catchUp)
        internal
        returns (uint256)
    {
        return _sched(Sched("plan", cadence, anchorDay, firstDue, 0, catchUp), _rs(n), _fill(amount, n));
    }

    function _exec(address caller, uint256 id, uint256 maxLines) internal {
        vm.prank(caller);
        payroll.executeSchedule(owner, id, maxLines);
    }

    function _meta(uint256 id) internal view returns (VeilPayroll.ScheduleMeta memory) {
        return payroll.getSchedule(owner, id);
    }

    // ------------------------------------------------------------------- misc

    /// @dev Propose, wait out the delay and apply. Advances block.timestamp by FEE_DELAY.
    function _setFee(uint16 bps, address to) internal {
        vm.prank(admin);
        payroll.proposeFee(bps, to);
        skip(FEE_DELAY);
        vm.prank(admin);
        payroll.applyFee();
    }

    /// @dev Unix seconds of a UTC civil date at 00:00:00 (days-from-civil algorithm).
    function _ts(uint256 y, uint256 m, uint256 d) internal pure returns (uint64) {
        if (m <= 2) y -= 1;
        uint256 era = y / 400;
        uint256 yoe = y - era * 400;
        uint256 doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
        uint256 doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        return uint64((era * 146097 + doe - 719468) * 1 days);
    }
}
