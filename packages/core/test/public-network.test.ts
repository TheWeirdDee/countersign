import { expect, it } from "vitest";
import { publicNetwork } from "../src/registry/types";

it("testnet by default: the wallet must be on testnet's genesis, links go to the testnet explorer", () => {
  const n = publicNetwork({});
  expect(n).toEqual({ name: "testnet", label: "Testnet", genesisPrefix: "4221332d34e1694168c2a0c0b3fd0f27", explorer: "https://ccdexplorer.io/testnet" });
});

it("mainnet comes only from configuration: the wallet's network check and explorer links follow it", () => {
  const n = publicNetwork({ CONCORDIUM_NETWORK: "mainnet", CONCORDIUM_CIS8_INDEX: "1", CONCORDIUM_CIS8004_INDEX: "2", CONCORDIUM_KEY_NAMESPACE: "x", X402_NETWORK: "ccd:9dd9ca4d19e9393877d2c44b70f89acb" });
  expect(n.genesisPrefix).toBe("9dd9ca4d19e9393877d2c44b70f89acb");
  expect(n.explorer).toBe("https://ccdexplorer.io/mainnet");
  expect(n.label).toBe("Mainnet");
});

it("an incomplete mainnet configuration is refused, never shown to the browser as testnet", () => {
  expect(() => publicNetwork({ CONCORDIUM_NETWORK: "mainnet" })).toThrow(/needs/);
});
