// Provisional musical anchors; resistance remains the sole persisted value.
export const CHARACTER_ANCHORS = [[0, 0], [15, 47], [30, 100], [50, 220], [75, 470], [100, 1000]] as const;
function interpolate(value: number, inverse: boolean): number {
  if (!Number.isFinite(value)) throw new RangeError('Character requires a finite value');
  const x = inverse ? 1 : 0, y = inverse ? 0 : 1;
  const v = Math.max(0, Math.min(inverse ? 1000 : 100, value));
  for (let i = 1; i < CHARACTER_ANCHORS.length; i++) {
    const a = CHARACTER_ANCHORS[i - 1], b = CHARACTER_ANCHORS[i];
    if (v <= b[x]) return a[y] + (b[y] - a[y]) * (v - a[x]) / (b[x] - a[x]);
  }
  return inverse ? 100 : 1000;
}
export const characterToOhms = (percent: number): number => interpolate(percent, false);
// Display clamps only. Never write this projection back into an imported config.
export const ohmsToCharacter = (ohms: number): number => interpolate(ohms, true);
