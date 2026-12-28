// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Vm} from "forge-std/Vm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";
import {MockERC1271Wallet} from "./mocks/MockERC1271Wallet.sol";

contract VeilPayrollProofsTest is VeilPayrollBase {
    struct Grant {
        address who;
        uint256[] ids;
        address aud;
        uint64 exp;
        uint256 nonce;
        uint256 deadline;
        uint256 chainId;
    }

    // ---------------------------------------------------------------- helpers

    function _g(uint256[] memory ids) internal view returns (Grant memory g) {
        g.who = owner;
        g.ids = ids;
        g.aud = auditor;
        g.exp = uint64(block.timestamp + 30 days);
        g.nonce = payroll.shareNonce(owner);
        g.deadline = block.timestamp + 1 hours;
        g.chainId = block.chainid;
    }

    function _digest(Grant memory g) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                payroll.GRANT_PAYMENT_AUDITS_TYPEHASH(), g.who, keccak256(abi.encodePacked(g.ids)), g.aud, g.exp, g.nonce, g.deadline
            )
        );
        bytes32 ds = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("VeilPayroll"),
                keccak256("2"),
                g.chainId,
                address(payroll)
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", ds, structHash));
    }

    function _sign(uint256 pk, Grant memory g) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, _digest(g));
        return abi.encodePacked(r, s, v);
    }

    function _submit(Grant memory g, bytes memory sig) internal {
        vm.prank(stranger);
        payroll.grantPaymentAuditsBySig(g.who, g.ids, g.aud, g.exp, g.deadline, sig);
    }

    function _one(uint256 id) internal pure returns (uint256[] memory a) {
        a = new uint256[](1);
        a[0] = id;
    }

    function _two(uint256 x, uint256 y) internal pure returns (uint256[] memory a) {
        a = new uint256[](2);
        a[0] = x;
        a[1] = y;
    }

    /// @dev n owner payments of 1e6 each, paid in batches of at most 10. Returns ids in order.
    function _makePayments(uint256 n) internal returns (uint256[] memory ids) {
        ids = new uint256[](n);
        uint256 done;
        while (done < n) {
            uint256 k = n - done > 10 ? 10 : n - done;
            uint256[] memory part = _payMany(owner, _rs(k), _fill(1e6, k));
            for (uint256 i = 0; i < k; i++) ids[done + i] = part[i];
            done += k;
        }
    }

    function _allowed(uint256 id, address who) internal view returns (bool a, bool b) {
        (,,,,,, euint64 sent, euint64 pending) = payroll.getPayment(id);
        return (FHE.isAllowed(sent, who), FHE.isAllowed(pending, who));
    }

    // ------------------------------------------------------ grantPaymentAudit

    function test_grantPaymentAuditGivesAuditorTheHandlesAndNoExpiry() public {
        uint256 id = _pay(owner, alice, 300e6);
        (bool s0, bool p0) = _allowed(id, auditor);
        assertFalse(s0);
        assertFalse(p0);

        vm.prank(owner);
        payroll.grantPaymentAudit(id, auditor);

        (bool s1, bool p1) = _allowed(id, auditor);
        assertTrue(s1);
        assertTrue(p1);
        assertEq(payroll.proofExpiry(id, auditor), 0);
        assertEq(_sent(id), 300e6);
    }

    function test_grantPaymentAuditEmitsGrantedAndZeroExpiry() public {
        uint256 id = _pay(owner, alice, 1e6);
        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.AuditGranted(owner, auditor, id, true);
        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.AuditExpiry(owner, auditor, id, 0);
        vm.prank(owner);
        payroll.grantPaymentAudit(id, auditor);
    }

    function test_grantPaymentAuditClearsAnEarlierExpiry() public {
        uint256 id = _pay(owner, alice, 1e6);
        vm.prank(owner);
        payroll.grantPaymentAudits(_one(id), auditor, uint64(block.timestamp + 1 days));
        assertGt(payroll.proofExpiry(id, auditor), 0);
        vm.prank(owner);
        payroll.grantPaymentAudit(id, auditor);
        assertEq(payroll.proofExpiry(id, auditor), 0);
    }

    function test_grantPaymentAuditRevertsForNonOwnerAgentAndSubmitter() public {
        uint256 id = _pay(agent, alice, 1e6); // agent submitted it, owner still owns it
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudit(id, auditor);
        vm.prank(agent);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudit(id, auditor);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudit(id, auditor);
    }

    function test_grantPaymentAuditRevertsOnUnknownPaymentAndZeroAuditor() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownPayment.selector);
        payroll.grantPaymentAudit(999, auditor);

        uint256 id = _pay(owner, alice, 1e6);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAudit(id, address(0));
    }

    // ----------------------------------------------------- grantPaymentAudits

    function test_grantPaymentAuditsSharesEveryIdAndStoresExpiry() public {
        uint256[] memory ids = _makePayments(3);
        uint64 exp = uint64(block.timestamp + 7 days);
        vm.prank(owner);
        payroll.grantPaymentAudits(ids, auditor, exp);
        for (uint256 i = 0; i < 3; i++) {
            (bool s, bool p) = _allowed(ids[i], auditor);
            assertTrue(s);
            assertTrue(p);
            assertEq(payroll.proofExpiry(ids[i], auditor), exp);
        }
        assertEq(payroll.proofExpiry(ids[0], stranger), 0);
    }

    function test_grantPaymentAuditsEmitsGrantedThenExpiryPerId() public {
        uint256[] memory ids = _makePayments(2);
        uint64 exp = uint64(block.timestamp + 2 days);
        for (uint256 i = 0; i < 2; i++) {
            vm.expectEmit(true, true, true, true, address(payroll));
            emit VeilPayroll.AuditGranted(owner, auditor, ids[i], true);
            vm.expectEmit(true, true, true, true, address(payroll));
            emit VeilPayroll.AuditExpiry(owner, auditor, ids[i], exp);
        }
        vm.prank(owner);
        payroll.grantPaymentAudits(ids, auditor, exp);
    }

    function test_grantPaymentAuditsAcceptsExactlyFifty() public {
        uint256[] memory ids = _makePayments(50);
        uint64 exp = uint64(block.timestamp + 1 days);
        vm.prank(owner);
        payroll.grantPaymentAudits(ids, auditor, exp);
        assertEq(payroll.proofExpiry(ids[0], auditor), exp);
        assertEq(payroll.proofExpiry(ids[49], auditor), exp);
        (bool s, bool p) = _allowed(ids[49], auditor);
        assertTrue(s && p);
    }

    function test_grantPaymentAuditsRevertsAboveFiftyAndOnEmpty() public {
        uint256[] memory many = new uint256[](51);
        for (uint256 i = 0; i < 51; i++) many[i] = 1;
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAudits(many, auditor, 0);

        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAudits(new uint256[](0), auditor, 0);
    }

    function test_grantPaymentAuditsRevertsOnZeroAuditor() public {
        uint256 id = _pay(owner, alice, 1e6);
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAudits(_one(id), address(0), 0);
    }

    function test_grantPaymentAuditsRevertsForNonOwnerAndIsAtomic() public {
        uint256 mine = _pay(owner, alice, 1e6);
        (address other,) = _newOwner("other", 10e6);
        uint256 theirs = _payAs(other, other, 1, alice, 1e6);

        vm.prank(owner);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudits(_two(mine, theirs), auditor, 123);
        // the revert unwound the first (valid) id too
        assertEq(payroll.proofExpiry(mine, auditor), 0);
        (bool s,) = _allowed(mine, auditor);
        assertFalse(s);

        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        payroll.grantPaymentAudits(_one(mine), auditor, 0);
    }

    function test_grantPaymentAuditsRevertsOnUnknownId() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownPayment.selector);
        payroll.grantPaymentAudits(_one(404), auditor, 0);
    }

    // ------------------------------------------------- grantPaymentAuditsBySig

    function test_bySigEoaOwnerSharedBySomeoneElse() public {
        uint256[] memory ids = _makePayments(2);
        Grant memory g = _g(ids);
        bytes memory sig = _sign(ownerPk, g);
        assertEq(g.nonce, 0);

        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.AuditGranted(owner, auditor, ids[0], true);
        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.AuditExpiry(owner, auditor, ids[0], g.exp);
        _submit(g, sig);

        for (uint256 i = 0; i < 2; i++) {
            (bool s, bool p) = _allowed(ids[i], auditor);
            assertTrue(s && p);
            assertEq(payroll.proofExpiry(ids[i], auditor), g.exp);
        }
        assertEq(payroll.shareNonce(owner), 1);
    }

    function test_bySigCanBeSubmittedByTheAgent() public {
        uint256[] memory ids = _makePayments(1);
        Grant memory g = _g(ids);
        bytes memory sig = _sign(ownerPk, g);
        vm.prank(agent);
        payroll.grantPaymentAuditsBySig(g.who, g.ids, g.aud, g.exp, g.deadline, sig);
        (bool s,) = _allowed(ids[0], auditor);
        assertTrue(s);
    }

    function test_bySigReplayReverts() public {
        Grant memory g = _g(_makePayments(1));
        bytes memory sig = _sign(ownerPk, g);
        _submit(g, sig);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, sig);
        assertEq(payroll.shareNonce(owner), 1);
    }

    function test_bySigNextNonceWorksAndFutureNonceDoesNot() public {
        uint256[] memory ids = _makePayments(1);
        Grant memory g = _g(ids);
        g.nonce = 1; // current nonce is 0
        bytes memory future = _sign(ownerPk, g);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, future);

        g.nonce = 0;
        bytes memory first = _sign(ownerPk, g);
        _submit(g, first);
        g.nonce = 1;
        g.aud = bob;
        bytes memory second = _sign(ownerPk, g);
        _submit(g, second);
        assertEq(payroll.shareNonce(owner), 2);
    }

    function test_bySigFailedSubmissionDoesNotConsumeNonce() public {
        Grant memory g = _g(_makePayments(1));
        (, uint256 wrongPk) = makeAddrAndKey("wrong");
        bytes memory bad = _sign(wrongPk, g);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, bad);
        assertEq(payroll.shareNonce(owner), 0);
        _submit(g, _sign(ownerPk, g));
        assertEq(payroll.shareNonce(owner), 1);
    }

    function test_bySigDeadlineIsInclusiveThenExpires() public {
        Grant memory g = _g(_makePayments(1));
        bytes memory sig = _sign(ownerPk, g);
        vm.warp(g.deadline + 1);
        vm.expectRevert(VeilPayroll.ShareDeadlineExpired.selector);
        _submit(g, sig);

        vm.warp(g.deadline); // exactly at the deadline still works
        _submit(g, sig);
        assertEq(payroll.shareNonce(owner), 1);
    }

    function test_bySigWrongSignerReverts() public {
        Grant memory g = _g(_makePayments(1));
        (, uint256 wrongPk) = makeAddrAndKey("mallory");
        bytes memory sig = _sign(wrongPk, g);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, sig);
    }

    function test_bySigGarbageSignatureReverts() public {
        Grant memory g = _g(_makePayments(1));
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, hex"1234");
    }

    function test_bySigTamperedFieldsRevert() public {
        uint256[] memory ids = _makePayments(2);
        Grant memory g = _g(_one(ids[0]));
        bytes memory sig = _sign(ownerPk, g);

        // other auditor
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(g.who, g.ids, bob, g.exp, g.deadline, sig);
        // other expiry
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(g.who, g.ids, g.aud, g.exp + 1, g.deadline, sig);
        // other deadline
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(g.who, g.ids, g.aud, g.exp, g.deadline + 1, sig);
        // other payments
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(g.who, _one(ids[1]), g.aud, g.exp, g.deadline, sig);
        // more payments
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(g.who, _two(ids[0], ids[1]), g.aud, g.exp, g.deadline, sig);
        // reordered ids (signed order matters)
        Grant memory two = _g(_two(ids[0], ids[1]));
        bytes memory sig2 = _sign(ownerPk, two);
        vm.prank(stranger);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        payroll.grantPaymentAuditsBySig(two.who, _two(ids[1], ids[0]), two.aud, two.exp, two.deadline, sig2);
        assertEq(payroll.shareNonce(owner), 0);
    }

    function test_bySigWrongChainIdReverts() public {
        Grant memory g = _g(_makePayments(1));
        g.chainId = block.chainid + 1;
        bytes memory sig = _sign(ownerPk, g);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, sig);
    }

    function test_bySigSignatureNotValidOnAnotherPayrollInstance() public {
        Grant memory g = _g(_makePayments(1));
        bytes memory sig = _sign(ownerPk, g);
        VeilPayroll other = new VeilPayroll(address(token), admin, FEE_DELAY);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector); // different verifying contract
        other.grantPaymentAuditsBySig(g.who, g.ids, g.aud, g.exp, g.deadline, sig);
    }

    function test_bySigCannotShareAnotherOwnersPayments() public {
        (address other,) = _newOwner("victim", 10e6);
        uint256 theirs = _payAs(other, other, 1, alice, 1e6);
        Grant memory g = _g(_one(theirs));
        bytes memory sig = _sign(ownerPk, g); // validly signed by `owner`, but id belongs to `other`
        vm.expectRevert(VeilPayroll.NotAuthorized.selector);
        _submit(g, sig);
        assertEq(payroll.shareNonce(owner), 0); // revert unwound the nonce bump
    }

    function test_bySigNonceIsPerOwner() public {
        (address other, uint256 otherPk) = makeAddrAndKey("second");
        token.mintTo(other, 10e6);
        vm.prank(other);
        token.setOperator(address(payroll), type(uint48).max);
        uint256 pid = _newPolicy(other, type(uint64).max, type(uint64).max, NO_THRESHOLD, _allRecipients());
        uint256 id = _payAs(other, other, pid, alice, 1e6);

        Grant memory g = _g(_one(id));
        g.who = other;
        _submit(g, _sign(otherPk, g));
        assertEq(payroll.shareNonce(other), 1);
        assertEq(payroll.shareNonce(owner), 0);
    }

    function test_bySigInvalidArgumentsRevert() public {
        uint256[] memory ids = _makePayments(1);
        Grant memory g = _g(ids);
        bytes memory sig = _sign(ownerPk, g);

        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAuditsBySig(address(0), ids, auditor, g.exp, g.deadline, sig);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAuditsBySig(owner, ids, address(0), g.exp, g.deadline, sig);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAuditsBySig(owner, new uint256[](0), auditor, g.exp, g.deadline, sig);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPaymentAuditsBySig(owner, new uint256[](51), auditor, g.exp, g.deadline, sig);
    }

    function test_bySigAcceptsFiftyIds() public {
        uint256[] memory ids = _makePayments(50);
        Grant memory g = _g(ids);
        _submit(g, _sign(ownerPk, g));
        assertEq(payroll.proofExpiry(ids[49], auditor), g.exp);
    }

    // ------------------------------------------------------------- ERC-1271

    function _walletOwnerWithPayment(MockERC1271Wallet w) internal returns (uint256 id) {
        address who = address(w);
        token.mintTo(who, 10e6);
        vm.prank(who);
        token.setOperator(address(payroll), type(uint48).max);
        uint256 pid = _newPolicy(who, type(uint64).max, type(uint64).max, NO_THRESHOLD, _allRecipients());
        id = _payAs(who, who, pid, alice, 1e6);
    }

    function test_bySigErc1271ContractOwner() public {
        MockERC1271Wallet w = new MockERC1271Wallet(owner);
        uint256 id = _walletOwnerWithPayment(w);
        Grant memory g = _g(_one(id));
        g.who = address(w);
        g.nonce = payroll.shareNonce(address(w));
        _submit(g, _sign(ownerPk, g)); // the wallet's signer signs

        (bool s, bool p) = _allowed(id, auditor);
        assertTrue(s && p);
        assertEq(payroll.proofExpiry(id, auditor), g.exp);
        assertEq(payroll.shareNonce(address(w)), 1);
    }

    function test_bySigErc1271RejectsWrongSignerAndReplay() public {
        MockERC1271Wallet w = new MockERC1271Wallet(owner);
        uint256 id = _walletOwnerWithPayment(w);
        Grant memory g = _g(_one(id));
        g.who = address(w);
        g.nonce = 0;

        (, uint256 wrongPk) = makeAddrAndKey("mallory");
        bytes memory bad = _sign(wrongPk, g);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, bad);

        bytes memory sig = _sign(ownerPk, g);
        _submit(g, sig);
        vm.expectRevert(VeilPayroll.InvalidShareSignature.selector);
        _submit(g, sig);
    }

    // ------------------------------------------------------ grantPolicyAudit

    function test_grantPolicyAuditSharesLimitsAndSpend() public {
        _pay(owner, alice, 5e6);
        (euint64 d, euint64 w, euint64 t, euint64 sd, euint64 sw) = payroll.getPolicyHandles(owner, policyId);
        assertFalse(FHE.isAllowed(d, auditor));

        vm.prank(owner);
        payroll.grantPolicyAudit(policyId, auditor);
        assertTrue(FHE.isAllowed(d, auditor));
        assertTrue(FHE.isAllowed(w, auditor));
        assertTrue(FHE.isAllowed(t, auditor));
        assertTrue(FHE.isAllowed(sd, auditor));
        assertTrue(FHE.isAllowed(sw, auditor));
        assertEq(_clear(sd), 5e6);
    }

    function test_grantPolicyAuditEmitsOnlyAuditGrantedWithIsPaymentFalse() public {
        vm.expectEmit(true, true, true, true, address(payroll));
        emit VeilPayroll.AuditGranted(owner, auditor, policyId, false);
        vm.recordLogs();
        vm.prank(owner);
        payroll.grantPolicyAudit(policyId, auditor);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 fromPayroll;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter == address(payroll)) {
                fromPayroll++;
                assertEq(logs[i].topics[0], VeilPayroll.AuditGranted.selector);
            }
        }
        assertEq(fromPayroll, 1); // no AuditExpiry for policy shares
    }

    function test_grantPolicyAuditReverts() public {
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.InvalidArgument.selector);
        payroll.grantPolicyAudit(policyId, address(0));
        vm.prank(owner);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.grantPolicyAudit(99, auditor);
        vm.prank(stranger); // stranger has no policy with that id
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.grantPolicyAudit(policyId, auditor);
        vm.prank(admin);
        vm.expectRevert(VeilPayroll.UnknownPolicy.selector);
        payroll.grantPolicyAudit(policyId, auditor);
    }
}
