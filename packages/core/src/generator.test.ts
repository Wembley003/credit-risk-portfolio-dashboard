import { describe, expect, it } from 'vitest';
import { generatePortfolioSnapshot } from './generator.js';
import {
  delinquencyRate,
  isValidTransitionMatrix,
  lateOnlyRate,
  nplRate,
  totalExpectedLoss,
  totalExposure,
  weightedLgd,
  weightedPd,
} from './metrics.js';
import { DPD_BUCKETS } from './types.js';

describe('generatePortfolioSnapshot', () => {
  it('es determinista y no depende de ninguna semilla: los datos son reales', () => {
    // El snapshot ya no acepta semilla: dos llamadas devuelven el
    // mismo portafolio porque los números vienen del parquet
    // LendingClub, no de un generador aleatorio.
    const a = generatePortfolioSnapshot();
    const b = generatePortfolioSnapshot();
    expect(a).toEqual(b);
  });

  it('tiene 7 grados (A–G) y 12 meses vintage', () => {
    const snapshot = generatePortfolioSnapshot();
    expect(snapshot.segments).toHaveLength(7);
    expect(snapshot.segments.map((s) => s.id)).toEqual([
      'grade-a',
      'grade-b',
      'grade-c',
      'grade-d',
      'grade-e',
      'grade-f',
      'grade-g',
    ]);
    expect(snapshot.monthly).toHaveLength(12);
    expect(snapshot.months).toHaveLength(12);
    expect(snapshot.months[0]).toBe('2017-04');
    expect(snapshot.months[11]).toBe('2018-03');
    expect(snapshot.currency).toBe('USD');
  });

  it('la exposición por bucket suma la exposición del segmento', () => {
    const snapshot = generatePortfolioSnapshot();
    for (const segment of snapshot.segments) {
      const sum = DPD_BUCKETS.reduce((acc, b) => acc + segment.bucketExposure[b], 0);
      expect(sum).toBe(segment.exposure);
    }
  });

  it('el bucket 60–89 es cero por construcción en todos los grados', () => {
    const snapshot = generatePortfolioSnapshot();
    for (const segment of snapshot.segments) {
      expect(segment.bucketExposure['60-89']).toBe(0);
    }
  });

  it('las etapas IFRS 9 suman 1 por segmento', () => {
    const snapshot = generatePortfolioSnapshot();
    for (const segment of snapshot.segments) {
      const sum = segment.ifrs9.stage1 + segment.ifrs9.stage2 + segment.ifrs9.stage3;
      expect(sum).toBeCloseTo(1, 6);
    }
  });

  it('reproduce las cifras de la cartera real LendingClub', () => {
    const snapshot = generatePortfolioSnapshot();
    // 50,000 préstamos, EAD = funded_amnt.
    expect(snapshot.segments.reduce((a, s) => a + s.accounts, 0)).toBe(50_000);
    expect(totalExposure(snapshot.segments)).toBe(721_548_750);
    // EL = Σ PD x LGD primaria x EAD. La LGD va con 6 decimales, así
    // que el total se mueve ~$94 respecto al cálculo con precisión
    // completa ($67,720,633): tolerancia de $500.
    expect(totalExpectedLoss(snapshot.segments)).toBeCloseTo(67_720_633, -3);
    // PD ponderada por exposición 20.29%; LGD primaria ponderada 45.86%.
    expect(weightedPd(snapshot.segments)).toBeCloseTo(0.2029, 4);
    expect(weightedLgd(snapshot.segments)).toBeCloseTo(0.4586, 4);
  });

  it('la PD crece de A a G: el grado ordena el riesgo', () => {
    const snapshot = generatePortfolioSnapshot();
    const pds = snapshot.segments.map((s) => s.pd);
    for (let i = 1; i < pds.length; i++) {
      expect(pds[i]).toBeGreaterThan(pds[i - 1]);
    }
  });

  it('la matriz de transición es válida y la morosidad está en rango', () => {
    const snapshot = generatePortfolioSnapshot();
    expect(isValidTransitionMatrix(snapshot.transitionMatrix)).toBe(true);
    const rate = delinquencyRate(snapshot.segments);
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.25);
    // La morosidad DPD 30+ incluye lo castigado (90+): la mora
    // vigente, sin castigados, es solo el 2.31%.
    expect(lateOnlyRate(snapshot.segments)).toBeCloseTo(0.0231, 4);
    expect(nplRate(snapshot.segments)).toBeCloseTo(0.2071, 4);
  });

  it('la serie mensual vintage es consistente', () => {
    const snapshot = generatePortfolioSnapshot();
    for (const point of snapshot.monthly) {
      expect(point.exposure).toBeGreaterThan(0);
      expect(point.expectedLoss).toBeGreaterThan(0);
      expect(point.delinquencyRate).toBeGreaterThan(0);
      expect(point.delinquencyRate).toBeLessThan(0.35);
      expect(point.nplRate).toBeLessThan(point.delinquencyRate);
    }
  });
});
