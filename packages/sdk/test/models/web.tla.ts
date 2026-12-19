import './host';
import { WebBluetoothTransport } from '../../src/web-bluetooth';
import type { WebBluetoothDevice } from '../../src/web-bluetooth';

let phase = 'idle';
let stops = 0;
let closes = 0;
let attempts = 0;
let expected = 'idle';
let fail = false;
let finish = () => {};
let transport: WebBluetoothTransport | null = null;

const characteristic = {
  addEventListener() {}, removeEventListener() {}, async startNotifications() {},
  async stopNotifications() {
    stops++;
    await new Promise<void>(resolve => { finish = resolve; });
    if (fail) throw new Error('stop failed');
  },
};
const gatt = {
  connected: true, async connect() { return this; },
  async getPrimaryService() { return { getCharacteristic: async () => characteristic }; },
  disconnect() { closes++; this.connected = false; },
};

export function open() {
  if (phase !== 'idle') return;
  const device = { id: 'a', gatt, addEventListener() {}, removeEventListener() {} } as unknown as WebBluetoothDevice;
  phase = 'opening';
  expected = 'connected';
  void WebBluetoothTransport.request({}, { requestDevice: async () => device }).then(async client => {
    transport = client;
    await client.connect();
    phase = 'connected';
  });
}

export function close() {
  if (attempts === 2 || (phase !== 'connected' && phase !== 'retry')) return;
  attempts++;
  expected = 'stopping';
  phase = 'stopping';
  void Promise.all([transport!.disconnect(), transport!.disconnect()]).then(() => { phase = 'closed'; },
    () => { phase = 'retry'; });
}

export function settle(remoteLoss: boolean, rejects: boolean) {
  if (phase !== 'stopping') return;
  gatt.connected = !remoteLoss;
  fail = rejects;
  expected = rejects && !remoteLoss ? 'retry' : 'closed';
  finish();
}

export const ownsNotifications = () => phase === expected && stops === attempts &&
  (phase === 'closed' ? closes === 1 : closes === 0);
