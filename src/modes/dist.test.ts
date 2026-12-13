import { describe, it, expect } from 'vitest';
import { distCalc } from './dist';
import { normCD, invNorm, binomPD, binomCD, poissonPD, poissonCD, erf, erfc, phiInv, phi, lgamma } from '../math/stats';

const close = (a: number, b: number, rel = 1e-10) => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(1e-300, Math.abs(b)));

describe('manual examples', () => {
  it('DP Normal x=36, σ=2, μ=35 → 0.1760326634', () => {
    expect(distCalc('npd', { x: 36, σ: 2, μ: 35 }).toPrecision(10)).toBe('0.1760326634');
  });
  it('DP Binomial {10,11,12,13}, N=15, p=0.6 → 0.1859 0.1267 0.0633 0.0219 (truncated cells)', () => {
    const r = [10, 11, 12, 13].map(x => distCalc('bpd', { x, N: 15, p: 0.6 }));
    expect(r.map(v => Math.trunc(v * 1e4) / 1e4)).toEqual([0.1859, 0.1267, 0.0633, 0.0219]);
  });
});

describe('normal', () => {
  it('erf / erfc', () => {
    close(erf(0.5), 0.5204998778130465, 1e-14);
    close(erf(1), 0.8427007929497149, 1e-14);
    close(erf(3), 0.9999779095030014, 1e-14);
    close(erfc(5), 1.5374597944280349e-12, 1e-12);
    close(erfc(10), 2.088487583762545e-45, 1e-11);
    close(erf(-2), -0.9953222650189527, 1e-14);
  });
  it('DA Normal', () => {
    close(normCD(-1, 1, 1, 0), 0.6826894921370859, 1e-13);
    close(normCD(-1e99, 1.96, 1, 0), 0.9750021048517795, 1e-13);
    close(normCD(5, 1e99, 1, 0), 2.866515718791939e-7, 1e-10);
    close(distCalc('ncd', { Inf: 30, Sup: 40, σ: 5, μ: 35 }), 0.6826894921370859, 1e-12);
  });
  it('Normal Inversa', () => {
    close(invNorm(0.975, 1, 0), 1.959963984540054, 1e-13);
    close(invNorm(0.5, 2, 3), 3, 1e-15);
    close(invNorm(1e-10, 1, 0), -6.361340902404056, 1e-12);
    close(phi(phiInv(0.3)), 0.3, 1e-14);
    expect(() => invNorm(0, 1, 0)).toThrow();
    expect(() => invNorm(1, 1, 0)).toThrow();
    expect(() => invNorm(0.5, 0, 0)).toThrow();
  });
});

describe('binomial / Poisson', () => {
  it('lgamma', () => {
    close(lgamma(10), Math.log(362880), 1e-14);
    close(lgamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-14);
  });
  it('binomial', () => {
    close(binomCD(10, 15, 0.6), 0.7827722943498248 - 0.0000500000000000, 1e-4);
    // exact: Σ_{k≤10} C(15,k) .6^k .4^(15-k)
    let s = 0, c = 1;
    for (let k = 0; k <= 10; k++) { if (k) c = c * (15 - k + 1) / k; s += c * 0.6 ** k * 0.4 ** (15 - k); }
    close(binomCD(10, 15, 0.6), s, 1e-12);
    close(binomPD(0, 5, 0), 1);
    close(binomPD(5, 5, 1), 1);
    close(binomCD(3, 3, 0.2), 1);
    expect(() => binomPD(2.5, 5, 0.3)).toThrow();
    expect(() => binomPD(6, 5, 0.3)).toThrow();
    expect(() => binomPD(1, 5, 1.2)).toThrow();
  });
  it('large N uses incomplete beta consistently', () => {
    // symmetric: P(X ≤ n/2) for p=0.5 = 0.5 + pmf/2
    const N = 10000, pm = binomPD(5000, N, 0.5);
    close(binomCD(5000, N, 0.5), 0.5 + pm / 2, 1e-10);
  });
  it('Poisson', () => {
    close(poissonPD(3, 2.5), Math.exp(-2.5) * 2.5 ** 3 / 6, 1e-13);
    close(poissonCD(3, 2.5), Math.exp(-2.5) * (1 + 2.5 + 2.5 ** 2 / 2 + 2.5 ** 3 / 6), 1e-13);
    // large x path agrees with the summation path
    let s = 0;
    for (let k = 0; k <= 3000; k++) s += poissonPD(k, 3000);
    close(poissonCD(3000, 3000), s, 1e-9);
    expect(() => poissonPD(1, 0)).toThrow();
    expect(() => poissonPD(-1, 2)).toThrow();
  });
});
