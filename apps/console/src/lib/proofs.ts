import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { q, q1 } from "@countersign/db";
import { uuidv7 } from "@countersign/core";
import { provesMinimumAge } from "./age";

/** Attributes a site can ask an owner to prove. Only age is offered for now. */
export const ATTRIBUTES = { ageOver18: { label: "The owner is 18 or older", minimumAge: 18 } } as const;
export type Attribute = keyof typeof ATTRIBUTES;
const ATTESTATION_DAYS = 30;

async function grpc() {
  const { grpcClient } = await import("@countersign/agent/concordium");
  return grpcClient();
}

/** Statements for the Browser Wallet: prove the minimum age from an identity credential, issued by any testnet IdP. */
export async function statementsFor(attribute: Attribute) {
  const { Web3StatementBuilder } = await import("@concordium/web-sdk");
  const client = await grpc();
  const idps: number[] = [];
  for await (const p of client.getIdentityProviders()) idps.push(p.ipIdentity);
  return new Web3StatementBuilder().addForIdentityCredentials(idps, (b) => b.addMinimumAge(ATTRIBUTES[attribute].minimumAge)).getStatements();
}

export async function createChallenge(siteId: string, owner: string, attribute: Attribute) {
  const challenge = randomBytes(32).toString("hex");
  const id = uuidv7();
  await q("insert into proof_challenges (id, site_id, owner_account, attribute, challenge) values ($1,$2,$3,$4,$5)", [id, siteId, owner, attribute, challenge]);
  return { id, challenge, statements: await statementsFor(attribute) };
}

/**
 * Verify a verifiable presentation: the cryptographic proof, the credential's on-chain status, the challenge, the
 * statement asked for, and that the proving credential belongs to the owner account the site saw.
 */
export async function verifyProof(challengeId: string, presentationJson: string): Promise<{ ok: true; expiresAt: string } | { ok: false; why: string }> {
  const ch = await q1<{ site_id: string; owner_account: string; attribute: Attribute; challenge: string; created_at: Date; used_at: Date | null }>(
    "select site_id, owner_account, attribute, challenge, created_at, used_at from proof_challenges where id = $1",
    [challengeId],
  );
  if (!ch) return { ok: false, why: "This proof request wasn't found. Start again from the link the site gave your agent." };
  if (ch.used_at) return { ok: false, why: "This proof request was already used. Start again." };
  if (Date.now() - new Date(ch.created_at).getTime() > 10 * 60_000) return { ok: false, why: "This proof request expired after 10 minutes. Start again." };

  const sdk = await import("@concordium/web-sdk");
  const client = await grpc();
  let presentation;
  try {
    presentation = sdk.VerifiablePresentation.fromString(presentationJson);
  } catch {
    return { ok: false, why: "The wallet's answer couldn't be read." };
  }
  let request;
  try {
    const publicData = await sdk.getPublicData(client, "Testnet", presentation);
    if (publicData.some((p) => p.status !== sdk.CIS4.CredentialStatus.Active)) return { ok: false, why: "The credential used isn't active." };
    const globalContext = await client.getCryptographicParameters();
    request = sdk.verifyPresentation(presentation, globalContext, publicData.map((p) => p.inputs));
  } catch (e) {
    return { ok: false, why: `The proof didn't verify: ${(e as Error).message}` };
  }
  if (request.challenge !== ch.challenge) return { ok: false, why: "The proof answers a different request." };

  if (!provesMinimumAge(request.credentialStatements, ATTRIBUTES[ch.attribute].minimumAge)) {
    console.error("proof statement mismatch", JSON.stringify(request.credentialStatements.map((s) => s.statement)));
    return { ok: false, why: "The proof doesn't prove what the site asked for (a date of birth at least 18 years ago). Start again from this page so the wallet gets a fresh request." };
  }

  // The proving credential must be one of the owner account's credentials.
  const credIds = presentation.verifiableCredential.map((c) => String(c.credentialSubject.id).split(":").pop()!.toLowerCase());
  const info = await client.getAccountInfo(sdk.AccountAddress.fromBase58(ch.owner_account));
  const ownerCreds = Object.values(info.accountCredentials).map((c) => {
    const v = c.value as { contents: { credId?: string; regId?: string } };
    return String(v.contents.credId ?? v.contents.regId ?? "").toLowerCase();
  });
  if (!credIds.every((id) => ownerCreds.includes(id))) return { ok: false, why: "The proof was made with a different account from the one it was requested for. In the wallet's request, pick the same account the page names, then try again." };

  const expiresAt = new Date(Date.now() + ATTESTATION_DAYS * 86400_000).toISOString();
  const digest = createHash("sha256").update(presentationJson).digest("hex");
  await q("update proof_challenges set used_at = now() where id = $1", [challengeId]);
  await q(
    `insert into owner_attestations (site_id, owner_account, attribute, value, proof_sha256, verified_at, expires_at) values ($1,$2,$3,true,$4,now(),$5)
     on conflict (site_id, owner_account, attribute) do update set value = true, proof_sha256 = excluded.proof_sha256, verified_at = now(), expires_at = excluded.expires_at`,
    [ch.site_id, ch.owner_account, ch.attribute, digest, expiresAt],
  );
  return { ok: true, expiresAt };
}
