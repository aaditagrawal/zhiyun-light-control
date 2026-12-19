import { resolveEffect } from '../../src/pattern-engine';
import { EFFECT_PATTERNS, validatePatch } from '../../src/types';

let checked = '';
let bounded = true;

export function sample(index: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13, second: 0 | 1 | 6 | 10) {
  if (checked) return;
  const pattern = EFFECT_PATTERNS[index];
  const effect = resolveEffect(pattern === 'keyframes'
    ? { pattern, keyframes: [{ at: 0 }, { at: 1, brightness: 100, cct: 6500 }] }
    : { pattern }, { brightness: 7, cct: 5000 });
  const target = effect.target(second);
  validatePatch(target);
  checked = pattern;
  bounded = Number.isInteger(target.brightness) && target.brightness >= 0 && target.brightness <= 100 &&
    target.cct >= 2700 && target.cct <= 6500 && target.cct % 100 === 0;
}

export const writableTarget = () => bounded;
