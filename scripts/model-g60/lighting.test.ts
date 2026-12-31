import { expect, test } from 'bun:test';
import { previewLevel, tint, updateTurntable } from './lighting';

test('the first frame and every yaw change refresh shadows, including tiny turns', () => {
  const table = { rotation: { y: 0 } }, shadows = { autoUpdate: false };
  const frames = [0, 0, 1e-9, 1e-9, Math.PI, Math.PI, 0].map((yaw, frame) => {
    updateTurntable(table, shadows, yaw, frame === 0);
    expect(table.rotation.y).toBe(yaw);
    return shadows.autoUpdate;
  });
  expect(frames).toEqual([true, false, true, false, true, false, true]);
});

test('lamp preview preserves off, saturates inputs and interpolates color', () => {
  expect(previewLevel(-1)).toBe(0);
  expect(previewLevel(NaN)).toBe(0);
  expect(previewLevel(101)).toBe(1);
  expect(previewLevel(1)).toBeGreaterThan(0);
  expect(tint(2000)).toEqual([255, 134, 46]);
  expect(tint(2950)).toEqual([255, 150, 65]);
  expect(tint(7000)).toEqual([164, 200, 255]);
  expect(tint(NaN)).toEqual(tint(4300));
});
