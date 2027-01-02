import { resolveEffect } from '../../src/pattern-engine';

const baseline = { brightness: 7, cct: 5000 };
type Tenths = 1 | 2 | 3 | 5 | 10;
type Cycles = 1 | 3 | 5 | 10 | 20;
let lastFrame = 20;
let lastGap = 0;

// Compute the endpoint in integer ticks, independently of the sampler's modulo.
export function keyframes(ticks: Tenths, loops: Cycles) {
  const duration = ticks * loops / 10;
  if (duration < 1) return;
  const effect = resolveEffect({ pattern: 'keyframes', duration, keyframes: [
    { at: 0, brightness: 1 }, { at: ticks / 10, brightness: 20, ease: 'hold' },
  ] }, baseline);
  lastFrame = effect.target(duration).brightness;
}

export function morse(ticks: Tenths, loops: Cycles) {
  // E is one dot followed by a seven-unit gap.
  const duration = 8 * ticks * loops / 10;
  if (duration < 1) return;
  const effect = resolveEffect({ pattern: 'morse', text: 'E', duration, unit: ticks / 10 }, baseline);
  lastGap = effect.target(duration).brightness;
}

export const holdsLastFrame = () => lastFrame === 20;
export const endsInGap = () => lastGap === 0;
