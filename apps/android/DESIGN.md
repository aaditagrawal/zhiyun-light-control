# Android interaction design

The first connection is explicit. Display nearby PL103 lights for selection,
then check identity and read back output before saving an owner. Never save or
replay output when reconnecting. Keep gestures and scene drafts separate from
verified device state. A firmware write can still be pending after a timeout.

Use shared type and color tokens. Keep touch targets at least 48 dp, allow
labels to wrap and provide accessible actions for the model, power and both
instruments. A canceled drag releases the parent scroll lock without writing.
The interactive G60 pauses offscreen and in the background. Reduced motion
starts it still. A viewer error must leave Bluetooth and scene ownership intact.

See [the editor and runner](../../docs/android-patterns.md) and
[the build guide](../../docs/android-build.md).
