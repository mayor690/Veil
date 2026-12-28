// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

contract VeilPayrollAdminTest is VeilPayrollBase {
    address internal newAdmin = makeAddr("newAdmin");

    function _unauthorized(address who) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, who);
    }

    function _rotate() internal {
        vm.prank(admin);
        payroll.transferOwnership(newAdmin);
        vm.prank(newAdmin);
        payroll.acceptOwnership();
    }

    // ------------------------------------------------------ Ownable2Step rotation

    function test_adminIsTheConstructorAdminAndDeployerHoldsNoRole() public view {
        assertEq(payroll.owner(), admin);
        assertEq(payroll.pendingOwner(), address(0));
        assertTrue(payroll.owner() != address(this));
    }

    function test_transferOwnershipOnlyProposesAndEmits() public {
        vm.expectEmit(true, true, false, false, address(payroll));
        emit Ownable2Step.OwnershipTransferStarted(admin, newAdmin);
        vm.prank(admin);
        payroll.transferOwnership(newAdmin);
        assertEq(payroll.owner(), admin);
        assertEq(payroll.pendingOwner(), newAdmin);
    }

    function test_pendingOwnerCannotActBeforeAccepting() public {
        vm.prank(admin);
        payroll.transferOwnership(newAdmin);

        vm.startPrank(newAdmin);
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.proposeFee(10, feeTo);
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.applyFee();
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.setScheduleCreationPaused(true);
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.transferOwnership(stranger);
        vm.stopPrank();

        // the current admin keeps full rights meanwhile
        vm.prank(admin);
        payroll.proposeFee(10, feeTo);
    }

    function test_onlyPendingOwnerCanAccept() public {
        vm.prank(admin);
        payroll.transferOwnership(newAdmin);
        vm.prank(stranger);
        vm.expectRevert(_unauthorized(stranger));
        payroll.acceptOwnership();
        vm.prank(admin);
        vm.expectRevert(_unauthorized(admin));
        payroll.acceptOwnership();
        assertEq(payroll.owner(), admin);
    }

    function test_acceptOwnershipWithoutProposalReverts() public {
        vm.prank(newAdmin);
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.acceptOwnership();
    }

    function test_onlyAdminCanProposeATransfer() public {
        vm.prank(stranger);
        vm.expectRevert(_unauthorized(stranger));
        payroll.transferOwnership(stranger);
        vm.prank(owner);
        vm.expectRevert(_unauthorized(owner));
        payroll.transferOwnership(owner);
    }

    function test_acceptOwnershipMovesRightsAndEmits() public {
        vm.prank(admin);
        payroll.transferOwnership(newAdmin);
        vm.expectEmit(true, true, false, false, address(payroll));
        emit Ownable.OwnershipTransferred(admin, newAdmin);
        vm.prank(newAdmin);
        payroll.acceptOwnership();
        assertEq(payroll.owner(), newAdmin);
        assertEq(payroll.pendingOwner(), address(0));

        vm.prank(newAdmin);
        payroll.proposeFee(30, feeTo);
        vm.prank(newAdmin);
        payroll.setScheduleCreationPaused(true);
        assertTrue(payroll.schedulesPaused());
    }

    function test_oldAdminLosesAllRightsAfterRotation() public {
        _rotate();
        vm.startPrank(admin);
        vm.expectRevert(_unauthorized(admin));
        payroll.proposeFee(10, feeTo);
        vm.expectRevert(_unauthorized(admin));
        payroll.applyFee();
        vm.expectRevert(_unauthorized(admin));
        payroll.setScheduleCreationPaused(true);
        vm.expectRevert(_unauthorized(admin));
        payroll.transferOwnership(admin);
        vm.stopPrank();
    }

    function test_transferringAgainReplacesThePendingOwner() public {
        vm.startPrank(admin);
        payroll.transferOwnership(newAdmin);
        payroll.transferOwnership(stranger);
        vm.stopPrank();
        vm.prank(newAdmin);
        vm.expectRevert(_unauthorized(newAdmin));
        payroll.acceptOwnership();
        vm.prank(stranger);
        payroll.acceptOwnership();
        assertEq(payroll.owner(), stranger);
    }

    function test_renounceOwnershipAlwaysReverts() public {
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.renounceOwnership();
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.renounceOwnership();
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.renounceOwnership();
        assertEq(payroll.owner(), admin);

        _rotate();
        vm.prank(newAdmin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.renounceOwnership();
        assertEq(payroll.owner(), newAdmin);
    }

    // ----------------------------------------------------------- constructor

    function test_constructorRejectsZeroAdminViaOwnable() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new VeilPayroll(address(token), address(0), 0);
    }

    function test_constructorZeroAdminWinsOverOtherBadArguments() public {
        // Ownable's constructor runs first, so its error shows even when the token is bad too.
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new VeilPayroll(address(0), address(0), 8 days);
    }

    function test_constructorRejectsZeroToken() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        new VeilPayroll(address(0), admin, 0);
    }

    function test_constructorRejectsTokenWithoutCode() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        new VeilPayroll(makeAddr("anEoa"), admin, 0);
    }

    function test_constructorRejectsFeeDelayAboveSevenDays() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        new VeilPayroll(address(token), admin, 7 days + 1);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        new VeilPayroll(address(token), admin, type(uint64).max);
    }

    function test_constructorAcceptsDelayBoundsAndSetsGenesisState() public {
        VeilPayroll a = new VeilPayroll(address(token), admin, 0);
        VeilPayroll b = new VeilPayroll(address(token), admin, 7 days);
        assertEq(a.FEE_DELAY(), 0);
        assertEq(b.FEE_DELAY(), 7 days);
        assertEq(address(b.token()), address(token));
        assertEq(b.feeBps(), 0);
        assertFalse(b.schedulesPaused());
    }

    // ------------------------------------------------ admin has no user powers

    function test_adminCannotTouchAnotherUsersPoliciesOrAgentsOrPause() public {
        vm.startPrank(admin);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.setPolicyActive(policyId, false);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.setRecipient(policyId, stranger, true);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.grantPolicyAudit(policyId, admin);
        // setAgent / setPaused act on the caller's own namespace only
        payroll.setAgent(admin, true);
        payroll.setPaused(true);
        vm.stopPrank();

        (bool active,,,,) = payroll.getPolicyMeta(owner, policyId);
        assertTrue(active);
        assertFalse(payroll.isRecipientAllowed(owner, policyId, stranger));
        assertFalse(payroll.isAgent(owner, admin));
        assertFalse(payroll.paused(owner));
    }

    function test_adminCannotUpdateAPolicyOfAnotherOwner() public {
        (externalEuint64 d, externalEuint64 w, externalEuint64 t, bytes memory proof) = _limits(admin, 1, 1, 1);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.updatePolicy(policyId, "hijack", 0, d, w, t, proof);
    }

    function _limits(address caller, uint64 a, uint64 b, uint64 c)
        internal
        returns (externalEuint64, externalEuint64, externalEuint64, bytes memory)
    {
        uint64[] memory v = new uint64[](3);
        v[0] = a;
        v[1] = b;
        v[2] = c;
        (externalEuint64[] memory ext, bytes memory proof) = _enc(caller, v);
        return (ext[0], ext[1], ext[2], proof);
    }

    function test_adminCannotPayOrRunSchedulesOrMoveFunds() public {
        uint256 sid = _simple(1, 0, uint64(block.timestamp), 2, 5e6, true);
        uint256 paid = _pay(owner, alice, 10e6);

        (externalEuint64 enc, bytes memory proof) = encryptUint64(5e6, address(payroll), admin);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.pay(owner, policyId, alice, enc, proof);

        (externalEuint64[] memory ext, bytes memory proof2) = _enc(admin, _fill(1, 1));
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.payMany(owner, policyId, _rs(1), ext, proof2);

        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.executeSchedule(owner, sid, 2);

        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.approvePayment(paid);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.declinePayment(paid);

        assertEq(_bal(owner), OWNER_FUNDS - 10e6);
        assertEq(_bal(admin), 0);
        assertEq(_bal(address(payroll)), 0);
    }

    function test_adminCannotTouchSchedulesOrProofs() public {
        uint256 sid = _simple(1, 0, uint64(block.timestamp), 2, 5e6, true);
        uint256 paid = _pay(owner, alice, 10e6);

        vm.startPrank(admin);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.setScheduleActive(sid, false);
        vm.expectRevert(VeilPayroll.UnknownSchedule.selector);
        payroll.deleteSchedule(sid);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudit(paid, admin);
        uint256[] memory ids = new uint256[](1);
        ids[0] = paid;
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudits(ids, admin, 0);
        vm.stopPrank();

        assertTrue(_meta(sid).active);
        assertEq(_meta(sid).name, "plan");
    }

    function test_adminHasNoRoleOnOwnersFundsEvenAfterRotation() public {
        _rotate();
        vm.prank(newAdmin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.executeSchedule(owner, 1, 1);
    }

    // --------------------------------------------------- schedule creation pause

    function _create(address who) internal returns (uint256) {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(who, _fill(1e6, 1));
        vm.prank(who);
        return payroll.createSchedule(policyId, "later", 1, 0, uint64(block.timestamp), 0, true, _rs(1), ext, proof);
    }

    function test_adminCanPauseCreationOfNewSchedulesAndResume() public {
        vm.expectEmit(false, false, false, true, address(payroll));
        emit VeilPayroll.ScheduleCreationPaused(true);
        vm.prank(admin);
        payroll.setScheduleCreationPaused(true);
        assertTrue(payroll.schedulesPaused());

        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(1e6, 1));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.ScheduleCreationIsPaused.selector);
        payroll.createSchedule(policyId, "later", 1, 0, uint64(block.timestamp), 0, true, _rs(1), ext, proof);

        vm.expectEmit(false, false, false, true, address(payroll));
        emit VeilPayroll.ScheduleCreationPaused(false);
        vm.prank(admin);
        payroll.setScheduleCreationPaused(false);
        assertEq(_create(owner), 1);
    }

    function test_creationPauseOnlyAdmin() public {
        address[3] memory callers = [owner, stranger, agent];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(callers[i]);
            vm.expectRevert(_unauthorized(callers[i]));
            payroll.setScheduleCreationPaused(true);
        }
        assertFalse(payroll.schedulesPaused());
    }

    function test_creationPauseLeavesExistingSchedulesPoliciesAndPaymentsWorking() public {
        uint256 sid = _simple(1, 0, uint64(block.timestamp), 2, 5e6, true);
        vm.prank(admin);
        payroll.setScheduleCreationPaused(true);

        _exec(agent, sid, 2); // runs
        assertEq(_bal(rs[0]), 5e6);
        _pay(owner, alice, 1e6); // pays
        _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, NO_THRESHOLD, _allRecipients()); // new policies fine

        vm.startPrank(owner);
        payroll.setScheduleActive(sid, false); // owner can still manage
        payroll.setScheduleActive(sid, true);
        payroll.deleteSchedule(sid);
        vm.stopPrank();
    }

    // ------------------------------------------------------ recipient validation

    function test_policyRecipientCannotBeThePayrollContract() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.setRecipient(policyId, address(payroll), true);

        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = address(payroll);
        uint64[] memory v = new uint64[](3);
        v[0] = 1e6;
        v[1] = 1e6;
        v[2] = NO_THRESHOLD;
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, v);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.createPolicy("Bad", 0, r, ext[0], ext[1], ext[2], proof);
    }

    function test_policyRecipientCannotBeZeroAddress() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.setRecipient(policyId, address(0), true);
    }

    function test_policyRecipientCannotBePayrollEvenToDisable() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.setRecipient(policyId, address(payroll), false);
    }

    // ---------------------------------------------------------- approvePayment

    function _held() internal returns (uint256 pid, uint256 id) {
        pid = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, 50e6, _allRecipients());
        id = _payAs(owner, owner, pid, alice, 80e6);
        assertEq(_pending(id), 80e6);
    }

    function test_approvePaymentRevertsWithOwnerPausedAndStaysApprovable() public {
        (, uint256 id) = _held();
        vm.prank(owner);
        payroll.setPaused(true);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.OwnerPaused.selector);
        payroll.approvePayment(id);
        assertEq(_bal(alice), 0);
        assertEq(_pending(id), 80e6);

        vm.prank(owner);
        payroll.setPaused(false);
        vm.prank(owner);
        payroll.approvePayment(id);
        assertEq(_bal(alice), 80e6);
    }

    function test_approvePaymentRevertsWithRecipientNotAllowedWhenRemoved() public {
        (uint256 pid, uint256 id) = _held();
        vm.prank(owner);
        payroll.setRecipient(pid, alice, false);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, alice));
        payroll.approvePayment(id);
        assertEq(_bal(alice), 0);
        assertEq(_bal(owner), OWNER_FUNDS);
        assertEq(_pending(id), 80e6);

        vm.prank(owner);
        payroll.setRecipient(pid, alice, true); // re-allowed: approvable again
        vm.prank(owner);
        payroll.approvePayment(id);
        assertEq(_bal(alice), 80e6);
    }

    function test_declinePaymentStillWorksWhileOwnerIsPaused() public {
        (, uint256 id) = _held();
        vm.prank(owner);
        payroll.setPaused(true);

        vm.expectEmit(true, true, false, true, address(payroll));
        emit VeilPayroll.PaymentResolved(id, owner, false);
        vm.prank(owner);
        payroll.declinePayment(id);

        (,,,,, bool resolved,,) = payroll.getPayment(id);
        assertTrue(resolved);
        assertEq(_pending(id), 0);
        assertEq(_bal(alice), 0);
        assertEq(_bal(owner), OWNER_FUNDS);
    }

    function test_declinePaymentStillWorksWhenRecipientWasRemoved() public {
        (uint256 pid, uint256 id) = _held();
        vm.prank(owner);
        payroll.setRecipient(pid, alice, false);
        vm.prank(owner);
        payroll.declinePayment(id);
        assertEq(_pending(id), 0);
    }
}
