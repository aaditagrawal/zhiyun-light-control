import { expect, test } from 'bun:test';

type Node = { type: any; props: Record<string, any>; children: Node[] };
const element = (type: any, props: any, ...children: any[]): Node => ({ type, props: props ?? {}, children: children.flat(Infinity).filter(value => value && typeof value === 'object') });
const nodes = (node: Node): Node[] => [node, ...node.children.flatMap(nodes)];
const source = new Bun.Transpiler({ loader: 'tsx', tsconfig: { compilerOptions: { jsx: 'react', jsxFactory: 'element' } } })
  .transformSync((await Bun.file(new URL('./G60Artwork.tsx', import.meta.url)).text()).replace(/^import[\s\S]*?;\n/gm, '')).replace(/^export /gm, '');
function fixture() {
  const cells: any[] = []; let cursor = 0;
  const state = { currentState: 'active' }, releases: boolean[] = [];
  const useState = (initial: any) => { const at = cursor++; if (!(at in cells)) cells[at] = initial;
    return [cells[at], (next: any) => { cells[at] = typeof next === 'function' ? next(cells[at]) : next; }]; };
  const deps = { element, useState, useRef: (initial: any) => cells[cursor++] ??= { current: initial }, useCallback: (fn: any) => fn,
    memo: (fn: any) => fn, lazy: () => 'G60Inline', Suspense: 'Suspense', View: 'View', Image: 'Image', ModelRetry: 'ModelRetry',
    AppState: state, StyleSheet: { create: (value: any) => value }, require: (path: string) => path, Component: class {} };
  const Artwork = new Function(...Object.keys(deps), source+'\nreturn G60Artwork;')(...Object.values(deps));
  const props = { interactive: true, active: true, onInteractionChange: (active: boolean) => releases.push(active) };
  const render = () => { cursor = 0; return Artwork(props) as Node; };
  const child = () => nodes(render()).find(node => node.type === 'G60Inline')!;
  const retry = () => nodes(render()).find(node => node.type === 'ModelRetry');
  const generation = () => nodes(render()).find(node => node.type?.name === 'InlineBoundary')!.props.key;
  return { props, state, releases, render, child, retry, generation,
    moduleFailure: () => nodes(render()).find(node => node.type?.name === 'InlineBoundary')!.props.onFail() };
}

test('healthy artwork has no utility controls; failed module and renderer share a guarded retry', () => {
  for (const moduleFailure of [false, true]) {
    const app = fixture(); expect(app.retry()).toBeUndefined();
    if (moduleFailure) app.moduleFailure(); else app.child().props.onStatusChange('error');
    expect(app.retry()!.props.pending).toBe(false);
    const before = app.generation(), press = app.retry()!.props.onPress;
    press(); press();
    expect(app.generation()).toBe(before + 1);
    expect(app.retry()!.props.pending).toBe(true);
    expect(app.releases).toContain(false);
    app.child().props.onStatusChange('ready');
    expect(app.retry()).toBeUndefined();
    app.child().props.onStatusChange('error'); app.retry()!.props.onPress();
    expect(app.generation()).toBe(before + 2);
    app.child().props.onStatusChange('error');
    expect(app.retry()!.props.pending).toBe(false);
  }
});

test('offscreen/background retries cannot start work, and static artwork never gains a retry', () => {
  const app = fixture(); app.moduleFailure(); const before = app.generation();
  app.props.active = false; app.retry()!.props.onPress(); expect(app.generation()).toBe(before);
  app.props.active = true; app.state.currentState = 'background'; app.retry()!.props.onPress(); expect(app.generation()).toBe(before);
  app.state.currentState = 'active'; app.props.interactive = false; expect(app.retry()).toBeUndefined();
});
