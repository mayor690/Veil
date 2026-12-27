import { parseAbi } from "viem";

/** Encrypted values cross the ABI as bytes32 handles. */
export const payrollAbi = parseAbi([
  "function createPolicy(string label, uint8 category, address[] recipients, bytes32 dailyLimit, bytes32 weeklyLimit, bytes32 approvalThreshold, bytes inputProof) returns (uint256)",
  "function updatePolicy(uint256 policyId, string label, uint8 category, bytes32 dailyLimit, bytes32 weeklyLimit, bytes32 approvalThreshold, bytes inputProof)",
  "function setPolicyActive(uint256 policyId, bool active)",
  "function setRecipient(uint256 policyId, address recipient, bool allowed)",
  "function setAgent(address agent, bool allowed)",
  "function setPaused(bool value)",
  "function pay(address owner, uint256 policyId, address recipient, bytes32 encryptedAmount, bytes inputProof) returns (uint256)",
  "function approvePayment(uint256 paymentId)",
  "function declinePayment(uint256 paymentId)",
  "function grantPaymentAudit(uint256 paymentId, address auditor)",
  "function grantPolicyAudit(uint256 policyId, address auditor)",
  "function policyCount(address owner) view returns (uint256)",
  "function paymentCount() view returns (uint256)",
  "function paused(address owner) view returns (bool)",
  "function isAgent(address owner, address agent) view returns (bool)",
  "function isRecipientAllowed(address owner, uint256 policyId, address recipient) view returns (bool)",
  "function getRecipients(address owner, uint256 policyId) view returns (address[])",
  "function getPolicyMeta(address owner, uint256 policyId) view returns (bool active, uint8 category, string label, uint64 dayIndex, uint64 weekIndex)",
  "function getPolicyHandles(address owner, uint256 policyId) view returns (bytes32 dailyLimit, bytes32 weeklyLimit, bytes32 threshold, bytes32 spentDay, bytes32 spentWeek)",
  "function getPayment(uint256 paymentId) view returns (address owner, address submitter, address recipient, uint256 policyId, uint64 submittedAt, bool resolved, bytes32 sent, bytes32 pending)",
  "function currentWindow() view returns (uint64 dayIndex, uint64 weekIndex)",
  "event AuditGranted(address indexed owner, address indexed auditor, uint256 indexed id, bool isPayment)",
  "error NotAuthorized()",
  "error OwnerPaused()",
  "error UnknownPolicy()",
  "error UnknownPayment()",
  "error PolicyInactive()",
  "error RecipientNotAllowed(address recipient)",
  "error NotOperator()",
  "error AlreadyResolved()",
  "error InvalidArgument()",
]);

/** cUSDCMock / ERC-7984 wrapper surface used by Veil. Unwrap is driven by the Zama SDK when possible. */
export const cusdcAbi = parseAbi([
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function unwrap(address from, address to, bytes32 encryptedAmount, bytes inputProof) returns (uint256)",
  "function finalizeUnwrap(uint256 unwrapRequestId, uint64 cleartext, bytes decryptionProof)",
]);

export const usdcAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
]);

/** Plain-English messages for the contract's custom errors. */
export const ERROR_COPY: Record<string, string> = {
  NotAuthorized: "Only you or an approved auto-pay wallet can do that.",
  OwnerPaused: "Payments are paused. Resume them first.",
  UnknownPolicy: "That spending rule doesn't exist.",
  UnknownPayment: "That payment doesn't exist.",
  PolicyInactive: "That spending rule is paused.",
  RecipientNotAllowed: "That person isn't on this spending rule's list.",
  NotOperator: "Add money first so Veil can send payments for you.",
  AlreadyResolved: "You already decided on this payment.",
  InvalidArgument: "Check the details and try again.",
};
