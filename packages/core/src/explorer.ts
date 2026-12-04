/** CCDExplorer URL formats. Transaction/account formats match @x402/concordium's explorer helpers (V11). */
export const EXPLORER_BASE = { testnet: "https://ccdexplorer.io/testnet", mainnet: "https://ccdexplorer.io/mainnet" } as const;
type Net = keyof typeof EXPLORER_BASE;
export const explorerTx = (hash: string, net: Net = "testnet") => `${EXPLORER_BASE[net]}/transaction/${hash}`;
export const explorerAccount = (addr: string, net: Net = "testnet") => `${EXPLORER_BASE[net]}/account/${addr}`;
export const explorerContract = (index: number, subindex = 0, net: Net = "testnet") => `${EXPLORER_BASE[net]}/instance/${index}/${subindex}`;
/** The Concordium Agent Registry app page for an agent badge (token address). */
export const registryAgentUrl = (tokenAddress: string) => `https://agent-registry.concordium.com/agent/${tokenAddress}`;
export const shortAddr = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
