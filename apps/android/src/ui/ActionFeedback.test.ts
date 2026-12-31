import { expect, test } from 'bun:test';
import { color, font, minimumTouchTarget, radius, typography } from './theme';

type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
function element(type: string, props: Record<string, any> | null, ...children: any[]): Node {
  return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child != null && child !== false) };
}
function nodes(node: Node): Node[] { return [node, ...node.children.flatMap(child => typeof child === 'object' ? nodes(child) : [])]; }
function text(node: Node): string { return node.children.map(child => typeof child === 'object' ? text(child) : child).join(' '); }
function styles(value: any): Record<string, any> { return Object.assign({}, ...[value].flat(Infinity).filter(item => item && typeof item === 'object')); }
const transpiler = new Bun.Transpiler({ loader: 'tsx', tsconfig: { compilerOptions: { jsx: 'react', jsxFactory: 'element', jsxFragmentFactory: 'Fragment' } } });
const shared = { element, Fragment: 'Fragment', View: 'View', Text: 'Text', Pressable: 'Pressable', Svg: 'Svg', Path: 'Path',
  StyleSheet: { create: (value: unknown) => value }, color, font, minimumTouchTarget, radius, typography };
const sources = await Promise.all(['ActionFeedback.tsx', 'Button.tsx', 'RecoveryCard.tsx', 'CircleAction.tsx'].map(async path => transpiler
  .transformSync((await Bun.file(new URL(path, import.meta.url)).text()).replace(/^import[\s\S]*?;\n/gm, '')).replace(/^export /gm, '')));
function load(index: number, dependencies: Record<string, any>, result: string) {
  const values = { ...shared, ...dependencies };
  return new Function(...Object.keys(values), `${sources[index]}\nreturn ${result};`)(...Object.values(values));
}
const Button = load(1, { ActionFeedback: 'ActionFeedback' }, 'Button');
const CircleAction = load(3, { ActionFeedback: 'ActionFeedback' }, 'CircleAction');

test('ordinary pending stays visually neutral, while explicit feedback keeps label and slots fixed', () => {
  const plain = Button({ label: 'Refresh', onPress() {} });
  const pending = Button({ label: 'Refresh', pending: true, disabled: true, onPress() {} });
  expect(pending.props.accessibilityState).toEqual({ disabled: true, busy: true });
  expect(pending.children).toEqual(plain.children);
  expect(styles(pending.props.style({ pressed: false }))).toEqual(styles(plain.props.style({ pressed: false })));
  expect(nodes(pending).some(node => node.type === 'ActionFeedback')).toBe(false);
  for (const feedback of ['idle', 'pending', 'success', 'error']) {
    const tree = Button({ label: 'Reconnect', feedback, onPress() {} });
    expect(tree.children).toHaveLength(3);
    expect(text(tree)).toBe(' Reconnect ');
    expect(tree.props.accessibilityLabel).toBe('Reconnect');
    expect(nodes(tree).find(node => node.type === 'ActionFeedback')!.props.state).toBe(feedback);
    expect(tree.props.accessibilityState.busy).toBe(feedback === 'pending');
    expect(tree.props.disabled).toBe(feedback === 'pending');
    expect(styles(tree.props.style({ pressed: false })).minHeight).toBeGreaterThanOrEqual(48);
    expect(styles(tree.props.style({ pressed: false })).opacity).toBeUndefined();
  }
});

function motionFixture(options: { reduceMotion?: boolean; reject?: boolean; defer?: boolean } = {}) {
  const cells: any[] = [];
  const effects: { deps: any[]; cleanup?: () => void }[] = [];
  let cursor = 0, queue: (() => void)[] = [], listener: ((enabled: boolean) => void) | null = null;
  let starts = 0, stops = 0, removals = 0;
  const timing: any[] = [];
  let resolvePreference!: (value: boolean) => void;
  const preference = options.defer ? new Promise<boolean>(resolve => { resolvePreference = resolve; })
    : options.reject ? Promise.reject(new Error('not available')) : Promise.resolve(options.reduceMotion ?? false);
  const useState = (initial: any) => { const at = cursor++; if (!(at in cells)) cells[at] = initial;
    return [cells[at], (value: any) => { cells[at] = value; }]; };
  const useRef = (initial: any) => cells[cursor++] ??= { current: initial };
  const useEffect = (run: () => void | (() => void), deps: any[]) => {
    const at = cursor++, prior = effects[at];
    if (!prior || deps.some((value, i) => value !== prior.deps[i])) queue.push(() => {
      prior?.cleanup?.(); effects[at] = { deps, cleanup: run() || undefined };
    });
  };
  const Feedback = load(0, { useState, useRef, useEffect,
    AccessibilityInfo: { isReduceMotionEnabled: () => preference,
      addEventListener: (_: string, callback: (value: boolean) => void) => { listener = callback; return { remove: () => { removals++; listener = null; } }; } },
    Easing: { linear: 'linear' },
    Animated: { Value: class { setValue() {} interpolate() { return 'rotation'; } }, View: 'AnimatedView',
      timing: (_: unknown, config: unknown) => { timing.push(config); return config; },
      loop: () => ({ start: () => { starts++; }, stop: () => { stops++; } }) },
  }, 'ActionFeedback');
  const props = { state: 'pending' };
  return { props, timing, render: () => { cursor = 0; queue = []; const tree = Feedback(props); queue.forEach(effect => effect()); return tree as Node; },
    starts: () => starts, stops: () => stops, removals: () => removals,
    motion: (value: boolean) => listener?.(value), resolvePreference: (value: boolean) => resolvePreference(value),
    unmount: () => { effects.forEach(effect => effect?.cleanup?.()); } };
}

test('explicit pending rotates only with allowed motion and stops on completion and unmount', async () => {
  const app = motionFixture();
  const first = app.render(); expect(app.starts()).toBe(0);
  await Promise.resolve(); app.render(); expect(app.starts()).toBe(1);
  expect(app.timing[0]).toMatchObject({ useNativeDriver: true, isInteraction: false });
  app.props.state = 'success'; const complete = app.render(); expect(app.stops()).toBe(1);
  expect(styles(first.props.style)).toEqual(styles(complete.props.style));
  app.props.state = 'pending'; app.render(); expect(app.starts()).toBe(2);
  app.unmount(); expect(app.stops()).toBe(2); expect(app.removals()).toBe(1);
});

test('reduced motion and a failed preference lookup leave a static response glyph', async () => {
  for (const options of [{ reduceMotion: true }, { reject: true }]) {
    const app = motionFixture(options); app.render(); await Promise.resolve(); await Promise.resolve();
    const tree = app.render(); expect(app.starts()).toBe(0);
    expect(nodes(tree).some(node => node.type === 'Path')).toBe(true);
    app.unmount(); expect(app.removals()).toBe(1);
  }
  const app = motionFixture({ defer: true }); app.render(); app.motion(true); app.resolvePreference(false);
  await Promise.resolve(); app.render(); expect(app.starts()).toBe(0);
  app.motion(false); app.render(); expect(app.starts()).toBe(1);
  app.motion(true); app.render(); expect(app.stops()).toBe(1); app.unmount();
});

test('circle actions preserve their target and icon slot through explicit feedback without visible labels', () => {
  for (const feedback of ['idle', 'pending', 'success', 'error']) {
    const tree = CircleAction({ label: 'Reconnect to your light', feedback, onPress() {} });
    const layout = styles(tree.props.style({ pressed: false }));
    expect(layout).toMatchObject({ width: 48, height: 48, borderRadius: 24 });
    expect(text(tree)).toBe('');
    expect(tree.props.accessibilityLabel).toBe('Reconnect to your light');
    expect(tree.props.accessibilityState).toEqual({ busy: feedback === 'pending', disabled: feedback === 'pending' });
    expect(layout.opacity).toBeUndefined();
    expect(styles(tree.props.style({ pressed: true })).opacity).toBeLessThan(1);
    if (feedback === 'idle') expect(tree.props.accessibilityValue).toBeUndefined();
    if (feedback === 'pending') expect(nodes(tree).find(node => node.type === 'ActionFeedback')!.props).toEqual({ state: feedback, size: 20 });
    else {
      expect(nodes(tree).find(node => node.type === 'Svg')!.props.width).toBe(20);
      expect(nodes(tree).some(node => node.type === 'ActionFeedback')).toBe(false);
    }
  }
  const quiet = CircleAction({ label: 'Refresh', pending: true, disabled: true, onPress() {} });
  expect(nodes(quiet).some(node => node.type === 'ActionFeedback')).toBe(false);
  expect(quiet.props.accessibilityState).toEqual({ busy: true, disabled: true });
  for (const icon of ['reconnect', 'refresh', 'settings', 'search', 'change', 'back']) {
    expect(nodes(CircleAction({ label: icon, icon, onPress() {} })).find(node => node.type === 'Path')!.props.d).toBeTruthy();
  }
});

function recoveryFixture() {
  const Card = load(2, { CircleAction: 'CircleAction', Button: 'Button' }, 'RecoveryCard');
  const actions: string[] = [];
  const props = { kind: 'connection', details: 'Native operation 24 timed out', feedback: 'idle', body: 'Default explanation is unnecessary.',
    actionLabel: 'Reconnect', onAction: () => actions.push('retry'),
    secondaryAction: { label: 'Choose another light', onPress: () => actions.push('choose') } };
  return { props, actions, render: () => Card(props) as Node };
}

test('recovery shows one concise message and circle, with no technical or secondary interface', () => {
  const app = recoveryFixture(); const initial = app.render();
  expect(text(initial)).toContain('We couldn’t reach your G60');
  expect(text(initial)).not.toContain(app.props.details);
  expect(text(initial)).not.toContain(app.props.body);
  expect(text(initial)).not.toMatch(/Details|Choose another light|Reconnect/);
  expect(nodes(initial).filter(node => node.type === 'CircleAction')).toHaveLength(1);
  expect(nodes(initial).filter(node => node.type === 'Pressable' || node.type === 'Button')).toHaveLength(0);
  expect(styles(initial.props.style)).toMatchObject({ paddingVertical: 12, gap: 12 });
  expect(styles(initial.props.style).backgroundColor).toBeUndefined();
  app.props.feedback = 'pending'; const pending = app.render();
  expect(text(pending)).toBe(text(initial));
  const action = nodes(pending).find(node => node.type === 'CircleAction')!;
  expect(action.props.feedback).toBe('pending'); expect(action.props.label).toBe('Reconnect');
  expect(text(pending)).not.toMatch(/Connecting|Waiting|Loading/);
  app.props.kind = 'permission'; app.props.details = 'Permission denied';
  expect(text(app.render())).not.toContain('Permission denied');
  app.props.feedback = 'error'; const failed = app.render();
  nodes(failed).find(node => node.type === 'CircleAction')!.props.onPress(); expect(app.actions).toEqual(['retry']);
});

test('every failure has a concise title; only explicit essential access instructions expand the copy', () => {
  for (const kind of ['bluetooth-off', 'permission', 'unsupported', 'identity', 'cleanup', 'connection', 'readback', 'forget']) {
    const app = recoveryFixture(); app.props.kind = kind;
    const tree = app.render();
    expect(nodes(tree).find(node => node.props.accessibilityRole === 'header')!.children[0]).toBeTruthy();
    expect(text(tree)).not.toContain(app.props.details);
    expect(text(tree).includes(app.props.body)).toBe(['bluetooth-off', 'permission', 'unsupported'].includes(kind));
    const copy = nodes(tree).filter(node => node.type === 'Text');
    expect(styles(copy[0]!.props.style)).toMatchObject(kind === 'bluetooth-off' ? typography.title : typography.body);
  }
});
