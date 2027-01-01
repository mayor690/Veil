// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {VeilRelayFeeBase} from "./VeilRelay.FeeBase.t.sol";
import {VeilRelayHelpers} from "./VeilRelay.Base.t.sol";
import {VeilRelay} from "../src/VeilRelay.sol";
import {VeilFeeVault} from "../src/VeilFeeVault.sol";

interface IRelayEncryptor {
    function encryptForRelay(uint64[] memory a) external returns (bytes32[] memory, bytes memory);
}

/// @dev Drives sends (signed and direct), fee proposals, applies, sweeps and block advances.
/// It cannot host a second FHEVM stack, so encryption is delegated to the test contract.
contract VeilRelayFeeHandler is VeilRelayHelpers {
    IRelayEncryptor internal enc;
    address public feeTo1;
    address public feeTo2;

    uint256 public nextNonce = 1;
    uint256 public ghostCount; // model of vault.sendsSinceSweep
    uint256 public ghostLastBlock; // model of vault.lastCountedBlock
    bool public sweepMisbehaved; // sweep reverted while it should have succeeded, or the reverse
    bool public overCapAccepted; // the vault accepted a rate above 100

    constructor(
        VeilRelay relay_,
        VeilFeeVault vault_,
        address owner_,
        uint256 ownerPk_,
        address admin_,
        address feeTo1_,
        address feeTo2_,
        address enc_
    ) {
        relay = relay_;
        vault = vault_;
        owner = owner_;
        ownerPk = ownerPk_;
        admin = admin_;
        feeTo1 = feeTo1_;
        feeTo2 = feeTo2_;
        enc = IRelayEncryptor(enc_);
    }

    function hSend(uint256 seed, uint8 nSeed, bool signed_) external {
        uint256 n = bound(nSeed, 1, 10);
        uint64[] memory g = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            uint256 x = uint256(keccak256(abi.encode(seed, i)));
            // mostly modest amounts, sometimes enormous ones the owner cannot afford
            g[i] = x % 5 == 0 ? uint64(x >> 64) : uint64((x >> 64) % 100_000_000_000);
        }
        (bytes32[] memory h, bytes memory proof) = enc.encryptForRelay(g);
        bool charged = vault.feeBps() != 0;

        if (signed_) {
            SendReq memory r = _sendReq(n, nextNonce++);
            r.amounts = h;
            r.proof = proof;
            bytes memory sig = _signSend(ownerPk, r);
            vm.prank(address(0xCAFE));
            relay.send(r.owner, r.recipients, r.amounts, r.proof, r.maxFeeBps, r.nonce, r.deadline, sig);
        } else {
            address[] memory rec = new address[](n);
            for (uint256 i = 0; i < n; i++) {
                rec[i] = address(uint160(0xA000 + i));
            }
            vm.prank(owner);
            relay.sendDirect(rec, h, proof, 100);
        }
        if (charged && block.number != ghostLastBlock) {
            ghostLastBlock = block.number;
            ghostCount++;
        }
    }

    function hPropose(uint16 bps, bool second) external {
        bps = uint16(bound(bps, 0, 140));
        address to = second ? feeTo2 : feeTo1;
        vm.prank(admin);
        if (bps > 100) {
            try vault.proposeFee(bps, to) {
                overCapAccepted = true;
            } catch {}
            return;
        }
        vault.proposeFee(bps, to);
    }

    function hApply() external {
        if (!vault.proposed()) return;
        (,, uint256 at) = vault.pendingFee();
        if (block.timestamp < at) vm.warp(at);
        vm.prank(admin);
        vault.applyFee();
    }

    function hCancel() external {
        if (!vault.proposed()) return;
        vm.prank(admin);
        vault.cancelFee();
    }

    function hRoll(uint8 k) external {
        uint256 d = bound(k, 1, 3);
        vm.roll(block.number + d);
        vm.warp(block.timestamp + 12 * d);
    }

    function hSweep() external {
        bool shouldWork = vault.feeRecipient() != address(0) && ghostCount >= vault.MIN_SWEEP_SENDS();
        try vault.sweep() {
            if (!shouldWork) sweepMisbehaved = true;
            ghostCount = 0;
        } catch {
            if (shouldWork) sweepMisbehaved = true;
        }
    }
}

/// forge-config: default.invariant.runs = 24
/// forge-config: default.invariant.depth = 24
contract VeilRelayFeeInvariantTest is VeilRelayFeeBase {
    VeilRelayFeeHandler internal handler;
    address internal feeTo2 = makeAddr("feeTo2");

    function setUp() public override {
        super.setUp();
        handler = new VeilRelayFeeHandler(relay, vault, owner, ownerPk, admin, feeTo, feeTo2, address(this));
        targetContract(address(handler));
        bytes4[] memory sels = new bytes4[](6);
        sels[0] = VeilRelayFeeHandler.hSend.selector;
        sels[1] = VeilRelayFeeHandler.hPropose.selector;
        sels[2] = VeilRelayFeeHandler.hApply.selector;
        sels[3] = VeilRelayFeeHandler.hRoll.selector;
        sels[4] = VeilRelayFeeHandler.hSweep.selector;
        sels[5] = VeilRelayFeeHandler.hCancel.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: sels}));
    }

    /// @dev The relay never holds cUSDC at rest.
    function invariant_RelayHoldsZero() public {
        assertEq(_bal(address(relay)), 0);
    }

    /// @dev The rate, and any pending rate, never exceed 100 bps.
    function invariant_RateNeverExceedsOnePercent() public view {
        assertLe(vault.feeBps(), 100);
        (uint16 pending,,) = vault.pendingFee();
        assertLe(pending, 100);
        assertFalse(handler.overCapAccepted());
    }

    /// @dev Nothing is created or destroyed: owner + recipients + vault + fee wallets = what the owner started with.
    function invariant_TokensAreConserved() public {
        uint256 total = uint256(_bal(owner)) + _bal(address(vault)) + _bal(feeTo) + _bal(feeTo2) + _bal(address(relay));
        for (uint256 i = 0; i < 10; i++) {
            total += _bal(address(uint160(0xA000 + i)));
        }
        assertEq(total, FUNDS);
    }

    /// @dev The vault's send counter follows the once-per-block, fee-bearing-only model; sweep gating matches it.
    function invariant_SendCounterMatchesModel() public view {
        assertEq(vault.sendsSinceSweep(), handler.ghostCount());
        assertEq(vault.lastCountedBlock(), handler.ghostLastBlock());
        assertFalse(handler.sweepMisbehaved());
    }
}
