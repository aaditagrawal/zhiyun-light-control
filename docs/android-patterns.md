# Android scenes

A preset starts with its default settings. The editor uses the shared
[effect configuration](effects-programs-contract.md) for validation and
sampling. Changing the draft never writes to a light. The running scene
keeps its own identity when you choose another draft. A manual output
change cancels the running effect before sending the new request.

## Direct SDK runner

`DirectEffectRunner` adds local effects to an already connected
`LightController`; it does not connect or disconnect that controller itself.

```ts
const runner = new DirectEffectRunner(controller);
const unsubscribe = runner.subscribe(status => renderEffectStatus(status));
await runner.start(EFFECT_PRESETS.candle!);
await runner.setState({ brightness: 9 }); // cancels without restoring

// Before replacing the session or destroying its native manager:
await runner.dispose();
await controller.disconnect();
unsubscribe();
```

`start(config)` returns an accepted seven-field status after a fresh verified
`controller.refresh()`. It snapshots caller input and invalidates the prior
producer, then drains its admitted transaction without restoration.
`stop({ restore: true })` drains an active run and
verifies an absolute restoration of both baseline fields; idle stops are
idempotent. Manual `setState(patch)` validates before cancellation, drains the
old work, then applies its own verified request. Invalid input leaves an
active run unchanged.

Ordinary Start, Stop and manual handoffs cancel scheduled output immediately
while allowing an already admitted brightness/CCT/readback transaction to
finish. The new action waits for it before writing or capturing its baseline.
Scheduling cancellation and controller-I/O cancellation use separate signals:
aborting an in-flight GATT chunk would conservatively invalidate the BLE
session, so ordinary handoffs preserve that transaction and the connection.

`cancel()` invalidates synchronously and aborts all owned controller calls,
including a superseded call whose replacement is still queued. It cannot
withdraw an already submitted native write. `dispose()`
closes admission, cancels, waits for runner jobs and `controller.drain()`, and
never starts a restoration or calls `controller.disconnect()` itself. The
transport may close an invalidated BLE session after its owned native work
settles. If a drain times out, retain that
runner/controller and retry disposal after work settles. Do not continue to
native manager destruction or a replacement connection on a failed drain.
New start/manual/stop operations are rejected after disposal has begun, even
when cleanup still needs a retry.

Effect steps and control actions share a serial queue. Writes start at least
100 ms apart, targets are sampled after queue/drain and rate waits, and
unchanged quantized targets are skipped. Finite runs verify their exact
endpoint before optional baseline restoration. Transport or verification
failure stops output without an automatic restore and persists in
`lastError` until a new start is accepted.
