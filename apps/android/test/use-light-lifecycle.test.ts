import { expect, test } from 'bun:test';
import { BleProtocolTransport, DirectEffectRunner, LightController } from '../../../packages/sdk/src';
import { FakeAdapter } from '../../../packages/sdk/test/fixtures';
import { EffectOwnership, EffectRetirement } from '../src/EffectOwnership';
import { OperationGate } from '../src/OperationGate';
import type { PermissionResult } from '../src/ble/runtime';
import type { useLight } from '../src/useLight';
import { matchesSavedDevice, verifiedDevice } from '../src/rememberedDevice';
import type { SavedDevice } from '../src/rememberedDevice';

// Execute the actual hook body with local hook cells. This models state and
// AppState delivery without importing React Native or changing global modules.
const source = (await Bun.file(new URL('../src/useLight.ts', import.meta.url)).text())
  .replace(/^import .*;\n/gm, '');
const js = new Bun.Transpiler({ loader: 'ts' }).transformSync(source)
  .replace('export function useLight', 'function useLight');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(accept => { resolve = accept; });
  return { promise, resolve };
}

function fixture(options: {
  permission?: () => Promise<PermissionResult>;
  radioState?: () => Promise<string>;
  appState?: string | null;
  commandTimeoutMs?: number;
  remembered?: SavedDevice | null;
  storageLoad?: () => Promise<SavedDevice | null>;
  checkPermission?: () => Promise<boolean>;
  storageSave?: (record: SavedDevice) => Promise<boolean>;
  storageRemove?: () => Promise<boolean>;
  runtimeIssue?: string;
  nativeConnect?: () => Promise<void>;
} = {}) {
  const cells: any[] = [];
  let cursor = 0;
  const effects: (() => (() => void))[] = [];
  let background: (value: string) => void = () => {};
  let mounted = true;
  const calls = { permissions: 0, permissionChecks: 0, managers: 0, radioReads: 0, scans: 0, scanStops: 0, connections: 0, updatesAfterUnmount: 0,
    loads: 0, saves: 0, removes: 0 };
  const connectionIds: string[] = [];
  const savedRecords: SavedDevice[] = [];
  const scanModes: number[] = [];
  const permissionRequested = deferred<void>();
  const radioRequested = deferred<void>();
  let now = 0, timerId = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const appState = {
    currentState: options.appState === undefined ? 'active' : options.appState,
    addEventListener: (_event: string, callback: (value: string) => void) => {
      background = callback; return { remove() { background = () => {}; } };
    },
  };
  const changeAppState = (value: string) => { appState.currentState = value; background(value); };
  const useState = (initial: any) => {
    const index = cursor++;
    if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
    return [cells[index], (value: any) => {
      if (!mounted) ++calls.updatesAfterUnmount;
      cells[index] = typeof value === 'function' ? value(cells[index]) : value;
    }];
  };
  const useRef = (initial: any) => cells[cursor++] ??= { current: initial };
  const useEffect = (callback: () => (() => void)) => {
    const index = cursor++;
    if (!(index in cells)) { cells[index] = true; effects.push(callback); }
  };
  const native = {
    state: async () => {
      ++calls.radioReads; radioRequested.resolve();
      return options.radioState ? options.radioState() : 'PoweredOn';
    },
    onStateChange: () => ({ remove() {} }),
    startDeviceScan: async (_services: unknown, options: { scanMode?: number }) => {
      ++calls.scans;
      scanModes.push(options.scanMode ?? 0);
    },
    stopDeviceScan: async () => { ++calls.scanStops; },
    destroy: async () => {},
  };
  const adapter = new FakeAdapter();
  adapter.connect = async () => { ++calls.connections; await options.nativeConnect?.(); };
  class NativeBleAdapter { constructor(_manager: unknown, address: string) { connectionIds.push(address); return adapter; } }
  class TestBleTransport extends BleProtocolTransport {
    constructor(adapter: FakeAdapter, settings: ConstructorParameters<typeof BleProtocolTransport>[1]) {
      super(adapter, { ...settings, timeoutMs: options.commandTimeoutMs ?? settings?.timeoutMs });
    }
  }
  const dependencies = {
    useState, useRef, useEffect,
    AppState: appState,
    Platform: { Version: 35 },
    BleProtocolTransport: TestBleTransport, LightController, DirectEffectRunner,
    EffectOwnership, EffectRetirement, OperationGate, NativeBleAdapter,
    advertisedLight: () => null,
    createBleManager: () => { ++calls.managers; return native; },
    requestBlePermissions: async () => {
      ++calls.permissions; permissionRequested.resolve();
      return options.permission ? options.permission() : 'granted';
    },
    checkBlePermissions: async () => {
      ++calls.permissionChecks;
      return options.checkPermission ? options.checkPermission() : true;
    },
    loadRememberedDevice: async () => {
      ++calls.loads;
      return options.storageLoad ? options.storageLoad() : options.remembered ?? null;
    },
    saveRememberedDevice: async (record: SavedDevice, allowed: () => boolean) => {
      if (!allowed()) return false;
      ++calls.saves; savedRecords.push(record);
      return options.storageSave ? options.storageSave(record) : true;
    },
    removeRememberedDevice: async (allowed: () => boolean) => {
      if (!allowed()) return false;
      ++calls.removes;
      return options.storageRemove ? options.storageRemove() : true;
    },
    matchesSavedDevice, verifiedDevice,
    runtimeIssue: () => options.runtimeIssue ?? null,
    // Local hook timers let foreground ordering and expiry run deterministically;
    // SDK native-I/O and drain timers retain their real implementations.
    setTimeout: (callback: () => void, delay: number) => {
      const id = ++timerId; timers.set(id, { at: now + delay, callback }); return id;
    },
    clearTimeout: (id: number) => { timers.delete(id); },
    Date: { now: () => now },
  };
  const hook = new Function(...Object.keys(dependencies), `${js}\nreturn useLight;`)
    (...Object.values(dependencies)) as typeof useLight;
  const render = () => { cursor = 0; return hook(); };
  const initial = render();
  const cleanups = effects.map(mount => mount());
  const holdNextWrite = () => {
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>(resolve => { enter = resolve; });
    const held = new Promise<void>(resolve => { release = resolve; });
    const write = adapter.write.bind(adapter);
    let hold = true;
    adapter.write = async bytes => {
      if (hold) { hold = false; enter(); await held; }
      await write(bytes);
    };
    return { entered, release: () => release() };
  };
  return { initial, render, holdNextWrite, calls, adapter, scanModes, connectionIds, savedRecords,
    permissionRequested: permissionRequested.promise, radioRequested: radioRequested.promise,
    background: () => changeAppState('background'), inactive: () => changeAppState('inactive'), foreground: () => changeAppState('active'),
    get pendingTimers() { return timers.size; },
    suspend: (ms: number) => { now += ms; },
    elapse: (ms: number) => {
      const target = now + ms;
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        now = next[1].at; timers.delete(next[0]); next[1].callback();
      }
      now = target;
    },
    unmount: () => { mounted = false; cleanups.forEach(cleanup => cleanup()); } };
}

test('initial query failures keep their cause through disconnect cleanup and allow retry', async () => {
  const app = fixture({ commandTimeoutMs: 20 });
  app.adapter.automatic = false;
  await app.initial.connect({ id: 'offline-light', name: 'PL103_test', rssi: -40 });
  const failed = app.render();
  expect(failed.error).toBe(true);
  expect(failed.message).toBe('Operation timed out');
  expect(failed.verified).toBe(false);
  expect(failed.working).toBe(false);
  expect(failed.state).toBeNull();
  expect(failed.phase).toBe('error');
  expect(failed.feedback).toEqual({ reconnect: null, issue: 'readback' });
  app.adapter.automatic = true;
  await failed.connect({ id: 'offline-light', name: 'PL103_test', rssi: -40 });
  expect(app.render().verified).toBe(true);
  expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
  await app.render().disconnect();
  app.unmount();
});

test('a drop after verified readback still invalidates the connected session', async () => {
  const app = fixture();
  await app.initial.connect({ id: 'offline-light', name: 'PL103_test', rssi: -40 });
  expect(app.render().verified).toBe(true);
  app.adapter.drop();
  await Bun.sleep(0);
  expect(app.render().verified).toBe(false);
  expect(app.render().state).toBeNull();
  expect(app.render().message).toBe('The light disconnected. Reconnect when it is nearby.');
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'connection' });
  await app.render().disconnect();
  app.unmount();
});

for (const action of ['start-background', 'stop-background', 'start-disconnect'] as const) {
  test(`actual hook releases its busy state after ${action} settles`, async () => {
    const app = fixture();
    await app.initial.connect({ id: 'offline-light', name: 'PL103_test', rssi: -40 });
    let light = app.render();
    expect(light.state?.connected).toBe(true);
    if (action === 'stop-background') {
      await light.startEffect({ pattern: 'blink', duration: null, minBrightness: 5, maxBrightness: 5, cct: 5000 });
      light = app.render();
      expect(light.effect.running).toBe(true);
    }
    const held = app.holdNextWrite();
    const operation = action === 'stop-background' ? light.stopEffect()
      : light.startEffect({ pattern: 'blink', duration: null, maxBrightness: 16 });
    await held.entered;
    expect(app.render().working).toBe(true);
    const closing = action === 'start-disconnect' ? light.disconnect() : undefined;
    if (action !== 'start-disconnect') app.background();
    held.release();
    await operation;
    await closing;
    await light.disconnect();
    const settled = app.render();
    expect(settled.working).toBe(false);
    expect(settled.state?.connected ?? false).toBe(false);
    expect(settled.effect.running).toBe(false);
    app.unmount();
  });
}

const nearbyLight = { id: 'offline-light', name: 'PL103_test', rssi: -40 };

for (const activeFirst of [true, false]) {
  test(`permission activity grant continues the same search (${activeFirst ? 'active' : 'result'} first)`, async () => {
    const permission = deferred<PermissionResult>();
    const app = fixture({ permission: () => permission.promise });
    const search = app.initial.scan();
    await app.permissionRequested;
    app.background();
    expect(app.render().working).toBe(true);
    expect(app.render().message).not.toContain('Connection closed');
    if (activeFirst) app.foreground();
    permission.resolve('granted');
    if (!activeFirst) {
      await Bun.sleep(0);
      expect(app.render().working).toBe(true);
      expect(app.calls.managers).toBe(0);
      expect(app.calls.scans).toBe(0);
      await app.initial.connect(nearbyLight);
      expect(app.calls.connections).toBe(0);
      app.foreground();
    }
    await search;
    expect(app.calls.permissions).toBe(1);
    expect(app.calls.scans).toBe(1);
    expect(app.scanModes).toEqual([2]); // Foreground low-latency discovery, after permission settles.
    expect(app.render().scanning).toBe(true);
    expect(app.render().hasScanned).toBe(true);
    expect(app.render().working).toBe(false);

    // The exception ends before real BLE work; a later background still closes it.
    app.background();
    await Bun.sleep(0);
    expect(app.calls.scanStops).toBe(1);
    expect(app.render().scanning).toBe(false);
    expect(app.render().message).toContain('Connection closed while the app was in the background');
    app.foreground();
    await Bun.sleep(0);
    expect(app.calls.scans).toBe(1);
    app.unmount();
  });
}

for (const result of ['denied', 'blocked'] as const) {
  for (const activeFirst of [true, false]) {
    test(`permission activity ${result} keeps its permission guidance (${activeFirst ? 'active' : 'result'} first)`, async () => {
      const permission = deferred<PermissionResult>();
      const app = fixture({ permission: () => permission.promise });
      const search = app.initial.scan();
      await app.permissionRequested;
      app.background();
      if (activeFirst) app.foreground();
      permission.resolve(result);
      await search;
      const message = app.render().message;
      if (!activeFirst) app.foreground();
      expect(app.render().message).toBe(message);
      expect(message).toBe(result === 'blocked'
        ? 'Allow Bluetooth access in app settings, then search again.'
        : 'Nearby devices permission is needed to search for and connect to the G60.');
      expect(app.render().permissionBlocked).toBe(result === 'blocked');
      expect(app.render().error).toBe(true);
      expect(app.render().working).toBe(false);
      expect(app.render().hasScanned).toBe(false);
      expect(app.calls.managers).toBe(0);
      expect(app.calls.scans).toBe(0);
      expect(app.calls.connections).toBe(0);
      app.unmount();
    });
  }
}

test('Home during a permission request keeps ownership until settlement, then expires automatic resume', async () => {
  const permission = deferred<PermissionResult>();
  const app = fixture({ permission: () => permission.promise });
  let settled = false;
  const search = app.initial.scan().then(() => { settled = true; });
  await app.permissionRequested;
  app.background();
  app.elapse(30_000);
  await Bun.sleep(0);
  expect(settled).toBe(false);
  expect(app.render().working).toBe(true);
  permission.resolve('granted');
  await Bun.sleep(0);
  expect(app.calls.managers).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.render().working).toBe(true);
  app.elapse(5_000);
  await search;
  expect(app.render().working).toBe(false);
  expect(app.render().message).toContain('Connection closed while the app was in the background');
  await app.initial.scan();
  await app.initial.connect(nearbyLight);
  expect(app.calls.permissions).toBe(1);
  expect(app.calls.managers).toBe(0);
  app.foreground();
  await Bun.sleep(0);
  expect(app.calls.scans).toBe(0);
  // Only a new user search can retry once the foreground grace period expired.
  await app.initial.scan();
  expect(app.calls.scans).toBe(1);
  app.unmount();
});

test('a late foreground event cannot beat a background-delayed grace timer', async () => {
  const permission = deferred<PermissionResult>();
  const app = fixture({ permission: () => permission.promise });
  const search = app.initial.scan();
  await app.permissionRequested;
  app.background();
  permission.resolve('granted');
  await Bun.sleep(0);
  app.suspend(30_000);
  // Android can deliver active before running JS timers suspended in background.
  app.foreground();
  await search;
  expect(app.render().working).toBe(false);
  expect(app.calls.managers).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.pendingTimers).toBe(0);
  expect(app.render().message).toContain('Connection closed while the app was in the background');
  app.unmount();
});

for (const action of ['stopScan', 'disconnect'] as const) {
  for (const result of ['granted', 'blocked'] as const) {
    test(`${action} invalidates a pending ${result} result without releasing native permission ownership`, async () => {
      const permission = deferred<PermissionResult>();
      let requests = 0;
      const app = fixture({ permission: () => ++requests === 1 ? permission.promise : Promise.resolve('granted') });
      let settled = false;
      const search = app.initial.scan().then(() => { settled = true; });
      await app.permissionRequested;
      app.background();
      await app.initial[action]();
      const cancelledMessage = app.render().message;
      app.foreground();
      await app.initial.scan();
      await app.initial.connect(nearbyLight);
      expect(settled).toBe(false);
      expect(app.render().working).toBe(true);
      expect(app.calls.permissions).toBe(1);
      expect(app.calls.managers).toBe(0);
      permission.resolve(result);
      await search;
      expect(app.render().message).toBe(cancelledMessage);
      expect(app.render().permissionBlocked).toBe(false);
      expect(app.render().working).toBe(false);
      expect(app.calls.scans).toBe(0);
      expect(app.calls.connections).toBe(0);
      await app.initial.scan();
      expect(app.calls.permissions).toBe(2);
      expect(app.calls.scans).toBe(1);
      app.unmount();
    });
  }
}

for (const result of ['granted', 'denied', 'blocked'] as const) {
  test(`unmount while the permission prompt is pending ignores a late ${result} result`, async () => {
    const permission = deferred<PermissionResult>();
    const app = fixture({ permission: () => permission.promise });
    let settled = false;
    const search = app.initial.scan().then(() => { settled = true; });
    await app.permissionRequested;
    app.background();
    app.unmount();
    app.foreground();
    await app.initial.scan();
    await app.initial.connect(nearbyLight);
    await Bun.sleep(0);
    expect(settled).toBe(false);
    expect(app.calls.permissions).toBe(1);
    permission.resolve(result);
    await search;
    expect(app.calls.managers).toBe(0);
    expect(app.calls.scans).toBe(0);
    expect(app.calls.connections).toBe(0);
    expect(app.calls.updatesAfterUnmount).toBe(0);
    expect(app.pendingTimers).toBe(0);
  });
}

for (const action of ['stopScan', 'disconnect', 'unmount'] as const) {
  test(`${action} cancels the bounded foreground wait without BLE work or a leaked timer`, async () => {
    const permission = deferred<PermissionResult>();
    const app = fixture({ permission: () => permission.promise });
    const search = app.initial.scan();
    await app.permissionRequested;
    app.background();
    permission.resolve('granted');
    await Bun.sleep(0);
    expect(app.render().working).toBe(true);
    expect(app.pendingTimers).toBe(1);
    if (action === 'unmount') app.unmount();
    else await app.initial[action]();
    await search;
    expect(app.pendingTimers).toBe(0);
    app.foreground();
    app.elapse(30_000);
    expect(app.calls.managers).toBe(0);
    expect(app.calls.scans).toBe(0);
    expect(app.calls.updatesAfterUnmount).toBe(0);
    if (action !== 'unmount') { expect(app.render().working).toBe(false); app.unmount(); }
  });
}

for (const action of ['scan', 'connect'] as const) {
  test(`real background during ${action} radio preparation blocks native I/O and stale status`, async () => {
    const status = deferred<string>();
    const app = fixture({ radioState: () => status.promise });
    const operation = action === 'scan' ? app.initial.scan() : app.initial.connect(nearbyLight);
    await app.radioRequested;
    app.background();
    const message = app.render().message;
    status.resolve('PoweredOff');
    await operation;
    expect(app.render().message).toBe(message);
    expect(app.render().working).toBe(false);
    expect(app.render().scanning).toBe(false);
    expect(app.calls.scans).toBe(0);
    expect(app.calls.connections).toBe(0);
    expect(app.adapter.writes).toBe(0);
    await app.initial.scan();
    await app.initial.connect(nearbyLight);
    expect(app.calls.radioReads).toBe(1);
    app.foreground();
    await Bun.sleep(0);
    expect(app.calls.scans).toBe(0);
    expect(app.calls.connections).toBe(0);
    app.unmount();
  });
}

for (const appState of ['background', 'inactive', null]) {
  test(`a hook mounted with ${appState ?? 'unknown'} AppState cannot initiate permissions or BLE`, async () => {
    const app = fixture({ appState });
    await app.initial.scan();
    await app.initial.connect(nearbyLight);
    expect(app.calls.permissions).toBe(0);
    expect(app.calls.managers).toBe(0);
    expect(app.calls.scans).toBe(0);
    expect(app.calls.connections).toBe(0);
    expect(app.render().working).toBe(false);
    app.unmount();
  });
}

const savedDevice: SavedDevice = { version: 1, id: 'trusted-native-id', name: 'PL103_saved',
  identity: { model: 'pl103', serial: '0000000000000001', id: 0 } };
const settle = () => Bun.sleep(0);

test('cold startup restores only the verified owner and queries fresh output without scanning or prompting', async () => {
  const app = fixture({ remembered: savedDevice });
  expect(app.initial.startupReady).toBe(false);
  await settle();
  const light = app.render();
  expect(light.startupReady).toBe(true);
  expect(light.remembered).toEqual(savedDevice);
  expect(light.connectionOrigin).toBe('automatic');
  expect(light.restoring).toBe(false);
  expect(light.verified).toBe(true);
  expect(light.state?.brightness).toBe(5);
  expect(light.state?.cct).toBe(5000);
  expect(app.connectionIds).toEqual(['trusted-native-id']);
  expect(app.calls.permissionChecks).toBe(1);
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.adapter.frames.every(frame => frame.payload[2] !== 1)).toBe(true);
  expect(light.effect.running).toBe(false);
  await light.disconnect(); app.unmount();
});

test('only a successful manual identity and output readback earns persistence', async () => {
  const app = fixture({ commandTimeoutMs: 20 });
  await settle();
  app.adapter.automatic = false;
  await app.render().connect(nearbyLight);
  expect(app.calls.saves).toBe(0);
  expect(app.render().remembered).toBeNull();
  app.adapter.automatic = true;
  await app.render().connect(nearbyLight);
  expect(app.calls.saves).toBe(1);
  expect(app.savedRecords[0]).toEqual({ ...savedDevice, id: nearbyLight.id, name: nearbyLight.name });
  expect(Object.keys(app.savedRecords[0]!).sort()).toEqual(['id', 'identity', 'name', 'version']);
  expect(app.render().connectionOrigin).toBe('manual');
  await app.render().disconnect(); app.unmount();
});

test('missing permission keeps the owner and offers recovery without showing a native prompt', async () => {
  const app = fixture({ remembered: savedDevice, checkPermission: async () => false });
  await settle();
  const light = app.render();
  expect(light.remembered).toEqual(savedDevice);
  expect(light.error).toBe(true);
  expect(light.message).toContain('Bluetooth access is needed');
  expect(light.feedback).toEqual({ reconnect: null, issue: 'permission' });
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.managers).toBe(0);
  app.foreground(); app.foreground(); await settle();
  expect(app.calls.permissionChecks).toBe(1);
  await light.reconnect();
  expect(app.calls.permissionChecks).toBe(2);
  expect(app.calls.permissions).toBe(0);
  app.unmount();
});

test('a saved owner does not restart an automatic batch around an explicit native permission activity', async () => {
  const permission = deferred<PermissionResult>();
  const app = fixture({ remembered: savedDevice, checkPermission: async () => false, permission: () => permission.promise });
  await settle();
  expect(app.calls.permissionChecks).toBe(1);
  const search = app.render().scan();
  await app.permissionRequested;
  app.background(); app.foreground();
  permission.resolve('granted');
  await search;
  expect(app.calls.permissionChecks).toBe(1);
  expect(app.calls.permissions).toBe(1);
  expect(app.calls.connections).toBe(0);
  expect(app.calls.scans).toBe(1);
  app.unmount();
});

test('a failed automatic batch stops after two attempts and a real foreground return earns a fresh batch', async () => {
  let available = false;
  const app = fixture({ remembered: savedDevice, nativeConnect: async () => {
    if (!available) throw new Error('The saved light is out of range');
  } });
  await settle();
  expect(app.render().error).toBe(true);
  expect(app.render().remembered).toEqual(savedDevice);
  expect(app.render().restoring).toBe(true);
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'automatic', attempt: 1, stage: 'waiting' }, issue: null });
  expect(app.calls.connections).toBe(1);
  await Promise.all([app.render().reconnect(), app.render().reconnect()]);
  expect(app.calls.connections).toBe(1);
  app.elapse(799); await settle();
  expect(app.calls.connections).toBe(1);
  app.elapse(1); await settle();
  expect(app.calls.connections).toBe(2);
  expect(app.render().restoring).toBe(false);
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'connection' });
  expect(app.pendingTimers).toBe(0);
  app.foreground(); app.inactive(); app.foreground(); await settle();
  app.elapse(30_000); await settle();
  expect(app.calls.connections).toBe(2);
  app.background(); app.foreground(); await settle();
  expect(app.calls.connections).toBe(3);
  expect(app.render().restoring).toBe(true);
  available = true;
  app.elapse(800); await settle();
  expect(app.calls.connections).toBe(4);
  expect(app.render().verified).toBe(true);
  expect(app.render().restoring).toBe(false);
  expect(app.connectionIds).toEqual(Array(4).fill(savedDevice.id));
  expect(app.calls.permissionChecks).toBe(4);
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.calls.removes).toBe(0);
  expect(app.adapter.frames.every(frame => frame.payload[2] !== 1)).toBe(true);
  expect(app.render().state?.brightness).toBe(5);
  expect(app.render().state?.cct).toBe(5000);
  await app.render().disconnect(); app.unmount();
});

test('a transient readback timeout is retried once after native cleanup, without replaying output', async () => {
  const app = fixture({ remembered: savedDevice, commandTimeoutMs: 20 });
  app.adapter.automatic = false;
  await Bun.sleep(35);
  expect(app.calls.connections).toBe(1);
  expect(app.adapter.disconnects).toBeGreaterThan(0);
  expect(app.render().restoring).toBe(true);
  expect(app.render().verified).toBe(false);
  app.adapter.automatic = true;
  app.elapse(800); await settle();
  expect(app.calls.connections).toBe(2);
  expect(app.render().verified).toBe(true);
  expect(app.render().restoring).toBe(false);
  expect(app.connectionIds).toEqual([savedDevice.id, savedDevice.id]);
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.adapter.frames.every(frame => frame.payload[2] !== 1)).toBe(true);
  await app.render().disconnect(); app.unmount();
});

for (const action of ['disconnect', 'forget', 'scan', 'connect', 'background', 'unmount'] as const) {
  test(`${action} cancels the reconnect delay immediately and leaves no stale retry`, async () => {
    let attempts = 0;
    const app = fixture({ remembered: savedDevice, nativeConnect: async () => {
      if (++attempts === 1) throw new Error('The saved light is out of range');
    } });
    await settle();
    expect(app.calls.connections).toBe(1);
    expect(app.render().restoring).toBe(true);
    expect(app.pendingTimers).toBe(1);
    if (action === 'unmount') app.unmount();
    else if (action === 'background') app.background();
    else if (action === 'forget') await app.render().forgetDevice();
    else if (action === 'connect') await app.render().connect(nearbyLight);
    else await app.render()[action]();
    await settle();
    if (action !== 'unmount') {
      expect(app.render().restoring).toBe(false);
      expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
    }
    expect(app.pendingTimers).toBe(action === 'scan' ? 1 : 0);
    app.elapse(30_000); await settle();
    expect(app.calls.connections).toBe(action === 'connect' ? 2 : 1);
    expect(app.calls.updatesAfterUnmount).toBe(0);
    if (action === 'background') {
      app.foreground(); await settle();
      expect(app.calls.connections).toBe(2);
      expect(app.render().verified).toBe(true);
    }
    if (action === 'forget') {
      expect(app.render().remembered).toBeNull();
      app.background(); app.foreground(); await settle();
      expect(app.calls.connections).toBe(1);
    }
    if (action === 'connect') expect(app.connectionIds).toEqual([savedDevice.id, nearbyLight.id]);
    if (action !== 'unmount') { await app.render().disconnect(); app.unmount(); }
  });
}

test('a failed cleanup keeps replacement connections blocked until a later explicit retry drains it', async () => {
  let attempts = 0;
  let cleanupFails = true;
  const app = fixture({ remembered: savedDevice, nativeConnect: async () => {
    if (++attempts === 1) throw new Error('The saved light is out of range');
  } });
  const disconnect = app.adapter.disconnect.bind(app.adapter);
  app.adapter.disconnect = async () => {
    if (cleanupFails) throw new Error('Native cleanup is still pending');
    await disconnect();
  };
  await settle();
  expect(app.calls.connections).toBe(1);
  expect(app.render().restoring).toBe(false);
  expect(app.render().verified).toBe(false);
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'cleanup' });
  expect(app.pendingTimers).toBe(0);
  app.background(); app.foreground(); await settle();
  app.elapse(30_000); await settle();
  expect(app.calls.connections).toBe(1);
  expect(app.render().restoring).toBe(false);
  cleanupFails = false;
  await app.render().reconnect();
  expect(app.calls.connections).toBe(2);
  expect(app.render().verified).toBe(true);
  await app.render().disconnect(); app.unmount();
});

test('a changed stable identity at the exact saved native address is rejected without overwriting trust', async () => {
  const remembered = { ...savedDevice, identity: { ...savedDevice.identity, serial: 'different-serial' } };
  const app = fixture({ remembered });
  await settle();
  expect(app.connectionIds).toEqual([remembered.id]);
  expect(app.render().verified).toBe(false);
  expect(app.render().state).toBeNull();
  expect(app.render().message).toContain('does not match your saved G60');
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'identity' });
  expect(app.render().remembered).toEqual(remembered);
  expect(app.calls.saves).toBe(0);
  expect(app.adapter.disconnects).toBeGreaterThan(0);
  expect(app.render().restoring).toBe(false);
  expect(app.pendingTimers).toBe(0);
  app.elapse(30_000); await settle();
  expect(app.calls.connections).toBe(1);
  app.unmount();
});

test('startup storage completing in the background defers all permission and BLE work until active', async () => {
  const stored = deferred<SavedDevice | null>();
  const app = fixture({ storageLoad: () => stored.promise });
  app.background();
  stored.resolve(savedDevice); await settle();
  expect(app.render().remembered).toEqual(savedDevice);
  expect(app.render().startupReady).toBe(true);
  expect(app.calls.permissionChecks).toBe(0);
  expect(app.calls.connections).toBe(0);
  app.foreground(); await settle();
  expect(app.render().verified).toBe(true);
  expect(app.calls.connections).toBe(1);
  await app.render().disconnect(); app.unmount();
});

test('a background mount does not even load storage until foreground', async () => {
  const app = fixture({ remembered: savedDevice, appState: 'background' });
  await settle();
  expect(app.calls.loads).toBe(0);
  expect(app.calls.permissionChecks).toBe(0);
  app.foreground(); await settle();
  expect(app.calls.loads).toBe(1);
  expect(app.render().verified).toBe(true);
  await app.render().disconnect(); app.unmount();
});

test('a pending automatic permission check cannot queue Bluetooth work after Home', async () => {
  const checked = deferred<boolean>();
  const app = fixture({ remembered: savedDevice, checkPermission: () => checked.promise });
  await settle();
  expect(app.render().restoring).toBe(true);
  app.background(); checked.resolve(true); await settle();
  expect(app.calls.connections).toBe(0);
  expect(app.calls.managers).toBe(0);
  expect(app.render().restoring).toBe(false);
  app.foreground(); await settle();
  expect(app.calls.connections).toBe(1);
  await app.render().disconnect(); app.unmount();
});

test('foreground resume reconnects a cleaned-up live owner once, without restarting a scene', async () => {
  const app = fixture({ remembered: savedDevice });
  await settle();
  await app.render().startEffect({ pattern: 'blink', duration: null, minBrightness: 5, maxBrightness: 5, cct: 5000 });
  expect(app.render().effect.running).toBe(true);
  app.background(); await settle();
  expect(app.render().state).toBeNull();
  const writes = app.adapter.frames.length;
  app.foreground(); await settle();
  expect(app.calls.connections).toBe(2);
  expect(app.render().verified).toBe(true);
  expect(app.render().effect.running).toBe(false);
  expect(app.adapter.frames.slice(writes).every(frame => frame.payload[2] !== 1)).toBe(true);
  app.foreground(); await settle();
  expect(app.calls.connections).toBe(2);
  await app.render().disconnect(); app.unmount();
});

test('Home during automatic native connection cancels that owner before resume can replace it', async () => {
  const started = deferred<void>();
  const connected = deferred<void>();
  let first = true;
  const app = fixture({ remembered: savedDevice, nativeConnect: async () => {
    if (!first) return;
    first = false; started.resolve(); await connected.promise;
  } });
  await started.promise;
  expect(app.calls.connections).toBe(1);
  app.background(); app.foreground();
  await settle();
  expect(app.calls.connections).toBe(1); // The unfinished native promise still owns cleanup.
  connected.resolve(); await settle();
  expect(app.calls.connections).toBe(2);
  expect(app.render().verified).toBe(true);
  expect(app.render().restoring).toBe(false);
  expect(app.calls.permissions).toBe(0);
  expect(app.adapter.disconnects).toBeGreaterThan(0);
  await app.render().disconnect(); app.unmount();
});

test('manual disconnect suppresses the current foreground visit, while returning later reconnects', async () => {
  const app = fixture({ remembered: savedDevice });
  await settle();
  await app.render().disconnect();
  app.foreground(); app.inactive(); app.foreground(); await settle();
  expect(app.calls.connections).toBe(1);
  expect(app.render().remembered).toEqual(savedDevice);
  app.background(); app.foreground(); await settle();
  expect(app.calls.connections).toBe(2);
  expect(app.render().verified).toBe(true);
  await app.render().disconnect();
  await app.render().reconnect();
  expect(app.calls.connections).toBe(3);
  await app.render().disconnect(); app.unmount();
});

test('forget invalidates a pending automatic restore and removes only the saved identity', async () => {
  const checked = deferred<boolean>();
  const app = fixture({ remembered: savedDevice, checkPermission: () => checked.promise });
  await settle();
  const forgotten = app.render().forgetDevice();
  checked.resolve(true); expect(await forgotten).toBe(true);
  expect(app.calls.connections).toBe(0);
  expect(app.calls.removes).toBe(1);
  expect(app.render().remembered).toBeNull();
  app.background(); app.foreground(); await settle();
  expect(app.calls.permissionChecks).toBe(1);
  app.unmount();
});

test('an explicit scan replaces pending automatic work without selecting another device', async () => {
  const checked = deferred<boolean>();
  const app = fixture({ remembered: savedDevice, checkPermission: () => checked.promise });
  await settle();
  const search = app.render().scan();
  checked.resolve(true); await search;
  expect(app.calls.connections).toBe(0);
  expect(app.calls.scans).toBe(1);
  expect(app.calls.permissions).toBe(1);
  expect(app.render().remembered).toEqual(savedDevice);
  app.unmount();
});

test('an explicit selection replaces a pending automatic check and becomes the remembered owner', async () => {
  const checked = deferred<boolean>();
  const app = fixture({ remembered: savedDevice, checkPermission: () => checked.promise });
  await settle();
  const connect = app.render().connect(nearbyLight);
  checked.resolve(true); await connect;
  expect(app.connectionIds).toEqual([nearbyLight.id]);
  expect(app.render().remembered?.id).toBe(nearbyLight.id);
  expect(app.render().connectionOrigin).toBe('manual');
  await app.render().disconnect(); app.unmount();
});

test('unmount during trusted startup ignores both late storage and permission results', async () => {
  for (const phase of ['storage', 'permission'] as const) {
    const stored = deferred<SavedDevice | null>();
    const checked = deferred<boolean>();
    const app = fixture({ storageLoad: () => stored.promise, checkPermission: () => checked.promise });
    if (phase === 'permission') { stored.resolve(savedDevice); await settle(); }
    app.unmount();
    stored.resolve(savedDevice); checked.resolve(true); await settle();
    expect(app.calls.connections).toBe(0);
    expect(app.calls.managers).toBe(0);
    expect(app.calls.updatesAfterUnmount).toBe(0);
  }
});

test('late storage cannot resurrect a forgotten owner or replace an explicitly connected light', async () => {
  for (const action of ['forget', 'connect'] as const) {
    const stored = deferred<SavedDevice | null>();
    const app = fixture({ storageLoad: () => stored.promise });
    if (action === 'forget') await app.render().forgetDevice();
    else await app.render().connect(nearbyLight);
    stored.resolve(savedDevice); await settle();
    expect(app.render().remembered?.id ?? null).toBe(action === 'forget' ? null : nearbyLight.id);
    expect(app.connectionIds).toEqual(action === 'forget' ? [] : [nearbyLight.id]);
    await app.render().disconnect(); app.unmount();
  }
});

test('failed Forget retains the visible owner for retry while keeping automatic reconnect suppressed', async () => {
  const app = fixture({ remembered: savedDevice, storageRemove: async () => false });
  await settle();
  expect(await app.render().forgetDevice()).toBe(false);
  expect(app.render().remembered).toEqual(savedDevice);
  expect(app.render().message).toContain('could not be forgotten');
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'forget' });
  app.background(); app.foreground(); await settle();
  expect(app.calls.connections).toBe(1);
  app.unmount();
});

test('Forget reports no completion when backgrounded or when native cleanup remains retained', async () => {
  const background = fixture({ remembered: savedDevice, appState: 'background' });
  expect(await background.render().forgetDevice()).toBe(false);
  expect(background.calls.removes).toBe(0);
  background.unmount();

  const app = fixture({ remembered: savedDevice });
  await settle();
  const disconnect = app.adapter.disconnect.bind(app.adapter);
  app.adapter.disconnect = async () => { throw new Error('Native cleanup remains pending'); };
  expect(await app.render().forgetDevice()).toBe(false);
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'cleanup' });
  expect(app.render().verified).toBe(false);
  expect(app.render().remembered).toBeNull();
  expect(app.calls.removes).toBe(1);
  app.adapter.disconnect = disconnect;
  await app.render().disconnect(); app.unmount();
});

test('unsupported runtime does not load trust or touch native Bluetooth', async () => {
  const app = fixture({ remembered: savedDevice, runtimeIssue: 'Native Bluetooth unavailable' });
  await settle();
  expect(app.render().startupReady).toBe(true);
  expect(app.render().unsupported).toBe(true);
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'unsupported' });
  expect(app.calls.loads).toBe(0);
  expect(app.calls.permissionChecks).toBe(0);
  expect(app.calls.managers).toBe(0);
  app.unmount();
});

test('reconnect metadata distinguishes explicit intent and both attempts without changing saved-owner routing', async () => {
  let permission = false;
  const second = deferred<void>();
  let attempts = 0;
  const app = fixture({ remembered: savedDevice, checkPermission: async () => permission, nativeConnect: async () => {
    if (++attempts === 1) throw new Error('Out of range');
    await second.promise;
  } });
  await settle();
  expect(app.render().feedback.issue).toBe('permission');
  permission = true;
  const reconnect = app.render().reconnect();
  // A tap is acknowledged before even the permission-check promise settles.
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'manual', attempt: 1, stage: 'connecting' }, issue: null });
  await settle();
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'manual', attempt: 1, stage: 'waiting' }, issue: null });
  expect(app.render().connectionOrigin).toBe('automatic');
  app.elapse(799); await settle();
  expect(app.render().feedback.reconnect?.stage).toBe('waiting');
  expect(app.calls.connections).toBe(1);
  app.elapse(1); await settle();
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'manual', attempt: 2, stage: 'connecting' }, issue: null });
  expect(app.calls.connections).toBe(2);
  second.resolve(); await reconnect;
  expect(app.render().phase).toBe('connected');
  expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
  expect(app.render().verified).toBe(true);
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.adapter.frames.every(frame => frame.payload[2] !== 1)).toBe(true);
  await app.render().disconnect(); app.unmount();
});

test('automatic retry metadata never presents a transient failure as a completed issue', async () => {
  const connected = deferred<void>();
  let attempts = 0;
  const app = fixture({ remembered: savedDevice, nativeConnect: async () => {
    if (++attempts === 1) throw new Error('Out of range');
    await connected.promise;
  } });
  await settle();
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'automatic', attempt: 1, stage: 'waiting' }, issue: null });
  app.elapse(800); await settle();
  expect(app.render().feedback).toEqual({ reconnect: { intent: 'automatic', attempt: 2, stage: 'connecting' }, issue: null });
  app.background();
  expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
  connected.resolve(); await settle();
  expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
  expect(app.render().verified).toBe(false);
  expect(app.render().state).toBeNull();
  expect(app.calls.updatesAfterUnmount).toBe(0);
  app.unmount();
});

for (const [radio, issue, phase] of [
  ['PoweredOff', 'bluetooth-off', 'offline'],
  ['Unauthorized', 'permission', 'permission'],
  ['Unsupported', 'unsupported', 'unsupported'],
] as const) {
  test(`${radio} produces a typed final cause without entering an automatic retry loop`, async () => {
    const app = fixture({ remembered: savedDevice, radioState: async () => radio });
    await settle();
    expect(app.render().phase).toBe(phase);
    expect(app.render().feedback).toEqual({ reconnect: null, issue });
    expect(app.render().restoring).toBe(false);
    expect(app.calls.connections).toBe(0);
    expect(app.pendingTimers).toBe(0);
    app.elapse(30_000); await settle();
    expect(app.calls.radioReads).toBe(1);
    app.unmount();
  });
}

test('returning after enabling Bluetooth reconnects the saved light with fresh readback and no output replay', async () => {
  let radio = 'PoweredOff';
  const app = fixture({ remembered: savedDevice, radioState: async () => radio });
  await settle();
  expect(app.render().feedback.issue).toBe('bluetooth-off');
  expect(app.calls.connections).toBe(0);
  app.background(); await settle();
  radio = 'PoweredOn';
  app.foreground(); await settle();
  expect(app.render().feedback.issue).toBeNull();
  expect(app.render().state?.connected).toBe(true);
  expect(app.render().verified).toBe(true);
  expect(app.connectionIds).toEqual([savedDevice.id]);
  expect(app.calls.permissions).toBe(0);
  expect(app.calls.scans).toBe(0);
  expect(app.adapter.frames.every(frame => frame.payload[2] !== 1)).toBe(true);
  app.unmount();
});

test('failed readback keeps the last actual values unverified until a successful explicit refresh', async () => {
  const app = fixture({ remembered: savedDevice, commandTimeoutMs: 20 });
  await settle();
  const original = app.render().state;
  app.adapter.automatic = false;
  const failed = app.render().refresh();
  expect(app.render().phase).toBe('busy');
  expect(app.render().feedback.issue).toBeNull();
  await failed;
  expect(app.render().feedback).toEqual({ reconnect: null, issue: 'readback' });
  expect(app.render().verified).toBe(false);
  expect(app.render().state?.brightness).toBe(original?.brightness);
  expect(app.render().state?.cct).toBe(original?.cct);
  app.adapter.automatic = true;
  const held = app.holdNextWrite();
  const refresh = app.render().refresh();
  await held.entered;
  expect(app.render().feedback.issue).toBeNull();
  expect(app.render().verified).toBe(false);
  held.release(); await refresh;
  expect(app.render().feedback).toEqual({ reconnect: null, issue: null });
  expect(app.render().verified).toBe(true);
  await app.render().disconnect(); app.unmount();
});
