/** Allow float32 noise on positive targets. Soft off requires zero output. */
export function matchesBrightness(actual: number, target: number): boolean {
  return target === 0 ? actual === 0 : Math.abs(actual - target) <= 0.01;
}
