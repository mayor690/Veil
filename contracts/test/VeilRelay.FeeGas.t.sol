// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console} from "forge-std/console.sol";
import {VeilRelayFeeBase} from "./VeilRelay.FeeBase.t.sol";

/// @dev Gas measurements for relay.send / relay.sendDirect with the fee ON (30 bps) and OFF (0) for
/// 1, 5 and 10 recipients. Each measurement runs in its own test (fresh state, so cold/warm storage
/// is identical across runs). Gas is a gasleft() delta taken around the single relay call; proof
/// encryption, request building and signing happen outside the measured window. The token is the
/// FHEVM-backed MockFeeToken, so token-side numbers are mock costs, not the real wrapper's.
/// The only assertions are sanity checks that the call really moved funds.
contract VeilRelayFeeGasTest is VeilRelayFeeBase {
    uint16 internal constant FEE_ON = 30;
    uint64 internal constant GROSS = 1_000e6;

    // ---------------------------------------------------------------- measurement helpers

    function _measureSend(uint256 n, uint16 bps, string memory label) internal {
        if (bps != 0) _setFee(bps);
        SendReq memory r = _buildSend(_fill(GROSS, n), CAP, 1);
        bytes memory sig = _signSend(ownerPk, r);

        uint256 before = gasleft();
        _sendWith(r, sig);
        uint256 used = before - gasleft();

        console.log(label, n, used);
        _sanity(n, bps);
    }

    function _measureDirect(uint256 n, uint16 bps, string memory label) internal {
        if (bps != 0) _setFee(bps);
        (bytes32[] memory h, bytes memory proof) = _enc(_fill(GROSS, n));
        address[] memory rc = _recips(n);

        vm.prank(owner);
        uint256 before = gasleft();
        relay.sendDirect(rc, h, proof, CAP);
        uint256 used = before - gasleft();

        console.log(label, n, used);
        _sanity(n, bps);
    }

    /// @dev Token-side cost alone at 0%: the same n confidentialTransferFrom calls, made straight on
    /// the token as the relay. Relay overhead at 0% = relay.sendDirect gas - this number.
    function _measureTokenOnly(uint256 n) internal {
        (bytes32[] memory h, bytes memory proof) = _enc(_fill(GROSS, n));
        address[] memory rc = _recips(n);

        vm.startPrank(address(relay));
        uint256 before = gasleft();
        for (uint256 i = 0; i < n; i++) {
            ftoken.confidentialTransferFrom(owner, rc[i], h[i], proof);
        }
        uint256 used = before - gasleft();
        vm.stopPrank();

        console.log("GAS token-only n transferFrom calls (0% equivalent):", n, used);
    }

    function _sanity(uint256 n, uint16 bps) internal {
        uint64 fee = _fee(GROSS, bps);
        assertEq(_bal(address(uint160(recipBase))), GROSS - fee, "first recipient net");
        assertEq(_bal(address(uint160(recipBase) + uint160(n - 1))), GROSS - fee, "last recipient net");
        assertEq(_bal(address(vault)), uint64(fee * n), "vault fees");
    }

    // ---------------------------------------------------------------- fee ON (30 bps)

    function test_Gas_Send_FeeOn_1() public {
        _measureSend(1, FEE_ON, "GAS send fee=30bps recipients:");
    }

    function test_Gas_Send_FeeOn_5() public {
        _measureSend(5, FEE_ON, "GAS send fee=30bps recipients:");
    }

    function test_Gas_Send_FeeOn_10() public {
        _measureSend(10, FEE_ON, "GAS send fee=30bps recipients:");
    }

    function test_Gas_SendDirect_FeeOn_1() public {
        _measureDirect(1, FEE_ON, "GAS sendDirect fee=30bps recipients:");
    }

    function test_Gas_SendDirect_FeeOn_5() public {
        _measureDirect(5, FEE_ON, "GAS sendDirect fee=30bps recipients:");
    }

    function test_Gas_SendDirect_FeeOn_10() public {
        _measureDirect(10, FEE_ON, "GAS sendDirect fee=30bps recipients:");
    }

    // ---------------------------------------------------------------- fee OFF (0 bps)

    function test_Gas_Send_FeeOff_1() public {
        _measureSend(1, 0, "GAS send fee=0 recipients:");
    }

    function test_Gas_Send_FeeOff_5() public {
        _measureSend(5, 0, "GAS send fee=0 recipients:");
    }

    function test_Gas_Send_FeeOff_10() public {
        _measureSend(10, 0, "GAS send fee=0 recipients:");
    }

    function test_Gas_SendDirect_FeeOff_1() public {
        _measureDirect(1, 0, "GAS sendDirect fee=0 recipients:");
    }

    function test_Gas_SendDirect_FeeOff_5() public {
        _measureDirect(5, 0, "GAS sendDirect fee=0 recipients:");
    }

    function test_Gas_SendDirect_FeeOff_10() public {
        _measureDirect(10, 0, "GAS sendDirect fee=0 recipients:");
    }

    // ---------------------------------------------------------------- token-only baseline (0%)

    function test_Gas_TokenOnly_1() public {
        _measureTokenOnly(1);
    }

    function test_Gas_TokenOnly_5() public {
        _measureTokenOnly(5);
    }

    function test_Gas_TokenOnly_10() public {
        _measureTokenOnly(10);
    }
}
