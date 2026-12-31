# Lighttime

<img align="right" src="apps/android/assets/g60/compact.png" width="210" alt="Lighttime’s 3D illustration of the ZHIYUN MOLUS G60">

Control a ZHIYUN MOLUS G60 from your phone, even when the light is out of
reach on a stand. Set the brightness and white balance, try a lighting effect,
then return to your original setup in one tap.

Lighttime connects directly over Bluetooth on Android. You can also run it on
a computer and share one light between a browser, OBS and your own code.

## Set up a shot

- **Find your light once.** Turn on the G60, disconnect any other controller
  and choose your light in the app. Lighttime remembers it after a successful
  reading and checks its settings again when you return.
- **Dial in the output.** Drag to preview a change and release to send it.
  Use the plus and minus buttons for 1% brightness steps or 100 K white balance
  steps. The displayed reading comes back from the light.
- **Keep your setup.** The power button takes brightness to zero. Switch back
  on to restore the previous nonzero level without reaching for the fixture.

## Try a scene

Choose **Candle** for a small flicker, **Fireplace** for a wider swing or
**Sunrise** for a gradual transition. Open **All scenes** to see all 16
choices. In **Customize**, you can adjust timing and intensity or build a
sequence of brightness and temperature changes. Editing a draft leaves the
light alone until you start it.

Keep the Android app open while a scene plays. **Stop & restore** brings back
the settings you had before it started. Moving a control during playback
stops the scene and applies your new setting instead.

## Explore the G60

Drag the offline 3D model to turn it, pinch to zoom or double-tap for a
larger view. The glow illustrates the light’s settings. Use the numbers
for actual readback.

## Use Lighttime at your desk

With [uv](https://docs.astral.sh/uv/) installed, run `uv run --frozen lighttime`
from this checkout and open [the browser controller](http://localhost:8877/).
You can also [connect OBS](docs/obs.md), [add controls to a website](docs/integrating-sites.md)
or use the [Python](docs/python.md) and [TypeScript](docs/typescript.md) clients.

Lighttime is an independent project for the G60 (PL103). Its range is
0–100% brightness and 2700–6500 K. Other models are unverified.

[Android guide](docs/android.md) · [Build from source and version notes](docs/android-build.md) · [Contributing](CONTRIBUTING.md) · [License](LICENSE)
