# General Sans

The Android interface uses the original Light, Regular and Medium faces of
[General Sans by Indian Type Foundry](https://www.fontshare.com/fonts/general-sans).
Review the [ITF Free Font License](GeneralSans-FFL.txt) before downloading.

Run `bun run prepare:fonts` in `apps/android`. Each checkout downloads the archive
directly from Fontshare and verifies all three faces and the license against
[the pinned hashes](../../../../scripts/fetch-fonts.py). Verified files work
offline. To prepare them manually, place the three unmodified TTFs from
`GeneralSans_Complete/Fonts/WEB/fonts/` in this directory and run the same check.

The app embeds the fonts and includes the license in its Android assets.
Keep the font files out of Git and standalone downloads.
