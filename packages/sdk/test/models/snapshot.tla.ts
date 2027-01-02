import { json } from './host';
import { BridgeClient } from '../../src/bridge';

const idle = { running: false, id: null, pattern: null, startedAt: null, endsAt: null, progress: null, lastError: null };
let frames = [{ at: 0, brightness: 5 }, { at: 1, brightness: 20 }];
let phase = 'idle';
let sent = -1;
let release = () => {};

export function queueStart() {
  if (phase !== 'idle') return;
  const client = new BridgeClient({ fetch: async (url, init) => {
    if (String(url).endsWith('/stop')) await new Promise<void>(resolve => { release = resolve; });
    else sent = JSON.parse(init!.body as string).keyframes[0].brightness;
    return json(idle);
  } });
  phase = 'queued';
  void client.stopEffect();
  void client.startEffect({ pattern: 'keyframes', keyframes: frames }).then(() => { phase = 'done'; });
}

export function edit(brightness: 0 | 100 | 101) {
  if (phase === 'queued') frames[0]!.brightness = brightness;
}

export function finishStop() {
  if (phase !== 'queued') return;
  phase = 'released';
  release();
}

export const validatedSnapshot = () => phase !== 'released' && (phase === 'done' ? sent === 5 : sent === -1);
