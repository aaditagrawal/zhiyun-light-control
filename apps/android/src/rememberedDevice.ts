import type { State } from '@lighttime/sdk';
import type { DiscoveredLight } from './ble/constants';

export interface SavedDevice {
  version: 1;
  id: string;
  name: string;
  identity: { model: string; serial: string; id: number };
}

export const REMEMBERED_DEVICE_KEY = 'lighttime.trusted-device.v1';
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};
const text = (value: unknown, limit: number): value is string => typeof value === 'string' &&
  value.length > 0 && value.length <= limit && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

/** A saved record is identity only. Output is always queried from the light. */
export function parseSavedDevice(value: string | null): SavedDevice | null {
  if (!value || value.length > 2048) return null;
  try {
    const record = JSON.parse(value);
    const identity = record?.identity;
    if (record?.version !== 1 || !text(record.id, 256) || !text(record.name, 128) ||
      !record.name.toUpperCase().startsWith('PL103') || !identity ||
      !text(identity.model, 64) || identity.model.toLowerCase() !== 'pl103' || !text(identity.serial, 128) ||
      !Number.isInteger(identity.id) || identity.id < 0 || identity.id > 65535) return null;
    return { version: 1, id: record.id, name: record.name,
      identity: { model: identity.model, serial: identity.serial, id: identity.id } };
  } catch { return null; }
}

export function verifiedDevice(device: DiscoveredLight, state: State): SavedDevice | null {
  if (!state.connected || !state.device || !state.updatedAt || !Number.isFinite(Date.parse(state.updatedAt)) ||
    typeof state.brightness !== 'number' || !Number.isFinite(state.brightness) || state.brightness < 0 || state.brightness > 100 ||
    typeof state.cct !== 'number' || !Number.isFinite(state.cct) || state.cct < 2700 || state.cct > 6500) return null;
  return parseSavedDevice(JSON.stringify({ version: 1, id: device.id, name: device.name, identity: state.device }));
}

export function matchesSavedDevice(saved: SavedDevice, actual: State): boolean {
  return actual.connected && actual.device?.model.toLowerCase() === saved.identity.model.toLowerCase() &&
    actual.device.serial === saved.identity.serial && actual.device.id === saved.identity.id;
}

/** Serialize writes so Forget cannot be overtaken by an older pending save. */
export function createRememberedDeviceStore(getStorage: () => Storage) {
  let pending: Promise<unknown> = Promise.resolve();
  const run = <T>(operation: (storage: Storage) => Promise<T>, fallback: T): Promise<T> => {
    const next = pending.then(() => operation(getStorage())).catch(() => fallback);
    pending = next;
    return next;
  };
  return {
    load: () => run(async storage => parseSavedDevice(await storage.getItem(REMEMBERED_DEVICE_KEY)), null),
    save: (record: SavedDevice, allowed = () => true) => run(async storage => {
      if (!allowed()) return false;
      const valid = parseSavedDevice(JSON.stringify(record));
      if (!valid) return false;
      await storage.setItem(REMEMBERED_DEVICE_KEY, JSON.stringify(valid));
      return true;
    }, false),
    remove: (allowed = () => true) => run(async storage => {
      if (!allowed()) return false;
      await storage.removeItem(REMEMBERED_DEVICE_KEY); return true;
    }, false),
  };
}

const store = createRememberedDeviceStore(() => {
  // A missing native storage module must leave Bluetooth usable, including on
  // older development builds and unsupported runtimes.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@react-native-async-storage/async-storage').default as Storage;
});
export const loadRememberedDevice = store.load;
export const saveRememberedDevice = store.save;
export const removeRememberedDevice = store.remove;
