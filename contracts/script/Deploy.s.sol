// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {VeilPayroll} from "../src/VeilPayroll.sol";

/// Deploys VeilPayroll on BNB Smart Chain Testnet (chain 97), pointed at cUSDCMock.
///
///   forge script contracts/script/Deploy.s.sol --rpc-url bsc_testnet --private-key $PRIVATE_KEY --broadcast
///
/// The key must belong to a wallet funded with test BNB. Never commit it.
/// ADMIN must be supplied explicitly; FEE_DELAY defaults to 0 seconds on testnet.
contract Deploy is Script {
    /// Confidential USDC (Mock) on BNB Smart Chain Testnet, from Zama's published testnet addresses.
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external returns (VeilPayroll payroll) {
        require(block.chainid == 97, "Deploy: expected BNB Smart Chain Testnet (97)");
        address admin = vm.envAddress("ADMIN");
        uint256 feeDelay = vm.envOr("FEE_DELAY", uint256(0));
        require(admin != address(0), "Deploy: zero admin");
        require(feeDelay <= 7 days, "Deploy: fee delay exceeds 7 days");
        vm.startBroadcast();
        payroll = new VeilPayroll(CUSDC_MOCK, admin, uint64(feeDelay));
        vm.stopBroadcast();
        console.log("VeilPayroll deployed at", address(payroll));
        console.log("Set NEXT_PUBLIC_VEIL_PAYROLL_ADDRESS to this address in .env");
    }
}
