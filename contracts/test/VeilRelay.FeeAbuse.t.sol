// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayFeeBase} from "./VeilRelay.FeeBase.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";
import {MockERC1271Wallet} from "./mocks/MockERC1271Wallet.sol";

/// @dev Fee cap, sendDirect, v2 typed data, send counting and abuse paths of the fee-bearing relay.
contract VeilRelayFeeAbuseTest is VeilRelayFeeBase {
    function _capErr(uint16 rate, uint16 max) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VeilRelay.FeeCapExceeded.selector, rate, max);
    }

    // ------------------------------------------------------------- maxFeeBps

    function test_MaxFeeBelowRate_DirectReverts() public {
        _setFee(50);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        address[] memory rec = _recips(1);
        vm.prank(owner);
        vm.expectRevert(_capErr(50, 49));
        relay.sendDirect(rec, h, proof, 49);
        assertEq(_bal(owner), FUNDS, "nothing moved");
    }

    function test_MaxFeeBelowRate_SignedReverts() public {
        _setFee(50);
        SendReq memory r = _buildSend(_vec(1_000_000), 49, 3);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(_capErr(50, 49));
        _sendWith(r, sig);
        assertFalse(relay.usedNonce(owner, 3), "revert rolls the nonce back");
        assertEq(_bal(owner), FUNDS);
    }

    function test_MaxFeeZeroRejectsAnyPositiveRate() public {
        _setFee(1);
        SendReq memory r = _buildSend(_vec(1_000_000), 0, 3);
        bytes memory sig = _signSend(ownerPk, r);
        vm.expectRevert(_capErr(1, 0));
        _sendWith(r, sig);
    }

    function test_MaxFeeEqualToRateAccepted() public {
        _setFee(50);
        SendReq memory r = _buildSend(_vec(1_000_000), 50, 3);
        _sendWith(r, _signSend(ownerPk, r));
        assertTrue(relay.usedNonce(owner, 3));
        assertEq(_bal(address(vault)), _fee(1_000_000, 50));
    }

    function test_MaxFeeZeroAcceptedWhileRateIsZero() public {
        _direct(owner, _vec(1_000_000), 0);
        assertEq(_bal(address(uint160(0xA000))), 1_000_000);
    }

    function test_RateRaisedAfterSigningRejectsTheStaleRequest() public {
        _setFee(30);
        SendReq memory r = _buildSend(_vec(1_000_000), 30, 4);
        bytes memory sig = _signSend(ownerPk, r);
        _setFee(75); // delayed increase, now live
        rewind(FEE_DELAY); // back inside the signed request's deadline window
        vm.expectRevert(_capErr(75, 30));
        _sendWith(r, sig);
        assertEq(_bal(owner), FUNDS);
        assertEq(_bal(address(vault)), 0);
    }

    function test_RateLoweredAfterSigningStillHonoursTheRequest() public {
        _setFee(80);
        SendReq memory r = _buildSend(_vec(10_000_000), 80, 4);
        bytes memory sig = _signSend(ownerPk, r);
        _setFee(10); // instant decrease
        _sendWith(r, sig);
        assertEq(_bal(address(vault)), _fee(10_000_000, 10), "charged at the current, lower rate");
    }

    function test_FeeDroppedToZeroBecomesPlainForwardAgain() public {
        _setFee(100);
        _setFee(0);
        uint64[] memory g = _fill(1_000_000, 2);
        _direct(owner, g, 0);
        assertEq(_bal(address(uint160(0xA000))), 1_000_000);
        assertEq(_bal(address(vault)), 0);
        assertEq(vault.sendsSinceSweep(), 0);
        assertEq(ftoken.confidentialTransferCount(), 0);
    }

    // -------------------------------------------------------------- sendDirect

    function test_SendDirect_OwnerWorksAndEmitsNonceZero() public {
        _setFee(100);
        (bytes32[] memory h, bytes memory proof) = _enc(_fill(1_010_000, 2));
        address[] memory rec = _recips(2);
        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Sent(owner, 0, 2, 100);
        vm.prank(owner);
        relay.sendDirect(rec, h, proof, 100);
        assertEq(_bal(address(uint160(0xA000))), 1_000_000);
        assertEq(_bal(address(vault)), 20_000);
        assertEq(_bal(owner), FUNDS - 2_020_000);
        assertFalse(relay.usedNonce(owner, 0), "sendDirect consumes no nonce");
    }

    function test_SendDirect_CanBeRepeatedWithoutNonces() public {
        _setFee(100);
        _direct(owner, _vec(1_010_000), CAP);
        _direct(owner, _vec(1_010_000), CAP);
        assertEq(_bal(address(vault)), 20_000);
    }

    function test_SendDirect_StrangerCannotSpendTheOwnersFunds() public {
        _setFee(100);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        address[] memory rec = _recips(1);
        // the caller is always the debited party: a stranger without operator rights is refused
        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(MockVeilWrapper.NotOperator.selector, stranger, address(relay)));
        relay.sendDirect(rec, h, proof, CAP);
        assertEq(_bal(owner), FUNDS);
    }

    function test_SendDirect_StrangerWithOperatorOnlyTouchesOwnBalance() public {
        _setFee(100);
        address s = _actor("stranger2", 500);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        address[] memory rec = _recips(1);
        vm.prank(s);
        relay.sendDirect(rec, h, proof, CAP);
        assertEq(_bal(owner), FUNDS, "owner untouched");
        assertEq(_bal(s), 500, "stranger's short balance moved zero");
        assertEq(_bal(address(vault)), 0);
    }

    function test_SendDirect_RevertsOnBadInputs() public {
        _setFee(100);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        address[] memory rec = _recips(1);

        rec[0] = owner; // msg.sender
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, owner));
        relay.sendDirect(rec, h, proof, CAP);

        rec[0] = address(relay);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, address(relay)));
        relay.sendDirect(rec, h, proof, CAP);

        rec[0] = address(0);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidRecipient.selector, address(0)));
        relay.sendDirect(rec, h, proof, CAP);

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 0, 0));
        relay.sendDirect(new address[](0), new bytes32[](0), proof, CAP);

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 11, 11));
        relay.sendDirect(_recips(11), new bytes32[](11), proof, CAP);

        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidBatchSize.selector, 1, 2));
        relay.sendDirect(_recips(1), new bytes32[](2), proof, CAP);
    }

    function test_SendDirect_RevertsIfRelayNotOperator() public {
        vm.prank(owner);
        ftoken.setOperator(address(relay), false);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        address[] memory rec = _recips(1);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(MockVeilWrapper.NotOperator.selector, owner, address(relay)));
        relay.sendDirect(rec, h, proof, CAP);
    }

    // ------------------------------------------------------ v2 typed data

    function test_Signature_WrongMaxFeeBpsFieldFails() public {
        _setFee(50);
        SendReq memory r = _buildSend(_vec(1_000_000), 50, 6);
        bytes memory sig = _signSend(ownerPk, r);
        bytes memory err = abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner);

        r.maxFeeBps = 100; // a submitter trying to raise the signed cap
        vm.expectRevert(err);
        _sendWith(r, sig);

        r.maxFeeBps = 49; // or lower it
        vm.expectRevert(err);
        _sendWith(r, sig);

        r.maxFeeBps = 50; // the signed value works
        _sendWith(r, sig);
        assertTrue(relay.usedNonce(owner, 6));
    }

    function test_Signature_OldVersionOneDomainRejected() public {
        SendReq memory r = _buildSend(_vec(1_000_000), 100, 6);
        bytes32 v1Domain = keccak256(abi.encode(T_DOMAIN, keccak256("VeilRelay"), keccak256("1"), block.chainid, address(relay)));
        bytes memory sig = _rsv(ownerPk, keccak256(abi.encodePacked(hex"1901", v1Domain, _sendHash(r))));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner));
        _sendWith(r, sig);
    }

    function test_Signature_V1TypehashWithoutMaxFeeRejected() public {
        SendReq memory r = _buildSend(_vec(1_000_000), 100, 6);
        bytes32 v1Type = keccak256(
            "Send(address owner,address[] recipients,bytes32[] amounts,bytes inputProof,uint256 nonce,uint256 deadline)"
        );
        bytes memory rec;
        bytes memory amt;
        for (uint256 i = 0; i < r.recipients.length; i++) {
            rec = bytes.concat(rec, bytes32(uint256(uint160(r.recipients[i]))));
            amt = bytes.concat(amt, r.amounts[i]);
        }
        bytes32 sh = keccak256(abi.encode(v1Type, r.owner, keccak256(rec), keccak256(amt), keccak256(r.proof), r.nonce, r.deadline));
        bytes memory sig = _rsv(ownerPk, _digest(address(relay), block.chainid, sh));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, owner));
        _sendWith(r, sig);
    }

    function test_Signature_ERC1271WalletWithFee() public {
        _setFee(100);
        MockERC1271Wallet wallet = new MockERC1271Wallet(other);
        address w = address(wallet);
        _fund(w);
        ftoken.mintTo(w, 5_000_000);
        uint64[] memory g = _vec(2_020_000);
        SendReq memory r = _buildSend(g, CAP, 1);
        r.owner = w;
        uint64[] memory rb = _recipBals(1);
        _sendWith(r, _signSend(otherPk, r));
        _checkSplit(w, 5_000_000, rb, 0, g, 100);
    }

    // ------------------------------------------------- send counting & wiring

    function test_FeeSend_CountsOncePerBlockNotPerRecipientOrCall() public {
        _setFee(100);
        _direct(owner, _fill(1_010_000, 10), CAP); // ten recipients, one send
        assertEq(vault.sendsSinceSweep(), 1);
        _direct(owner, _fill(1_010_000, 1), CAP); // same block
        SendReq memory r = _buildSend(_vec(1_010_000), CAP, 1);
        _sendWith(r, _signSend(ownerPk, r)); // same block again
        assertEq(vault.sendsSinceSweep(), 1, "three sends in one block count once");
        assertEq(vault.lastCountedBlock(), block.number);

        vm.roll(block.number + 1);
        _direct(owner, _vec(1_010_000), CAP);
        assertEq(vault.sendsSinceSweep(), 2);
    }

    function test_FeeSend_ZeroRateSendIsNotCounted() public {
        _direct(owner, _vec(1_010_000), 0);
        assertEq(vault.sendsSinceSweep(), 0);
        assertEq(vault.lastCountedBlock(), 0);
    }

    function test_FeeSend_RevertsIfRelayWasNeverBoundToTheVault() public {
        VeilFeeVault v2 = _newVault(address(ftoken));
        VeilRelay r2 = new VeilRelay(address(ftoken), address(v2));
        vm.prank(admin);
        v2.proposeFee(50, feeTo);
        skip(FEE_DELAY);
        vm.prank(admin);
        v2.applyFee();
        vm.prank(owner);
        ftoken.setOperator(address(r2), true);

        VeilRelay saved = relay;
        relay = r2; // _enc binds the proof to the relay under test
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_000_000));
        relay = saved;

        address[] memory rec = _recips(1);
        vm.prank(owner);
        vm.expectRevert(VeilFeeVault.NotRelay.selector);
        r2.sendDirect(rec, h, proof, CAP);
        assertEq(_bal(owner), FUNDS, "reverts atomically");
    }

    function test_FeeSend_RelayHoldsZeroAfterEveryCall() public {
        _setFee(100);
        for (uint256 i = 1; i <= 4; i++) {
            _direct(owner, _fill(uint64(1_000_000 * i + 17), i * 2), CAP);
            assertEq(_bal(address(relay)), 0);
            SendReq memory r = _buildSend(_vec(uint64(999 * i)), CAP, i);
            _sendWith(r, _signSend(ownerPk, r));
            assertEq(_bal(address(relay)), 0);
        }
    }

    function test_FeeSend_ShieldUnshieldCancelStillWorkOnFeeToken() public {
        _setFee(100);
        ShieldReq memory h = _shieldReq(10e6, 1);
        _shieldWith(h, _signShield(ownerPk, h));
        UnshieldReq memory u = _unshieldReq(2);
        _unshieldWith(u, _signUnshield(ownerPk, u));
        vm.prank(owner);
        relay.cancel(3);
        assertEq(ftoken.wrapped(owner), 10e6);
        assertEq(ftoken.unwrapCount(), 1);
        assertEq(vault.sendsSinceSweep(), 0, "only fee-bearing sends are counted");
    }
}
