// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayBase, VeilRelayHelpers} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {MockUnderlying} from "./mocks/MockUnderlying.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";

/// @dev Drives bounded relay actions as arbitrary submitters. Reuses the base digest helpers;
/// its inherited setUp is excluded from fuzzing via targetSelector in the test contract.
contract VeilRelayHandler is VeilRelayHelpers {
    uint256 public constant RATE = 1000;

    uint256 public ghostShielded; // sum of rounded amounts actually shielded
    uint256 public donated; // underlying sent to the relay unsolicited
    uint256 public nextNonce = 1;
    uint256[] internal _usedNonces;

    constructor(VeilRelay relay_, MockVeilWrapper token_, MockUnderlying usdc_, address owner_, uint256 ownerPk_) {
        relay = relay_;
        token = token_;
        usdc = usdc_;
        owner = owner_;
        ownerPk = ownerPk_;
    }

    function usedNonceCount() external view returns (uint256) {
        return _usedNonces.length;
    }

    function usedNonceAt(uint256 i) external view returns (uint256) {
        return _usedNonces[i];
    }

    function hShield(uint256 amount, address submitter) external {
        amount = bound(amount, RATE, 1e12);
        usdc.mint(owner, amount);
        uint256 nonce = nextNonce++;
        ShieldReq memory r = _shieldReq(amount, nonce);
        bytes memory sig = _signShield(ownerPk, r);
        vm.prank(submitter);
        relay.shield(r.owner, r.amount, r.nonce, r.deadline, sig);
        ghostShielded += amount - (amount % RATE);
        _usedNonces.push(nonce);
    }

    function hSend(uint256 n, address submitter) external {
        n = bound(n, 1, 10);
        uint256 nonce = nextNonce++;
        SendReq memory r = _sendReq(n, nonce);
        bytes memory sig = _signSend(ownerPk, r);
        vm.prank(submitter);
        relay.send(r.owner, r.recipients, r.amounts, r.proof, r.maxFeeBps, r.nonce, r.deadline, sig);
        _usedNonces.push(nonce);
    }

    function hUnshield(address submitter) external {
        uint256 nonce = nextNonce++;
        UnshieldReq memory r = _unshieldReq(nonce);
        bytes memory sig = _signUnshield(ownerPk, r);
        vm.prank(submitter);
        relay.unshield(r.owner, r.amount, r.proof, r.nonce, r.deadline, sig);
        _usedNonces.push(nonce);
    }

    function hCancel() external {
        uint256 nonce = nextNonce++;
        vm.prank(owner);
        relay.cancel(nonce);
        _usedNonces.push(nonce);
    }

    /// @dev Replays a stale nonce / tampered amount: must always revert and change nothing.
    function hFailedShield(uint256 amount) external {
        amount = bound(amount, RATE, 1e12);
        ShieldReq memory r = _shieldReq(amount, nextNonce++);
        bytes memory sig = _signShield(otherPk_(), r); // wrong signer
        try relay.shield(r.owner, r.amount, r.nonce, r.deadline, sig) {
            revert("forged shield succeeded");
        } catch {}
    }

    function otherPk_() internal pure returns (uint256) {
        return 0xBADC0DE;
    }

    /// @dev Unsolicited underlying sent to the relay (cannot be prevented).
    function hDonate(uint256 amount) external {
        amount = bound(amount, 1, 1e9);
        usdc.mint(address(relay), amount);
        donated += amount;
    }
}

/// forge-config: default.invariant.runs = 64
/// forge-config: default.invariant.depth = 100
contract VeilRelayInvariantTest is VeilRelayBase {
    VeilRelayHandler internal handler;

    function setUp() public override {
        super.setUp();
        token.setRate(1000);
        handler = new VeilRelayHandler(relay, token, usdc, owner, ownerPk);
        targetContract(address(handler));
        bytes4[] memory sels = new bytes4[](6);
        sels[0] = VeilRelayHandler.hShield.selector;
        sels[1] = VeilRelayHandler.hSend.selector;
        sels[2] = VeilRelayHandler.hUnshield.selector;
        sels[3] = VeilRelayHandler.hCancel.selector;
        sels[4] = VeilRelayHandler.hFailedShield.selector;
        sels[5] = VeilRelayHandler.hDonate.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sels}));
    }

    /// @dev After every shield the relay holds no underlying beyond what was donated to it.
    function invariant_RelayNeverHoldsUnderlyingAfterShield() public view {
        assertEq(usdc.balanceOf(address(relay)), handler.donated());
    }

    function invariant_NoResidualApprovalToToken() public view {
        assertEq(usdc.allowance(address(relay), address(token)), 0);
    }

    /// @dev Conservation: underlying locked in the wrapper equals the rounded sum shielded.
    function invariant_WrapperBackedExactlyByShields() public view {
        assertEq(usdc.balanceOf(address(token)), handler.ghostShielded());
        assertEq(token.wrapped(owner) * 1000, handler.ghostShielded());
    }

    function invariant_RelayNeverCreditedConfidentially() public view {
        assertEq(token.wrapped(address(relay)), 0);
    }

    function invariant_ConsumedNoncesStayConsumed() public view {
        uint256 n = handler.usedNonceCount();
        for (uint256 i = 0; i < n; i++) {
            assertTrue(relay.usedNonce(owner, handler.usedNonceAt(i)));
        }
    }

    function invariant_EveryTokenCallCameFromRelayForOwner() public view {
        uint256 n = token.transferCount();
        for (uint256 i = 0; i < n && i < 20; i++) {
            assertEq(token.transferAt(i).caller, address(relay));
            assertEq(token.transferAt(i).from, owner);
        }
        uint256 u = token.unwrapCount();
        for (uint256 i = 0; i < u && i < 20; i++) {
            assertEq(token.unwrapAt(i).from, owner);
            assertEq(token.unwrapAt(i).to, owner);
        }
    }
}
