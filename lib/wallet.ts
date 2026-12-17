type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };

export async function connectWallet(): Promise<string> {
  const eth = (window as unknown as { ethereum?: Eth }).ethereum;
  if (!eth) throw new Error("No wallet found. Install a browser wallet and try again.");
  try {
    const [address] = (await eth.request({ method: "eth_requestAccounts" })) as string[];
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] }); // BSC testnet
    return address;
  } catch {
    throw new Error("Connection not completed. Approve the request and switch to BNB Smart Chain Testnet.");
  }
}
export const shortAddress = (a: string) => (a.startsWith("0x") ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
