import { bytesToB64, sha256 } from "./b64";
import { parseDictionary } from "structured-headers";

/** RFC 9530 Content-Digest with sha-256. */
export async function contentDigest(body: Uint8Array): Promise<string> {
  return `sha-256=:${bytesToB64(await sha256(body))}:`;
}

/** True when the header has a sha-256 member equal to the body's digest. Other algorithms are ignored. */
export async function contentDigestMatches(header: string, body: Uint8Array): Promise<boolean> {
  let dict;
  try {
    dict = parseDictionary(header);
  } catch {
    return false;
  }
  const member = dict.get("sha-256");
  if (!member) return false;
  const [value] = member;
  if (!(value instanceof ArrayBuffer)) return false;
  const expected = await sha256(body);
  const got = new Uint8Array(value);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ expected[i]!;
  return diff === 0;
}
