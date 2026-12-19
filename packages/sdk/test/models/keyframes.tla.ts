import { parseEffectConfig } from '../../src/effects';

let valid = false;
let accepted = false;

export function submit(count: 2 | 3, hole: 0 | 1 | 2 | 3) {
  const frames = new Array<{ at: number }>(count);
  for (let i = 0; i < count; i++) if (i !== hole) frames[i] = { at: i };
  valid = hole >= count;
  try {
    parseEffectConfig({ pattern: 'keyframes', keyframes: frames });
    accepted = true;
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof RangeError)) throw error;
    accepted = false;
  }
}

export const everyFramePresent = () => accepted === valid;
