# Working on Lighttime

Use the committed locks and Python pin. Install Bun 1.4.3 for the TypeScript
SDK, browser and Android app. From the repository root, run the offline checks
for the parts you changed.

```sh
uv run --frozen pytest -q
uv run --frozen ruff check src tests scripts integrations/obs
uv run --frozen ty check

cd packages/sdk
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
bun run smoke
cd ../..
bun scripts/build-web.ts
```

Rebuild the browser assets after editing the SDK or browser. The bridge serves
the generated controller and SDK from `src/lighttime/static`. For native
checks, see [Build Android](docs/android-build.md).

A single bridge owns the Bluetooth connection. Ask the user to choose among
multiple matching lights. Keep requested changes separate from actual
readback and surface errors if confirmation fails. Android uses its own
foreground connection and the same SDK validation and effect runner. Keep
the operation gate and wait for outstanding native writes before disconnecting
or replacing an owner. A timeout alone cannot establish that work has stopped.

The regular tests use mocks and local servers. The hardware scripts and
live bridge smoke test can change a physical light. Only run them with the
owner’s permission and a safe output range.
