import { expect, test } from 'bun:test';
import type { EffectConfig, EffectStatus } from '@lighttime/sdk';
import { createEffectForm, EFFECT_CHOICES, effectConfigFromForm, effectFormError, supportsUntilStopped } from '../src/effectForm';
import { draftsFromFrames, keyframesFromDrafts, MAX_KEYFRAMES, nextKeyframeAt } from '../src/pattern-ui/keyframes';
import { colors as c, type as t } from '../src/pattern-ui/palette';
import { groupIndexOf, SCENE_LOOKS, SCENE_ORDER } from '../src/pattern-ui/catalog';
import { formatSeconds, PREVIEW_BASELINE, previewEffect, temperatureColor } from '../src/pattern-ui/preview';

// Execute the actual panel, stage, editor and input callbacks. Local hook cells
// model disclosure unmount/remount; decorative art and animation are boundaries.
const transpiler = new Bun.Transpiler({ loader: 'tsx', tsconfig: {
  compilerOptions: { jsx: 'react', jsxFactory: 'element', jsxFragmentFactory: 'Fragment' },
} });
const sources = await Promise.all(['PatternPanel.tsx', 'pattern-ui/KeyframeEditor.tsx', 'pattern-ui/TuningControls.tsx', 'pattern-ui/ScenePreview.tsx', 'pattern-ui/PatternBrowser.tsx']
  .map(async path => transpiler.transformSync((await Bun.file(new URL(`../src/${path}`, import.meta.url)).text())
    .replace(/^import[\s\S]*?;\n/gm, '')).replace(/^export /gm, '')));

type Node = { type: string | ((props: any) => Node); props: Record<string, any>; children: (Node | string)[] };
function element(type: Node['type'], props: Record<string, any> | null, ...children: any[]): Node {
  return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child != null && child !== false) };
}
function text(node: Node): string { return node.children.map(child => typeof child === 'object' ? text(child) : child).join(' '); }
function find(node: Node, predicate: (node: Node) => boolean): Node {
  if (predicate(node)) return node;
  for (const child of node.children) {
    if (typeof child !== 'object') continue;
    try { return find(child, predicate); } catch { /* try the next sibling */ }
  }
  throw new Error('UI element not found');
}

function fixture(options: { onStart?: (config: EffectConfig) => Promise<void>; onStop?: () => Promise<void> } = {}) {
  type Hooks = { cells: any[]; cursor: number };
  let active: Hooks;
  const mounts = new Map<string, Hooks>();
  const useState = (initial: any) => {
    const { cells } = active, index = active.cursor++;
    if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
    return [cells[index], (value: any) => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }];
  };
  const useRef = (initial: any) => active.cells[active.cursor++] ??= { current: initial };
  const useMemo = (calculate: () => any) => calculate();
  const shared = { element, Fragment: 'Fragment', useState, useRef, useMemo, useEffect: () => {}, c, t,
    View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', Slider: 'Slider', Switch: 'Switch',
    StyleSheet: { create: (styles: unknown) => styles }, PREVIEW_BASELINE, temperatureColor, formatSeconds,
    glass: {}, jelly: () => ({}), rgba: () => 'transparent', softShadow: () => '', falloff: () => '',
    Button: 'Button', ObsidianButton: 'ObsidianButton', PlusGlyph: 'PlusGlyph', StopGlyph: 'StopGlyph',
    groupIndexOf, SCENE_LOOKS, SCENE_ORDER };
  const load = (source: string, dependencies: Record<string, any>, result: string) => {
    const values = { ...shared, ...dependencies };
    return new Function(...Object.keys(values), `${source}\nreturn ${result};`)(...Object.values(values));
  };
  const controls = load(sources[2]!, {}, '{ Chip, Field, Range }');
  const KeyframeEditor = load(sources[1]!, { ...controls, MAX_KEYFRAMES, nextKeyframeAt }, 'KeyframeEditor');
  const ScenePreview = load(sources[3]!, {
    Animated: { Value: class { setValue() {} }, View: 'AnimatedView' },
    AccessibilityInfo: {}, Easing: {}, formatSeconds, SceneArtwork: 'SceneArtwork', Waveform: 'Waveform',
    GlassChip: 'GlassChip', GlassCircle: 'GlassCircle', InfoGlyph: 'InfoGlyph', NeonWell: 'NeonWell', PlayGlyph: 'PlayGlyph',
    RestartGlyph: 'RestartGlyph', Rim: 'Rim', SkipGlyph: 'SkipGlyph', whiteDisc: {},
  }, 'ScenePreview');
  const Panel = load(sources[0]!, { ...controls, KeyframeEditor,
    PatternBrowser: 'PatternBrowser', ScenePreview, createEffectForm, EFFECT_CHOICES,
    effectConfigFromForm, effectFormError, supportsUntilStopped, previewEffect, draftsFromFrames, keyframesFromDrafts }, 'PatternPanel');
  const started: EffectConfig[] = [];
  let stops = 0;
  const props = { ready: true, working: false, connected: true, recoveryVisible: false,
    status: { running: false, id: null, pattern: null, progress: null, startedAt: null, endsAt: null, lastError: null } as EffectStatus,
    onStart: async (config: EffectConfig) => { started.push(config); await options.onStart?.(config); },
    onStop: async () => { ++stops; await options.onStop?.(); } };
  const render = () => {
    const seen = new Set<string>();
    const expand = (node: Node, path: string): Node => {
      if (typeof node.type === 'function') {
        const id = `${path}/${node.type.name}`;
        seen.add(id);
        active = mounts.get(id) ?? { cells: [], cursor: 0 };
        active.cursor = 0;
        mounts.set(id, active);
        return expand(node.type(node.props), `${id}/output`);
      }
      return { ...node, children: node.children.map((child, index) => typeof child === 'object'
        ? expand(child, `${path}/${child.props.key ?? index}`) : child) };
    };
    const tree = expand(element(Panel, props), 'panel');
    for (const key of mounts.keys()) if (!seen.has(key)) mounts.delete(key);
    return tree;
  };
  const choose = (id: string) => find(render(), node => node.type === 'PatternBrowser').props.onSelect(id);
  const toggle = () => find(render(), node => node.type === 'PatternBrowser').props.onCustomize();
  const input = (label: string) => find(render(), node => node.type === 'TextInput' && node.props.accessibilityLabel === label).props;
  const start = () => find(render(), node => node.type === 'Pressable' && String(node.props.accessibilityLabel).startsWith('Start ')).props;
  const browser = () => find(render(), node => node.type === 'PatternBrowser').props;
  const stop = () => find(render(), node => node.type === 'Button' && node.props.label === 'Stop & restore').props;
  return { render, choose, toggle, input, start, stop, started, props, browser, get stops() { return stops; } };
}

test('blank frame time survives real Customize unmount/remount and stays invalid until corrected', async () => {
  const app = fixture();
  app.choose('keyframes');
  app.toggle();
  const label = 'Frame 2 time in seconds';
  app.input(label).onChangeText('');
  expect(app.start().disabled).toBe(true);
  app.toggle();
  expect(() => app.input(label)).toThrow();
  expect(() => app.start()).toThrow();
  app.toggle();
  expect(app.input(label).value).toBe('');
  expect(app.start().disabled).toBe(true);
  app.input(label).onChangeText('2.5');
  expect(app.start().disabled).toBe(false);
  await app.start().onPress();
  const config = app.started[0]!;
  if (config.pattern !== 'keyframes') throw new Error('Expected keyframes');
  expect(config.keyframes[1]!.at).toBe(2.5);
});

test('invalid run time explains the correction without writing, and repairing it enables the actual start', async () => {
  const app = fixture(); app.toggle();
  find(app.render(), node => node.type === 'Pressable' && text(node).trim() === '10 s').props.onPress();
  app.input('Duration · s').onChangeText('0');
  expect(app.start().disabled).toBe(true);
  expect(text(app.render())).toContain('Choose a run time from 1 second to 1 hour.');
  expect(text(app.render())).not.toContain('null for looping');
  expect(app.started).toHaveLength(0);
  app.input('Duration · s').onChangeText('30');
  expect(app.start().disabled).toBe(false);
  await app.start().onPress();
  expect(app.started[0]!.duration).toBe(30);
});

test('invalid optional strings survive collapse and unrelated edits without becoming valid carry values', () => {
  for (const [label, value, repaired] of [
    ['Frame 2 brightness percent', '.', '42'], ['Frame 2 temperature kelvin', '5e', '5600'],
  ]) {
    const app = fixture();
    app.choose('keyframes');
    app.toggle();
    app.input(label!).onChangeText(value);
    app.toggle();
    app.toggle();
    expect(app.input(label!).value).toBe(value!);
    expect(app.start().disabled).toBe(true);
    app.input('Frame 2 time in seconds').onChangeText('2.5');
    expect(app.start().disabled).toBe(true);
    app.input(label!).onChangeText(repaired);
    expect(app.start().disabled).toBe(false);
  }
});

test('valid edit spelling survives collapse and same scene selection; different scene resets drafts', () => {
  const app = fixture();
  app.choose('keyframes');
  app.toggle();
  const label = 'Frame 2 time in seconds';
  app.input(label).onChangeText('2.50');
  app.toggle();
  app.choose('keyframes');
  app.toggle();
  expect(app.input(label).value).toBe('2.50');
  app.choose('candle');
  app.choose('keyframes');
  expect(app.input(label).value).toBe('2');
  expect(app.start().disabled).toBe(false);
});

test('a preset tap acknowledges only that activation and cannot queue a second start', async () => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const app = fixture({ onStart: async () => { await held; } });
  app.browser().onStart('candle');
  expect(app.browser().startingId).toBe('candle');
  expect(app.browser().disabled).toBe(true);
  app.browser().onStart('breathe');
  expect(app.started).toHaveLength(1);
  expect(app.started[0]!.pattern).toBe('flicker');
  release(); await Bun.sleep(0);
  expect(app.browser().startingId).toBeNull();
  expect(app.browser().disabled).toBe(false);
  // A resolved callback without a new runner ID is not an accepted run.
  expect(app.browser().running).toBeNull();
  expect(text(app.render())).not.toContain('Running');
  app.props.working = true;
  expect(app.browser().startingId).toBeNull();
  expect(app.browser().disabled).toBe(true);
});

test('shared recovery owns connection failures while scene identity and draft validation stay local', async () => {
  const app = fixture();
  app.browser().onStart('candle'); await Bun.sleep(0);
  app.props.status = { ...app.props.status, running: true, id: 'accepted-candle', pattern: 'flicker' };
  app.render(); app.render();
  expect(app.browser().running).toBe('candle');
  app.props.status = { ...app.props.status, running: false, lastError: 'Raw native readback timeout' };
  app.props.ready = false;
  app.props.recoveryVisible = true;
  let content = text(app.render());
  expect(content).not.toContain('Stopped');
  expect(content).not.toContain('Raw native readback timeout');
  expect(content).not.toContain('Read your light to start');
  app.choose('keyframes'); app.toggle();
  app.input('Frame 2 time in seconds').onChangeText('');
  content = text(app.render());
  expect(content).toContain('Frame 2:');
  expect(content).not.toContain('Stopped');
  expect(app.start().disabled).toBe(true);
  app.props.recoveryVisible = false;
  content = text(app.render());
  expect(content).toContain('Raw native readback timeout');
  expect(content).toContain('Read your light to start');
});

test('a rejected start stays recoverable locally unless a shared recovery surface owns it', async () => {
  const app = fixture({ onStart: async () => { throw new Error('Explicit scene start failed'); } });
  app.browser().onStart('candle'); await Bun.sleep(0);
  expect(app.browser().startingId).toBeNull();
  expect(app.browser().running).toBeNull();
  expect(text(app.render())).toContain('Explicit scene start failed');
  app.props.recoveryVisible = true;
  expect(text(app.render())).not.toContain('Explicit scene start failed');
});

test('preset tiles expose pending only on the pressed scene and identify an accepted running scene', () => {
  const dependencies = { element, useState: () => [false, () => {}],
    View: 'View', Text: 'Text', Pressable: 'Pressable', Svg: 'Svg', Path: 'Path', ActionFeedback: 'ActionFeedback',
    useWindowDimensions: () => ({ fontScale: 1 }), StyleSheet: { create: (styles: unknown) => styles },
    EFFECT_CHOICES, SCENE_ORDER, c, t };
  const Browser = new Function(...Object.keys(dependencies), `${sources[4]}\nreturn PatternBrowser;`)(...Object.values(dependencies));
  const props = { selected: 'breathe', running: 'candle', startingId: 'breathe', disabled: true,
    onStart: () => {}, onSelect: () => {} };
  const tree = Browser(props);
  const candle = find(tree, node => node.props.accessibilityLabel === 'Start Candle');
  const breathe = find(tree, node => node.props.accessibilityLabel === 'Start Breathe');
  const sunrise = find(tree, node => node.props.accessibilityLabel === 'Start Sunrise');
  expect(candle.props.accessibilityState).toEqual({ disabled: true, selected: true, busy: false });
  expect(candle.props.accessibilityHint).toContain('currently running');
  expect(find(candle, node => node.props.testID === 'scene-running-candle')).toBeDefined();
  expect(breathe.props.accessibilityState).toEqual({ disabled: true, selected: false, busy: true });
  expect(breathe.props.accessibilityHint).toBe('Starting Breathe.');
  expect(find(breathe, node => node.type === 'ActionFeedback').props.state).toBe('pending');
  expect(() => find(sunrise, node => node.type === 'ActionFeedback')).toThrow();
  expect(() => find(candle, node => node.type === 'ActionFeedback')).toThrow();
});

for (const outcome of ['restored', 'failed'] as const) {
  test(`Stop keeps its local acknowledgement while restore is pending (${outcome})`, async () => {
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const app = fixture({ onStop: async () => { await held; } });
    app.props.status = { ...app.props.status, running: true, id: 'active-candle', pattern: 'flicker' };
    expect(app.stop().feedback).toBe('idle');
    app.props.working = true;
    expect(app.stop().feedback).toBe('idle');
    app.props.working = false;
    app.stop().onPress();
    expect(app.stops).toBe(1);
    expect(app.stop().feedback).toBe('pending');
    expect(app.stop().disabled).toBe(true);
    // The runner stops producing immediately; verified baseline I/O is still owned.
    app.props.status = { ...app.props.status, running: false };
    expect(app.stop().label).toBe('Stop & restore');
    expect(app.stop().feedback).toBe('pending');
    app.stop().onPress();
    app.browser().onStart('breathe');
    expect(app.stops).toBe(1);
    expect(app.started).toHaveLength(0);
    if (outcome === 'failed') {
      app.props.status = { ...app.props.status, lastError: 'Restore readback failed' };
      app.props.ready = false;
      app.props.recoveryVisible = true;
    }
    release(); await Bun.sleep(0);
    expect(() => app.stop()).toThrow();
    expect(text(app.render())).not.toContain('Complete');
    expect(text(app.render())).not.toContain('Stopped');
    expect(text(app.render())).not.toContain('Restore readback failed');
  });
}

test('Customize discloses draft choices without starting a scene or repeating preview prose', async () => {
  const app = fixture();
  app.toggle();
  let tree = app.render();
  expect(text(tree)).toContain('Preview');
  expect(text(tree)).not.toContain('Brightness over time');
  expect(text(tree)).not.toContain('Details');
  expect(text(tree)).not.toContain('Quiet warmth');
  expect(() => find(tree, node => node.type === 'Pressable' && text(node).trim() === 'Fireplace')).toThrow();
  const picker = find(tree, node => node.props.accessibilityLabel === 'Choose scene, Candle');
  expect(picker.props.accessibilityState.expanded).toBe(false);
  picker.props.onPress();
  tree = app.render();
  expect(find(tree, node => node.props.accessibilityLabel === 'Choose scene, Candle').props.accessibilityState.expanded).toBe(true);
  for (const choice of EFFECT_CHOICES) {
    expect(find(tree, node => node.type === 'Pressable' && text(node).trim() === choice.title)).toBeDefined();
  }
  find(tree, node => node.type === 'Pressable' && text(node).trim() === 'Fireplace').props.onPress();
  expect(app.browser().selected).toBe('fireplace');
  expect(app.started).toHaveLength(0);
  tree = app.render();
  expect(find(tree, node => node.props.accessibilityLabel === 'Choose scene, Fireplace').props.accessibilityState.expanded).toBe(false);
  expect(app.start().disabled).toBe(false);
  await app.start().onPress();
  expect(app.started).toHaveLength(1);
  expect(app.started[0]!.pattern).toBe('flicker');
  expect(app.started[0]!.maxBrightness).toBe(80);
});

test('advanced numeric guidance remains accessible without printing helper paragraphs', () => {
  const app = fixture(); app.toggle();
  expect(app.input('Random seed').accessibilityHint).toContain('same seed repeats');
  expect(text(app.render())).not.toContain('same seed repeats');
  app.props.status = { ...app.props.status, running: false, id: 'finished', pattern: 'flicker', progress: 1 };
  expect(text(app.render())).not.toContain('Finished');
  expect(() => find(app.render(), node => node.props.accessibilityRole === 'progressbar')).toThrow();
});
