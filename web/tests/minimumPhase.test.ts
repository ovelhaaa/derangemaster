import { test,expect } from 'vitest';
import { cabinetReport } from '../src/analysis/cabinetReport';
test('cepstral cabinets preserve reference passband and concentrate early energy',()=>{
 const rows=cabinetReport();expect(rows).toHaveLength(4);
 const balanced=rows.find(r=>r.kind==='balanced')!;
 expect(balanced.max_reference_passband_difference_db).toBeLessThan(.2);
 expect(balanced.centroid_samples).toBeLessThan(100);expect(balanced.t50_samples).toBeLessThan(100);
 expect(rows.every(r=>r.impulse.every(Number.isFinite))).toBe(true);
});
