// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayFeeBase} from "./VeilRelay.FeeBase.t.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";

/// @dev sweep(): recipient and send-count gating, whole-balance transfer, reset and once-per-block counting.
contract VeilFeeVaultSweepTest is VeilRelayFeeBase {
    uint64 internal constant G = 1_010_000; // fee at 100 bps: floor(G / 10100) * 100 = 10_000

    function setUp() public override {
        super.setUp();
        _setFee(100);
    }

    /// @dev One fee-bearing send in the current block, then move to the next block.
    function _sendInOwnBlock() internal {
        _direct(owner, _vec(G), CAP);
        vm.roll(block.number + 1);
    }

    function _notEnough(uint256 have) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(VeilFeeVault.NotEnoughSends.selector, have, MIN_SENDS);
    }

    function test_Sweep_RevertsWhenNoRecipientIsSet() public {
        VeilFeeVault v = _newVault(address(ftoken));
        vm.expectRevert(VeilFeeVault.FeeRecipientUnset.selector);
        v.sweep();
    }

    function test_Sweep_RevertsNotEnoughSendsWithNone() public {
        vm.expectRevert(_notEnough(0));
        vault.sweep();
    }

    function test_Sweep_RevertsUntilMinSendsReached() public {
        for (uint256 i = 0; i < MIN_SENDS - 1; i++) {
            _sendInOwnBlock();
            vm.expectRevert(_notEnough(i + 1));
            vault.sweep();
        }
        assertEq(_bal(address(vault)), 2 * 10_000, "fees stay in the vault");
        assertEq(_bal(feeTo), 0);
    }

    function test_Sweep_SendsInTheSameBlockCountOnce() public {
        for (uint256 i = 0; i < 6; i++) {
            _direct(owner, _vec(G), CAP); // six sends, one block
        }
        assertEq(vault.sendsSinceSweep(), 1);
        vm.expectRevert(_notEnough(1));
        vault.sweep();
    }

    function test_Sweep_OneBigBatchCannotStandInForManySends() public {
        _direct(owner, _fill(G, 10), CAP);
        assertEq(vault.sendsSinceSweep(), 1);
        vm.expectRevert(_notEnough(1));
        vault.sweep();
    }

    function test_Sweep_MovesWholeBalanceToRecipientAndResetsCount() public {
        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        assertEq(vault.sendsSinceSweep(), MIN_SENDS);
        assertEq(_bal(address(vault)), 3 * 10_000);

        vm.expectEmit(true, false, false, true, address(vault));
        emit VeilFeeVault.Swept(feeTo);
        vault.sweep();

        assertEq(_bal(feeTo), 3 * 10_000, "recipient receives the whole total");
        assertEq(_bal(address(vault)), 0, "vault emptied");
        assertEq(vault.sendsSinceSweep(), 0, "count reset");
        assertEq(_bal(address(relay)), 0);

        vm.expectRevert(_notEnough(0));
        vault.sweep(); // the next sweep needs a fresh MIN_SENDS
    }

    function test_Sweep_CountDoesNotCarryOverBetweenSweeps() public {
        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        vault.sweep();
        _sendInOwnBlock();
        _sendInOwnBlock();
        vm.expectRevert(_notEnough(2));
        vault.sweep();
        _sendInOwnBlock();
        vault.sweep();
        assertEq(_bal(feeTo), 6 * 10_000, "two sweeps cover all six fees");
        assertEq(_bal(address(vault)), 0);
    }

    function test_Sweep_AnyoneCanTriggerButRecipientIsFixed() public {
        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        vm.prank(stranger);
        vault.sweep();
        assertEq(_bal(feeTo), 3 * 10_000);
        assertEq(_bal(stranger), 0);
        assertEq(_bal(admin), 0);
    }

    function test_Sweep_SameBlockSendAfterSweepIsNotCounted() public {
        for (uint256 i = 0; i < MIN_SENDS - 1; i++) {
            _sendInOwnBlock();
        }
        _direct(owner, _vec(G), CAP); // third counted send, this block
        vault.sweep(); // same block as the counted send
        assertEq(vault.sendsSinceSweep(), 0);
        _direct(owner, _vec(G), CAP); // still the same block: lastCountedBlock is not reset by a sweep
        assertEq(vault.sendsSinceSweep(), 0, "a sweep does not reopen the block for counting");
        vm.roll(block.number + 1);
        _direct(owner, _vec(G), CAP);
        assertEq(vault.sendsSinceSweep(), 1);
    }

    function test_Sweep_StillWorksAfterRateDroppedToZero() public {
        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        _setFee(0);
        vault.sweep();
        assertEq(_bal(feeTo), 3 * 10_000);
    }

    function test_Sweep_PaysTheCurrentRecipientAfterAChange() public {
        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        address newTo = makeAddr("newTo");
        vm.prank(admin);
        vault.proposeFee(100, newTo);
        vault.sweep(); // proposal pending: still the old recipient
        assertEq(_bal(feeTo), 3 * 10_000);

        for (uint256 i = 0; i < MIN_SENDS; i++) {
            _sendInOwnBlock();
        }
        skip(FEE_DELAY);
        vm.prank(admin);
        vault.applyFee();
        vault.sweep();
        assertEq(_bal(newTo), 3 * 10_000);
        assertEq(_bal(feeTo), 3 * 10_000);
    }

    function test_Sweep_RevertsAtomicallyBelowMin() public {
        _sendInOwnBlock();
        uint64 before = _bal(address(vault));
        vm.expectRevert(_notEnough(1));
        vault.sweep();
        assertEq(_bal(address(vault)), before);
        assertEq(vault.sendsSinceSweep(), 1);
    }

    function testFuzz_Sweep_RecipientGetsSumOfAllFees(uint8 nSends, uint64 amount, uint16 bpsSeed) public {
        uint256 n = bound(nSends, MIN_SENDS, 8);
        uint16 bps = uint16(bound(bpsSeed, 1, 100));
        amount = uint64(bound(amount, 0, 1_000_000_000_000));
        _setFee(bps);
        for (uint256 i = 0; i < n; i++) {
            _sendInOwnBlock();
        }
        uint64 expected = uint64(n) * _fee(G, bps);
        _direct(owner, _vec(amount), CAP);
        expected += _fee(amount, bps);
        assertEq(_bal(address(vault)), expected);
        vault.sweep();
        assertEq(_bal(feeTo), expected);
        assertEq(_bal(address(vault)), 0);
        assertEq(vault.sendsSinceSweep(), 0);
    }
}
