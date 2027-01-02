import { parseState } from '../../src/bridge';
import { ProtocolError } from '../../src/errors';

let accepted = false;
let consistent = false;

export function read(brightness: 0 | 1 | 100, power: boolean) {
  consistent = power === (brightness > 0);
  try {
    parseState({ connected: true, transport: 'ble', address: 'a', device: { model: 'pl103', serial: 's', id: 0 },
      brightness, power, cct: 5000, updatedAt: '2026-01-01T00:00:00Z' });
    accepted = true;
  } catch (error) {
    if (!(error instanceof ProtocolError)) throw error;
    accepted = false;
  }
}

export const powerMatchesBrightness = () => accepted === consistent;
