# Offline G60 illustration

This is an original procedural approximation of the ZHIYUN MOLUS G60, based on
the [product layout](https://www.zhiyun-tech.com/en/product/detail/757).
It contains no manufacturer photos or CAD. The model uses original geometry
and procedural textures. Its rear LCD is blanked in the viewer.

- `g60.glb` is the self-contained model used at build time.
- `hero.png` and `compact.png` cover loading and renderer failure.
- [Model tools](../../../../scripts/model-g60/) contain the geometry, studio
  lighting, model exports and WebGL renderer. [Three.js](Three-MIT.txt)
  is bundled under the MIT license.

From `scripts/model-g60`, run `bun install --frozen-lockfile` and
`bun run build:showcase` to rebuild the Android asset. Use `bun run verify`
to check the model and stills. The [Android build](../../../../docs/android-build.md)
regenerates the viewer automatically.

To edit the model itself, run `bun run build` and
`G60_STUDIO_HOST=127.0.0.1 bun run studio`, then open
`http://127.0.0.1:9036/?capture=1` in a WebGL 2 browser. The studio writes
the GLB and PNGs. Inspect them, stop the studio and rebuild the viewer.
