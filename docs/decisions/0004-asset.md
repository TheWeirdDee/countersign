# ADR 0004: Charge in CCD on testnet

Status: accepted, 5 December 2026

## Context

x402 on Concordium (`@x402/concordium`, scheme `exact`) supports CCD and protocol-level tokens (PLTs). Testnet has the stablecoin PLTs USDR and EURR (6 decimals), and USDR is the package's default asset. A stablecoin is the right asset for prices, because a price of 0.01 means the same thing next month.

During the build we found no documented way to obtain testnet USDR or EURR units for the demo's agent wallets. Test CCD is available to every testnet account from the Browser Wallet.

What we checked on 5 December 2026:

- `getTokenList` on a testnet node lists 33 PLTs, including `USDR` and `EURR`. They exist, but only their issuer can mint or distribute them, and we found no published faucet or distribution for them.
- Concordium has a manual process for issuing a custom test PLT on testnet. That would exercise the PLT payment path end to end, but it would not be a real stablecoin, and we didn't have one issued in time.
- We found an [EUROe testnet faucet](https://concordium-faucet-dev.euroe.com). EUROe is a CIS-2 smart-contract token. The x402 package version we use (`@x402/concordium` 2.33.0) builds token payments as PLT `tokenUpdate` transactions, so we don't expect it to work with EUROe, but we did not test it.

In short: the live demo settles in test CCD. We did not demonstrate a live stablecoin payment.

## Decision

The demo charges in CCD: 0.01 CCD per live stock check at Northwind, and 0.02 CCD per quote from Ada. Settlement uses sponsored transactions, so a sponsor account pays the transaction fee and the agent pays only the price.

The code doesn't assume CCD:

- the asset and its decimals come from the rule and the x402 requirement;
- the agent SDK's budget is set per asset (`maxPerRequest: { CCD, USDR, EURR }`).

## Consequences

- Every demo payment is a real, finalised testnet transfer that anyone can inspect on CCDExplorer.
- Demo prices are in a volatile asset. On mainnet, sites should price in a stablecoin PLT; switching is a rule change ([path to mainnet](../path-to-mainnet.md)).
- The README says plainly that PLTs are supported but not used in the demo.
