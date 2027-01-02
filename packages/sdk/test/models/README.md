# Bounded SDK checks

From `packages/sdk`, with Bun 1.4.3 and Node.js 26.15.1:

```sh
bun install --frozen-lockfile
for model in test/models/*.tla.ts; do
  bun x tla@0.0.22 "$model" -strictThrows -continue -frame -noTE || exit $?
done
```

Each model imports the SDK implementation. TLA-ts explores the exported actions
and checks the boolean invariants after each step. `-frame` lists the actions,
domains and invariants. `-continue` reports more than the first failed state in
a model. Exit 12 means a safety violation. Read a trace by matching its action
names and arguments to the exported functions in that model. `ProgramCode`
line numbers refer to generated code, not the TypeScript files.

| Model | Inputs and observable behavior |
| --- | --- |
| `ble` | One 12-byte info request in two writes. Interleave completions, disconnect and matching or wrong command, sequence or type replies. Check write ownership and response eligibility from the last dispatch. |
| `web` | One Web Bluetooth connection, concurrent disconnect calls and up to one retry. Vary notification shutdown failure and remote loss. |
| `power` | One verification attempt at 0, 0.005, 7, 7.005 or 7.5%. Accept or ignore off, then restore after a successful off. |
| `runner` | Start SOS and try an off, number, array or conflicting override at 100 ms. Only a valid patch may take ownership. |
| `snapshot` | Hold a stop, queue a two-frame start, edit the first level from 5 to 0, 100 or 101, then release the stop. |
| `events` | One ASCII state event with CR, LF or CRLF lines, whole or split before the last character, then EOF. |
| `devices`, `state`, `status` | Scan one transport as a string or array; pair 0, 1 or 100% with both power values; vary running, end time presence and progress (null, 0 or 1). |
| `keyframes` | Two or three frames with one missing index or no hole. |
| `endpoints` | Two hold-segment endpoints or Morse E, 0.1/0.2/0.3/0.5/1 second periods or units, 1/3/5/10/20 cycles, durations of at least one second. |
| `patterns` | All 14 patterns at 0, 1, 6 and 10 seconds from 7% and 5000 K, checking writable output. |

The host doubles use the default bridge origin, one-shot abort listeners and
timers that do not fire. Actions let ready promise work drain; explicit deferred
writes, requests and shutdowns provide the scheduling points. Checks concern
complete BLE frames, ordinary data objects and decoded stream text. They do not
cover every input, byte split or async schedule, prove liveness, or exercise
hardware, browser internals or network behavior. Run `bun test` separately for
the public API regressions, real timers and stream decoding.
