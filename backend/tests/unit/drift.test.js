const { psi, binIndex } = require('../../src/services/driftService');

describe('drift PSI', () => {
  it('bins by number of cut points strictly below the value (matches ml/src/reference.py)', () => {
    const cuts = [1, 5, 10];
    expect([0, 1, 1.01, 5, 7, 10, 11].map((v) => binIndex(cuts, v))).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it('is ~0 for identical distributions and grows with shift', () => {
    const p = [0.25, 0.25, 0.25, 0.25];
    expect(psi(p, p)).toBeCloseTo(0, 6);
    const small = psi(p, [0.3, 0.25, 0.25, 0.2]);
    const big = psi(p, [0.7, 0.1, 0.1, 0.1]);
    expect(small).toBeLessThan(0.1);
    expect(big).toBeGreaterThan(0.25);
  });

  it('handles empty bins without blowing up', () => {
    expect(Number.isFinite(psi([0.5, 0.5, 0], [0, 0.5, 0.5]))).toBe(true);
  });
});
