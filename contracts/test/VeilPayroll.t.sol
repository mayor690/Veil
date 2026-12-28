// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {MockConfidentialToken} from "./mocks/MockConfidentialToken.sol";

contract VeilPayrollTest is TestFhevm {
    VeilPayroll internal payroll;
    MockConfidentialToken internal token;

    address internal owner = makeAddr("owner");
    address internal agent = makeAddr("agent");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal auditor = makeAddr("auditor");
    address internal stranger = makeAddr("stranger");

    uint64 internal constant DAILY = 1_000e6;
    uint64 internal constant WEEKLY = 3_000e6;
    uint64 internal constant THRESHOLD = 600e6;
    uint64 internal constant NO_THRESHOLD = type(uint64).max;

    uint256 internal policyId;

    function setUp() public override {
        super.setUp();
        FHE.setCoprocessor(ZamaConfig.getBscCoprocessorConfig()); // lets the test read the ACL with FHE.isAllowed
        token = new MockConfidentialToken();
        payroll = new VeilPayroll(address(token), makeAddr("admin"), 0);

        token.mintTo(owner, 100_000e6);
        vm.startPrank(owner);
        token.setOperator(address(payroll), uint48(block.timestamp + 365 days));
        payroll.setAgent(agent, true);
        vm.stopPrank();

        policyId = _createPolicy(DAILY, WEEKLY, THRESHOLD);
    }

    // ---------------------------------------------------------------- helpers

    function _createPolicy(uint64 daily, uint64 weekly, uint64 threshold) internal returns (uint256 id) {
        address[] memory recipients = new address[](2);
        recipients[0] = alice;
        recipients[1] = bob;
        EncryptedInput memory e = encryptValues(tvUint64(daily), tvUint64(weekly), tvUint64(threshold), address(payroll), owner);
        vm.prank(owner);
        id = payroll.createPolicy(
            "Core team", 0, recipients, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof()
        );
    }

    function _pay(address caller, address to, uint64 amount) internal returns (uint256 paymentId) {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(amount, address(payroll), caller);
        resetHCU(); // a forge test is one transaction; meter each call on its own
        vm.prank(caller);
        paymentId = payroll.pay(owner, policyId, to, enc, proof);
    }

    function _balance(address who, string memory label) internal returns (uint64) {
        return decrypt(token.confidentialBalanceOf(who), address(token), label);
    }

    function _sent(uint256 paymentId) internal returns (uint64) {
        (,,,,,, euint64 sent,) = payroll.getPayment(paymentId);
        return decrypt(sent, address(payroll), "owner");
    }

    function _pending(uint256 paymentId) internal returns (uint64) {
        (,,,,,,, euint64 pending) = payroll.getPayment(paymentId);
        return decrypt(pending, address(payroll), "owner");
    }

    function _spent() internal returns (uint64 day, uint64 week) {
        (,,, euint64 spentDay, euint64 spentWeek) = payroll.getPolicyHandles(owner, policyId);
        return (decrypt(spentDay, address(payroll), "owner"), decrypt(spentWeek, address(payroll), "owner"));
    }

    // -------------------------------------------------------------- policies

    function test_ownerCanDecryptLimits() public {
        (euint64 d, euint64 w, euint64 t,,) = payroll.getPolicyHandles(owner, policyId);
        assertEq(decrypt(d, address(payroll), "owner"), DAILY);
        assertEq(decrypt(w, address(payroll), "owner"), WEEKLY);
        assertEq(decrypt(t, address(payroll), "owner"), THRESHOLD);
    }

    function test_limitsAreNotReadableByOthers() public view {
        (euint64 d, euint64 w, euint64 t, euint64 sd, euint64 sw) = payroll.getPolicyHandles(owner, policyId);
        address[3] memory outsiders = [agent, alice, auditor];
        for (uint256 i = 0; i < outsiders.length; i++) {
            assertFalse(FHE.isAllowed(d, outsiders[i]));
            assertFalse(FHE.isAllowed(w, outsiders[i]));
            assertFalse(FHE.isAllowed(t, outsiders[i]));
            assertFalse(FHE.isAllowed(sd, outsiders[i]));
            assertFalse(FHE.isAllowed(sw, outsiders[i]));
        }
        assertTrue(FHE.isAllowed(d, owner));
    }

    function test_metaIsPublic() public view {
        (bool active, uint8 category, string memory label,,) = payroll.getPolicyMeta(owner, policyId);
        assertTrue(active);
        assertEq(category, 0);
        assertEq(label, "Core team");
        assertTrue(payroll.isRecipientAllowed(owner, policyId, alice));
        assertFalse(payroll.isRecipientAllowed(owner, policyId, stranger));
    }

    function test_recipientListTracksAddsAndRemovals() public {
        address[] memory list = payroll.getRecipients(owner, policyId);
        assertEq(list.length, 2);
        assertEq(list[0], alice);
        vm.startPrank(owner);
        payroll.setRecipient(policyId, alice, false);
        payroll.setRecipient(policyId, stranger, true);
        payroll.setRecipient(policyId, stranger, true); // adding twice does not duplicate
        vm.stopPrank();
        list = payroll.getRecipients(owner, policyId);
        assertEq(list.length, 2);
        assertEq(list[0], bob);
        assertEq(list[1], stranger);
    }

    function test_createPolicyRejectsBadMeta() public {
        EncryptedInput memory e = encryptValues(tvUint64(1), tvUint64(1), tvUint64(1), address(payroll), owner);
        address[] memory none = new address[](0);
        vm.startPrank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.createPolicy("", 0, none, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.createPolicy("x", 4, none, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
        vm.stopPrank();
    }

    function test_updatePolicyReplacesLimitsAndKeepsSpend() public {
        _pay(owner, alice, 200e6);
        EncryptedInput memory e = encryptValues(tvUint64(300e6), tvUint64(WEEKLY), tvUint64(NO_THRESHOLD), address(payroll), owner);
        vm.prank(owner);
        payroll.updatePolicy(policyId, "Core team v2", 1, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());

        (euint64 d,,,,) = payroll.getPolicyHandles(owner, policyId);
        assertEq(decrypt(d, address(payroll), "owner"), 300e6);
        (uint64 day,) = _spent();
        assertEq(day, 200e6);

        _pay(owner, alice, 100e6); // exactly fills the new daily limit
        assertEq(_balance(alice, "alice"), 300e6);
        _pay(owner, alice, 1); // one unit over: refused
        assertEq(_balance(alice, "alice"), 300e6);
    }

    function test_onlyOwnerManagesOwnPolicies() public {
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.setPolicyActive(policyId, false);
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.setRecipient(policyId, stranger, true);
    }

    // -------------------------------------------------------------- payments

    function test_paymentWithinLimitsIsPaid() public {
        uint256 id = _pay(owner, alice, 400e6);
        assertEq(_balance(alice, "alice"), 400e6);
        assertEq(_balance(owner, "owner"), 100_000e6 - 400e6);
        assertEq(_sent(id), 400e6);
        assertEq(_pending(id), 0);
        (uint64 day, uint64 week) = _spent();
        assertEq(day, 400e6);
        assertEq(week, 400e6);
    }

    function test_agentCanPayAndStaysBlind() public {
        uint256 id = _pay(agent, alice, 250e6);
        assertEq(_balance(alice, "alice"), 250e6);
        (,,,,,, euint64 sent, euint64 pending) = payroll.getPayment(id);
        assertFalse(FHE.isAllowed(sent, agent));
        assertFalse(FHE.isAllowed(pending, agent));
        assertTrue(FHE.isAllowed(sent, owner));
    }

    function test_paymentOverDailyLimitSettlesZeroWithoutReverting() public {
        uint256 id = _pay(owner, alice, 599e6); // under the approval threshold
        assertEq(_sent(id), 599e6);
        uint256 id2 = _pay(owner, alice, 500e6); // 1,099 > 1,000
        assertEq(_sent(id2), 0);
        assertEq(_pending(id2), 0);
        assertEq(_balance(alice, "alice"), 599e6);
        (uint64 day,) = _spent();
        assertEq(day, 599e6);
    }

    function test_cumulativeDailyLimit() public {
        _pay(owner, alice, 500e6);
        _pay(owner, bob, 500e6);
        assertEq(_balance(bob, "bob"), 500e6);
        _pay(owner, alice, 1); // daily limit is now full
        assertEq(_balance(alice, "alice"), 500e6);
    }

    function test_dailyWindowResetsNextDay() public {
        _pay(owner, alice, 500e6);
        _pay(owner, alice, 500e6);
        _pay(owner, alice, 100e6); // refused, day is full
        assertEq(_balance(alice, "alice"), 1_000e6);

        vm.warp(block.timestamp + 1 days);
        _pay(owner, alice, 100e6);
        assertEq(_balance(alice, "alice"), 1_100e6);
        (uint64 day, uint64 week) = _spent();
        assertEq(day, 100e6);
        assertEq(week, 1_100e6);
    }

    function test_weeklyLimitWithinOneWeek() public {
        // A forge test is one transaction, so dependent handles chain across the payments below.
        // On chain each payment is its own transaction, and test_payStaysWithinProtocolHcuCaps
        // measures that case. Lift the depth cap here only.
        disableHCUDepthLimit();
        // Anchor to the start of a week so all payments share a window.
        vm.warp((block.timestamp / 7 days + 1) * 7 days);
        for (uint256 i = 0; i < 3; i++) {
            _pay(owner, alice, 500e6);
            _pay(owner, alice, 500e6);
            vm.warp(block.timestamp + 1 days);
        }
        assertEq(_balance(alice, "alice"), 3_000e6);
        _pay(owner, alice, 1); // weekly limit is full, even though the day is fresh
        assertEq(_balance(alice, "alice"), 3_000e6);
        vm.warp(block.timestamp + 7 days);
        _pay(owner, alice, 10e6);
        assertEq(_balance(alice, "alice"), 3_010e6);
    }

    function test_insufficientBalanceMovesZeroAndSpendIsNotCounted() public {
        address poor = makeAddr("poor");
        token.mintTo(poor, 100e6);
        vm.startPrank(poor);
        token.setOperator(address(payroll), uint48(block.timestamp + 1 days));
        vm.stopPrank();

        EncryptedInput memory e = encryptValues(tvUint64(1_000e6), tvUint64(3_000e6), tvUint64(NO_THRESHOLD), address(payroll), poor);
        address[] memory r = new address[](1);
        r[0] = alice;
        vm.prank(poor);
        uint256 pid = payroll.createPolicy("Tiny", 3, r, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());

        (externalEuint64 enc, bytes memory proof) = encryptUint64(500e6, address(payroll), poor);
        vm.prank(poor);
        payroll.pay(poor, pid, alice, enc, proof);

        assertEq(_balance(alice, "alice"), 0);
        (,,, euint64 sd,) = payroll.getPolicyHandles(poor, pid);
        assertEq(decrypt(sd, address(payroll), "poor"), 0);
    }

    function test_loweringLimitBelowSpendClampsToZero() public {
        _pay(owner, alice, 500e6);
        EncryptedInput memory e = encryptValues(tvUint64(100e6), tvUint64(WEEKLY), tvUint64(NO_THRESHOLD), address(payroll), owner);
        vm.prank(owner);
        payroll.updatePolicy(policyId, "Core team", 0, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
        _pay(owner, alice, 1);
        assertEq(_balance(alice, "alice"), 500e6);
    }

    // ------------------------------------------------------------- approvals

    function test_aboveThresholdIsHeldThenApproved() public {
        uint256 id = _pay(owner, alice, 800e6); // > 600 threshold, < 1,000 daily
        assertEq(_balance(alice, "alice"), 0);
        assertEq(_sent(id), 0);
        assertEq(_pending(id), 800e6);

        resetHCU();
        vm.prank(owner);
        payroll.approvePayment(id);

        assertEq(_balance(alice, "alice"), 800e6);
        assertEq(_sent(id), 800e6);
        assertEq(_pending(id), 0);
        (uint64 day,) = _spent();
        assertEq(day, 800e6);
    }

    function test_declineDiscardsHeldAmount() public {
        uint256 id = _pay(owner, alice, 800e6);
        vm.prank(owner);
        payroll.declinePayment(id);
        assertEq(_pending(id), 0);
        assertEq(_balance(alice, "alice"), 0);
        (uint64 day,) = _spent();
        assertEq(day, 0);
    }

    function test_approvalRechecksLimits() public {
        uint256 id = _pay(owner, alice, 800e6); // held
        _pay(owner, bob, 500e6); // uses part of the day
        resetHCU();
        vm.prank(owner);
        payroll.approvePayment(id); // 800 + 500 > 1,000: settles zero
        assertEq(_balance(alice, "alice"), 0);
        assertEq(_sent(id), 0);
        assertEq(_balance(bob, "bob"), 500e6);
    }

    function test_approvingAPaymentThatWasNotHeldChangesNothing() public {
        uint256 id = _pay(owner, alice, 100e6);
        resetHCU();
        vm.prank(owner);
        payroll.approvePayment(id);
        assertEq(_balance(alice, "alice"), 100e6);
        assertEq(_sent(id), 100e6);
    }

    function test_approvalCannotBeUsedTwiceOrByOthers() public {
        uint256 id = _pay(owner, alice, 800e6);
        vm.prank(agent);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.approvePayment(id);
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.declinePayment(id);

        resetHCU();
        vm.prank(owner);
        payroll.approvePayment(id);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.AlreadyResolved.selector);
        payroll.approvePayment(id);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.AlreadyResolved.selector);
        payroll.declinePayment(id);
    }

    function test_thresholdCanBeDisabled() public {
        EncryptedInput memory e = encryptValues(tvUint64(DAILY), tvUint64(WEEKLY), tvUint64(NO_THRESHOLD), address(payroll), owner);
        vm.prank(owner);
        payroll.updatePolicy(policyId, "Core team", 0, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
        uint256 id = _pay(owner, alice, 900e6);
        assertEq(_sent(id), 900e6);
        assertEq(_pending(id), 0);
    }

    // ----------------------------------------------------------- access rules

    function test_unauthorisedCallerCannotPay() public {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), stranger);
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.pay(owner, policyId, alice, enc, proof);
    }

    function test_removedAgentCannotPay() public {
        vm.prank(owner);
        payroll.setAgent(agent, false);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), agent);
        vm.prank(agent);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.pay(owner, policyId, alice, enc, proof);
    }

    function test_recipientMustBeOnThePolicy() public {
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, stranger));
        payroll.pay(owner, policyId, stranger, enc, proof);

        vm.prank(owner);
        payroll.setRecipient(policyId, stranger, true);
        _pay(owner, stranger, 1e6);
        assertEq(_balance(stranger, "stranger"), 1e6);

        vm.prank(owner);
        payroll.setRecipient(policyId, stranger, false);
        (enc, proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilPayroll.RecipientNotAllowed.selector, stranger));
        payroll.pay(owner, policyId, stranger, enc, proof);
    }

    function test_pausedOwnerAndInactivePolicyBlockPayments() public {
        vm.prank(owner);
        payroll.setPaused(true);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.OwnerPaused.selector);
        payroll.pay(owner, policyId, alice, enc, proof);

        vm.startPrank(owner);
        payroll.setPaused(false);
        payroll.setPolicyActive(policyId, false);
        vm.stopPrank();
        (enc, proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.PolicyInactive.selector);
        payroll.pay(owner, policyId, alice, enc, proof);
    }

    function test_payRequiresTheOperatorApproval() public {
        vm.prank(owner);
        token.setOperator(address(payroll), 0);
        vm.warp(block.timestamp + 1);
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NotOperator.selector);
        payroll.pay(owner, policyId, alice, enc, proof);
    }

    function test_inputBoundToCaller() public {
        // An input encrypted for the owner cannot be replayed by an agent.
        (externalEuint64 enc, bytes memory proof) = encryptUint64(1e6, address(payroll), owner);
        vm.prank(agent);
        vm.expectRevert();
        payroll.pay(owner, policyId, alice, enc, proof);
    }

    function test_unknownPaymentAndPolicyRevert() public {
        vm.expectRevert(VeilPayroll.UnknownPayment.selector);
        payroll.getPayment(999);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.getPolicyMeta(owner, 999);
    }

    // ------------------------------------------------------------------ audit

    function test_paymentAuditGrant() public {
        uint256 id = _pay(owner, alice, 300e6);
        (,,,,,, euint64 sent, euint64 pending) = payroll.getPayment(id);
        assertFalse(FHE.isAllowed(sent, auditor));

        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudit(id, auditor);

        vm.prank(owner);
        payroll.grantPaymentAudit(id, auditor);
        assertTrue(FHE.isAllowed(sent, auditor));
        assertTrue(FHE.isAllowed(pending, auditor));
        assertEq(decrypt(sent, address(payroll), "auditor"), 300e6);
    }

    function test_policyAuditGrant() public {
        _pay(owner, alice, 300e6);
        (euint64 d,, euint64 t, euint64 sd,) = payroll.getPolicyHandles(owner, policyId);
        assertFalse(FHE.isAllowed(d, auditor));

        vm.prank(owner);
        payroll.grantPolicyAudit(policyId, auditor);
        assertEq(decrypt(d, address(payroll), "auditor"), DAILY);
        assertEq(decrypt(t, address(payroll), "auditor"), THRESHOLD);
        assertEq(decrypt(sd, address(payroll), "auditor"), 300e6);
    }

    function test_auditGrantOnlyCoversCurrentHandles() public {
        _pay(owner, alice, 100e6);
        vm.prank(owner);
        payroll.grantPolicyAudit(policyId, auditor);
        _pay(owner, alice, 100e6); // spend counter moves to a new handle
        (,,, euint64 sd,) = payroll.getPolicyHandles(owner, policyId);
        assertFalse(FHE.isAllowed(sd, auditor));
    }

    // ------------------------------------------------------------------- misc

    function test_constructorRejectsZeroToken() public {
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        new VeilPayroll(address(0), address(this), 0);
    }

    function test_ownersAreIsolated() public {
        address other = makeAddr("other");
        EncryptedInput memory e = encryptValues(tvUint64(5e6), tvUint64(5e6), tvUint64(NO_THRESHOLD), address(payroll), other);
        address[] memory r = new address[](1);
        r[0] = alice;
        vm.prank(other);
        uint256 otherId = payroll.createPolicy("Other", 1, r, e.externalEuint64At(0), e.externalEuint64At(1), e.externalEuint64At(2), e.inputProof());
        assertEq(otherId, 1);
        assertEq(policyId, 1);
        (euint64 d,,,,) = payroll.getPolicyHandles(owner, 1);
        assertFalse(FHE.isAllowed(d, other));
    }

    // -------------------------------------------------------------------- HCU

    /// The protocol caps a transaction at 20M HCU and a chain of dependent operations at 5M.
    function test_payStaysWithinProtocolHcuCaps() public {
        _pay(owner, alice, 100e6); // warm-up: first payment also initialises storage
        (externalEuint64 enc, bytes memory proof) = encryptUint64(100e6, address(payroll), owner);
        resetHCU();
        vm.prank(owner);
        payroll.pay(owner, policyId, alice, enc, proof);
        FhevmHCUMeter memory m = lastHCU();
        emit log_named_uint("pay: transaction HCU", m.transaction);
        emit log_named_uint("pay: depth HCU", m.maxHandle);
        assertLt(m.transaction, 20_000_000);
        assertLt(m.maxHandle, 5_000_000);
    }

    function test_approveStaysWithinProtocolHcuCaps() public {
        uint256 id = _pay(owner, alice, 800e6);
        resetHCU();
        vm.prank(owner);
        payroll.approvePayment(id);
        FhevmHCUMeter memory m = lastHCU();
        emit log_named_uint("approve: transaction HCU", m.transaction);
        emit log_named_uint("approve: depth HCU", m.maxHandle);
        assertLt(m.transaction, 20_000_000);
        assertLt(m.maxHandle, 5_000_000);
    }
}
