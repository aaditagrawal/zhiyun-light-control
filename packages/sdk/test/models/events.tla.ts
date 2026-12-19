import './host';
import { BridgeClient } from '../../src/bridge';
import { disconnectedState } from '../../src/types';

// Inject already decoded ASCII chunks. UTF-8 decoding is covered by the stream tests.
globalThis.TextDecoder = class { decode(chunk: string) { return chunk; } } as unknown as typeof TextDecoder;
let result = 'idle';

export function stream(line: 'cr' | 'lf' | 'crlf', split: boolean) {
  if (result !== 'idle') return;
  const end = line === 'cr' ? '\r' : line === 'lf' ? '\n' : '\r\n';
  const event = `event: state${end}data: ${JSON.stringify(disconnectedState())}${end}${end}`;
  const chunks = split ? [event.slice(0, -1), event.slice(-1)] : [event];
  const reader = {
    async read() {
      const chunk = chunks.shift();
      return chunk === undefined ? { done: true } : { done: false, value: chunk };
    },
    async cancel() {}, releaseLock() {},
  };
  const client = new BridgeClient({ fetch: async () => ({ ok: true, headers: { get: () => 'text/event-stream' },
    body: { getReader: () => reader } } as unknown as Response) });
  result = 'waiting';
  void client.events().next().then(item => { result = item.value?.connected === false ? 'state' : 'missing'; },
    error => { result = error.code; });
}

export const deliveredBeforeEof = () => result === 'idle' || result === 'state';
