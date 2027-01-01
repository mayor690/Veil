// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayBase} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";
import {MockUnderlying} from "./mocks/MockUnderlying.sol";
import {MockERC1271Wallet} from "./mocks/MockERC1271Wallet.sol";

/// @dev Deployment, happy paths, third-party submission, cancel, and EOA / ERC-1271 signatures.
contract VeilRelayTest is VeilRelayBase {
    // -------------------------------------------------------------- deployment

    function test_Constructor_StoresTokenAndUnderlying() public view {
        assertEq(relay.TOKEN(), address(token));
        assertEq(relay.UNDERLYING(), address(usdc));
        assertEq(relay.VAULT(), address(vault));
        assertEq(relay.MAX_BATCH(), 10);
        assertEq(relay.MAX_TTL(), 1 hours);
    }

    function test_Constructor_RevertsOnZeroToken() public {
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidToken.selector, address(0)));
        new VeilRelay(address(0), address(vault));
    }

    function test_Constructor_RevertsOnTokenWithoutCode() public {
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidToken.selector, stranger));
        new VeilRelay(stranger, address(vault));
    }

    function test_Constructor_RevertsOnZeroUnderlying() public {
        MockVeilWrapper t = new MockVeilWrapper(address(0), 1);
        VeilFeeVault v = _newVault(address(t));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidUnderlying.selector, address(0)));
        new VeilRelay(address(t), address(v));
    }

    function test_Constructor_RevertsOnUnderlyingWithoutCode() public {
        MockVeilWrapper t = new MockVeilWrapper(stranger, 1);
        VeilFeeVault v = _newVault(address(t));
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidUnderlying.selector, stranger));
        new VeilRelay(address(t), address(v));
    }

    function test_DomainSeparator_MatchesIndependentComputation() public view {
        assertEq(relay.DOMAIN_SEPARATOR(), _domainSep(address(relay), block.chainid));
    }

    function test_TypehashConstants_MatchIndependentStrings() public view {
        assertEq(relay.SEND_TYPEHASH(), T_SEND);
        assertEq(relay.SHIELD_TYPEHASH(), T_SHIELD);
        assertEq(relay.UNSHIELD_TYPEHASH(), T_UNSHIELD);
    }

    // -------------------------------------------------------------------- send

    function test_Send_OneRecipient() public {
        SendReq memory r = _sendReq(1, 42);
        bytes memory sig = _signSend(ownerPk, r);

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Sent(owner, 42, 1, 0);
        _sendWith(r, sig);

        assertTrue(relay.usedNonce(owner, 42));
        assertEq(token.transferCount(), 1);
        MockVeilWrapper.TransferCall memory c = token.transferAt(0);
        assertEq(c.caller, address(relay));
        assertEq(c.from, owner);
        assertEq(c.to, r.recipients[0]);
        assertEq(c.handle, r.amounts[0]);
        assertEq(c.proof, r.proof);
    }

    function test_Send_TenRecipientsPreservesOrder() public {
        SendReq memory r = _sendReq(10, 7);
        // reverse one pair so the order is not trivially ascending
        (r.recipients[0], r.recipients[9]) = (r.recipients[9], r.recipients[0]);
        bytes memory sig = _signSend(ownerPk, r);

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Sent(owner, 7, 10, 0);
        _sendWith(r, sig);

        assertEq(token.transferCount(), 10);
        for (uint256 i = 0; i < 10; i++) {
            MockVeilWrapper.TransferCall memory c = token.transferAt(i);
            assertEq(c.from, owner);
            assertEq(c.to, r.recipients[i]);
            assertEq(c.handle, r.amounts[i]);
            assertEq(c.proof, r.proof);
        }
    }

    function test_Send_DeadlineBoundariesAreInclusive() public {
        SendReq memory a = _sendReq(1, 1);
        a.deadline = block.timestamp; // == now
        _sendWith(a, _signSend(ownerPk, a));

        SendReq memory b = _sendReq(1, 2);
        b.deadline = block.timestamp + 1 hours; // == now + MAX_TTL
        _sendWith(b, _signSend(ownerPk, b));
        assertEq(token.transferCount(), 2);
    }

    // ------------------------------------------------------------------ shield

    function test_Shield_Rate1() public {
        ShieldReq memory r = _shieldReq(1000e6, 5);
        bytes memory sig = _signShield(ownerPk, r);
        uint256 ownerBefore = usdc.balanceOf(owner);

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Shielded(owner, 5, 1000e6);
        _shieldWith(r, sig);

        assertEq(ownerBefore - usdc.balanceOf(owner), 1000e6);
        assertEq(usdc.balanceOf(address(token)), 1000e6);
        assertEq(token.wrapped(owner), 1000e6);
        assertEq(usdc.balanceOf(address(relay)), 0);
        assertEq(usdc.allowance(address(relay), address(token)), 0);
        assertEq(token.wrapCount(), 1);
        MockVeilWrapper.WrapCall memory w = token.wrapAt(0);
        assertEq(w.caller, address(relay));
        assertEq(w.to, owner);
        assertEq(w.amount, 1000e6);
        assertTrue(relay.usedNonce(owner, 5));
    }

    function test_Shield_Rate1000RoundsDown() public {
        token.setRate(1000);
        ShieldReq memory r = _shieldReq(12_345, 5);
        bytes memory sig = _signShield(ownerPk, r);
        uint256 ownerBefore = usdc.balanceOf(owner);

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Shielded(owner, 5, 12_000);
        _shieldWith(r, sig);

        assertEq(ownerBefore - usdc.balanceOf(owner), 12_000, "pulls only the rounded amount");
        assertEq(token.wrapped(owner), 12);
        assertEq(token.wrapAt(0).amount, 12_000);
        assertEq(usdc.balanceOf(address(relay)), 0);
        assertEq(usdc.allowance(address(relay), address(token)), 0);
    }

    function test_Shield_ExactMultipleOfRate() public {
        token.setRate(1000);
        ShieldReq memory r = _shieldReq(5_000, 1);
        _shieldWith(r, _signShield(ownerPk, r));
        assertEq(token.wrapAt(0).amount, 5_000);
        assertEq(usdc.balanceOf(address(relay)), 0);
    }

    function test_Shield_PreservesUnsolicitedRelayBalance() public {
        usdc.mint(address(relay), 5);
        ShieldReq memory r = _shieldReq(100, 1);
        _shieldWith(r, _signShield(ownerPk, r));
        assertEq(usdc.balanceOf(address(relay)), 5, "pre-existing dust untouched, nothing new left");
    }

    // ----------------------------------------------------------------- unshield

    function test_Unshield_ToIsAlwaysOwner() public {
        UnshieldReq memory r = _unshieldReq(9);
        bytes memory sig = _signUnshield(ownerPk, r);
        bytes32 expectedId = keccak256(abi.encode("unwrap", uint256(1)));

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Unshielded(owner, 9, expectedId);
        vm.prank(stranger); // a third party submits
        relay.unshield(r.owner, r.amount, r.proof, r.nonce, r.deadline, sig);

        assertEq(token.unwrapCount(), 1);
        MockVeilWrapper.UnwrapCall memory u = token.unwrapAt(0);
        assertEq(u.caller, address(relay));
        assertEq(u.from, owner);
        assertEq(u.to, owner);
        assertEq(u.handle, r.amount);
        assertEq(u.proof, r.proof);
        assertEq(u.requestId, expectedId);
        assertTrue(relay.usedNonce(owner, 9));
    }

    // -------------------------------------------------------- anyone can submit

    function test_AnyoneCanSubmitValidSignedRequests() public {
        SendReq memory s = _sendReq(2, 1);
        ShieldReq memory h = _shieldReq(10e6, 2);
        UnshieldReq memory u = _unshieldReq(3);
        bytes memory ss = _signSend(ownerPk, s);
        bytes memory hs = _signShield(ownerPk, h);
        bytes memory us = _signUnshield(ownerPk, u);

        address[3] memory who = [stranger, alice, address(0xBEEF)];
        vm.prank(who[0]);
        relay.send(s.owner, s.recipients, s.amounts, s.proof, s.maxFeeBps, s.nonce, s.deadline, ss);
        vm.prank(who[1]);
        relay.shield(h.owner, h.amount, h.nonce, h.deadline, hs);
        vm.prank(who[2]);
        relay.unshield(u.owner, u.amount, u.proof, u.nonce, u.deadline, us);

        assertEq(token.transferCount(), 2);
        assertEq(token.wrapped(owner), 10e6);
        assertEq(token.unwrapCount(), 1);
        assertEq(token.transferAt(0).from, owner);
    }

    // ------------------------------------------------------------------ cancel

    function test_Cancel_BurnsNonceAndEmits() public {
        vm.expectEmit(true, true, false, false, address(relay));
        emit VeilRelay.Cancelled(owner, 77);
        vm.prank(owner);
        relay.cancel(77);
        assertTrue(relay.usedNonce(owner, 77));
    }

    function test_Cancel_BlocksSignedRequest() public {
        SendReq memory r = _sendReq(1, 77);
        bytes memory sig = _signSend(ownerPk, r);
        vm.prank(owner);
        relay.cancel(77);

        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 77));
        _sendWith(r, sig);
        assertEq(token.transferCount(), 0);
    }

    function test_Cancel_OnlyBurnsCallersOwnNonce() public {
        vm.prank(stranger);
        relay.cancel(77);
        assertTrue(relay.usedNonce(stranger, 77));
        assertFalse(relay.usedNonce(owner, 77));

        // the owner's request with the same nonce value still executes
        SendReq memory r = _sendReq(1, 77);
        _sendWith(r, _signSend(ownerPk, r));
        assertEq(token.transferCount(), 1);
    }

    function test_Cancel_RevertsIfAlreadyUsed() public {
        vm.startPrank(owner);
        relay.cancel(3);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 3));
        relay.cancel(3);
        vm.stopPrank();
    }

    function test_Cancel_RevertsIfNonceConsumedByAction() public {
        _doAction(K_SHIELD, 12);
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.NonceUsed.selector, owner, 12));
        relay.cancel(12);
    }

    // ------------------------------------------------------ EIP-712 signatures

    function test_Signature_EOA_AllThreeActions() public {
        _doAction(K_SEND, 1);
        _doAction(K_SHIELD, 2);
        _doAction(K_UNSHIELD, 3);
        assertTrue(relay.usedNonce(owner, 1) && relay.usedNonce(owner, 2) && relay.usedNonce(owner, 3));
    }

    function test_Signature_ERC1271Wallet_AllThreeActions() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(other);
        address w = address(wallet);
        _fund(w);

        SendReq memory s = _sendReq(1, 1);
        s.owner = w;
        _sendWith(s, _signSend(otherPk, s)); // signed by the wallet's signer key

        ShieldReq memory h = _shieldReq(100e6, 2);
        h.owner = w;
        _shieldWith(h, _signShield(otherPk, h));

        UnshieldReq memory u = _unshieldReq(3);
        u.owner = w;
        _unshieldWith(u, _signUnshield(otherPk, u));

        assertEq(token.transferAt(0).from, w);
        assertEq(token.wrapped(w), 100e6);
        assertEq(token.unwrapAt(0).to, w);
    }

    function test_Signature_ERC1271Wallet_RejectsWrongSigner() public {
        MockERC1271Wallet wallet = new MockERC1271Wallet(other);
        _fund(address(wallet));
        SendReq memory s = _sendReq(1, 1);
        s.owner = address(wallet);
        bytes memory sig = _signSend(ownerPk, s); // not the wallet's signer
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidSignature.selector, address(wallet)));
        _sendWith(s, sig);
    }
}
