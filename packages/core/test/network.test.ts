import { describe, expect, it } from "vitest";
import { networkFromEnv, TESTNET, X402_TESTNET } from "../src/index";

describe("networkFromEnv", () => {
  it("defaults to testnet", () => {
    expect(networkFromEnv({})).toEqual({ ...TESTNET, x402: X402_TESTNET });
  });
  it("refuses a network it has no values for, instead of falling back to testnet contracts", () => {
    expect(() => networkFromEnv({ CONCORDIUM_NETWORK: "mainnet" })).toThrow(/CONCORDIUM_CIS8_INDEX, CONCORDIUM_CIS8004_INDEX, CONCORDIUM_KEY_NAMESPACE, X402_NETWORK/);
    expect(() => networkFromEnv({ CONCORDIUM_NETWORK: "mainnet", CONCORDIUM_CIS8_INDEX: "1", CONCORDIUM_CIS8004_INDEX: "2", CONCORDIUM_KEY_NAMESPACE: "solana:mainnet" })).toThrow(/X402_NETWORK/);
    expect(() => networkFromEnv({ CONCORDIUM_NETWORK: "prod" })).toThrow(/testnet, mainnet or devnet/);
  });
  it("uses every value given for another network", () => {
    const n = networkFromEnv({ CONCORDIUM_NETWORK: "mainnet", CONCORDIUM_CIS8_INDEX: "101", CONCORDIUM_CIS8004_INDEX: "102", CONCORDIUM_KEY_NAMESPACE: "solana:mainnet", X402_NETWORK: "ccd:mainnet-genesis" });
    expect(n).toEqual({ network: "mainnet", cis8: { index: 101, subindex: 0 }, cis8004: { index: 102, subindex: 0 }, keyNamespace: "solana:mainnet", x402: "ccd:mainnet-genesis" });
  });
  it("rejects a contract index that isn't a whole number", () => {
    expect(() => networkFromEnv({ CONCORDIUM_NETWORK: "devnet", CONCORDIUM_CIS8_INDEX: "x", CONCORDIUM_CIS8004_INDEX: "2", CONCORDIUM_KEY_NAMESPACE: "n", X402_NETWORK: "ccd:d" })).toThrow(/contract index/);
  });
});
