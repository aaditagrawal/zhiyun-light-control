import { parseEffectStatus } from '../../src/effects';
import { ProtocolError } from '../../src/errors';

let accepted = false;
let valid = false;

export function status(running: boolean, finite: boolean, progress: 0 | 1 | null) {
  valid = finite === (progress !== null);
  try {
    parseEffectStatus({ running, id: 'one', pattern: 'blink', startedAt: '2026-01-01T00:00:00Z',
      endsAt: finite ? '2026-01-01T00:00:10Z' : null, progress, lastError: null });
    accepted = true;
  } catch (error) {
    if (!(error instanceof ProtocolError)) throw error;
    accepted = false;
  }
}

export const finiteProgress = () => valid === accepted;
