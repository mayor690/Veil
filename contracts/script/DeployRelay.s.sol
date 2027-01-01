// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";

/// @notice Deploy VeilFeeVault and VeilRelay (v2) on BNB Smart Chain Testnet (chain 97), pointed at cUSDCMock.
/// @dev Supply the funded broadcaster's private key only through Foundry's command line:
/// forge script contracts/script/DeployRelay.s.sol:DeployRelay --rpc-url bsc_testnet --private-key $PRIVATE_KEY --broadcast
/// This script never reads a key. The broadcaster becomes the vault admin; hand it over with the two-step
/// transfer if another wallet should hold it. The fee starts at 0% with no recipient.
contract DeployRelay is Script {
    /// @notice Confidential USDC wrapper proxy on BNB Smart Chain Testnet.
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;
    /// @notice Testnet: no delay on fee changes. Use a longer delay on mainnet.
    uint64 internal constant FEE_DELAY = 0;
    /// @notice Testnet: release fee totals after one counted send. Raise this on mainnet so a total always mixes several sends.
    uint256 internal constant MIN_SWEEP_SENDS = 1;

    error WrongChain();

    /// @notice Deploy the vault, then the relay that points at it, then bind the relay to the vault.
    function run() external returns (VeilFeeVault vault, VeilRelay relay) {
        if (block.chainid != 97) revert WrongChain();
        vm.startBroadcast();
        (, address broadcaster,) = vm.readCallers();
        vault = new VeilFeeVault(CUSDC_MOCK, broadcaster, FEE_DELAY, MIN_SWEEP_SENDS);
        relay = new VeilRelay(CUSDC_MOCK, address(vault));
        vault.bindRelay(address(relay));
        vm.stopBroadcast();
        console.log("VeilFeeVault deployed at", address(vault));
        console.log("VeilRelay deployed at", address(relay));
        console.log("Set NEXT_PUBLIC_VEIL_RELAY_ADDRESS and NEXT_PUBLIC_VEIL_FEE_VAULT_ADDRESS in .env");
    }
}
