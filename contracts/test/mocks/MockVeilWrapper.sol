// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @dev Plain (non-FHE) mock of the ERC-7984 wrapper surface used by VeilRelay.
/// Handles/proofs are opaque; every call is recorded. Operator checks mirror the real token:
/// the caller must be `from` or an operator of `from`.
contract MockVeilWrapper {
    struct TransferCall {
        address caller;
        address from;
        address to;
        bytes32 handle;
        bytes proof;
    }

    struct UnwrapCall {
        address caller;
        address from;
        address to;
        bytes32 handle;
        bytes proof;
        bytes32 requestId;
    }

    struct WrapCall {
        address caller;
        address to;
        uint256 amount;
    }

    error NotOperator(address from, address caller);

    address public underlying;
    uint256 public rate;
    /// @dev 0 = normal wrap, 1 = wrap pulls nothing (leaves the relay's underlying untouched).
    uint256 public wrapMode;

    mapping(address holder => mapping(address operator => bool)) public isOperator;
    /// @dev Recorded confidential credit (in wrapped units) per account from wrap().
    mapping(address => uint256) public wrapped;

    TransferCall[] internal _transfers;
    UnwrapCall[] internal _unwraps;
    WrapCall[] internal _wraps;

    constructor(address underlying_, uint256 rate_) {
        underlying = underlying_;
        rate = rate_;
    }

    function setRate(uint256 r) external {
        rate = r;
    }

    function setWrapMode(uint256 m) external {
        wrapMode = m;
    }

    function setOperator(address operator, bool allowed) external {
        isOperator[msg.sender][operator] = allowed;
    }

    function _auth(address from) internal view {
        if (msg.sender != from && !isOperator[from][msg.sender]) revert NotOperator(from, msg.sender);
    }

    function confidentialTransferFrom(address from, address to, bytes32 handle, bytes calldata proof)
        public
        virtual
        returns (bytes32)
    {
        _auth(from);
        _transfers.push(TransferCall(msg.sender, from, to, handle, proof));
        return keccak256(abi.encode("transfer", _transfers.length));
    }

    function unwrap(address from, address to, bytes32 handle, bytes calldata proof)
        public
        virtual
        returns (bytes32 requestId)
    {
        _auth(from);
        requestId = keccak256(abi.encode("unwrap", _unwraps.length + 1));
        _unwraps.push(UnwrapCall(msg.sender, from, to, handle, proof, requestId));
    }

    function wrap(address to, uint256 amount) public virtual returns (bytes32) {
        uint256 rounded = amount - (amount % rate);
        if (wrapMode == 0) {
            require(IERC20(underlying).transferFrom(msg.sender, address(this), rounded), "pull failed");
        }
        wrapped[to] += rounded / rate;
        _wraps.push(WrapCall(msg.sender, to, rounded));
        return bytes32(uint256(1));
    }

    function transferCount() external view returns (uint256) {
        return _transfers.length;
    }

    function unwrapCount() external view returns (uint256) {
        return _unwraps.length;
    }

    function wrapCount() external view returns (uint256) {
        return _wraps.length;
    }

    function transferAt(uint256 i) external view returns (TransferCall memory) {
        return _transfers[i];
    }

    function unwrapAt(uint256 i) external view returns (UnwrapCall memory) {
        return _unwraps[i];
    }

    function wrapAt(uint256 i) external view returns (WrapCall memory) {
        return _wraps[i];
    }
}
