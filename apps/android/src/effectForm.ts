import { parseEffectConfig } from '@lighttime/sdk';
import type { EffectConfig } from '@lighttime/sdk';

export const EFFECT_CHOICES = [
  { id: 'candle', title: 'Candle', note: 'A warm, irregular flicker.' },
  { id: 'fireplace', title: 'Fireplace', note: 'Deeper dips and warm gusts.' },
  { id: 'storm', title: 'Storm', note: 'Cool lightning over a dark room.' },
  { id: 'heartbeat', title: 'Heartbeat', note: 'A clear double beat.' },
  { id: 'sunrise15', title: 'Sunrise', note: 'Warm to daylight over 15 minutes.' },
  { id: 'sunset', title: 'Sunset', note: 'Daylight to a warm, dark finish.' },
  { id: 'emergency', title: 'Emergency', note: 'Alternating warm and cool white flashes.' },
  { id: 'paparazzi', title: 'Paparazzi', note: 'Irregular camera flashes and bursts.' },
  { id: 'television', title: 'Television', note: 'Changing scenes, as if a screen were nearby.' },
  { id: 'sos', title: 'SOS / Morse', note: 'Send a short message in light.' },
  { id: 'keyframes', title: 'Scene sequence', note: 'A six-second loop through warm and cool light.' },
  { id: 'blink', title: 'Blink', note: 'An even on-and-off rhythm.' },
  { id: 'breathe', title: 'Breathe', note: 'A slow rise and fall.' },
  { id: 'fade-in', title: 'Fade in', note: 'Arrive gently, then hold.' },
  { id: 'fade-out', title: 'Fade out', note: 'Fade down, then hold.' },
  { id: 'cct-sweep', title: 'CCT sweep', note: 'Travel between two white temperatures.' },
] as const;
export type EffectChoiceId = typeof EFFECT_CHOICES[number]['id'];

export interface EffectForm {
  id: EffectChoiceId;
  base: EffectConfig;
  minBrightness: string; maxBrightness: string;
  duration: string; untilStopped: boolean; period: string;
  cct: string; cctEnd: string; seed: string;
  bpm: string; text: string; unit: string;
  restoreOnComplete: boolean;
}

/**
 * Android starting points are visibly expressive at room scale. The SDK's
 * restrained shared presets remain unchanged. Broader output and deeper dips,
 * rather than faster scheduling, provide contrast: the runner still owns its
 * serialized, readback-verified cadence. Selecting a draft never sends output.
 */
const ANDROID_SCENE_DEFAULTS = {
  candle: { pattern: 'flicker', style: 'candle', depth: 0.6, speed: 1.25, gusts: 0.8,
    minBrightness: 2, maxBrightness: 60, duration: null },
  fireplace: { pattern: 'flicker', style: 'fire', depth: 0.6, speed: 1.25, gusts: 1,
    minBrightness: 5, maxBrightness: 80, duration: null },
  storm: { pattern: 'lightning', interval: 6, minBrightness: 0, maxBrightness: 100, duration: null },
  heartbeat: { pattern: 'pulse', style: 'heartbeat', bpm: 60, minBrightness: 5, maxBrightness: 95, duration: null },
  sunrise15: { pattern: 'sunrise', direction: 'rise', duration: 900, minBrightness: 0, maxBrightness: 100 },
  sunset: { pattern: 'sunrise', direction: 'set', duration: 900, minBrightness: 0, maxBrightness: 100 },
  emergency: { pattern: 'emergency', minBrightness: 0, maxBrightness: 100, duration: null },
  paparazzi: { pattern: 'paparazzi', interval: 0.8, burst: 0.25, minBrightness: 0, maxBrightness: 100, duration: null },
  television: { pattern: 'tv', interval: 2.5, motion: 0.6, minBrightness: 5, maxBrightness: 85, duration: null },
  sos: { pattern: 'morse', text: 'SOS', unit: 0.2, minBrightness: 0, maxBrightness: 90, duration: null },
  keyframes: { pattern: 'keyframes', duration: null, minBrightness: 4, maxBrightness: 90, keyframes: [
    { at: 0, brightness: 4, cct: 2700 },
    { at: 2, brightness: 90, cct: 4300, ease: 'smooth' },
    { at: 3.5, cct: 6500, ease: 'linear' },
    { at: 4, brightness: 35, ease: 'hold' },
    { at: 6, brightness: 4, cct: 2700, ease: 'perceptual' },
  ] },
  blink: { pattern: 'blink', minBrightness: 0, maxBrightness: 90, duration: 10 },
  breathe: { pattern: 'breathe', minBrightness: 5, maxBrightness: 90, duration: 10 },
  'fade-in': { pattern: 'fade-in', minBrightness: 0, maxBrightness: 100, duration: 10 },
  'fade-out': { pattern: 'fade-out', minBrightness: 0, maxBrightness: 100, duration: 10 },
  'cct-sweep': { pattern: 'cct-sweep', minBrightness: 70, maxBrightness: 70,
    cct: 2700, cctEnd: 6500, period: 8, duration: 10 },
} satisfies Record<EffectChoiceId, EffectConfig>;

function choiceConfig(id: EffectChoiceId): EffectConfig {
  const config = ANDROID_SCENE_DEFAULTS[id];
  return config.pattern === 'keyframes'
    ? { ...config, keyframes: config.keyframes.map(frame => ({ ...frame })) }
    : { ...config };
}

/** Empty CCT means the parser deliberately defers to verified baseline (legacy patterns). */
export function createEffectForm(id: EffectChoiceId): EffectForm {
  const base = choiceConfig(id);
  const parsed = parseEffectConfig(base);
  return {
    id, base, minBrightness: String(parsed.minBrightness), maxBrightness: String(parsed.maxBrightness ?? 16),
    duration: String(parsed.duration ?? 10), untilStopped: parsed.duration === null,
    period: String(parsed.period), cct: parsed.cct === null ? '' : String(parsed.cct), cctEnd: String(parsed.cctEnd),
    seed: String(parsed.seed), bpm: parsed.pattern === 'pulse' ? String(parsed.bpm) : '60',
    text: parsed.pattern === 'morse' ? parsed.text : 'SOS', unit: parsed.pattern === 'morse' ? String(parsed.unit) : '0.2',
    restoreOnComplete: parsed.restoreOnComplete,
  };
}

export function supportsUntilStopped(form: EffectForm): boolean {
  return !['fade-in', 'fade-out', 'sunrise'].includes(form.base.pattern);
}

function numeric(text: string, label: string): number {
  if (!text.trim()) throw new RangeError(`${label} is required`);
  const value = Number(text);
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be a number`);
  return value;
}

/** Build only documented fields, then let the shared SDK own all range/resolution checks. */
export function effectConfigFromForm(form: EffectForm): EffectConfig {
  const config: EffectConfig = {
    ...form.base,
    duration: form.untilStopped ? null : numeric(form.duration, 'Duration'),
    minBrightness: numeric(form.minBrightness, 'Minimum brightness'),
    maxBrightness: numeric(form.maxBrightness, 'Maximum brightness'),
    period: numeric(form.period, 'Period'), seed: numeric(form.seed, 'Seed'),
    cctEnd: numeric(form.cctEnd, 'End temperature'), restoreOnComplete: form.restoreOnComplete,
  };
  // Never substitute the current hardware temperature for a pattern default.
  if (form.cct.trim()) config.cct = numeric(form.cct, 'Color temperature');
  else delete config.cct;
  if (config.pattern === 'pulse') config.bpm = numeric(form.bpm, 'BPM');
  if (config.pattern === 'morse') { config.text = form.text; config.unit = numeric(form.unit, 'Morse unit'); }
  parseEffectConfig(config);
  return config;
}

/** Presentation only: validation remains owned by the SDK; never show its field syntax. */
export function effectFormError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const frame = /keyframes\[(\d+)\]\.(at|brightness|cct|ease)/.exec(message);
  if (frame) {
    const name = `Frame ${Number(frame[1]) + 1}`;
    if (frame[2] === 'at') return message.includes('after the previous')
      ? `${name}: leave at least 0.1 seconds after the previous frame.`
      : `${name}: enter a time from 0 to 3600 seconds.`;
    if (frame[2] === 'brightness') return `${name}: choose a whole brightness from 0 to 100%.`;
    if (frame[2] === 'cct') return `${name}: choose 2700–6500 K in 100 K steps.`;
    return `${name}: choose a transition from the available options.`;
  }
  if (/first keyframe/i.test(message)) return 'Start the first frame at 0 seconds.';
  if (/keyframes/i.test(message)) return 'Add at least two frames to your sequence.';
  if (/duration/i.test(message)) return 'Choose a run time from 1 second to 1 hour.';
  if (/maximum brightness must be at least/i.test(message)) return 'Keep maximum brightness at or above the minimum.';
  if (/brightness/i.test(message)) return 'Choose whole brightness values from 0 to 100%.';
  if (/CCT|temperature/i.test(message)) return 'Choose white balance from 2700–6500 K in 100 K steps.';
  if (/blink phases/i.test(message)) return 'Keep both blink phases at least 0.1 seconds long.';
  const period = /Effect period must be ([\d.]+)–([\d.]+) seconds/.exec(message);
  if (period) return `Set the cycle length between ${period[1]} and ${period[2]} seconds.`;
  if (/period/i.test(message)) return 'Enter a valid cycle length in seconds.';
  if (/Heartbeat pulses/i.test(message)) return 'Choose a heartbeat rate from 20 to 120 beats per minute.';
  if (/bpm/i.test(message)) return 'Choose a rate from 20 to 180 beats per minute.';
  if (/Morse unit|^unit /i.test(message)) return 'Set each Morse dot between 0.1 and 2 seconds.';
  if (/^text /i.test(message)) return 'Use 1–64 supported Morse characters.';
  if (/seed/i.test(message)) return 'Use a whole-number random seed from 0 to 4294967295.';
  return 'Check the scene settings before starting.';
}
