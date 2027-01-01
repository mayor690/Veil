// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {MockVeilWrapper} from "./MockVeilWrapper.sol";

/// @dev MockVeilWrapper (recorded, operator-gated, bool operator flag) plus real encrypted balances,
/// so the relay's fee path can be exercised end to end:
/// - confidentialTransferFrom(from,to,bytes32,proof) verifies the input proof for (this token, msg.sender),
///   moves min(amount, balance-or-zero) and returns the amount actually moved, usable by the caller;
/// - confidentialTransfer(to, euint64) moves from the caller and requires the caller to hold ACL on the amount.
/// A transfer larger than the sender's balance moves zero and never reverts, like the real token.
contract MockFeeToken is MockVeilWrapper, ZamaBscConfig {
    mapping(address => euint64) private _balances;
    uint256 public confidentialTransferCount;

    constructor(address underlying_, uint256 rate_) MockVeilWrapper(underlying_, rate_) {}

    function mintTo(address to, uint64 amount) external {
        _balances[to] = FHE.add(_balances[to], FHE.asEuint64(amount));
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function confidentialTransferFrom(address from, address to, bytes32 handle, bytes calldata proof)
        public
        virtual
        override
        returns (bytes32)
    {
        super.confidentialTransferFrom(from, to, handle, proof); // operator check + call record
        euint64 amount = FHE.fromExternal(externalEuint64.wrap(handle), proof);
        return euint64.unwrap(_move(from, to, amount));
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        require(FHE.isAllowed(amount, msg.sender), "caller not allowed on amount");
        confidentialTransferCount++;
        return _move(msg.sender, to, amount);
    }

    function _move(address from, address to, euint64 amount) private returns (euint64 transferred) {
        ebool enough = FHE.ge(_balances[from], amount);
        transferred = FHE.select(enough, amount, FHE.asEuint64(0));

        _balances[from] = FHE.sub(_balances[from], transferred);
        _balances[to] = FHE.add(_balances[to], transferred);
        FHE.allowThis(_balances[from]);
        FHE.allow(_balances[from], from);
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);

        FHE.allowThis(transferred);
        FHE.allowTransient(transferred, msg.sender);
    }
}
