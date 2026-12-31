import { color, font } from '../ui/theme';

/** Shared pastel surfaces and ink; historical token names remain for scene artwork. */
export const colors = {
  ...color, white: color.text, pink: '#684C59', blush: '#F4CDCF', soft: '#644B43',
  night: '#57463F', ember: color.background, coal: '#F1E8E2', oxblood: '#C88F7B',
  garnet: '#E6B19B', crimson: '#E99577', scarlet: '#EA9574', neon: '#D98B69',
  rim: '#F4DCCB', gold: '#DBA568', copper: '#BE8761', peach: '#F4C2A3', live: '#C77147',
} as const;
export const type = font;
