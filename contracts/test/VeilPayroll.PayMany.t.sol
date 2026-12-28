// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

contract VeilPayrollPayManyTest is VeilPayrollBase {
    function _recips3() internal view returns (address[] memory r) {
        r = new address[](3);
        r[0] = alice;
        r[1] = bob;
        r[2] = carol;
    }

    function _amts3(uint64 a, uint64 b, uint64 c) internal pure returns (uint64[] memory x) {
        x = new uint64[](3);
        x[0] = a;
        x[1] = b;
        x[2] = c;
    }

    function test_payManyPaysEveryRecipientAndReturnsIdsInOrder() public {
        uint256 before = payroll.paymentCount();
        uint256[] memory ids = _payMany(owner, _recips3(), _amts3(10e6, 20e6, 30e6));
        assertEq(ids.length, 3);
        assertEq(ids[0], before + 1);
        assertEq(ids[1], before + 2);
        assertEq(ids[2], before + 3);
        assertEq(_bal(alice), 10e6);
        assertEq(_bal(bob), 20e6);
        assertEq(_bal(carol), 30e6);
        assertEq(_bal(owner), OWNER_FUNDS - 60e6);
        assertEq(_sent(ids[1]), 20e6);
        (uint64 day, uint64 week) = _spent(owner, policyId);
        assertEq(day, 60e6);
        assertEq(week, 60e6);
    }

    function test_payManyRecordsPaymentDetails() public {
        uint256[] memory ids = _payMany(agent, _recips3(), _amts3(1e6, 2e6, 3e6));
        for (uint256 i = 0; i < 3; i++) {
            (address o, address submitter, address recipient, uint256 pid,, bool resolved,,) = payroll.getPayment(ids[i]);
            assertEq(o, owner);
            assertEq(submitter, agent);
            assertEq(recipient, _recips3()[i]);
            assertEq(pid, policyId);
            assertFalse(resolved);
        }
    }

    function test_payManyEmitsPaymentSubmittedPerLine() public {
        address[] memory r = _recips3();
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1e6, 2e6, 3e6));
        uint256 c = payroll.paymentCount();
        for (uint256 i = 0; i < 3; i++) {
            vm.expectEmit(true, true, true, true, address(payroll));
            emit VeilPayroll.PaymentSubmitted(c + 1 + i, owner, policyId, r[i], owner);
        }
        vm.prank(owner);
        payroll.payMany(owner, policyId, r, ext, proof);
    }

    function test_payManyAcceptsExactlyTenRecipients() public {
        uint256[] memory ids = _payMany(owner, _rs(10), _fill(5e6, 10));
        assertEq(ids.length, 10);
        for (uint256 i = 0; i < 10; i++) {
            assertEq(_bal(rs[i]), 5e6);
        }
        assertEq(_bal(address(payroll)), 0);
    }

    function test_payManyRevertsAboveTen() public {
        address[] memory r = new address[](11);
        for (uint256 i = 0; i < 10; i++) r[i] = rs[i];
        r[10] = alice;
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(1e6, 11));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.payMany(owner, policyId, r, ext, proof);
    }

    function test_payManyRevertsOnEmptyBatch() public {
        address[] memory r = new address[](0);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(1, 1));
        externalEuint64[] memory none = new externalEuint64[](0);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.payMany(owner, policyId, r, none, proof);
        ext; // silence unused
    }

    function test_payManyRevertsOnLengthMismatch() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(1e6, 3));
        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = bob;
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.payMany(owner, policyId, r, ext, proof);

        (ext, proof) = _enc(owner, _fill(1e6, 2));
        r = _recips3();
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.payMany(owner, policyId, r, ext, proof);
    }

    function test_payManyRevertsWhenAnyRecipientNotAllowedAndMovesNothing() public {
        address[] memory r = _recips3();
        r[2] = stranger;
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1e6, 1e6, 1e6));
        uint256 c = payroll.paymentCount();
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, stranger));
        payroll.payMany(owner, policyId, r, ext, proof);
        assertEq(payroll.paymentCount(), c);
        assertEq(_bal(alice), 0);
    }

    function test_payManyRevertsWhenRecipientRemoved() public {
        vm.prank(owner);
        payroll.setRecipient(policyId, bob, false);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1e6, 1e6, 1e6));
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, bob));
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyRevertsWhenOwnerPaused() public {
        vm.prank(owner);
        payroll.setPaused(true);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1, 1, 1));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.OwnerPaused.selector);
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyRevertsWhenPolicyInactive() public {
        vm.prank(owner);
        payroll.setPolicyActive(policyId, false);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1, 1, 1));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.PolicyInactive.selector);
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyRevertsWhenUnknownPolicy() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1, 1, 1));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.payMany(owner, 99, _recips3(), ext, proof);
    }

    function test_payManyRevertsWhenNotOperator() public {
        vm.prank(owner);
        token.setOperator(address(payroll), 0);
        skip(1);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1, 1, 1));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NotOperator.selector);
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyRevertsForStrangerAndRemovedAgent() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(stranger, _amts3(1, 1, 1));
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.payMany(owner, policyId, _recips3(), ext, proof);

        vm.prank(owner);
        payroll.setAgent(agent, false);
        (ext, proof) = _enc(agent, _amts3(1, 1, 1));
        vm.prank(agent);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyByAgentChargesTheOwner() public {
        token.mintTo(agent, 7e6);
        _payMany(agent, _recips3(), _amts3(10e6, 10e6, 10e6));
        assertEq(_bal(owner), OWNER_FUNDS - 30e6);
        assertEq(_bal(agent), 7e6);
        assertEq(_bal(alice), 10e6);
    }

    function test_payManyInputBoundToCaller() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _amts3(1, 1, 1));
        vm.prank(agent);
        vm.expectRevert();
        payroll.payMany(owner, policyId, _recips3(), ext, proof);
    }

    function test_payManyLimitsApplyAcrossTheBatch() public {
        // daily 100, weekly big, no threshold: the 3rd line no longer fits and settles zero (no revert).
        uint256 pid = _newPolicy(owner, 100e6, WEEK_LIMIT, NO_THRESHOLD, _allRecipients());
        uint256[] memory ids = _payManyAs(owner, owner, pid, _recips3(), _amts3(60e6, 30e6, 30e6));
        assertEq(_bal(alice), 60e6);
        assertEq(_bal(bob), 30e6);
        assertEq(_bal(carol), 0);
        assertEq(_sent(ids[2]), 0);
        (uint64 day,) = _spent(owner, pid);
        assertEq(day, 90e6);
    }

    function test_payManyHoldsLinesAboveThreshold() public {
        uint256 pid = _newPolicy(owner, DAY_LIMIT, WEEK_LIMIT, 50e6, _allRecipients());
        uint256[] memory ids = _payManyAs(owner, owner, pid, _recips3(), _amts3(10e6, 80e6, 20e6));
        assertEq(_sent(ids[0]), 10e6);
        assertEq(_sent(ids[1]), 0);
        assertEq(_pending(ids[1]), 80e6);
        assertEq(_sent(ids[2]), 20e6);
        assertEq(_bal(bob), 0);
    }

    function test_payManyLeavesNoTokensInContract() public {
        _payMany(owner, _rs(10), _fill(3e6, 10));
        assertEq(_bal(address(payroll)), 0);
    }

    function test_payManyAllowsDuplicateRecipients() public {
        address[] memory r = new address[](2);
        r[0] = alice;
        r[1] = alice;
        _payMany(owner, r, _fill(4e6, 2));
        assertEq(_bal(alice), 8e6);
    }
}
