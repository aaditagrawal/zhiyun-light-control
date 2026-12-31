# Lighttime for Android

Use an Android phone with Bluetooth Low Energy and a ZHIYUN MOLUS G60.
[Build the app](android-build.md) with the native Bluetooth module. Expo Go
cannot load it. No account or desktop bridge is required.

## Connect

1. Turn on the G60 and disconnect any other controller.
2. Open Lighttime and allow Nearby devices when prompted. Android 11 and
   earlier require location permission and Location turned on to scan.
3. Search and choose the advertised PL103 light that belongs to you. A scan
   stops after ten seconds. Enable Bluetooth and try again if the list is empty.

Lighttime saves the device identifier and identity only after a verified read.
It can reconnect to that light on launch or foreground return without replaying
last session’s settings. Use **Change light** to choose another device.

## Adjust the light

Drag brightness or white balance to preview a change and release to apply it.
The app displays the value read back from the G60. A failed read locks the
controls until a fresh read succeeds. Power off sets brightness to zero.

Tap a scene to play it or use **Customize** to edit a draft. **Stop & restore**
returns to the output captured at the start. Adjusting a control stops the
scene first. Keep Lighttime open during playback. Backgrounding ends the
session and leaves the fixture at its last output.

The G60 illustration works offline. Drag to turn it, pinch to zoom or
double-tap to expand. If WebGL is unavailable the controls remain usable
beside a still image. The illustration is not a light meter.

See [scene behavior](android-patterns.md) and [build and version details](android-build.md).
