// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {console2} from "forge-std/console2.sol";
import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilPayrollBase} from "./VeilPayroll.Base.t.sol";

/// @dev Informational only: prints the EVM gas of the batch entry points under the FHE test
/// harness (the mock coprocessor, not real HCU cost). No pass/fail meaning beyond "it runs".
contract VeilPayrollGasTest is VeilPayrollBase {
    function _runSchedule(uint256 lines, uint256 maxLines) internal returns (uint256 used) {
        uint256 id = _simple(1, 0, uint64(block.timestamp), lines, 5e6, true);
        vm.prank(agent);
        uint256 g = gasleft();
        payroll.executeSchedule(owner, id, maxLines);
        used = g - gasleft();
    }

    function test_gas_payMany10() public {
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(5e6, 10));
        address[] memory r = _rs(10);
        vm.prank(owner);
        uint256 g = gasleft();
        payroll.payMany(owner, policyId, r, ext, proof);
        console2.log("payMany(10 recipients) gas:", g - gasleft());
    }

    function test_gas_payMany10WithFee() public {
        _setFee(100, feeTo);
        (externalEuint64[] memory ext, bytes memory proof) = _enc(owner, _fill(5e6, 10));
        address[] memory r = _rs(10);
        vm.prank(owner);
        uint256 g = gasleft();
        payroll.payMany(owner, policyId, r, ext, proof);
        console2.log("payMany(10 recipients, 1% fee) gas:", g - gasleft());
    }

    function test_gas_executeSchedule1() public {
        console2.log("executeSchedule(maxLines 1) gas:", _runSchedule(1, 1));
    }

    function test_gas_executeSchedule5() public {
        console2.log("executeSchedule(maxLines 5) gas:", _runSchedule(5, 5));
    }

    function test_gas_executeSchedule10() public {
        console2.log("executeSchedule(maxLines 10) gas:", _runSchedule(10, 10));
    }

    function test_gas_executeSchedule10WithFee() public {
        _setFee(100, feeTo);
        console2.log("executeSchedule(maxLines 10, 1% fee) gas:", _runSchedule(10, 10));
    }
}
