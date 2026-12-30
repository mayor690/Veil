// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console} from "forge-std/Script.sol";
import {VeilRelay} from "../src/VeilRelay.sol";

/// @notice Deploy VeilRelay on BNB Smart Chain Testnet (chain 97), pointed at cUSDCMock.
/// @dev Supply the funded broadcaster's private key only through Foundry's command line:
/// forge script contracts/script/DeployRelay.s.sol:DeployRelay --rpc-url bsc_testnet --private-key $PRIVATE_KEY --broadcast
/// This script never reads a key or configures any privileged role.
contract DeployRelay is Script {
    /// @notice Confidential USDC wrapper proxy on BNB Smart Chain Testnet.
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    error WrongChain();

    /// @notice Deploy the immutable relay using the broadcaster selected on the command line.
    function run() external returns (VeilRelay relay) {
        if (block.chainid != 97) revert WrongChain();
        vm.startBroadcast();
        relay = new VeilRelay(CUSDC_MOCK);
        vm.stopBroadcast();
        console.log("VeilRelay deployed at", address(relay));
        console.log("Set NEXT_PUBLIC_VEIL_RELAY_ADDRESS to this address in .env");
    }
}
