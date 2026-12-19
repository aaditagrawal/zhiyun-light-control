// TLA-ts does not model the host clock, URL parsing or AbortSignal listeners.
// Model only the default bridge origin and calls that finish before the deadline.
globalThis.URL = class {
  protocol = 'http:';
  href = 'http://127.0.0.1:8877/';
} as unknown as typeof URL;
globalThis.setTimeout = (() => 1) as unknown as typeof setTimeout;
globalThis.clearTimeout = () => {};
globalThis.AbortController = class {
  private listeners = new Set<() => void>();
  signal = {
    aborted: false,
    addEventListener: (_: string, listener: () => void) => this.listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => this.listeners.delete(listener),
  };
  abort() {
    if (this.signal.aborted) return;
    this.signal.aborted = true;
    for (const listener of this.listeners) listener();
    this.listeners.clear();
  }
} as unknown as typeof AbortController;

export function json(value: unknown): Response {
  return { ok: true, json: async () => value } as Response;
}
