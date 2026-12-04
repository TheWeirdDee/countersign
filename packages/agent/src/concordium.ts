import {
  AccountAddress,
  AccountTransactionType,
  buildAccountSigner,
  CcdAmount,
  ContractAddress,
  DataBlob,
  Energy,
  Parameter,
  parseWallet,
  ReceiveName,
  signTransaction,
  TransactionExpiry,
  TransactionHash,
  type AccountSigner,
  type AccountTransaction,
} from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";

export const TESTNET_GRPC = { host: "grpc.testnet.concordium.com", port: 20000 };

export function grpcClient(host = process.env.CONCORDIUM_GRPC_HOST ?? TESTNET_GRPC.host, port = Number(process.env.CONCORDIUM_GRPC_PORT ?? TESTNET_GRPC.port)) {
  return new ConcordiumGRPCNodeClient(host, port, credentials.createSsl(), { timeout: 15000 });
}

export interface LoadedWallet {
  address: string;
  signer: AccountSigner;
  /** Ed25519 sign key of credential 0 / key 0 (hex). Used for x402 sender signing and raw canonical-message proofs. */
  signKeyHex: string;
}

/** Load a Concordium Wallet "export private key" JSON (web-sdk `parseWallet` format, V15b). */
export function loadWalletExport(json: string): LoadedWallet {
  const w = parseWallet(json);
  const keys = (w.value.accountKeys.keys as Record<string, { keys: Record<string, { signKey: string }> }>)["0"]?.keys["0"];
  if (!keys) throw new Error("wallet export has no credential 0 / key 0");
  return { address: w.value.address, signer: buildAccountSigner(w), signKeyHex: keys.signKey };
}

export interface TxOutcome {
  hash: string;
  success: boolean;
  detail: string;
  summary: unknown;
}

async function submit(client: ConcordiumGRPCNodeClient, sender: LoadedWallet, type: AccountTransactionType, payload: unknown): Promise<TxOutcome> {
  const addr = AccountAddress.fromBase58(sender.address);
  const { nonce } = await client.getNextAccountNonce(addr);
  const tx: AccountTransaction = { type, header: { sender: addr, nonce, expiry: TransactionExpiry.futureMinutes(5) }, payload } as AccountTransaction;
  const sig = await signTransaction(tx, sender.signer);
  const hash = await client.sendAccountTransaction(tx, sig);
  const hex = TransactionHash.toHexString(hash);
  const summary: any = await client.waitForTransactionFinalization(hash, 120_000);
  const s = summary.summary;
  const success = s?.type === "accountTransaction" && s.transactionType !== "failed";
  const detail = success ? s.transactionType : JSON.stringify(s?.rejectReason ?? s, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  return { hash: hex, success, detail, summary: s };
}

/** Submit a sign-ready contract update as returned by the Agent Registry MCP builders. */
export async function submitContractUpdate(
  client: ConcordiumGRPCNodeClient,
  sender: LoadedWallet,
  built: { contract_address: { index: number; subindex: number }; receive_name: string; parameter_hex: string; suggested_energy?: number },
): Promise<TxOutcome> {
  const payload = {
    amount: CcdAmount.zero(),
    address: ContractAddress.create(built.contract_address.index, built.contract_address.subindex),
    receiveName: ReceiveName.fromString(built.receive_name),
    message: Parameter.fromHexString(built.parameter_hex),
    maxContractExecutionEnergy: Energy.create(built.suggested_energy ?? 30000),
  };
  return submit(client, sender, AccountTransactionType.Update, payload);
}

/** RegisterData (≤ 256 bytes) for record anchors. */
export async function registerData(client: ConcordiumGRPCNodeClient, sender: LoadedWallet, data: Uint8Array): Promise<TxOutcome> {
  if (data.length > 256) throw new Error("RegisterData payload exceeds 256 bytes");
  return submit(client, sender, AccountTransactionType.RegisterData, { data: new DataBlob(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer) });
}

/** Plain CCD transfer (used only for refunds). Amount in microCCD. */
export async function transferCcd(client: ConcordiumGRPCNodeClient, sender: LoadedWallet, to: string, microCcd: bigint): Promise<TxOutcome> {
  return submit(client, sender, AccountTransactionType.Transfer, { amount: CcdAmount.fromMicroCcd(microCcd), toAddress: AccountAddress.fromBase58(to) });
}

/** Raw ed25519 over bytes with the wallet's account key (no signMessage prefix), as setAgentWallet proofs require. */
export async function rawAccountSign(wallet: LoadedWallet, bytes: Uint8Array): Promise<Uint8Array> {
  const pkcs8 = new Uint8Array([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20, ...Buffer.from(wallet.signKeyHex, "hex")]);
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "Ed25519" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("Ed25519", key, bytes as BufferSource));
}

/** Extract the minted token id from a CIS-8004 register transaction (CIS-2 Mint event: tag 254, then token id). */
export function mintedTokenIds(summary: any): string[] {
  const out: string[] = [];
  const effects = summary?.updateSummary ?? summary;
  const events: any[] = effects?.events ?? [];
  for (const e of events) {
    const logs: string[] = e?.events ?? [];
    for (const hex of logs) {
      const b = Buffer.from(hex, "hex");
      if (b[0] !== 254) continue; // CIS-2 Mint
      const len = b[1]!;
      const id = b.subarray(2, 2 + len);
      // CIS-8004 token ids are u64 little-endian
      let v = 0n;
      for (let i = id.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(id[i]!);
      out.push(v.toString());
    }
  }
  return out;
}
