export type ShowcaseCommand = 'front' | 'back' | 'reset' | 'spin' | 'pause' | 'resume' | 'dispose';
export const SHOWCASE_ASSET_URL = 'file:///android_asset/lighttime-showcase.html';
/** The only document variants: fullscreen or transparent inline, each with an optional reduced-motion start. */
export const SHOWCASE_VARIANTS = ['', '#reduce-motion', '#inline', '#inline-reduce-motion'] as const;
export const SHOWCASE_LOAD_PHASES = ['bootstrap', 'renderer', 'model', 'materials', 'rig', 'compiled'] as const;
export type ShowcaseEvent = { type: 'ready' | 'interaction' | 'error' | 'expand' } | { type: 'state'; spinning: boolean }
  | { type: 'gesture'; active: boolean }
  | { type: 'progress'; phase: typeof SHOWCASE_LOAD_PHASES[number] };

export function showcaseUri({ inline = false, reducedMotion = false }: { inline?: boolean; reducedMotion?: boolean }): string {
  return SHOWCASE_ASSET_URL + (inline ? reducedMotion ? '#inline-reduce-motion' : '#inline' : reducedMotion ? '#reduce-motion' : '');
}

/** The viewer is bundled locally. Accept only its small, known status messages. */
export function parseShowcaseEvent(raw: string): ShowcaseEvent | null {
  if (raw.length > 1024) return null;
  try {
    const event: unknown = JSON.parse(raw);
    if (!event || typeof event !== 'object' || !('type' in event)) return null;
    if (event.type === 'ready' || event.type === 'interaction' || event.type === 'error' || event.type === 'expand') return { type: event.type };
    if (event.type === 'gesture' && 'active' in event && typeof event.active === 'boolean') {
      return { type: 'gesture', active: event.active };
    }
    if (event.type === 'progress' && 'phase' in event && typeof event.phase === 'string'
      && SHOWCASE_LOAD_PHASES.includes(event.phase as typeof SHOWCASE_LOAD_PHASES[number])) {
      return { type: 'progress', phase: event.phase as typeof SHOWCASE_LOAD_PHASES[number] };
    }
    if (event.type === 'state' && 'spinning' in event && typeof event.spinning === 'boolean') {
      return { type: 'state', spinning: event.spinning };
    }
  } catch { /* A malformed page message never becomes a native action. */ }
  return null;
}

export function showcaseCommandScript(action: ShowcaseCommand): string {
  return `window.G60Showcase?.command(${JSON.stringify(action)});true;`;
}

export type LampPreview = { brightness: number; cct: number };

/** Serialize numbers only. Viewer messages cannot call the BLE controller. */
export function lampPreviewScript({ brightness, cct }: LampPreview): string | null {
  if (!Number.isFinite(brightness) || !Number.isFinite(cct)) return null;
  return `window.G60Showcase?.light(${brightness},${cct});true;`;
}

export function isShowcaseNavigation(url: string): boolean {
  return url === 'about:blank' || SHOWCASE_VARIANTS.some(variant => url === SHOWCASE_ASSET_URL + variant);
}

type Touch = { identifier: string | number };

/**
 * Holds a parent scroll view while any finger rests on an inline model. A lone
 * new finger discards stale touches, so a missed end event cannot keep the
 * page locked past the next gesture.
 */
export class TouchLock {
  private readonly touches = new Set<string>();
  private locked = false;
  private pageActive = false;

  constructor(private readonly notify: (locked: boolean) => void) {}

  get active() { return this.locked; }

  start(changed: readonly Touch[], total: number) {
    if (total <= 1) this.touches.clear();
    for (const touch of changed) this.touches.add(String(touch.identifier));
    this.set(true);
  }

  end(changed: readonly Touch[], remaining: number) {
    for (const touch of changed) this.touches.delete(String(touch.identifier));
    if (remaining === 0) this.touches.clear();
    if (this.touches.size === 0 && !this.pageActive) this.release();
  }

  /** Page pointer events back up native bubbling; its final end also clears a missed native end. */
  page(active: boolean) {
    this.pageActive = active;
    if (active) this.set(true);
    else this.release();
  }

  release() {
    this.touches.clear();
    this.pageActive = false;
    this.set(false);
  }

  private set(next: boolean) {
    if (this.locked === next) return;
    this.locked = next;
    this.notify(next);
  }
}

/** Two short, nearby one-pointer taps. Travel, a second finger or cancellation breaks the sequence. */
export class DoubleTapGesture {
  private readonly contacts = new Map<number, { x: number; y: number; at: number; valid: boolean }>();
  private previous: { x: number; y: number; at: number } | null = null;
  private multiple = false;

  down(id: number, x: number, y: number, at: number) {
    if (this.contacts.size) {
      this.multiple = true;
      this.previous = null;
      for (const contact of this.contacts.values()) contact.valid = false;
    }
    this.contacts.set(id, { x, y, at, valid: !this.multiple });
  }

  move(id: number, x: number, y: number) {
    const contact = this.contacts.get(id);
    if (contact && Math.hypot(x - contact.x, y - contact.y) > 10) {
      contact.valid = false;
      this.previous = null;
    }
  }

  up(id: number, x: number, y: number, at: number): boolean {
    this.move(id, x, y);
    const contact = this.contacts.get(id);
    if (!contact) return false;
    this.contacts.delete(id);
    if (this.multiple || this.contacts.size) {
      if (!this.contacts.size) this.multiple = false;
      this.previous = null;
      return false;
    }
    if (!contact.valid || at < contact.at || at - contact.at > 220) {
      this.previous = null;
      return false;
    }
    const previous = this.previous;
    this.previous = null;
    if (previous && contact.at >= previous.at && at - previous.at <= 300
      && Math.hypot(x - previous.x, y - previous.y) <= 24) return true;
    this.previous = { x, y, at };
    return false;
  }

  cancel() {
    this.contacts.clear();
    this.previous = null;
    this.multiple = false;
  }
}
