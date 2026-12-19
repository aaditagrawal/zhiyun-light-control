import './host';
import { BleProtocolTransport } from '../../src/transport';
import { COMMAND, encodeFrame, REQUEST_TYPE, RESPONSE_TYPE } from '../../src/protocol';

let started = 0;
let settled = 0;
let fresh = false;
let result = 'idle';
let closing = false;
let closed = false;
let resolveWrite = () => {};
let notify = (_bytes: Uint8Array) => {};
const transport = new BleProtocolTransport({
  address: 'a', async connect() {}, onDisconnect: () => () => {},
  async subscribe(listener) { notify = listener; return () => {}; },
  write() {
    started++;
    return new Promise<void>(resolve => { resolveWrite = resolve; });
  },
  async disconnect() { closed = true; },
}, { maxWriteSize: 6 }); // One 12-byte info request, two writes.

export function request() {
  if (result !== 'idle') return;
  result = 'pending';
  void transport.connect().then(() => transport.request(COMMAND.info)).then(frame => {
    result = frame.payload[0] === 1 ? 'fresh' : 'stale';
  }, error => { result = error.code; });
}

export function reply(kind: 'match' | 'wrong-command' | 'wrong-sequence' | 'wrong-type') {
  if (result !== 'pending') return;
  const valid = kind === 'match' && started === 2;
  if (valid) fresh = true;
  notify(encodeFrame({ command: kind === 'wrong-command' ? COMMAND.deviceId : COMMAND.info,
    sequence: kind === 'wrong-sequence' ? 2 : 1, messageType: kind === 'wrong-type' ? REQUEST_TYPE : RESPONSE_TYPE,
    payload: Uint8Array.of(valid ? 1 : 0) }));
}

export function finishWrite() {
  if (settled === started) return;
  settled++;
  resolveWrite();
}

export function disconnect() {
  if (closing || result !== 'pending') return;
  closing = true;
  void transport.disconnect();
}

export const ownsWrite = () => started - settled <= 1 && (!closed || started === settled);
export const correlated = () => result === 'idle' || result === (closing ? 'disconnected'
  : fresh && settled === 2 ? 'fresh' : 'pending');
