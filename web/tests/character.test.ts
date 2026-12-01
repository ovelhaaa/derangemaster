import { describe, it, expect } from 'vitest';
import { CHARACTER_ANCHORS, characterToOhms, ohmsToCharacter } from '../src/state/character';
describe('physical Character representation', () => {
  it('preserves exact anchors and monotonic round trips', () => {
    for (const [p,r] of CHARACTER_ANCHORS) expect(characterToOhms(p)).toBe(r);
    let previous = -1;
    for (let i=0;i<=10000;i++) {
      const p=i/100, r=characterToOhms(p);
      expect(r).toBeGreaterThan(previous); previous=r;
      expect(ohmsToCharacter(r)).toBeCloseTo(p,10);
    }
    for (const r of [10,22,33,68,150,330,680,999.123]) expect(characterToOhms(ohmsToCharacter(r))).toBeCloseTo(r,10);
  });
  it('projects out-of-range values without mutating physical data', () => {
    const legacy={bypassOhms:2200};
    expect(ohmsToCharacter(legacy.bypassOhms)).toBe(100);
    expect(legacy.bypassOhms).toBe(2200);
    expect(characterToOhms(0)).toBe(0);
    expect(()=>characterToOhms(NaN)).toThrow();
  });
});
