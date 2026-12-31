import { expect, test } from 'bun:test';
import { color, font, typography } from './theme';

// Exercise the real responder, readback and visible-state transitions without BLE.
const source = (await Bun.file(new URL('./IndicativeSlider.tsx', import.meta.url)).text()).replace(/^import .*;\n/gm, '');
const js = new Bun.Transpiler({ loader: 'tsx', tsconfig: { compilerOptions: { jsx: 'react', jsxFactory: 'element' } } })
  .transformSync(source).replace('export function IndicativeSlider', 'function IndicativeSlider');
type Node = { type: string; props: Record<string, any>; children: (Node | string)[] };
function element(type: string, props: Record<string, any>, ...children: any[]): Node {
  return { type, props: props ?? {}, children: children.flat(Infinity).filter(child => child !== null && child !== false && child !== undefined) };
}
function find(tree: Node, predicate: (node: Node) => boolean): Node {
  if (predicate(tree)) return tree;
  for (const child of tree.children) {
    if (typeof child !== 'object') continue;
    try { return find(child, predicate); } catch { /* next sibling */ }
  }
  throw new Error('UI element not found');
}
function text(tree: Node): string { return tree.children.map(child => typeof child === 'object' ? text(child) : child).join(' ').replace(/\s+/g, ' ').trim(); }
function opacity(style: any): number {
  const merged = Object.assign({}, ...[style].flat(Infinity).filter(value => value && typeof value === 'object'));
  return merged.opacity ?? 1;
}
function paint(tree: Node, kind: 'brightness' | 'temperature') {
  const name = kind === 'brightness' ? 'brightness' : 'white balance';
  return {
    input: opacity(find(tree, node => node.props.testID === (kind === 'brightness' ? 'brightness-dial' : 'white-balance-pad')).props.style),
    decrease: opacity(find(tree, node => node.props.accessibilityLabel === `Decrease ${name}`).props.style),
    increase: opacity(find(tree, node => node.props.accessibilityLabel === `Increase ${name}`).props.style),
    arc: kind === 'brightness' ? find(tree, node => node.props.stroke === 'url(#brightnessBloom)').props.strokeOpacity : null,
  };
}
function point(x: number, y: number, fingers = 1): any { return { nativeEvent: { locationX: x, locationY: y, touches: Array(fingers).fill({}) } }; }
function screenPoint(x: number, y: number, localX = x, localY = y): any {
  return { nativeEvent: { ...point(localX, localY).nativeEvent, pageX: x + 600, pageY: y + 900 } };
}
function at(degrees: number, radius = 146.2): any { return point(170 + Math.sin(degrees * Math.PI / 180) * radius, 167.4 - Math.cos(degrees * Math.PI / 180) * radius); }
function fixture(kind: 'brightness' | 'temperature' = 'brightness') {
  const cells: any[] = []; let cursor = 0, effects: (() => void)[] = [];
  let release!: () => void, stateChange: (state: string) => void = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const writes: number[] = [], locks: boolean[] = [], announcements: string[] = [];
  const props = { kind, value: kind === 'brightness' ? 50 : 4300, verified: true, working: false, disabled: false, offline: false, active: true, recoveryVisible: false,
    onInteractionChange: (locked: boolean) => locks.push(locked), onReadAgain: async () => {},
    onCommit: async (value: number) => { writes.push(value); await held; } };
  const dependencies = {
    useState: (initial: any) => { const index = cursor++; if (!(index in cells)) cells[index] = initial;
      return [cells[index], (value: any) => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }]; },
    useRef: (initial: any) => cells[cursor++] ??= { current: initial },
    useEffect: (effect: () => void, deps: any[]) => { const index = cursor++;
      if (!(index in cells) || deps.some((dep, i) => dep !== cells[index][i])) effects.push(effect); cells[index] = deps; },
    useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
    AccessibilityInfo: { announceForAccessibility: (message: string) => announcements.push(message) },
    AppState: { currentState: 'active', addEventListener: (_: string, callback: (state: string) => void) => { stateChange = callback; return { remove() {} }; } },
    element, React: { Fragment: 'Fragment' }, View: 'View', Text: 'Text', Pressable: 'Pressable',
    Svg: 'Svg', Defs: 'Defs', LinearGradient: 'LinearGradient', Path: 'Path', Stop: 'Stop',
    StyleSheet: { create: (styles: unknown) => styles }, color, font, typography, CircleAction: 'CircleAction',
  };
  const component = new Function(...Object.keys(dependencies), `${js}\nreturn IndicativeSlider;`)(...Object.values(dependencies));
  const render = (): Node => { cursor = 0; effects = []; const tree = component(props); effects.forEach(effect => effect()); return tree; };
  const input = () => find(render(), node => node.props.testID === (kind === 'brightness' ? 'brightness-dial' : 'white-balance-pad')).props;
  const layout = (width = 340, height = 279) => input().onLayout({ nativeEvent: { layout: { width, height } } });
  return { props, writes, locks, announcements, render, input, layout, background: () => stateChange('background'),
    release: async () => { release(); await held; await Promise.resolve(); } };
}

test('the wide arc previews without moving actual readback and commits only once on release', async () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); expect(app.input().accessibilityValue.now).toBe(50);
  dial.onResponderMove(at(90));
  expect(app.writes).toEqual([]); expect(app.input().accessibilityValue.now).toBe(91);
  expect(app.input().accessibilityValue.text).toContain('Actual 50%, verified'); expect(app.locks.at(-1)).toBe(true);
  dial.onResponderRelease(); dial.onResponderRelease(); dial.onTouchCancel();
  expect(app.writes).toEqual([91]); expect(app.input().accessibilityState.disabled).toBe(true);
  expect(app.input().accessibilityState.busy).toBe(true); expect(app.locks.at(-1)).toBe(false);
  app.props.value = 91; await app.release(); app.render(); app.render();
  expect(app.announcements).toEqual(['Brightness 91% confirmed by your light.']);
  expect(text(app.render())).not.toContain('confirmed'); expect(text(app.render())).not.toContain('Turn to adjust');
  // A later independent read must not reinterpret this old successful request as a failure.
  app.props.value = 60; expect(text(app.render())).not.toContain('not confirmed');
});

test('unverified completed writes never produce a success announcement', async () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); dial.onResponderMove(at(88)); dial.onResponderRelease();
  expect(app.writes).toEqual([90]); app.props.verified = false; app.props.disabled = true; await app.release();
  expect(text(app.render())).toContain('90% not confirmed');
  expect(app.announcements).toEqual([]); expect(app.input().accessibilityLabel).toContain('Actual brightness: 50%. Unverified');
  expect(find(app.render(), node => node.props.label === 'Read brightness again')).toBeDefined();
});

test('centre dragging starts without a jump, and cancellation releases scrolling without a write', () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(point(170, 167.4)); expect(app.input().accessibilityValue.now).toBe(50);
  dial.onResponderMove(point(170, 82.4)); expect(app.input().accessibilityValue.now).toBe(70);
  dial.onTouchCancel(); dial.onResponderRelease(); expect(app.writes).toEqual([]);
  expect(app.locks.at(-1)).toBe(false);
});

test('hidden, offline, disabled, busy and background controls cancel an unfinished draft', () => {
  for (const reason of ['active', 'working', 'offline', 'disabled', 'background'] as const) {
    const app = fixture(); app.layout(); const dial = app.input();
    dial.onResponderGrant(at(0)); dial.onResponderMove(at(60));
    if (reason === 'background') app.background(); else app.props[reason] = reason === 'active' ? false : true;
    app.render(); dial.onResponderRelease(); expect(app.writes).toEqual([]); expect(app.locks.at(-1)).toBe(false);
    expect(app.input().onStartShouldSetResponder()).toBe(false);
  }
});

test('an established perimeter turn stays continuous through the lower gap and angle boundary', () => {
  const app = fixture(); app.props.value = 10; app.layout(); const dial = app.input();
  dial.onResponderGrant(at(90)); dial.onResponderMove(at(110));
  expect(app.input().accessibilityValue.now).toBe(19);
  dial.onResponderMove(at(179)); expect(app.input().accessibilityValue.now).toBe(50);
  dial.onResponderMove(at(-179)); expect(app.input().accessibilityValue.now).toBe(51);
  dial.onResponderMove(at(-170)); expect(app.input().accessibilityValue.now).toBe(55);
  expect(app.writes).toEqual([]); dial.onResponderRelease(); expect(app.writes).toEqual([55]);
});

test('turning reverses immediately at either end stop without consuming overshoot', () => {
  const app = fixture(); app.layout(); let dial = app.input();
  app.props.value = 99; dial = app.input(); dial.onResponderGrant(at(0)); dial.onResponderMove(at(90));
  expect(app.input().accessibilityValue.now).toBe(100); dial.onResponderMove(at(80));
  expect(app.input().accessibilityValue.now).toBe(95); dial.onResponderRelease(); expect(app.writes).toEqual([95]);
  const low = fixture(); low.props.value = 1; low.layout(); const lowDial = low.input();
  lowDial.onResponderGrant(at(0)); lowDial.onResponderMove(at(-90));
  expect(low.input().accessibilityValue.now).toBe(0); lowDial.onResponderMove(at(-80));
  expect(low.input().accessibilityValue.now).toBe(5); lowDial.onResponderRelease(); expect(low.writes).toEqual([5]);
});

test('horizontal swipes and reversals stay linear through the centre, between arc ends and below the arc', () => {
  for (const y of [167.4, 217.4, 260]) for (const direction of [1, -1]) {
    const app = fixture(); app.props.value = direction === 1 ? 25 : 75; app.layout(); const dial = app.input();
    const start = direction === 1 ? 30 : 310;
    dial.onResponderGrant(point(start, y));
    for (const [distance, expected] of [[85, 20], [140, 33], [280, 66], [195, 46], [0, 0], [42.5, 10]]) {
      dial.onResponderMove(point(start + distance! * direction, y));
      expect(app.input().accessibilityValue.now).toBe(app.props.value + expected! * direction);
      expect(app.writes).toEqual([]);
    }
    expect(app.input().accessibilityLabel).toContain(`Actual brightness: ${app.props.value}%`);
    dial.onResponderRelease(); dial.onResponderRelease();
    expect(app.writes).toEqual([app.props.value + 10 * direction]);
  }
});

test('captured horizontal and vertical drags use page coordinates beyond every control edge', () => {
  for (const [axis, direction] of [['horizontal', 1], ['horizontal', -1], ['vertical', 1], ['vertical', -1]] as const) {
    const app = fixture(); app.layout(); const dial = app.input();
    const captured = (distance: number, localX?: number, localY?: number) => screenPoint(
      170 + (axis === 'horizontal' ? distance * direction : 0),
      167.4 - (axis === 'vertical' ? distance * direction : 0), localX, localY);
    dial.onResponderGrant(captured(0));
    dial.onResponderMove(captured(85, 1, -6)); expect(app.input().accessibilityValue.now).toBe(50 + 20 * direction);
    // Deliberately unrelated local coordinates model a changing native event target.
    dial.onResponderMove(captured(510, -11, 15)); expect(app.input().accessibilityValue.now).toBe(direction === 1 ? 100 : 0);
    expect(dial.onResponderTerminationRequest()).toBe(false);
    dial.onResponderMove(captured(467.5, 5, -1)); expect(app.input().accessibilityValue.now).toBe(direction === 1 ? 90 : 10);
    expect(app.writes).toEqual([]); dial.onResponderRelease(); dial.onResponderRelease();
    expect(app.writes).toEqual([direction === 1 ? 90 : 10]);
  }
});

test('a sparse centre crossing after a perimeter turn switches to a straight drag without an angle jump', () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); dial.onResponderMove(at(90)); expect(app.input().accessibilityValue.now).toBe(91);
  dial.onResponderMove(at(-90)); expect(app.input().accessibilityValue.now).toBe(22);
  dial.onResponderMove(point(-61.2, 167.4)); expect(app.input().accessibilityValue.now).toBe(2);
  dial.onResponderMove(point(-18.7, 167.4)); expect(app.input().accessibilityValue.now).toBe(12);
  expect(app.writes).toEqual([]); dial.onResponderRelease(); expect(app.writes).toEqual([12]);
});

test('an outward escape from a turn keeps tracking linearly from the previous preview', () => {
  const app = fixture(); app.props.value = 10; app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); dial.onResponderMove(at(90)); expect(app.input().accessibilityValue.now).toBe(51);
  dial.onResponderMove(point(377.4, 167.4)); expect(app.input().accessibilityValue.now).toBe(65);
  dial.onResponderMove(point(462.4, 167.4)); expect(app.input().accessibilityValue.now).toBe(85);
  dial.onResponderMove(point(419.9, 167.4)); expect(app.input().accessibilityValue.now).toBe(75);
  // Moving vertically after the switch cannot change its latched horizontal axis.
  dial.onResponderMove(point(419.9, 21.2)); expect(app.input().accessibilityValue.now).toBe(75);
  expect(app.writes).toEqual([]); dial.onResponderRelease(); expect(app.writes).toEqual([75]);
});

test('tangential motion on a larger radius remains a turn beyond the painted arc', () => {
  const app = fixture(); app.props.value = 10; app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); dial.onResponderMove(at(30)); expect(app.input().accessibilityValue.now).toBe(24);
  dial.onResponderMove(at(60, 220)); expect(app.input().accessibilityValue.now).toBe(37);
  dial.onResponderMove(at(90, 220)); expect(app.input().accessibilityValue.now).toBe(51);
  dial.onResponderMove(at(120, 220)); expect(app.input().accessibilityValue.now).toBe(65);
  expect(app.writes).toEqual([]); dial.onResponderRelease(); expect(app.writes).toEqual([65]);
});

test('a tap or subthreshold jitter leaves brightness unchanged and releases capture without a write', () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(point(170, 167.4)); dial.onResponderMove(point(173, 169.4));
  expect(app.input().accessibilityValue.now).toBe(50); dial.onResponderRelease();
  expect(app.writes).toEqual([]); expect(app.locks.at(-1)).toBe(false);
  expect(dial.onResponderTerminationRequest()).toBe(true);
});

test('the 1% arc uses a full-dial gradient with the same smooth colour scale as 100%', () => {
  const app = fixture(); app.props.value = 1;
  const tiny = app.render();
  const gradient = find(tiny, node => node.type === 'LinearGradient').props;
  expect(gradient).toMatchObject({ gradientUnits: 'userSpaceOnUse', x1: 0, y1: 279, x2: 340, y2: 0 });
  const tinyArc = find(tiny, node => node.props.stroke === 'url(#brightnessBloom)').props;
  expect(tinyArc.strokeLinecap).toBe('round');
  expect(tinyArc.d).not.toContain('NaN');
  app.props.value = 100;
  expect(find(app.render(), node => node.type === 'LinearGradient').props).toEqual(gradient);
  expect(find(app.render(), node => node.props.stroke === 'url(#brightnessBloom)').props.d).not.toBe(tinyArc.d);
});

test('the entire low white-balance card accepts its lower edge and commits once on release', () => {
  const app = fixture('temperature'); app.layout(320, 128); const pad = app.input();
  pad.onResponderGrant(point(4, 121)); pad.onResponderMove(point(160, 121));
  expect(app.writes).toEqual([]); expect(app.input().accessibilityValue.now).toBe(4600);
  expect(app.input().accessibilityLabel).toContain('Actual white balance: 4300 K');
  pad.onResponderRelease(); pad.onResponderRelease(); expect(app.writes).toEqual([4600]); expect(app.locks.at(-1)).toBe(false);
});

test('TalkBack and sibling step buttons commit exact steps without also starting a card gesture', async () => {
  const app = fixture('temperature'); app.input().onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
  expect(app.writes).toEqual([4400]); app.input().onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
  expect(app.writes).toEqual([4400]); app.props.value = 4400; await app.release(); app.render();
  expect(app.announcements[0]).toContain('4400 K confirmed');
  const fine = fixture(); find(fine.render(), node => node.props.accessibilityLabel === 'Increase brightness').props.onPress();
  expect(fine.writes).toEqual([51]); expect(fine.locks).not.toContain(true);
  const white = fixture('temperature'); const tree = white.render();
  const pad = find(tree, node => node.props.testID === 'white-balance-pad');
  expect(() => find(pad, node => node.type === 'Pressable')).toThrow();
  find(tree, node => node.props.accessibilityLabel === 'Decrease white balance').props.onPress();
  expect(white.writes).toEqual([4200]); expect(white.locks).not.toContain(true);
});

test('a second finger cancels the adjustment with no write or success signal', () => {
  for (const cancel of ['move', 'start', 'touch', 'terminate'] as const) {
    const app = fixture(); app.layout(); const dial = app.input();
    dial.onResponderGrant(at(0)); dial.onResponderMove(at(60));
    if (cancel === 'move') dial.onResponderMove(point(315, 167, 2));
    if (cancel === 'start') dial.onResponderStart(point(315, 167, 2));
    if (cancel === 'touch') dial.onTouchCancel();
    if (cancel === 'terminate') dial.onResponderTerminate();
    dial.onResponderMove(at(90)); dial.onResponderRelease();
    expect(app.writes).toEqual([]); expect(app.locks.at(-1)).toBe(false);
    expect(app.input().accessibilityValue.now).toBe(50); expect(app.announcements).toEqual([]);
  }
  const app = fixture(); const dial = app.input();
  dial.onResponderGrant(point(170, 167.4, 2)); dial.onResponderMove(at(90)); dial.onResponderRelease();
  expect(app.writes).toEqual([]); expect(app.locks).not.toContain(true);
});

test('matching verified reads are required even when the setter resolves successfully', async () => {
  const app = fixture(); app.layout(); const dial = app.input();
  dial.onResponderGrant(at(0)); dial.onResponderMove(at(88)); dial.onResponderRelease(); await app.release();
  expect(app.props.verified).toBe(true); expect(text(app.render())).toContain('90% not confirmed');
  expect(app.announcements).toEqual([]);
});

test('a rejected setter never confirms even if a matching value arrives independently', async () => {
  const app = fixture(); app.props.onCommit = async () => { throw new Error('write rejected'); };
  find(app.render(), node => node.props.accessibilityLabel === 'Increase brightness').props.onPress();
  app.props.value = 51; await Promise.resolve(); app.render();
  expect(app.announcements).toEqual([]);
  expect(text(app.render())).toContain('51% not confirmed');
});

test('unverified white balance stays locked and an explicit verified reread signals readback without extra copy', async () => {
  const app = fixture('temperature'); app.props.verified = false;
  expect(app.input().onStartShouldSetResponder()).toBe(false); expect(text(app.render())).toContain('Last reading · unconfirmed');
  expect(app.input().accessibilityLabel).toContain('Actual white balance: 4300 K. Unverified');
  expect(text(app.render())).not.toContain('Last read 4300 K');
  const read = find(app.render(), node => node.props.label === 'Read white balance again');
  read.props.onPress(); app.props.verified = true;
  await Promise.resolve(); await Promise.resolve(); app.render(); app.render();
  expect(app.announcements[0]).toContain('4300 K read from your light');
  expect(text(app.render())).not.toContain('confirmed');
});

test('a failed explicit read remains visible and never announces success', async () => {
  const app = fixture('temperature'); app.props.verified = false;
  app.props.onReadAgain = async () => { throw new Error('no reply'); };
  find(app.render(), node => node.props.label === 'Read white balance again').props.onPress();
  await Promise.resolve(); await Promise.resolve(); app.render(); app.render();
  expect(app.announcements).toEqual([]);
  expect(text(app.render())).toContain('Readback failed');
});

test('adjustment ghosts stay distinct while visible copy and opacity stay steady through native writes', async () => {
  for (const kind of ['brightness', 'temperature'] as const) {
    const app = fixture(kind); app.layout(340, 279);
    const baseline = app.render(), baselineText = text(baseline), baselinePaint = paint(baseline, kind);
    const input = app.input(); input.onResponderGrant(kind === 'brightness' ? at(0) : point(4, 120));
    input.onResponderMove(kind === 'brightness' ? at(88) : point(200, 120));
    let tree = app.render();
    expect(text(tree)).toBe(baselineText); expect(paint(tree, kind)).toEqual(baselinePaint);
    expect(find(tree, node => node.props.testID === `${kind === 'brightness' ? 'brightness' : 'white-balance'}-preview-tick`)).toBeDefined();
    expect(app.input().accessibilityValue.now).not.toBe(app.props.value); expect(app.writes).toEqual([]);
    input.onResponderRelease(); expect(app.writes).toHaveLength(1);
    app.props.working = true; app.props.verified = false; app.props.disabled = true;
    tree = app.render();
    expect(text(tree)).toBe(baselineText); expect(paint(tree, kind)).toEqual(baselinePaint);
    expect(app.input().accessibilityState).toEqual({ disabled: true, busy: true });
    expect(() => find(tree, node => node.type === 'ActivityIndicator')).toThrow();
    expect(() => find(tree, node => node.props.accessibilityLabel?.startsWith('Read '))).toThrow();
    // A promise can finish before the native operation gate; that is still not a completed failure.
    await app.release(); tree = app.render();
    expect(text(tree)).toBe(baselineText); expect(paint(tree, kind)).toEqual(baselinePaint);
    expect(app.announcements).toEqual([]);
    app.props.value = app.writes[0]!; app.props.working = false; app.props.verified = true; app.props.disabled = false;
    app.render(); tree = app.render();
    expect(paint(tree, kind)).toEqual(baselinePaint); expect(text(tree)).not.toMatch(/Preview|Setting|Reading|confirmed/);
    expect(app.announcements).toHaveLength(1);
  }
});

test('recovery copy appears after a settled failure and stays steady during an explicit reread', async () => {
  const app = fixture('temperature');
  let finishRead!: () => void;
  app.props.onReadAgain = () => new Promise<void>(resolve => { finishRead = resolve; });
  find(app.render(), node => node.props.accessibilityLabel === 'Increase white balance').props.onPress();
  app.props.working = true; app.props.verified = false; app.props.disabled = true;
  await app.release(); expect(text(app.render())).not.toContain('not confirmed');
  expect(text(app.render())).not.toContain('Read to unlock');
  app.props.working = false;
  let tree = app.render(); expect(text(tree)).toContain('4400 K not confirmed');
  const failedPaint = paint(tree, 'temperature');
  find(tree, node => node.props.label === 'Read white balance again').props.onPress();
  tree = app.render(); expect(text(tree)).toContain('4400 K not confirmed');
  expect(find(tree, node => node.props.label === 'Read white balance again').props.feedback).toBe('pending');
  expect(paint(tree, 'temperature')).toEqual(failedPaint);
  expect(app.input().accessibilityState).toEqual({ disabled: true, busy: true });
  app.props.value = 4400; app.props.verified = true; app.props.disabled = false;
  finishRead(); await Promise.resolve(); await Promise.resolve(); app.render(); tree = app.render();
  expect(text(tree)).not.toMatch(/confirmed|Read again|Reading|Read to unlock/);
  expect(paint(tree, 'temperature').input).toBe(1);
  expect(app.announcements).toEqual(['White balance 4400 K read from your light.']);
});

test('retained offline instruments keep their layout and paint while blocking writes without claiming verification', () => {
  for (const kind of ['brightness', 'temperature'] as const) {
    const app = fixture(kind);
    const baseline = app.render(), copy = text(baseline), surface = paint(baseline, kind);
    app.props.offline = true; app.props.verified = false; app.props.disabled = true;
    const offline = app.render();
    expect(text(offline)).toBe(copy); expect(paint(offline, kind)).toEqual(surface);
    expect(app.input().accessibilityState).toEqual({ disabled: true, busy: false });
    expect(app.input().accessibilityLabel).toContain('Unverified');
    expect(app.input().onStartShouldSetResponder()).toBe(false);
    app.input().onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
    expect(app.writes).toEqual([]); expect(app.announcements).toEqual([]);
    app.props.working = true; expect(text(app.render())).toBe(copy);
    app.props.offline = false; app.props.working = false; app.props.verified = true; app.props.disabled = false;
    expect(text(app.render())).toBe(copy); expect(paint(app.render(), kind)).toEqual(surface);
  }
});

test('shared recovery owns failure copy without changing the actual reading or unlocking the instrument', () => {
  for (const kind of ['brightness', 'temperature'] as const) {
    const app = fixture(kind);
    app.props.verified = false; app.props.disabled = true;
    expect(text(app.render())).toContain('Last reading · unconfirmed');
    app.props.recoveryVisible = true;
    expect(text(app.render())).not.toMatch(/Read to unlock|Read again|Last read/);
    expect(app.input().accessibilityLabel).toContain('Unverified');
    expect(app.input().accessibilityState.disabled).toBe(true);
    app.input().onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
    expect(app.writes).toEqual([]);
  }
});
