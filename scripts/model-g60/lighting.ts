/** The preview uses artistic sRGB stops, not a calibrated reading. */
const stops = [
  [2700, 255, 134, 46], [3200, 255, 166, 84], [3800, 255, 198, 136],
  [4400, 255, 224, 188], [5000, 255, 241, 226], [5600, 232, 239, 255],
  [6500, 164, 200, 255],
] as const;

export function tint(kelvin: number): [number, number, number] {
  const value = Math.min(6500, Math.max(2700, Number.isFinite(kelvin) ? kelvin : 4300));
  const upper = Math.max(1, stops.findIndex(([limit]) => value <= limit));
  const start = stops[upper - 1]!, end = stops[upper]!;
  const t = (value - start[0]) / (end[0] - start[0]);
  const channel = (i: 1 | 2 | 3) => Math.round(start[i] + (end[i] - start[i]) * t);
  return [channel(1), channel(2), channel(3)];
}

export function previewLevel(brightness: number) {
  const amount = Math.min(100, Math.max(0, Number.isFinite(brightness) ? brightness : 0)) / 100;
  return amount === 0 ? 0 : 0.14 + 0.86 * amount ** 0.72;
}

/** Only the rotating, rigid model casts shadows. Camera and lamp changes do not move it. */
export function updateTurntable(
  table: { rotation: { y: number } },
  shadows: { autoUpdate: boolean },
  yaw: number,
  firstFrame: boolean,
) {
  shadows.autoUpdate = firstFrame || table.rotation.y !== yaw;
  table.rotation.y = yaw;
}
