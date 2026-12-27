# Releasing

A release is one signed Mac app, its update archive and `latest.json`. Installed copies read `latest.json` from the newest release and install only what the project's update key signed.

1. Raise `version` in `src-tauri/Cargo.toml` and merge it to `main` with green checks.
2. On an Apple silicon Mac, with `main` checked out and clean, set `TAURI_SIGNING_PRIVATE_KEY` (the update key) and `APPLE_SIGNING_IDENTITY` (the Apple certificate's name) for this one command:

```sh
npm run release
```

It builds, checks the signature, tests the packaged app, uploads a draft, then publishes it.

The update key lives only in the maintainer's vault. If it is lost, people install one version by hand that carries a new public key (`plugins.updater.pubkey` in `src-tauri/tauri.conf.json`).

## Before the first release

- An Apple Developer ID certificate and notarisation. Without them macOS warns people that the developer is unknown.
- One full pass on a clean Mac: install, first use, restart, no network, no AI account, and an update from the version before.
