"use client";
/** Small wrappers around the Concordium Browser Wallet for the owner pages. */

export async function getWallet() {
  const { detectConcordiumProvider } = await import("@concordium/browser-wallet-api-helpers");
  const wallet = await detectConcordiumProvider(3000).catch(() => null);
  if (!wallet) throw new Error("The Concordium Browser Wallet isn't installed or enabled in this browser.");
  return wallet;
}

const TESTNET_GENESIS_PREFIX = "4221332d34e1694168c2a0c0b3fd0f27";
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * Make sure this site is connected in the wallet (the wallet asks once; later calls resolve silently), the wallet is on
 * testnet, and, when given, `account` is one of the accounts connected to this site. The wallet only offers and signs
 * with connected accounts, so a sign-in cookie alone isn't enough after the wallet forgets the connection.
 */
export async function ensureConnected(account?: string): Promise<string[]> {
  const wallet = await getWallet();
  const chain = await wallet.getSelectedChain().catch(() => undefined);
  if (chain && !chain.toLowerCase().startsWith(TESTNET_GENESIS_PREFIX)) throw new Error("WRONG_NETWORK");
  const accounts = await wallet.requestAccounts();
  if (account && !accounts.includes(account))
    throw new Error(
      `The wallet hasn't connected the account ${short(account)} to this site${accounts.length ? ` (connected: ${accounts.map(short).join(", ")})` : ""}. Open the wallet, switch to ${short(account)}, and connect it to this site when the wallet offers to (or remove this site from the wallet's connected sites, then press the button again and tick ${short(account)} in the connection request).`,
    );
  return accounts;
}

/** Connect and return the account to sign in with: the wallet's most recently selected connected account. */
export async function connectAccount(): Promise<string> {
  const accounts = await ensureConnected();
  const wallet = await getWallet();
  const account = (await wallet.getMostRecentlySelectedAccount().catch(() => undefined)) ?? accounts[0];
  if (!account) throw new Error("No account was shared. Open the wallet, connect an account to this site, and try again.");
  return account;
}

export interface WalletTx {
  contractIndex: number;
  contractSubindex: number;
  receiveName: string;
  parameterJson: unknown;
  energy: number;
  schemaB64: string;
}

/** Ask the wallet to sign and submit a contract update; resolves to the transaction hash. */
export async function sendUpdate(account: string, tx: WalletTx): Promise<string> {
  await ensureConnected(account);
  const wallet = await getWallet();
  const sdk = await import("@concordium/web-sdk");
  return wallet.sendTransaction(
    account,
    sdk.AccountTransactionType.Update,
    {
      amount: sdk.CcdAmount.zero(),
      address: sdk.ContractAddress.create(BigInt(tx.contractIndex), BigInt(tx.contractSubindex)),
      receiveName: sdk.ReceiveName.fromString(tx.receiveName),
      maxContractExecutionEnergy: sdk.Energy.create(tx.energy),
    },
    tx.parameterJson as never,
    tx.schemaB64,
  );
}

export const explorerTx = (h: string) => `https://ccdexplorer.io/testnet/transaction/${h}`;

/** Turn Browser Wallet and server errors into a plain next step. */
export function explainWalletError(e: unknown): string {
  const m = ((e as Error)?.message ?? String(e ?? "")).trim();
  if (m === "WRONG_NETWORK") return "The wallet is on another network. Open the wallet, switch it to Testnet, then press the button again.";
  if (/not whitelisted|not connected/i.test(m))
    return "The wallet isn't connected to this site right now. Press the button again and approve the connection request in the wallet (choose the account you signed in with).";
  if (/another prompt is already open/i.test(m))
    return "Your wallet already has a request waiting. Click the Concordium wallet icon in your browser's toolbar, approve or reject what's there, then press the button again. If nothing shows, close the browser fully and reopen it.";
  if (/isn't installed|not installed|detect|no provider/i.test(m)) return "No Concordium Browser Wallet found. Install it, reload this page, and try again.";
  if (/reject|denied|cancel|closed|abort/i.test(m) || !m) return "The wallet request was declined or closed. Press the button again and approve it in the wallet.";
  if (/insufficient|not enough|balance/i.test(m)) return "The account doesn't have enough test CCD. Use the wallet's testnet faucet, then try again.";
  if (/network|genesis|mainnet/i.test(m)) return "The wallet seems to be on the wrong network. Switch it to Testnet and try again.";
  return m;
}
