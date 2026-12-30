// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MockVeilWrapper} from "./MockVeilWrapper.sol";
import {MockUnderlying} from "./MockUnderlying.sol";

/// @dev Wrapper that, on a chosen callback, tries to call back into the relay with a preset payload.
/// The outer call is never reverted by the attack: the inner result is just recorded.
contract ReenteringWrapper is MockVeilWrapper {
    uint8 public constant ON_TRANSFER = 1;
    uint8 public constant ON_UNWRAP = 2;
    uint8 public constant ON_WRAP = 3;

    address public target;
    bytes public attackData;
    uint8 public attackOn;
    uint256 public attackCount;
    bool public lastAttackOk;
    bytes public lastAttackRet;

    constructor(address underlying_, uint256 rate_) MockVeilWrapper(underlying_, rate_) {}

    function arm(address target_, bytes calldata data, uint8 on) external {
        target = target_;
        attackData = data;
        attackOn = on;
    }

    function _attack(uint8 kind) internal {
        if (attackOn != kind || attackCount > 0) return;
        attackCount++;
        (lastAttackOk, lastAttackRet) = target.call(attackData);
    }

    function confidentialTransferFrom(address from, address to, bytes32 handle, bytes calldata proof)
        public
        override
        returns (bytes32)
    {
        _attack(ON_TRANSFER);
        return super.confidentialTransferFrom(from, to, handle, proof);
    }

    function unwrap(address from, address to, bytes32 handle, bytes calldata proof)
        public
        override
        returns (bytes32)
    {
        _attack(ON_UNWRAP);
        return super.unwrap(from, to, handle, proof);
    }

    function wrap(address to, uint256 amount) public override returns (bytes32) {
        _attack(ON_WRAP);
        return super.wrap(to, amount);
    }
}

/// @dev Underlying whose transferFrom first tries to re-enter the relay with a preset payload.
contract ReenteringUnderlying is MockUnderlying {
    address public target;
    bytes public attackData;
    uint256 public attackCount;
    bool public lastAttackOk;
    bytes public lastAttackRet;

    function arm(address target_, bytes calldata data) external {
        target = target_;
        attackData = data;
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        if (target != address(0) && attackCount == 0) {
            attackCount++;
            (lastAttackOk, lastAttackRet) = target.call(attackData);
        }
        return super.transferFrom(from, to, value);
    }
}
