import { AccountAddress, buildBasicAccountSigner } from "@concordium/web-sdk";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import type { LoadedWallet } from "./concordium";
import type { PaymentScheme } from "./fetch";

/** The official @x402/concordium exact client: builds a sponsored V1 transfer signed by the agent's wallet. */
export function concordiumPaymentScheme(wallet: Pick<LoadedWallet, "address" | "signKeyHex">): PaymentScheme {
  return new ExactConcordiumScheme({ accountAddress: AccountAddress.fromBase58(wallet.address), signer: buildBasicAccountSigner(wallet.signKeyHex) });
}
