# Contributing

Thanks for helping. Countersign is small and moves quickly; these rules keep it working.

## Setup

```
pnpm install --frozen-lockfile
cp .env.example .env.local      # testnet values only
pnpm test                       # unit tests (vitest)
pnpm typecheck
```

Node 22 or later and pnpm are required. Use Concordium **testnet** keys and accounts only. Never use mainnet keys or real funds.

## Changes

- Keep each pull request to one change, with tests that fail without it. The signature, directory, resolution and policy code in `packages/core` needs a test for every behaviour change.
- Use [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(core): verify directory response signature`. Put the reason, and any number you measured, in the commit body.
- If you add or change a refusal reason, update `packages/core/src/reasons.ts` and run `pnpm gen:reasons` to regenerate [docs/reference/reason-codes.md](docs/reference/reason-codes.md). Reason codes are an API: don't rename them.
- No secrets, wallet exports, private keys, `.env` files, videos or other large binaries in commits.
- Don't fabricate results. Numbers in `RESULTS.md` and the README come from `pnpm measure` against real testnet traffic.

## Reporting bugs

Open an issue with steps to reproduce, and the decision id from the `Countersign-Result` header or the refusal body if you have one. Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Licence

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
