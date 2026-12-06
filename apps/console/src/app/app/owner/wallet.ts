"use client";
/** Small wrappers around the Concordium Browser Wallet for the owner pages. */

export async function getWallet() {
  const { detectConcordiumProvider } = await import("@concordium/browser-wallet-api-helpers");
  const wallet = await detectConcordiumProvider(3000).catch(() => null);
  if (!wallet) throw new Error("The Concordium Browser Wallet isn't installed or enabled in this browser.");
  return wallet;
}

/** Connect and return the selected testnet account. */
export async function connectAccount(): Promise<string> {
  const wallet = await getWallet();
  const account = await wallet.connect();
  if (!account) throw new Error("No account was shared. Open the wallet, choose an account, and try again.");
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
  if (/another prompt is already open/i.test(m))
    return "Your wallet already has a request waiting. Click the Concordium wallet icon in your browser's toolbar, approve or reject what's there, then press the button again. If nothing shows, close the browser fully and reopen it.";
  if (/isn't installed|not installed|detect|no provider/i.test(m)) return "No Concordium Browser Wallet found. Install it, reload this page, and try again.";
  if (/reject|denied|cancel|closed|abort/i.test(m) || !m) return "The wallet request was declined or closed. Press the button again and approve it in the wallet.";
  if (/insufficient|not enough|balance/i.test(m)) return "The account doesn't have enough test CCD. Use the wallet's testnet faucet, then try again.";
  if (/network|genesis|mainnet/i.test(m)) return "The wallet seems to be on the wrong network. Switch it to Testnet and try again.";
  return m;
}
