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
