// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @dev Test double for an ERC-7984 token such as cUSDCMock. It mirrors the behaviour Veil
/// relies on: the caller must be an operator, the amount handle must be allowed for the caller,
/// a transfer larger than the balance moves zero instead of reverting, and the returned
/// `transferred` handle is allowed for the caller.
contract MockConfidentialToken is ZamaBscConfig {
    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    function mintTo(address to, uint64 amount) external {
        _balances[to] = FHE.add(_balances[to], FHE.asEuint64(amount));
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || _operators[holder][spender] >= block.timestamp;
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64 transferred) {
        require(isOperator(from, msg.sender), "not operator");
        return _transfer(from, to, amount);
    }

    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred) {
        return _transfer(msg.sender, to, amount);
    }

    function _transfer(address from, address to, euint64 amount) private returns (euint64 transferred) {
        require(FHE.isAllowed(amount, msg.sender), "caller not allowed on amount");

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
