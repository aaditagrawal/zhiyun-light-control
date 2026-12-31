import { expect, test } from 'bun:test';
import { EFFECT_PRESETS, parseEffectConfig, resolveEffect } from '@lighttime/sdk';
import { createEffectForm, EFFECT_CHOICES, effectConfigFromForm, effectFormError } from '../src/effectForm';

test('all sixteen Android scene defaults make valid requested forms', () => {
  expect(EFFECT_CHOICES).toHaveLength(16);
  for (const choice of EFFECT_CHOICES) expect(() => effectConfigFromForm(createEffectForm(choice.id))).not.toThrow();
});

test('invalid scene drafts receive useful wording while the SDK still rejects their values', () => {
  const cases = [
    [{ ...createEffectForm('candle'), untilStopped: false, duration: '0' }, 'Choose a run time from 1 second to 1 hour.'],
    [{ ...createEffectForm('candle'), maxBrightness: '1' }, 'Keep maximum brightness at or above the minimum.'],
    [{ ...createEffectForm('candle'), maxBrightness: '10.5' }, 'Choose whole brightness values from 0 to 100%.'],
    [{ ...createEffectForm('candle'), cct: '2750' }, 'Choose white balance from 2700–6500 K in 100 K steps.'],
    [{ ...createEffectForm('blink'), period: '0.1' }, 'Set the cycle length between 0.2 and 60 seconds.'],
    [{ ...createEffectForm('heartbeat'), bpm: '140' }, 'Choose a heartbeat rate from 20 to 120 beats per minute.'],
    [{ ...createEffectForm('sos'), text: '☀' }, 'Use 1–64 supported Morse characters.'],
    [{ ...createEffectForm('sos'), unit: '0.01' }, 'Set each Morse dot between 0.1 and 2 seconds.'],
    [{ ...createEffectForm('candle'), seed: '-1' }, 'Use a whole-number random seed from 0 to 4294967295.'],
  ] as const;
  for (const [draft, expected] of cases) {
    let error: unknown;
    try { effectConfigFromForm(draft); } catch (cause) { error = cause; }
    expect(error).toBeInstanceOf(Error);
    expect(effectFormError(error)).toBe(expected);
  }
  const sequence = createEffectForm('keyframes');
  if (sequence.base.pattern !== 'keyframes') throw Error('Expected keyframes');
  sequence.base.keyframes[1]!.at = 0;
  expect(() => effectConfigFromForm(sequence)).toThrow();
  try { effectConfigFromForm(sequence); } catch (error) {
    expect(effectFormError(error)).toBe('Frame 2: leave at least 0.1 seconds after the previous frame.');
  }
  expect(effectFormError(new Error('Unknown SDK field null undefined stack trace'))).toBe('Check the scene settings before starting.');
});

test('pattern temperatures use shared defaults instead of the current hardware baseline', () => {
  expect(createEffectForm('candle').cct).toBe('2700');
  expect(createEffectForm('candle').cctEnd).toBe('3200');
  expect(createEffectForm('sunrise15').cct).toBe('2700');
  expect(createEffectForm('sunrise15').cctEnd).toBe('6500');
  expect(effectConfigFromForm(createEffectForm('breathe')).cct).toBeUndefined();
});

test('editing a keyframe demonstration cannot mutate the deeply frozen SDK preset', () => {
  const form = createEffectForm('keyframes');
  if (form.base.pattern !== 'keyframes') throw new Error('Expected keyframes');
  expect(form.base).not.toBe(EFFECT_PRESETS.keyframes);
  expect(form.base.keyframes).not.toBe((EFFECT_PRESETS.keyframes as typeof form.base).keyframes);
  expect(form.base.keyframes[0]).not.toBe((EFFECT_PRESETS.keyframes as typeof form.base).keyframes[0]);
});

test('blink accepts 0.2 seconds with even phases and rejects shorter phases', () => {
  const form = { ...createEffectForm('blink'), period: '0.2' };
  expect(parseEffectConfig(effectConfigFromForm(form)).period).toBe(0.2);
  expect(() => effectConfigFromForm({ ...form, period: '0.19' })).toThrow();
  expect(() => effectConfigFromForm({ ...form, base: { pattern: 'blink', duty: 0.4 } })).toThrow();
});

test('shared validation rejects fractional output, blank values, invalid text and unbounded fades', () => {
  const form = createEffectForm('candle');
  expect(() => effectConfigFromForm({ ...form, minBrightness: '2.5' })).toThrow();
  expect(() => effectConfigFromForm({ ...form, cct: '2750' })).toThrow();
  expect(() => effectConfigFromForm({ ...form, seed: '' })).toThrow();
  expect(() => effectConfigFromForm({ ...createEffectForm('sos'), text: '⚡' })).toThrow();
  expect(() => effectConfigFromForm({ ...createEffectForm('fade-in'), untilStopped: true })).toThrow();
});

const baseline = { brightness: 1, cct: 6500 };
function sampledBrightness(config: ReturnType<typeof effectConfigFromForm>) {
  const effect = resolveEffect(config, baseline);
  return Array.from({ length: 301 }, (_, index) => effect.target(Math.min(index / 10, effect.duration ?? 30)).brightness);
}

test('Android dynamic scenes use expressive explicit ranges even when the verified baseline is almost off', () => {
  for (const [id, low, high] of [
    ['candle', 2, 60], ['fireplace', 5, 80], ['breathe', 5, 90], ['heartbeat', 5, 95],
    ['storm', 0, 100], ['emergency', 0, 100], ['paparazzi', 0, 100], ['television', 5, 85],
    ['sos', 0, 90], ['blink', 0, 90],
  ] as const) {
    const config = effectConfigFromForm(createEffectForm(id));
    const parsed = parseEffectConfig(config);
    expect([parsed.minBrightness, parsed.maxBrightness]).toEqual([low, high]);
    const brightness = sampledBrightness(config);
    expect(Math.max(...brightness) - Math.min(...brightness)).toBeGreaterThanOrEqual(30);
  }
});

test('flicker and TV defaults produce stronger sampled variation without increasing the runner sample cadence', () => {
  for (const id of ['candle', 'fireplace', 'television'] as const) {
    const before = JSON.stringify(EFFECT_PRESETS[id]);
    const original = sampledBrightness(EFFECT_PRESETS[id]!);
    const config = effectConfigFromForm(createEffectForm(id));
    const brighter = sampledBrightness(config);
    const span = Math.max(...brighter) - Math.min(...brighter);
    expect(span).toBeGreaterThanOrEqual(3 * (Math.max(...original) - Math.min(...original)));
    expect(new Set(brighter).size).toBeGreaterThanOrEqual(20);
    const previous = resolveEffect(EFFECT_PRESETS[id]!, baseline);
    const android = resolveEffect(config, baseline);
    for (const at of [0, 0.1, 1, 5, 10]) expect(android.nextChange(at)).toBe(previous.nextChange(at));
    expect(JSON.stringify(EFFECT_PRESETS[id])).toBe(before);
  }
  const candle = parseEffectConfig(effectConfigFromForm(createEffectForm('candle')));
  expect(candle.pattern).toBe('flicker');
  if (candle.pattern !== 'flicker') throw new Error('Expected flicker');
  expect(candle.depth).toBe(0.6);
  expect(candle.gusts).toBeGreaterThan(0.15);
  expect(candle.speed).toBeGreaterThan(1);
});

test('finite transitions reach full-scale endpoints while preserving their intended duration and completion behavior', () => {
  for (const id of ['sunrise15', 'sunset', 'fade-in', 'fade-out'] as const) {
    const effect = resolveEffect(effectConfigFromForm(createEffectForm(id)), baseline);
    const rising = id === 'sunrise15' || id === 'fade-in';
    expect(effect.duration).toBe(id.startsWith('fade') ? 10 : 900);
    expect(effect.restoreOnComplete).toBe(false);
    expect(effect.target(0).brightness).toBe(rising ? 0 : 100);
    expect(effect.target(effect.duration!).brightness).toBe(rising ? 100 : 0);
  }
});

test('white sweep always traverses the full temperature range at a steady visible level', () => {
  const effect = resolveEffect(effectConfigFromForm(createEffectForm('cct-sweep')), baseline);
  expect(effect.target(0)).toEqual({ brightness: 70, cct: 2700 });
  expect(effect.target(4)).toEqual({ brightness: 70, cct: 6500 });
  expect(effect.target(8)).toEqual({ brightness: 70, cct: 2700 });
});

test('all stronger Android samples remain whole-percent output and 100 K steps within G60 bounds', () => {
  for (const choice of EFFECT_CHOICES) {
    const effect = resolveEffect(effectConfigFromForm(createEffectForm(choice.id)), baseline);
    const end = effect.duration ?? 30;
    const times = [...Array.from({ length: 61 }, (_, index) => index * Math.min(end, 30) / 60), end];
    for (const at of times) {
      const target = effect.target(at);
      expect(Number.isInteger(target.brightness) && target.brightness >= 0 && target.brightness <= 100).toBe(true);
      expect(target.cct % 100 === 0 && target.cct >= 2700 && target.cct <= 6500).toBe(true);
    }
  }
});

test('editing Android defaults leaves shared presets and future Android selections untouched', () => {
  const original = JSON.stringify(EFFECT_PRESETS);
  const candle = createEffectForm('candle');
  if (candle.base.pattern !== 'flicker') throw new Error('Expected flicker');
  candle.base.depth = 0;
  candle.maxBrightness = '10';
  const sequence = createEffectForm('keyframes');
  if (sequence.base.pattern !== 'keyframes') throw new Error('Expected keyframes');
  sequence.base.keyframes[1]!.brightness = 3;
  expect(createEffectForm('candle').base).toHaveProperty('depth', 0.6);
  expect(createEffectForm('candle').maxBrightness).toBe('60');
  const fresh = createEffectForm('keyframes');
  if (fresh.base.pattern !== 'keyframes') throw new Error('Expected keyframes');
  expect(fresh.base.keyframes[1]!.brightness).toBe(90);
  expect(JSON.stringify(EFFECT_PRESETS)).toBe(original);
});
