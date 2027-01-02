import { json } from './host';
import { BridgeClient } from '../../src/bridge';
import { ProtocolError } from '../../src/errors';

let expected = '';
let observed = '';

export function scan(kind: 'ble' | 'serial' | 'mock', wrapped: boolean) {
  if (expected) return;
  const device = { name: 'PL103', address: 'a', transport: wrapped ? [kind] : kind };
  const client = new BridgeClient({ fetch: async () => json({ devices: [device] }) });
  expected = wrapped || kind === 'mock' ? 'invalid' : kind;
  void client.devices().then(devices => {
    const result = devices[0]!.transport;
    observed = typeof result === 'string' ? result : 'non-string';
  }, error => { observed = error instanceof ProtocolError ? 'invalid' : 'unexpected'; });
}

export const typedDevice = () => observed === expected;
