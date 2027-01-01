// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayFeeBase} from "./VeilRelay.FeeBase.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";
import {MockFeeToken} from "./mocks/MockFeeToken.sol";
import {MockVeilWrapper} from "./mocks/MockVeilWrapper.sol";

/// @dev Fee path on a token with real encrypted balances: zero-fee parity with v1, exact splits,
/// short balances and constructor wiring of the vault.
contract VeilRelayFeeTest is VeilRelayFeeBase {
    // ------------------------------------------------------------ constructor

    function test_Constructor_RevertsOnZeroVault() public {
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidVault.selector, address(0)));
        new VeilRelay(address(ftoken), address(0));
    }

    function test_Constructor_RevertsOnVaultWithoutCode() public {
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.InvalidVault.selector, stranger));
        new VeilRelay(address(ftoken), stranger);
    }

    function test_Constructor_RevertsIfVaultTokenDiffers() public {
        MockFeeToken other2 = new MockFeeToken(address(usdc), 1);
        vm.expectRevert(abi.encodeWithSelector(VeilRelay.VaultTokenMismatch.selector, address(ftoken), address(other2)));
        new VeilRelay(address(other2), address(vault));
    }

    // -------------------------------------------------- 0% behaves exactly like v1

    function test_ZeroFee_ForwardsHandlesStraightToRecipients() public {
        uint64[] memory g = new uint64[](3);
        g[0] = 1_000e6;
        g[1] = 7;
        g[2] = 123_456_789;
        SendReq memory r = _buildSend(g, 0, 11);
        uint256 callsBefore = ftoken.transferCount();

        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Sent(owner, 11, 3, 0);
        _sendWith(r, _signSend(ownerPk, r));

        assertEq(ftoken.transferCount() - callsBefore, 3, "one token call per recipient, no extras");
        assertEq(ftoken.confidentialTransferCount(), 0, "no relay-side transfers at 0%");
        for (uint256 i = 0; i < 3; i++) {
            MockVeilWrapper.TransferCall memory c = ftoken.transferAt(callsBefore + i);
            assertEq(c.caller, address(relay));
            assertEq(c.from, owner);
            assertEq(c.to, r.recipients[i], "recipient is the final destination");
            assertEq(c.handle, r.amounts[i]);
            assertEq(c.proof, r.proof);
            assertEq(_bal(r.recipients[i]), g[i], "recipient gets the full gross");
        }
        assertEq(_bal(owner), FUNDS - g[0] - g[1] - g[2]);
        assertEq(_bal(address(vault)), 0);
        assertEq(_bal(address(relay)), 0);
        assertEq(vault.sendsSinceSweep(), 0, "0% sends are not counted");
    }

    function test_ZeroFee_DirectMatchesSigned() public {
        _direct(owner, _fill(500e6, 2), 0);
        assertEq(_bal(address(uint160(0xA000))), 500e6);
        assertEq(_bal(address(uint160(0xA001))), 500e6);
        assertEq(_bal(address(vault)), 0);
        assertEq(vault.sendsSinceSweep(), 0);
    }

    function test_ZeroFee_ShortBalanceMovesZeroWithoutRevert() public {
        address poor = _actor("poor0", 100);
        uint64[] memory g = _vec(101);
        _direct(poor, g, 0);
        assertEq(_bal(poor), 100);
        assertEq(_bal(address(uint160(0xA000))), 0);
    }

    // ---------------------------------------------------------------- fee splits

    function test_FeeSplit_OneRecipientExactNumbers() public {
        _setFee(50);
        uint64 g = 1_005_000_000; // 1005 USDC: floor(1005e6 / 10050) = 100000, fee = 100000 * 50 = 5_000_000
        _direct(owner, _vec(g), CAP);
        assertEq(_fee(g, 50), 5_000_000);
        assertEq(_bal(address(uint160(0xA000))), g - 5_000_000);
        assertEq(_bal(address(vault)), 5_000_000);
        assertEq(_bal(owner), FUNDS - g);
        assertEq(_bal(address(relay)), 0);
    }

    function test_FeeSplit_SmallAmountsPayNoFee() public {
        _setFee(100);
        // below 10000 + bps units the integer division is zero, so the whole gross reaches the recipient
        uint64[] memory g = new uint64[](4);
        g[0] = 1;
        g[1] = 9_999;
        g[2] = 10_000;
        g[3] = 10_099;
        uint64[] memory rb = _recipBals(4);
        _direct(owner, g, CAP);
        _checkSplit(owner, FUNDS, rb, 0, g, 100);
        assertEq(_bal(address(vault)), 0, "no fee on dust");
        assertEq(_bal(address(uint160(0xA003))), 10_099);
    }

    function test_FeeSplit_FirstChargeableAmount() public {
        _setFee(100);
        _direct(owner, _vec(10_100), CAP); // floor(10100/10100)*100 = 100
        assertEq(_bal(address(vault)), 100);
        assertEq(_bal(address(uint160(0xA000))), 10_000);
    }

    function test_FeeSplit_TableOfRatesAndAmounts() public {
        uint16[7] memory rates = [uint16(1), 10, 25, 30, 50, 99, 100];
        uint64[11] memory amts = [
            uint64(1),
            9_999,
            10_000,
            10_001,
            10_099,
            10_100,
            1_000_000,
            123_456_789,
            1_000_000_000_000,
            999_999_999_999_999,
            type(uint64).max
        ];
        uint256 k;
        for (uint256 a = 0; a < rates.length; a++) {
            _setFee(rates[a]);
            for (uint256 b = 0; b < amts.length; b++) {
                address who = _actor(string.concat("t", vm.toString(k)), amts[b]);
                recipBase = uint160(0xB000 + k++); // fresh recipient: balances are uint64 and wrap on overflow
                uint64[] memory g = _vec(amts[b]);
                uint64[] memory rb = _recipBals(1);
                uint64 vb = _bal(address(vault));
                _direct(who, g, CAP);
                _checkSplit(who, amts[b], rb, vb, g, rates[a]);
            }
        }
    }

    function test_FeeSplit_LargestUint64DoesNotOverflow() public {
        _setFee(100);
        address big = _actor("big", type(uint64).max);
        uint64[] memory rb = _recipBals(1);
        _direct(big, _vec(type(uint64).max), CAP);
        uint64 fee = _fee(type(uint64).max, 100);
        assertEq(fee, (type(uint64).max / 10_100) * 100);
        assertEq(_bal(address(vault)), fee);
        assertEq(_bal(address(uint160(0xA000))) - rb[0], type(uint64).max - fee);
        assertEq(_bal(big), 0);
        assertEq(_bal(address(relay)), 0);
    }

    function test_FeeSplit_TenRecipientsMixedAmounts() public {
        _setFee(30);
        uint64[] memory g = new uint64[](10);
        for (uint256 i = 0; i < 10; i++) {
            g[i] = uint64(1_000_000 * (i + 1) + i * 37);
        }
        uint64[] memory rb = _recipBals(10);
        _direct(owner, g, CAP);
        _checkSplit(owner, FUNDS, rb, 0, g, 30);
    }

    function test_FeeSplit_SignedSendSameAsDirect() public {
        _setFee(100);
        uint64[] memory g = new uint64[](3);
        g[0] = 2_000_000;
        g[1] = 5_550_001;
        g[2] = 42;
        SendReq memory r = _buildSend(g, CAP, 5);
        uint64[] memory rb = _recipBals(3);
        vm.expectEmit(true, true, false, true, address(relay));
        emit VeilRelay.Sent(owner, 5, 3, 100);
        vm.prank(stranger);
        _sendWith(r, _signSend(ownerPk, r));
        _checkSplit(owner, FUNDS, rb, 0, g, 100);
    }

    function test_FeeSplit_RelayPullsToItselfThenPaysOut() public {
        _setFee(100);
        SendReq memory r = _buildSend(_fill(1_000_000, 2), CAP, 1);
        uint256 before = ftoken.transferCount();
        _sendWith(r, _signSend(ownerPk, r));
        for (uint256 i = 0; i < 2; i++) {
            MockVeilWrapper.TransferCall memory c = ftoken.transferAt(before + i);
            assertEq(c.caller, address(relay));
            assertEq(c.from, owner);
            assertEq(c.to, address(relay), "gross is pulled to the relay first");
            assertEq(c.handle, r.amounts[i], "handle forwarded unchanged");
            assertEq(c.proof, r.proof);
        }
        assertEq(ftoken.confidentialTransferCount(), 3, "one payout per recipient plus one fee transfer");
    }

    function test_FeeSplit_RecipientMayBeTheVault() public {
        _setFee(100);
        address[] memory rec = new address[](1);
        rec[0] = address(vault);
        (bytes32[] memory h, bytes memory proof) = _enc(_vec(1_010_000));
        vm.prank(owner);
        relay.sendDirect(rec, h, proof, CAP);
        assertEq(_bal(address(vault)), 1_010_000, "net plus fee both land in the vault");
        assertEq(_bal(address(relay)), 0);
    }

    // ------------------------------------------------------------ short balance

    function test_ShortBalance_MovesZeroAndDoesNotRevert() public {
        _setFee(100);
        address poor = _actor("poor", 1_000);
        uint64[] memory rb = _recipBals(1);
        _direct(poor, _vec(2_000_000), CAP);
        assertEq(_bal(poor), 1_000, "nothing debited");
        assertEq(_bal(address(uint160(0xA000))) - rb[0], 0);
        assertEq(_bal(address(vault)), 0);
        assertEq(_bal(address(relay)), 0);
    }

    function test_ShortBalance_PartialBatchOnlyPaysWhatFits() public {
        _setFee(100);
        address poor = _actor("poor2", 3_000_000);
        uint64[] memory g = new uint64[](3);
        g[0] = 2_020_000; // fits: fee 20000
        g[1] = 2_000_000; // 980000 left -> moves zero
        g[2] = 900_000; // fits the remainder: fee 0 (< 10100 * 100? floor(900000/10100)=89 -> 8900)
        uint64[] memory rb = _recipBals(3);
        uint64 vb = _bal(address(vault));
        _direct(poor, g, CAP);
        _checkSplit(poor, 3_000_000, rb, vb, g, 100);
        assertEq(_bal(address(uint160(0xA001))), 0, "the unaffordable line paid nothing");
    }

    function test_ShortBalance_SignedSendDoesNotRevertAndConsumesNonce() public {
        _setFee(100);
        vm.prank(owner);
        ftoken.setOperator(address(relay), true);
        SendReq memory r = _buildSend(_vec(FUNDS + 1), CAP, 8);
        _sendWith(r, _signSend(ownerPk, r));
        assertTrue(relay.usedNonce(owner, 8));
        assertEq(_bal(owner), FUNDS);
        assertEq(_bal(address(vault)), 0);
        assertEq(_bal(address(relay)), 0);
    }

    // --------------------------------------------------------------------- fuzz

    function testFuzz_FeeSplit_AnyRateAndAmounts(uint256 bpsSeed, uint8 nSeed, uint64[6] memory g6, uint64 f, uint8 mode)
        public
    {
        uint16 bps = uint16(bound(bpsSeed, 0, 100));
        uint256 n = bound(nSeed, 1, 6);
        uint64[] memory g = new uint64[](n);
        uint256 sum;
        for (uint256 i = 0; i < n; i++) {
            g[i] = i % 2 == 1 ? g6[i] % 1_000_000_000_000 : g6[i];
            sum += g[i];
        }
        uint256 capped = sum > type(uint64).max ? type(uint64).max : sum;
        uint64 funds = mode % 3 == 0 ? uint64(capped) : mode % 3 == 1 ? f : uint64(capped / 2);

        if (bps != 0) _setFee(bps);
        address who = _actor("fz", funds);
        uint64[] memory rb = _recipBals(n);
        _direct(who, g, CAP);
        _checkSplit(who, funds, rb, 0, g, bps);
    }

    function testFuzz_FeeNeverExceedsOnePercentOfPulled(uint64 gross, uint16 bpsSeed) public {
        uint16 bps = uint16(bound(bpsSeed, 1, 100));
        _setFee(bps);
        address who = _actor("fz2", gross);
        _direct(who, _vec(gross), CAP);
        uint64 fee = _bal(address(vault));
        assertLe(uint256(fee) * 10_000, uint256(gross) * bps, "fee <= gross * bps / 10000");
        assertLt(fee, gross == 0 ? 1 : gross, "fee < gross");
        assertEq(_bal(address(uint160(0xA000))) + fee, gross);
    }
}
