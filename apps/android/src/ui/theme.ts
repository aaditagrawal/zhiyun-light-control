/** Warm paper, diffuse peach light and quiet, readable ink. */
export const color = {
  background: '#F8F5F0', surface: '#FFFDF9', raised: '#F2E8DF', line: '#DECFC2',
  text: '#4B3A35', muted: '#60483E', accent: '#C86637', ink: '#4B3A35',
  success: '#426E54', error: '#A23F32', errorSurface: '#FBE7E1',
  warm: '#ECA671', neutral: '#F7EDE0', cool: '#A8CBDF',
  rubyDeep: '#EDB79A', rubyEdge: '#F9DECA', blush: '#F4C9C8',
} as const;

/** Original static General Sans faces for labels, the unmodified General Sans Light face for values. */
export const font = {
  regular: 'GeneralSans-Regular', medium: 'GeneralSans-Medium', semibold: 'GeneralSans-Medium',
  mono: 'GeneralSans-Light', display: 'GeneralSans-Medium',
} as const;

export const typography = {
  title: { fontFamily: font.medium, fontSize: 20, lineHeight: 28, includeFontPadding: false },
  section: { fontFamily: font.medium, fontSize: 22, lineHeight: 30, includeFontPadding: false },
  display: { fontFamily: font.display, fontSize: 28, lineHeight: 36, letterSpacing: -0.4, includeFontPadding: false },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, includeFontPadding: false },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, includeFontPadding: false },
  caption: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, includeFontPadding: false },
  action: { fontFamily: font.medium, fontSize: 16, lineHeight: 24, includeFontPadding: false },
  value: { fontFamily: font.mono, fontSize: 30, lineHeight: 40, letterSpacing: 0, includeFontPadding: false },
} as const;

/** Wide translucent light fades into warm paper; no live blur passes. */
export const canvas = {
  backgroundColor: color.background,
  backgroundImage: [
    'radial-gradient(ellipse 120% 60% at 90% 14%, rgba(241, 160, 121, 0.58) 0%, rgba(241, 160, 121, 0.42) 20%, rgba(241, 160, 121, 0.22) 40%, rgba(241, 160, 121, 0.07) 65%, rgba(241, 160, 121, 0) 100%)',
    'radial-gradient(ellipse 120% 65% at 12% 24%, rgba(236, 190, 177, 0.34) 0%, rgba(236, 190, 177, 0.12) 45%, rgba(236, 190, 177, 0) 100%)',
  ].join(', '),
} as const;

export const minimumTouchTarget = 48;
export const radius = { panel: 28, sheet: 24, action: 26 } as const;

/** Indicative white tones, rather than a calibrated preview of the fixture. */
export const temperatureTrack = [
  '#F3B46E', '#F3BC7F', '#F4C48E', '#F5CC9E', '#F6D4AD',
  '#F7DCBC', '#F8E4CC', '#F9ECDC', '#FFF1DD', '#F5F0E3',
  '#F0F0E8', '#EAEEEC', '#E4EDF0', '#DCEBF2', '#D5E8F3',
  '#CFE5F4', '#C9E2F4',
] as const;
export function temperatureSwatch(kelvin: number): string {
  const fraction = Math.max(0, Math.min(1, (kelvin - 2700) / 3800));
  return temperatureTrack[Math.round(fraction * (temperatureTrack.length - 1))]!;
}

/** The whole temperature card follows actual readback, from soft amber to cool daylight. */
export function temperatureSurface(kelvin: number) {
  const tone = temperatureSwatch(kelvin);
  const mix = (white: number) => {
    const channels = [1, 3, 5].map(at => Math.round(Number.parseInt(tone.slice(at, at + 2), 16) * (1 - white) + 255 * white));
    return `rgb(${channels.join(',')})`;
  };
  return { backgroundColor: mix(0.34),
    backgroundImage: `radial-gradient(ellipse 100% 100% at 50% 45%, ${mix(0.08)} 0%, ${mix(0.25)} 50%, ${mix(0.5)} 100%)` };
}
