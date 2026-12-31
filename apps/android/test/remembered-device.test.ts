import { expect, test } from 'bun:test';
import { state } from '../../../packages/sdk/test/fixtures';
import { createRememberedDeviceStore, matchesSavedDevice, parseSavedDevice, REMEMBERED_DEVICE_KEY, verifiedDevice } from '../src/rememberedDevice';

const discovered = { id: 'native-g60-id', name: 'PL103_1234', rssi: -40 };
const record = { version: 1 as const, id: discovered.id, name: discovered.name, identity: state.device! };

test('a verified owner record contains identity only and strips cached output', () => {
  expect(verifiedDevice(discovered, state)).toEqual(record);
  expect(parseSavedDevice(JSON.stringify({ ...record, brightness: 99, cct: 6500, running: true }))).toEqual(record);
  expect(Object.keys(verifiedDevice(discovered, state)!)).toEqual(['version', 'id', 'name', 'identity']);
  for (const patch of [{ connected: false }, { updatedAt: null }, { updatedAt: 'invalid' }, { device: null },
    { brightness: null }, { brightness: Number.NaN }, { brightness: -1 }, { cct: 6600 }]) {
    expect(verifiedDevice(discovered, { ...state, ...patch })).toBeNull();
  }
});

test('invalid, oversized and non-G60 saved identities are ignored', () => {
  for (const value of [null, '', '{', 'null', '[]', 'x'.repeat(2049),
    ...[{ version: 2 }, { id: '' }, { id: 'x\n' }, { name: 'some other light' }, { name: ' PL103 ' },
      { identity: null }, { identity: { ...record.identity, model: 'other' } },
      { identity: { ...record.identity, serial: '' } }, { identity: { ...record.identity, id: -1 } },
      { identity: { ...record.identity, id: 65536 } }, { identity: { ...record.identity, id: 1.1 } }]
      .map(patch => JSON.stringify({ ...record, ...patch }))]) expect(parseSavedDevice(value)).toBeNull();
});

test('all stable identity fields must match before a remembered connection becomes trusted', () => {
  expect(matchesSavedDevice(record, state)).toBe(true);
  expect(matchesSavedDevice(record, { ...state, connected: false })).toBe(false);
  for (const patch of [{ serial: 'other' }, { id: 1 }, { model: 'other' }]) {
    expect(matchesSavedDevice(record, { ...state, device: { ...state.device!, ...patch } })).toBe(false);
  }
});

test('missing native storage and read/write failures fail quietly without claiming persistence', async () => {
  const absent = createRememberedDeviceStore(() => { throw new Error('native module missing'); });
  expect(await absent.load()).toBeNull();
  expect(await absent.save(record)).toBe(false);
  expect(await absent.remove()).toBe(false);
  const broken = createRememberedDeviceStore(() => ({
    getItem: async () => { throw new Error('read failed'); },
    setItem: async () => { throw new Error('write failed'); },
    removeItem: async () => { throw new Error('remove failed'); },
  }));
  expect(await broken.load()).toBeNull();
  expect(await broken.save(record)).toBe(false);
  expect(await broken.remove()).toBe(false);
});

test('Forget waits behind submitted saves so an older write cannot resurrect the owner', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let value: string | null = null;
  const keys: string[] = [];
  const store = createRememberedDeviceStore(() => ({
    getItem: async key => { keys.push(key); return value; },
    setItem: async (key, text) => { keys.push(key); await held; value = text; },
    removeItem: async key => { keys.push(key); value = null; },
  }));
  const save = store.save(record);
  const remove = store.remove();
  release();
  expect(await save).toBe(true);
  expect(await remove).toBe(true);
  expect(await store.load()).toBeNull();
  expect(keys).toEqual([REMEMBERED_DEVICE_KEY, REMEMBERED_DEVICE_KEY, REMEMBERED_DEVICE_KEY]);
});

test('a foreground guard blocks queued storage writes after backgrounding', async () => {
  let writes = 0;
  const store = createRememberedDeviceStore(() => ({
    getItem: async () => null,
    setItem: async () => { ++writes; },
    removeItem: async () => { ++writes; },
  }));
  let foreground = true;
  const save = store.save(record, () => foreground);
  const remove = store.remove(() => foreground);
  foreground = false;
  expect(await save).toBe(false);
  expect(await remove).toBe(false);
  expect(writes).toBe(0);
});

test('read-only permission checks cover each Android permission without opening a prompt', async () => {
  const source = (await Bun.file(new URL('../src/ble/runtime.ts', import.meta.url)).text())
    .replace(/^import .*;\n/gm, '');
  const js = new Bun.Transpiler({ loader: 'ts' }).transformSync(source).replaceAll('export ', '');
  for (const api of [22, 30, 37]) {
    const checked: string[] = [];
    const required = api >= 31 ? ['scan', 'connect'] : api >= 23 ? ['location'] : [];
    const dependencies = { Platform: { Version: api }, PermissionsAndroid: {
      check: async (value: string) => { checked.push(value); return value !== 'connect'; },
      requestMultiple: () => { throw new Error('Must not request'); },
    }, requiredPermissions: () => required };
    const check = new Function(...Object.keys(dependencies), `${js}; return checkBlePermissions;`)(...Object.values(dependencies));
    expect(await check()).toBe(api < 31);
    expect(checked).toEqual(required);
  }
});
