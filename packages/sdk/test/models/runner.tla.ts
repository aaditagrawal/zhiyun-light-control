import './host';
import type { LightController } from '../../src/controller';
import { DirectEffectRunner } from '../../src/direct-effects';
import { EFFECT_PRESETS } from '../../src/presets';
import type { StatePatch } from '../../src/types';
import { state } from '../fixtures';

let time = 0;
let writes = 0;
let phase = 'idle';
let manual = false;
const runner = new DirectEffectRunner({
  state, subscribe: () => () => {}, async refresh() { return state; }, async drain() {},
  async setState() { writes++; return state; },
} as unknown as LightController, {
  now: () => time, wallNow: () => time,
  sleep: (_, signal) => new Promise<void>(resolve => signal.addEventListener('abort', () => resolve())),
});

export function start() {
  if (phase !== 'idle') return;
  phase = 'starting';
  void runner.start(EFFECT_PRESETS.sos!).then(() => { phase = 'running'; });
}

export function override(kind: 'off' | 'array' | 'number' | 'conflict') {
  if (phase !== 'running') return;
  time = 100;
  manual = kind === 'off';
  const patch = kind === 'array' ? [] : kind === 'number' ? 0
    : kind === 'conflict' ? { brightness: 5, power: false } : { power: false };
  phase = 'queued';
  void runner.setState(patch as StatePatch).then(() => { phase = 'overridden'; }, error => {
    phase = error instanceof TypeError || error instanceof RangeError ? 'invalid' : 'unexpected';
  });
}

export const manualOwnership = () => phase === 'idle' || (manual
  ? phase === 'overridden' && !runner.status.running && writes === 2
  : (phase === 'running' || phase === 'invalid') && runner.status.running && writes === 1);
