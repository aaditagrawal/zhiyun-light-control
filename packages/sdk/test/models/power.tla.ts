import './host';
import { LightController } from '../../src/controller';
import { BleProtocolTransport } from '../../src/transport';
import { FakeAdapter } from '../fixtures';

globalThis.Date = class { toISOString() { return '2026-01-01T00:00:00Z'; } } as unknown as typeof Date;
const adapter = new FakeAdapter();
const light = new LightController(new BleProtocolTransport(adapter), { verificationAttempts: 1 });
let phase = 'idle';
let previous = 5;
let result = 0;
let ignored = false;
let restoring = false;

// Probe both sides of the controller's 0.01% verification tolerance.
export function connect(milliPercent: 0 | 5 | 7000 | 7005 | 7500) {
  if (phase !== 'idle') return;
  adapter.brightness = milliPercent / 1000;
  if (milliPercent === 7000 || milliPercent === 7005) previous = 7;
  phase = 'connecting';
  void light.connect().then(() => { phase = 'ready'; });
}

export function off(ignore: boolean) {
  if (phase !== 'ready') return;
  adapter.ignoreWrites = ignore;
  ignored = ignore && adapter.brightness > 0;
  phase = 'writing';
  void light.setState({ power: false }).then(actual => {
    phase = actual.power ? 'still on' : 'off';
  }, error => { phase = error.code; });
}

export function restore() {
  if (phase !== 'off') return;
  adapter.ignoreWrites = false;
  restoring = true;
  phase = 'restoring';
  void light.setState({ power: true }).then(actual => {
    result = actual.brightness!;
    phase = 'restored';
  }, error => { phase = error.name; });
}

export const verifiesOff = () => restoring || phase === 'idle' || phase === 'ready' ||
  phase === (ignored ? 'verification_failed' : 'off');
export const restoresWholePercent = () => !restoring || (phase === 'restored' && result === previous);
