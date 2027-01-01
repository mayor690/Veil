// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {VeilRelayBase} from "./VeilRelay.Base.t.sol";
import {MockFeeToken} from "./mocks/MockFeeToken.sol";

/// @dev Fixture for the fee path: the relay and vault sit on a token with real encrypted balances.
/// No test functions live here.
abstract contract VeilRelayFeeBase is VeilRelayBase {
    MockFeeToken internal ftoken;
    address internal feeTo = makeAddr("feeTo");

    uint64 internal constant FUNDS = 1_000_000_000e6;
    uint16 internal constant CAP = 100;

    /// @dev Recipients of the helper batches are recipBase + i; move it to start from empty balances.
    uint160 internal recipBase = 0xA000;

    function setUp() public virtual override {
        super.setUp();
        ftoken = new MockFeeToken(address(usdc), 1);
        token = ftoken;
        _deployStack(address(ftoken));
        _fund(owner);
        ftoken.mintTo(owner, FUNDS);
    }

    // ---------------------------------------------------------------- helpers

    function _clear(euint64 h) internal returns (uint64) {
        if (euint64.unwrap(h) == 0) return 0;
        (bool ok, uint64 v) = tryPlaintextOf(h);
        return ok ? v : 0;
    }

    function _bal(address who) internal returns (uint64) {
        return _clear(ftoken.confidentialBalanceOf(who));
    }

    /// @dev Encrypt `a` for (token, relay), the binding the owner must use for a relay send.
    function _enc(uint64[] memory a) internal returns (bytes32[] memory h, bytes memory proof) {
        TypedValue[] memory tv = new TypedValue[](a.length);
        for (uint256 i = 0; i < a.length; i++) {
            tv[i] = tvUint64(a[i]);
        }
        EncryptedInput memory e = encryptValues(tv, address(ftoken), address(relay));
        h = new bytes32[](a.length);
        for (uint256 i = 0; i < a.length; i++) {
            h[i] = externalEuint64.unwrap(e.externalEuint64At(i));
        }
        proof = e.inputProof();
    }

    /// @dev External entry so a handler (which cannot host a second FHEVM stack) can encrypt.
    function encryptForRelay(uint64[] memory a) external returns (bytes32[] memory, bytes memory) {
        return _enc(a);
    }

    function _vec(uint64 a) internal pure returns (uint64[] memory v) {
        v = new uint64[](1);
        v[0] = a;
    }

    function _fill(uint64 a, uint256 n) internal pure returns (uint64[] memory v) {
        v = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            v[i] = a;
        }
    }

    function _recips(uint256 n) internal view returns (address[] memory r) {
        r = new address[](n);
        for (uint256 i = 0; i < n; i++) {
            r[i] = address(recipBase + uint160(i));
        }
    }

    /// @dev Fee per recipient as the spec states it: floor(gross / (10000 + bps)) * bps.
    function _fee(uint64 gross, uint16 bps) internal pure returns (uint64) {
        return uint64((uint256(gross) / (10_000 + uint256(bps))) * bps);
    }

    /// @dev A fresh holder with `funds` and the relay approved as operator.
    function _actor(string memory label, uint64 funds) internal returns (address who) {
        who = makeAddr(label);
        if (funds != 0) ftoken.mintTo(who, funds);
        vm.prank(who);
        ftoken.setOperator(address(relay), true);
    }

    /// @dev Raise or lower the vault rate to `bps` (recipient feeTo), waiting out the delay if needed.
    function _setFee(uint16 bps) internal {
        bool instant = vault.feeRecipient() == feeTo && bps <= vault.feeBps();
        vm.prank(admin);
        vault.proposeFee(bps, feeTo);
        if (instant) return;
        skip(FEE_DELAY);
        vm.prank(admin);
        vault.applyFee();
    }

    function _direct(address from, uint64[] memory g, uint16 maxBps) internal {
        (bytes32[] memory h, bytes memory proof) = _enc(g);
        vm.prank(from);
        relay.sendDirect(_recips(g.length), h, proof, maxBps);
    }

    /// @dev A validly encrypted Send request from `owner` (signature not yet applied).
    function _buildSend(uint64[] memory g, uint16 maxBps, uint256 nonce) internal returns (SendReq memory r) {
        r = _sendReq(g.length, nonce);
        (r.amounts, r.proof) = _enc(g);
        r.maxFeeBps = maxBps;
    }

    function _recipBals(uint256 n) internal returns (uint64[] memory b) {
        b = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            b[i] = _bal(address(recipBase + uint160(i)));
        }
    }

    /// @dev Replays the batch against a model of the token (a pull larger than the remaining balance
    /// moves zero) and asserts: each recipient got pulled - fee, the vault got the sum of fees, the
    /// sender was debited exactly the sum pulled, and the relay holds nothing.
    function _checkSplit(
        address from,
        uint64 fromBefore,
        uint64[] memory recipBefore,
        uint64 vaultBefore,
        uint64[] memory g,
        uint16 bps
    ) internal {
        uint64 left = fromBefore;
        uint64 sumPulled;
        uint64 sumFee;
        uint64 sumRecv;
        for (uint256 i = 0; i < g.length; i++) {
            uint64 pulled = g[i] <= left ? g[i] : 0;
            left -= pulled;
            uint64 fee = _fee(pulled, bps);
            uint64 got = _bal(address(recipBase + uint160(i))) - recipBefore[i];
            assertEq(got, pulled - fee, "recipient net");
            sumPulled += pulled;
            sumFee += fee;
            sumRecv += got;
        }
        assertEq(_bal(address(vault)) - vaultBefore, sumFee, "vault got the fees");
        assertEq(fromBefore - _bal(from), sumPulled, "owner debited");
        assertEq(sumRecv + sumFee, sumPulled, "received + fee = debited");
        assertEq(_bal(address(relay)), 0, "relay holds zero");
    }
}
