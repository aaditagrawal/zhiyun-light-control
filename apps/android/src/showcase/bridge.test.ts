import { expect, test } from 'bun:test';
import { DoubleTapGesture, isShowcaseNavigation, parseShowcaseEvent, showcaseCommandScript, showcaseUri, SHOWCASE_ASSET_URL, TouchLock } from './bridge';

test('viewer messages cannot request native operations or forge a spin state', () => {
  expect(parseShowcaseEvent('{"type":"ready"}')).toEqual({ type: 'ready' });
  expect(parseShowcaseEvent('{"type":"state","spinning":false}')).toEqual({ type: 'state', spinning: false });
  expect(parseShowcaseEvent('{"type":"expand"}')).toEqual({ type: 'expand' });
  expect(parseShowcaseEvent('{"type":"gesture","active":true}')).toEqual({ type: 'gesture', active: true });
  for (const message of ['null', '[]', 'oops', '{"type":"connect"}', '{"type":"state","spinning":"false"}',
    '{"type":"gesture","active":"true"}', '{"type":"gesture"}', '{"type":"diagnostic"}', ' '.repeat(1025)]) {
    expect(parseShowcaseEvent(message)).toBeNull();
  }
});

test('page gesture ends release a missed native end, and lifecycle cleanup overrides either source', () => {
  const changes: boolean[] = [];
  const lock = new TouchLock(locked => changes.push(locked));
  lock.start([{ identifier: 1 }], 1);
  lock.page(true);
  lock.end([{ identifier: 1 }], 0);
  expect(lock.active).toBe(true);
  lock.page(false);
  expect(lock.active).toBe(false);
  lock.page(true);
  lock.start([{ identifier: 2 }], 1);
  lock.page(false);
  expect(lock.active).toBe(false);
  lock.page(true);
  lock.release();
  expect(lock.active).toBe(false);
  expect(changes).toEqual([true, false, true, false, true, false]);
});

const tap = (gesture: DoubleTapGesture, at: number, x = 100, y = 100, duration = 60) => {
  gesture.down(1, x, y, at);
  return gesture.up(1, x, y, at + duration);
};

test('only two short nearby taps expand, and consuming a pair prevents a triple-tap duplicate', () => {
  const gesture = new DoubleTapGesture();
  expect(tap(gesture, 0)).toBe(false);
  expect(tap(gesture, 140, 108, 106)).toBe(true);
  expect(tap(gesture, 260)).toBe(false);
});

test('long holds, slow pairs and spatially distant taps never expand', () => {
  const held = new DoubleTapGesture();
  expect(tap(held, 0, 100, 100, 221)).toBe(false);
  expect(tap(held, 240)).toBe(false);
  const slow = new DoubleTapGesture();
  expect(tap(slow, 0)).toBe(false);
  expect(tap(slow, 301)).toBe(false);
  const distant = new DoubleTapGesture();
  expect(tap(distant, 0)).toBe(false);
  expect(tap(distant, 140, 125, 100)).toBe(false);
});

test('a drag breaks the tap sequence even when the pointer returns to its origin', () => {
  const gesture = new DoubleTapGesture();
  expect(tap(gesture, 0)).toBe(false);
  gesture.down(1, 100, 100, 140);
  gesture.move(1, 111, 100);
  gesture.move(1, 100, 100);
  expect(gesture.up(1, 100, 100, 200)).toBe(false);
  expect(tap(gesture, 240)).toBe(false);
});

test('pinching, cancelling and a lifecycle reset all break an earlier tap sequence', () => {
  const gesture = new DoubleTapGesture();
  expect(tap(gesture, 0)).toBe(false);
  gesture.down(1, 100, 100, 120);
  gesture.down(2, 180, 100, 125);
  expect(gesture.up(1, 100, 100, 160)).toBe(false);
  expect(gesture.up(2, 180, 100, 170)).toBe(false);
  expect(tap(gesture, 200)).toBe(false);
  gesture.cancel();
  expect(tap(gesture, 300)).toBe(false);
  gesture.down(1, 100, 100, 400);
  gesture.cancel();
  expect(gesture.up(1, 100, 100, 420)).toBe(false);
  expect(tap(gesture, 500)).toBe(false);
});

test('the spatial and timing tolerance includes its stated boundary', () => {
  const gesture = new DoubleTapGesture();
  expect(tap(gesture, 0)).toBe(false);
  expect(tap(gesture, 200, 124, 100, 160)).toBe(true);
});

test('viewer navigation cannot leave its bundled local document', () => {
  expect(isShowcaseNavigation('about:blank')).toBe(true);
  for (const variant of ['', '#reduce-motion', '#inline', '#inline-reduce-motion']) {
    expect(isShowcaseNavigation(SHOWCASE_ASSET_URL + variant)).toBe(true);
  }
  for (const url of ['https://example.com/', 'file:///sdcard/test', 'intent://settings', 'https://lighttime.invalid.evil/',
    'https://lighttime.invalid/?load=remote', SHOWCASE_ASSET_URL + '#inline-evil', SHOWCASE_ASSET_URL + '?inline',
    SHOWCASE_ASSET_URL + '#inline#reduce-motion', 'file:///android_asset/other.html#inline']) {
    expect(isShowcaseNavigation(url)).toBe(false);
  }
});

test('document variants are fixed, and every variant is an allowed navigation', () => {
  expect(showcaseUri({})).toBe(SHOWCASE_ASSET_URL);
  expect(showcaseUri({ reducedMotion: true })).toBe(SHOWCASE_ASSET_URL + '#reduce-motion');
  expect(showcaseUri({ inline: true })).toBe(SHOWCASE_ASSET_URL + '#inline');
  expect(showcaseUri({ inline: true, reducedMotion: true })).toBe(SHOWCASE_ASSET_URL + '#inline-reduce-motion');
  for (const inline of [false, true]) for (const reducedMotion of [false, true]) {
    expect(isShowcaseNavigation(showcaseUri({ inline, reducedMotion }))).toBe(true);
  }
});

test('only the viewer command bridge executes preset controls', () => {
  const received: string[] = [];
  new Function('window', showcaseCommandScript('back'))({ G60Showcase: { command: (action: string) => { received.push(action); } } });
  expect(received).toEqual(['back']);
  expect(() => new Function('window', showcaseCommandScript('dispose'))({})).not.toThrow();
});

test('the parent scroll stays locked until every finger on the model lifts', () => {
  const changes: boolean[] = [];
  const lock = new TouchLock(locked => changes.push(locked));
  lock.start([{ identifier: 1 }], 1);
  lock.start([{ identifier: 2 }], 2);
  lock.end([{ identifier: 1 }], 1);
  expect(lock.active).toBe(true);
  lock.end([{ identifier: 2 }], 0);
  expect(lock.active).toBe(false);
  expect(changes).toEqual([true, false]);
});

test('a reported end that still lists the lifted finger, a cancel or a missed end cannot hold the page', () => {
  const changes: boolean[] = [];
  const lock = new TouchLock(locked => changes.push(locked));
  lock.start([{ identifier: 0 }], 1);
  lock.end([{ identifier: 0 }], 1);
  expect(lock.active).toBe(false);

  lock.start([{ identifier: 3 }], 1);
  lock.start([{ identifier: 4 }], 2);
  lock.release();
  expect(lock.active).toBe(false);

  // An end event was lost: a fresh single touch discards the stale finger.
  lock.start([{ identifier: 5 }], 1);
  lock.start([{ identifier: 6 }], 1);
  lock.end([{ identifier: 6 }], 0);
  expect(lock.active).toBe(false);
  lock.release();
  expect(changes).toEqual([true, false, true, false, true, false]);
});

test('only finite numeric lamp settings can enter the offline viewer', async () => {
  const { lampPreviewScript } = await import('./bridge');
  expect(lampPreviewScript({ brightness: 0, cct: 2700 })).toBe('window.G60Showcase?.light(0,2700);true;');
  expect(lampPreviewScript({ brightness: 30, cct: NaN })).toBeNull();
  expect(lampPreviewScript({ brightness: Infinity, cct: 5000 })).toBeNull();
  expect(lampPreviewScript({ brightness: '5);connect(' as unknown as number, cct: 5000 })).toBeNull();
  expect(parseShowcaseEvent('{"type":"light","brightness":20,"cct":4000}')).toBeNull();
});
