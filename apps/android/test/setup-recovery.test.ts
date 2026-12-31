import { expect, test } from 'bun:test';
import { color, font } from '../src/ui/theme';

type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
function element(type: string, props: Record<string, any> | null, ...children: any[]): Node {
  return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child != null && child !== false) };
}
function nodes(node: Node): Node[] { return [node, ...node.children.flatMap(child => typeof child === 'object' ? nodes(child) : [])]; }
function text(node: Node): string { return node.children.map(child => typeof child === 'object' ? text(child) : child).join(' '); }
const transpiler = new Bun.Transpiler({ loader: 'tsx', tsconfig: { compilerOptions: { jsx: 'react', jsxFactory: 'element', jsxFragmentFactory: 'Fragment' } } });
const source = transpiler.transformSync((await Bun.file(new URL('../src/setup/SetupFlow.tsx', import.meta.url)).text())
  .replace(/^import[\s\S]*?;\n/gm, '')).replace(/^export /gm, '');

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function fixture(api = 37) {
  const cells: any[] = []; let cursor = 0;
  const useState = (initial: any) => {
    const at = cursor++; if (!(at in cells)) cells[at] = initial;
    return [cells[at], (value: any) => { cells[at] = typeof value === 'function' ? value(cells[at]) : value; }];
  };
  const useRef = (initial: any) => cells[cursor++] ??= { current: initial };
  const dependencies = { element, Fragment: 'Fragment', useState, useRef, useEffect: () => {},
    Platform: { Version: api }, useWindowDimensions: () => ({ width: 320, height: 740, fontScale: 2 }),
    useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }),
    Pressable: 'Pressable', View: 'View', ScrollView: 'ScrollView', Text: 'Text',
    G60Artwork: 'G60Artwork', Button: 'Button', ActionFeedback: 'ActionFeedback', RecoveryCard: 'RecoveryCard', CircleAction: 'CircleAction',
    StyleSheet: { create: (value: unknown) => value }, color, face: font };
  const Setup = new Function(...Object.keys(dependencies), source + '\nreturn SetupFlow;')(...Object.values(dependencies));
  const calls: string[] = [];
  const props: any = { route: 'discovery', actionError: null, modelActive: false,
    light: { phase: 'idle', status: 'Ready when you are', feedback: { issue: null, reconnect: null },
      working: false, scanning: false, connecting: false, error: false, unsupported: false, permissionBlocked: false,
      hasScanned: false, devices: [], selected: null, verified: false, state: null, message: 'Find a light.' },
    onNavigate: (route: string) => calls.push(route), onBack: () => calls.push('back'), onCancel: () => calls.push('cancel'),
    onSearch: () => { calls.push('search'); }, onConnect: (device: any) => { calls.push('connect:' + device.id); },
    onAppSettings: () => { calls.push('app'); }, onBluetoothSettings: () => { calls.push('bluetooth'); } };
  const render = () => { cursor = 0; return Setup(props) as Node; };
  const recovery = (tree = render()) => nodes(tree).find(node => node.type === 'RecoveryCard');
  const action = (label: string, tree = render()) => nodes(tree).find(node => node.props.label === label)!;
  return { props, calls, render, recovery, action };
}
async function settle() { for (let i = 0; i < 4; i++) await Promise.resolve(); }

test('failed discovery has one friendly recovery owner; a retry keeps its copy and action in place', async () => {
  const app = fixture();
  Object.assign(app.props.light, { phase: 'error', error: true, message: 'Native GATT 133 after operation 24', feedback: { issue: 'connection', reconnect: null } });
  const first = app.render(), card = app.recovery(first)!;
  expect(nodes(first).filter(node => node.type === 'RecoveryCard')).toHaveLength(1);
  expect(text(first)).not.toMatch(/Native GATT|Try again\.|Connection interrupted/);
  expect(card.props.details).toBeUndefined();
  expect(card.props.secondaryAction).toBeUndefined();
  expect(card.props.actionIcon).toBe('search');
  const pending = deferred<void>(); app.props.onSearch = () => { app.calls.push('search'); return pending.promise; };
  card.props.onAction(); const immediate = app.recovery()!;
  expect(immediate.props.feedback).toBe('pending');
  expect(immediate.props.actionLabel).toBe(card.props.actionLabel);
  expect(immediate.props.kind).toBe(card.props.kind);
  Object.assign(app.props.light, { phase: 'scanning', error: false, scanning: true, hasScanned: true, feedback: { issue: null, reconnect: null } });
  const scanning = app.render();
  expect(app.recovery(scanning)!.props).toMatchObject({ kind: 'connection', actionLabel: 'Search again', feedback: 'pending' });
  expect(nodes(scanning).filter(node => node.type === 'ActionFeedback')).toHaveLength(0);
  expect(app.action('Cancel search', scanning)).toBeTruthy();
  app.props.light.devices = [{ id: 'found', name: 'PL103_1234', rssi: -54 }];
  expect(app.recovery()).toBeUndefined();
  app.props.light.devices = [];
  pending.resolve(); await settle();
  app.props.light.scanning = false; app.props.light.error = true; app.props.light.feedback.issue = 'connection';
  expect(app.recovery()!.props.feedback).toBe('idle');
  expect(app.recovery()!.props.actionLabel).toBe('Search again');
  expect(app.calls).toEqual(['search']);
});

test('a remembered automatic retry never decorates the recovery action in the internal fallback route', () => {
  const app = fixture(); app.props.route = 'help';
  Object.assign(app.props.light, { phase: 'error', error: true, feedback: { issue: 'connection', reconnect: null } });
  expect(app.recovery()!.props.feedback).toBe('idle');
  Object.assign(app.props.light, { phase: 'connecting', error: false, working: true, restoring: true, connecting: true,
    feedback: { issue: null, reconnect: { intent: 'automatic', attempt: 1, stage: 'connecting' } } });
  const pending = app.recovery()!;
  expect(pending.props.kind).toBe('connection'); expect(pending.props.feedback).toBe('idle');
});

test('older Android permission recovery names Location and acknowledges only the settings action pressed', async () => {
  const app = fixture(30);
  Object.assign(app.props.light, { phase: 'permission', status: 'Bluetooth permission needed', permissionBlocked: true,
    error: true, feedback: { issue: 'permission', reconnect: null } });
  const open = deferred<boolean>(); app.props.onAppSettings = () => { app.calls.push('app'); return open.promise; };
  const first = app.recovery()!;
  expect(first.props.body).toContain('Location'); expect(first.props.body).not.toContain('Nearby devices');
  expect(first.props.title).toBe('Allow Location'); expect(first.props.actionIcon).toBe('settings');
  expect(first.props.actionLabel).toBe('Open app settings');
  first.props.onAction(); first.props.onAction();
  const pending = app.recovery()!;
  expect(pending.props.feedback).toBe('pending');
  expect(pending.props.body).toBe(first.props.body); expect(pending.props.actionLabel).toBe(first.props.actionLabel);
  expect(app.calls).toEqual(['app']);
  open.resolve(true); await settle();
  const returned = app.recovery()!;
  expect(returned.props.kind).toBe('permission'); expect(returned.props.feedback).toBe('idle');
  expect(app.props.light.verified).toBe(false);
});

test('settings launch failure remains actionable without printing a technical error paragraph', async () => {
  const app = fixture(); app.props.route = 'help';
  Object.assign(app.props.light, { phase: 'offline', status: 'Bluetooth is off', error: true, feedback: { issue: 'bluetooth-off', reconnect: null } });
  app.props.onBluetoothSettings = async () => { throw new Error('ActivityNotFoundException: android.settings.BLUETOOTH_SETTINGS'); };
  app.recovery()!.props.onAction();
  expect(app.recovery()!.props.feedback).toBe('pending');
  await settle(); const tree = app.render(), card = app.recovery(tree)!;
  expect(card.props.title).toBe('Android settings didn’t open');
  expect(card.props.actionLabel).toBe('Open Bluetooth settings');
  expect(card.props.actionIcon).toBe('settings');
  expect(card.props.details).toBeUndefined();
  expect(text(tree)).not.toContain('ActivityNotFoundException');
  for (const api of [30, 37]) {
    const permission = fixture(api); permission.props.route = 'access';
    Object.assign(permission.props.light, { permissionBlocked: true, feedback: { issue: 'permission', reconnect: null } });
    permission.props.onAppSettings = async () => false;
    permission.recovery()!.props.onAction(); await settle();
    const guidance = permission.recovery()!.props.body;
    expect(guidance).toContain(api >= 31 ? 'Nearby devices' : 'Permissions → Location. Turn Android Location on.');
  }
});

test('explicit discovery has one quiet activity state and selected identity; Cancel keeps its handler', async () => {
  const app = fixture();
  Object.assign(app.props.light, { scanning: true, hasScanned: true, phase: 'scanning',
    devices: [{ id: 'chosen', name: 'PL103_1234', rssi: -54 }] });
  const waiting = deferred<void>(); app.props.onConnect = (device: any) => { app.calls.push('connect:' + device.id); return waiting.promise; };
  const result = nodes(app.render()).find(node => node.type === 'Pressable' && node.props.accessibilityLabel?.startsWith('Connect to'))!;
  expect(result.props.disabled).toBe(false); result.props.onPress();
  app.props.light.scanning = false; app.props.light.connecting = true; app.props.light.selected = app.props.light.devices[0];
  const connecting = app.render();
  expect(nodes(connecting).filter(node => node.type === 'ActionFeedback')).toHaveLength(1);
  expect(nodes(connecting).some(node => node.type === 'ActivityIndicator')).toBe(false);
  expect(text(connecting)).toContain('PL103_1234');
  expect(text(connecting)).not.toContain('Reading your light');
  app.action('Cancel connection', connecting).props.onPress();
  expect(app.calls).toEqual(['connect:chosen', 'cancel']);
  waiting.resolve(); await settle();
});

test('Bluetooth-off and empty search settle into useful single-action recovery rather than a warning dot', () => {
  const app = fixture();
  Object.assign(app.props.light, { phase: 'offline', status: 'Bluetooth is off', error: true, feedback: { issue: 'bluetooth-off', reconnect: null } });
  let card = app.recovery()!;
  expect(card.props.actionLabel).toBe('Open Bluetooth settings');
  expect(card.props.actionIcon).toBe('settings');
  expect(card.props.secondaryAction).toBeUndefined();
  Object.assign(app.props.light, { phase: 'idle', status: 'Ready when you are', error: false, hasScanned: true, feedback: { issue: null, reconnect: null } });
  card = app.recovery()!;
  expect(card.props.title).toBe('No lights nearby'); expect(card.props.actionLabel).toBe('Search again');
  expect(card.props.details).toBeUndefined();
  app.props.light.devices = [{ id: 'mine', name: 'PL103_1234', rssi: -54 }];
  expect(app.recovery()).toBeUndefined();
});

test('setup exposes no help or debug entry and results retain identity without numeric radio jargon', () => {
  const app = fixture();
  for (const route of ['welcome', 'prepare', 'access', 'discovery', 'ready', 'help']) {
    app.props.route = route;
    const tree = app.render();
    expect(nodes(tree).some(node => node.props.label === 'Connection help' || node.props.label === 'Details')).toBe(false);
    expect(text(tree)).not.toContain('Connection help');
    if (route !== 'welcome') expect(app.action('Go back', tree).props.icon).toBe('back');
  }
  app.props.route = 'discovery';
  app.props.light.devices = [{ id: 'mine', name: 'PL103_1234', rssi: -54 }];
  const result = app.render();
  expect(text(result)).toContain('PL103_1234');
  const choice = nodes(result).find(node => node.props.accessibilityLabel?.startsWith('Connect to'))!;
  expect(choice.props.accessibilityLabel).toContain('Strong signal');
  expect(text(result)).not.toContain('Strong signal');
  expect(text(result)).not.toMatch(/dBm|RSSI|-54/);
  expect(text(result)).toContain('Connect');
});

test('first-time screens retain one heading and essential platform guidance without repeated setup copy', () => {
  const modern = fixture();
  for (const route of ['welcome', 'prepare', 'access', 'discovery', 'ready']) {
    modern.props.route = route;
    expect(nodes(modern.render()).filter(node => node.props.accessibilityRole === 'header')).toHaveLength(1);
  }
  modern.props.route = 'prepare';
  const prepare = modern.render();
  expect(nodes(prepare).find(node => node.props.number === '01')!.props.title).toContain('switch on your G60');
  expect(nodes(prepare).find(node => node.props.number === '02')!.props.title).toContain('Disconnect ZY Vega');
  modern.props.route = 'access';
  expect(nodes(modern.render()).find(node => node.props.number === '02')!.props.title).toBe('Allow Nearby devices when Android asks.');
  const older = fixture(30); older.props.route = 'access';
  const access = older.render();
  expect(nodes(access).find(node => node.props.number === '02')!.props.title).toBe('Allow Location and turn Android Location on.');
  expect(text(access)).toContain('Lighttime doesn’t collect your location.');
  expect(text(access)).not.toContain('Nearby devices');
});

test('access recovery has one next step and weak discovery signal keeps useful move-closer guidance', () => {
  const app = fixture(); app.props.route = 'access';
  Object.assign(app.props.light, { phase: 'permission', status: 'Bluetooth permission needed', permissionBlocked: true,
    error: true, feedback: { issue: 'permission', reconnect: null } });
  const recovery = app.render();
  expect(nodes(recovery).some(node => node.props.number !== undefined)).toBe(false);
  expect(app.recovery(recovery)!.props.actionLabel).toBe('Open app settings');
  app.props.route = 'discovery';
  Object.assign(app.props.light, { phase: 'idle', status: 'Ready when you are', permissionBlocked: false, error: false,
    feedback: { issue: null, reconnect: null }, devices: [{ id: 'mine', name: 'PL103_1234', rssi: -83 }] });
  expect(text(app.render())).toContain('Move closer');
});

test('empty discovery on older Android keeps Location guidance in the visible message', () => {
  const app = fixture(30);
  Object.assign(app.props.light, { hasScanned: true, phase: 'idle', feedback: { issue: null, reconnect: null } });
  const card = app.recovery()!;
  expect(card.props.title).toContain('Android Location');
  expect(card.props.body).toBeUndefined();
  expect(card.props.actionIcon).toBe('search');
  expect(card.props.actionLabel).toBe('Search again');
});
