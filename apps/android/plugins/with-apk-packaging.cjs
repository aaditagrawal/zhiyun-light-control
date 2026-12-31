const { AndroidConfig } = require('expo/config-plugins');

// Standalone APKs carry every selected ABI. Let Android extract the selected
// native libraries on install and React Native inflate the bundled Hermes code.
module.exports = AndroidConfig.BuildProperties.createBuildGradlePropsConfigPlugin([
  { propName: 'expo.useLegacyPackaging', propValueGetter: () => 'true' },
  { propName: 'android.enableBundleCompression', propValueGetter: () => 'true' },
  { propName: 'android.enableMinifyInReleaseBuilds', propValueGetter: () => 'true' },
], 'withApkPackaging');
