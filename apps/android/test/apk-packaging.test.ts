import { expect, test } from 'bun:test';
import config from '../app.config';

test('Expo prebuild enables standalone compression once and preserves ABI selection', async () => {
  expect(config.plugins).toContain('./plugins/with-apk-packaging.cjs');
  const withApkPackaging = require('../plugins/with-apk-packaging.cjs');
  const apply = withApkPackaging({}).mods.android.gradleProperties;
  const abis = { type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a,x86_64' };
  const initial = [
    abis,
    { type: 'property', key: 'expo.useLegacyPackaging', value: 'false' },
  ];
  const first = await apply({ modResults: initial });
  const second = await apply(first);
  expect(second.modResults).toEqual([
    { type: 'property', key: 'reactNativeArchitectures', value: 'arm64-v8a,x86_64' },
    { type: 'property', key: 'expo.useLegacyPackaging', value: 'true' },
    { type: 'property', key: 'android.enableBundleCompression', value: 'true' },
    { type: 'property', key: 'android.enableMinifyInReleaseBuilds', value: 'true' },
  ]);
});
