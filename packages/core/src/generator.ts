import type { DpdBucket, MonthPoint, PortfolioSnapshot, Segment } from './types.js';
import { DPD_BUCKETS } from './types.js';

/**
 * Fecha de los datos: el parquet LendingClub se descargó y se agregó
 * el 2026-12-04. No es una fecha de generación: es la fecha del corte
 * de datos reales que el snapshot embebe.
 */
export const DATA_DATE = '2026-12-04';

/** Meses del snapshot: vintages de abr 2017 a mar 2018. */
export const SNAPSHOT_MONTHS: { month: string; label: string }[] = [
  { month: '2017-04', label: 'Apr 2017' },
  { month: '2017-05', label: 'May 2017' },
  { month: '2017-06', label: 'Jun 2017' },
  { month: '2017-07', label: 'Jul 2017' },
  { month: '2017-08', label: 'Aug 2017' },
  { month: '2017-09', label: 'Sep 2017' },
  { month: '2017-10', label: 'Oct 2017' },
  { month: '2017-11', label: 'Nov 2017' },
  { month: '2017-12', label: 'Dec 2017' },
  { month: '2018-01', label: 'Jan 2018' },
  { month: '2018-02', label: 'Feb 2018' },
  { month: '2018-03', label: 'Mar 2018' },
];

interface SegmentSpec {
  id: string;
  name: string;
  accounts: number;
  exposure: number;
  pd: number;
  lgd: number;
  /** Exposición por bucket, en USD: [0, 1-29, 30-59, 60-89, 90+]. Suma = exposure. */
  bucketExposure: [number, number, number, number, number];
}

/**
 * Los 7 grados LendingClub, medidos sobre los 50,000 préstamos
 * completos (sin muestreo). EAD = funded_amnt; PD = tasa de
 * incumplimiento observada (Charged Off / Default / "Does not meet
 * the credit policy. Status:Charged Off"); LGD = LGD primaria,
 * sum(max(funded_amnt - total_pymnt, 0)) / sum(funded_amnt) sobre
 * los préstamos incumplidos del grado.
 *
 * Por qué la LGD primaria ronda el 45% y no el 92% que daría mirar
 * solo las recoveries: un préstamo personal sin garantía no deja
 * nada que embargar. Lo que el acreditado ya pagó (total_pymnt, que
 * incluye lo recuperado después del castigo) es lo único que vuelve;
 * el resto del saldo es pérdida. La LGD que mira solo recoveries
 * ignora los pagos que el acreditado hizo antes de dejar de pagar,
 * así que infla la pérdida. La primaria mira el agujero que queda.
 *
 * Por qué la PD crece de A a G sin excepción: el grado ES el orden
 * del riesgo. LendingClub cobra más caro justo a quien más incumple;
 * si la PD no fuera monótona, el precio estaría mal puesto.
 *
 * Por qué el bucket 60–89 es cero en los siete grados: una foto
 * fija no puede decir cuánto tiempo lleva un crédito en un bucket.
 * El corte no distingue un crédito con 60 días de atraso de uno con
 * 89; esa edad solo se ve siguiendo el crédito mes a mes, y aquí no
 * hay película, solo una fotografía. Es cero por construcción, no
 * porque no exista mora de esa edad.
 */
const SEGMENT_SPECS: SegmentSpec[] = [
  {
    id: 'grade-a',
    name: 'Grade A',
    accounts: 8679,
    exposure: 120_450_550,
    pd: 0.060145,
    lgd: 0.439452,
    bucketExposure: [112_518_225, 253_850, 511_300, 0, 7_167_175],
  },
  {
    id: 'grade-b',
    name: 'Grade B',
    accounts: 14483,
    exposure: 190_635_800,
    pd: 0.128219,
    lgd: 0.455507,
    bucketExposure: [162_742_775, 1_045_950, 1_940_450, 0, 24_906_625],
  },
  {
    id: 'grade-c',
    name: 'Grade C',
    accounts: 14209,
    exposure: 202_301_675,
    pd: 0.219086,
    lgd: 0.467073,
    bucketExposure: [150_888_025, 2_258_900, 3_971_875, 0, 45_182_875],
  },
  {
    id: 'grade-d',
    name: 'Grade D',
    accounts: 7489,
    exposure: 113_781_100,
    pd: 0.294832,
    lgd: 0.46533,
    bucketExposure: [75_664_475, 1_160_175, 2_027_250, 0, 34_929_200],
  },
  {
    id: 'grade-e',
    name: 'Grade E',
    accounts: 3626,
    exposure: 65_421_175,
    pd: 0.372311,
    lgd: 0.454155,
    bucketExposure: [38_580_350, 837_000, 1_417_575, 0, 24_586_250],
  },
  {
    id: 'grade-f',
    name: 'Grade F',
    accounts: 1166,
    exposure: 21_931_000,
    pd: 0.428816,
    lgd: 0.487416,
    bucketExposure: [11_461_050, 314_100, 541_750, 0, 9_614_100],
  },
  {
    id: 'grade-g',
    name: 'Grade G',
    accounts: 348,
    exposure: 7_027_450,
    pd: 0.439655,
    lgd: 0.467932,
    bucketExposure: [3_616_975, 96_600, 260_275, 0, 3_053_600],
  },
];

/**
 * Matriz base de transición de Markov entre buckets DPD.
 * Fila = bucket origen, columna = bucket destino. Cada fila suma 1.
 * La mayoría de la cartera se queda en su bucket; hay migración hacia
 * adelante (deterioro) y una parte se cura hacia buckets mejores.
 *
 * SUPUESTO CALIBRADO, NO TASAS OBSERVADAS: de un solo corte no se
 * puede ver cómo migran los créditos de un mes al siguiente — para
 * eso haría falta seguir a cada préstamo en el tiempo, y el archivo
 * es una fotografía, no una película. Esta matriz dice cómo se
 * movería la cartera si el mundo se comportara como suponemos; nunca
 * debe presentarse como roll rates medidos.
 */
const BASE_TRANSITION: number[][] = [
  [0.94, 0.045, 0.01, 0.003, 0.002],
  [0.38, 0.42, 0.13, 0.04, 0.03],
  [0.12, 0.28, 0.36, 0.15, 0.09],
  [0.06, 0.1, 0.24, 0.34, 0.26],
  [0.03, 0.02, 0.05, 0.14, 0.76],
];

function buildSegments(): Segment[] {
  return SEGMENT_SPECS.map((spec) => {
    const bucketExposure = {} as Record<DpdBucket, number>;
    DPD_BUCKETS.forEach((bucket, i) => {
      bucketExposure[bucket] = spec.bucketExposure[i];
    });
    // Las etapas IFRS 9 salen de los mismos buckets: al corriente es
    // etapa 1, la mora temprana (1–89 DPD) es el deterioro
    // significativo (etapa 2) y lo castigado es etapa 3. Al derivarlas
    // de los buckets, suman 1 por construcción.
    const stage1 = spec.bucketExposure[0] / spec.exposure;
    const stage2 =
      (spec.bucketExposure[1] + spec.bucketExposure[2] + spec.bucketExposure[3]) /
      spec.exposure;
    const stage3 = spec.bucketExposure[4] / spec.exposure;
    return {
      id: spec.id,
      name: spec.name,
      accounts: spec.accounts,
      exposure: spec.exposure,
      pd: spec.pd,
      lgd: spec.lgd,
      bucketExposure,
      ifrs9: { stage1, stage2, stage3 },
    };
  });
}

/**
 * Serie mensual por vintage: cada punto es una cosecha — los
 * préstamos originados ese mes, con su propia PD y LGD primaria
 * (EL = PD x LGD x EAD de esa cosecha). La morosidad y el NPL son
 * exposición observada en esos buckets sobre la exposición de la
 * cosecha. Las cosechas de 2018 llevan pocos meses de vida: su PD
 * todavía no está sazonada, así que se lee baja por juventud, no por
 * mejor calidad.
 */
const MONTHLY_VINTAGE: MonthPoint[] = [
  { month: '2017-04', label: 'Apr 2017', exposure: 7_707_275, expectedLoss: 1_073_542, delinquencyRate: 0.27137, nplRate: 0.233114 },
  { month: '2017-05', label: 'May 2017', exposure: 9_463_800, expectedLoss: 1_291_169, delinquencyRate: 0.281245, nplRate: 0.237811 },
  { month: '2017-06', label: 'Jun 2017', exposure: 8_256_600, expectedLoss: 1_224_826, delinquencyRate: 0.326799, nplRate: 0.268676 },
  { month: '2017-07', label: 'Jul 2017', exposure: 8_326_275, expectedLoss: 1_319_368, delinquencyRate: 0.293787, nplRate: 0.242263 },
  { month: '2017-08', label: 'Aug 2017', exposure: 8_470_000, expectedLoss: 1_184_488, delinquencyRate: 0.278515, nplRate: 0.218849 },
  { month: '2017-09', label: 'Sep 2017', exposure: 7_915_425, expectedLoss: 1_326_098, delinquencyRate: 0.320134, nplRate: 0.247763 },
  { month: '2017-10', label: 'Oct 2017', exposure: 7_587_225, expectedLoss: 1_106_514, delinquencyRate: 0.315639, nplRate: 0.238546 },
  { month: '2017-11', label: 'Nov 2017', exposure: 7_336_300, expectedLoss: 1_025_908, delinquencyRate: 0.298458, nplRate: 0.226708 },
  { month: '2017-12', label: 'Dec 2017', exposure: 6_464_725, expectedLoss: 849_000, delinquencyRate: 0.280507, nplRate: 0.18688 },
  { month: '2018-01', label: 'Jan 2018', exposure: 6_194_475, expectedLoss: 705_399, delinquencyRate: 0.25007, nplRate: 0.163993 },
  { month: '2018-02', label: 'Feb 2018', exposure: 4_384_800, expectedLoss: 391_935, delinquencyRate: 0.206486, nplRate: 0.130046 },
  { month: '2018-03', label: 'Mar 2018', exposure: 4_555_775, expectedLoss: 568_776, delinquencyRate: 0.303527, nplRate: 0.188278 },
];

/**
 * Devuelve el snapshot de la cartera real LendingClub.
 * Sin semilla y sin jitter: los datos reales no cambian entre
 * ejecuciones. La función ya no acepta semilla — antes la tenía
 * porque el portafolio era sintético y reproducible por semilla; con
 * datos reales la semilla no tiene nada que reproducir.
 */
export function generatePortfolioSnapshot(): PortfolioSnapshot {
  return {
    generatedAt: `${DATA_DATE}T00:00:00.000Z`,
    currency: 'USD',
    months: SNAPSHOT_MONTHS.map((m) => m.month),
    segments: buildSegments(),
    transitionMatrix: BASE_TRANSITION.map((row) => [...row]),
    monthly: MONTHLY_VINTAGE.map((m) => ({ ...m })),
  };
}
