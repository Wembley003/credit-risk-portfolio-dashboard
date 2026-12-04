# Credit Risk Portfolio Dashboard

> **Resultado:** EAD **$721,548,750 USD** · pérdida esperada EL = PD × LGD × EAD por segmento **$67,720,633** · PD 19.41% por conteo (20.29% ponderada por exposición) · morosidad DPD 30+ 22.19% (mora vigente 2.31%) · [tablero en vivo](https://wembley003.github.io/credit-risk-portfolio-dashboard/).

Tablero web de analítica de cartera de crédito, construido con **TypeScript, React + Vite y Recharts**, con una mini API en **Node/Express** y CI + despliegue continuo a **GitHub Pages** con GitHub Actions.

**En vivo:** https://wembley003.github.io/credit-risk-portfolio-dashboard/

**Autor:** Wembley Emmanuel Ibarra Tepato — [github.com/Wembley003](https://github.com/Wembley003)

## Qué muestra

- **Resumen de cartera:** exposición total (EAD), pérdida esperada **EL = PD × LGD × EAD**, PD ponderada, morosidad (DPD 30+) y mora vigente (Late/Grace, sin castigados) y cartera vencida (90+).
- **Evolución mensual por vintage** (abr 2017 – mar 2018) de la pérdida esperada y la morosidad: cada punto es la cosecha de préstamos originados ese mes.
- **Pérdida esperada por grado** (LendingClub A–G) y distribución de la exposición por bucket de morosidad (0, 1–29, 30–59, 60–89, 90+ DPD).
- **Matriz de transición de Markov** (roll rates) entre buckets de morosidad — supuesto calibrado, no tasas observadas (ver Limitaciones).
- **Detalle por grado**, con etapas IFRS 9.
- Capa de datos con **carga asíncrona** y estados de *loading* / *error* (con `?demo=error` se puede ver el estado de error).

## Datos

**Datos reales: LendingClub, 50,000 préstamos personales sin garantía, 2007–2018.** Espejo de Hugging Face [`zyplai/stabilization-uplift`](https://huggingface.co/datasets/zyplai/stabilization-uplift) (`lending_club/train.parquet`), descargado el 4 dic 2026: 50,000 filas × 112 columnas, `issue_d` de 2007-07 a 2018-03, SHA-256 `5780cb1819e822325946db81ad2280e6bbab92c1c0412e9ac4d5f234d4eb69ab`. Los agregados del tablero se calcularon sobre los 50,000 préstamos completos, sin muestreo.

**Definiciones** (las mismas del resto del programa de riesgo de crédito):

- **Incumplimiento (default)** = `loan_status` en {Charged Off, Default, "Does not meet the credit policy. Status:Charged Off"} → 9,703 préstamos (19.41% por conteo).
- **PD** = tasa de incumplimiento observada por grado (incumplidos / cuentas). Ponderada por exposición: 20.29%.
- **LGD primaria** = Σ max(`funded_amnt` − `total_pymnt`, 0) / Σ `funded_amnt` sobre los préstamos **incumplidos** del grado: lo que quedó sin pagar de lo que se prestó. A nivel de cartera es 46.26% (45.86% ponderada por exposición). Es el estándar compartido con los demás repos del programa.
- **EL** = PD × LGD × EAD por grado; el tablero muestra el total Σ-grado, **$67,720,633**. A nivel de cartera (PD × LGD × EAD con las cifras agregadas) serían $64,776,961: difieren porque PD y LGD se correlacionan entre grados.
- **Variante secundaria — LGD solo-recoveries:** 1 − `recoveries` / `funded_amnt` sobre incumplidos = 92.10% (92.60% ponderada), EL Σ-grado $134,845,541. Esa variante mira solo lo recuperado por vía judicial e ignora los pagos que el acreditado hizo antes de dejar de pagar, así que sobreestima la pérdida; se documenta aquí para comparabilidad con el cálculo anterior, no es la cifra titular del tablero.
- **Buckets desde `loan_status`:** Fully Paid / Current → 0 DPD; In Grace Period / Late (16–30 days) → 1–29; Late (31–120 days) → 30–59; Charged Off / Default → 90+.
- **IFRS 9:** etapa 1 = exposición al corriente; etapa 2 = 1–29/30–59/60–89 (SICR); etapa 3 = 90+ (castigado).

| Grado | Cuentas | EAD (USD) | PD | LGD primaria | EL (USD) |
|---|---|---|---|---|---|
| A | 8,679 | 120,450,550 | 6.01% | 43.95% | 3,183,616 |
| B | 14,483 | 190,635,800 | 12.82% | 45.55% | 11,134,052 |
| C | 14,209 | 202,301,675 | 21.91% | 46.71% | 20,701,405 |
| D | 7,489 | 113,781,100 | 29.48% | 46.53% | 15,610,110 |
| E | 3,626 | 65,421,175 | 37.23% | 45.42% | 11,061,861 |
| F | 1,166 | 21,931,000 | 42.88% | 48.74% | 4,583,840 |
| G | 348 | 7,027,450 | 43.97% | 46.79% | 1,445,748 |
| **Total** | **50,000** | **721,548,750** | **19.41%** | **46.26%** | **67,720,633** |

La metodología (descomposición EL = PD × LGD × EAD, matrices de transición de Markov con `LAG()` en SQL, buckets DPD) es la misma del proyecto Python [credit-risk-portfolio-analytics](https://github.com/Wembley003/credit-risk-portfolio-analytics).

## Limitaciones (léelas antes de citar una cifra)

1. Préstamos personales **sin garantía**: no hay LTV, ni hipotecas, ni colateral. Ningún segmento es hipotecario.
2. Es el *train split* de 50,000 préstamos (2007–2018), no el archivo canónico completo de ~1.35 M de préstamos.
3. FICO es un rango (`fico_range_low` / `fico_range_high`), no un puntaje exacto.
4. Un solo corte: el **bucket 60–89 DPD es 0 por construcción** (la edad de la mora no se observa en una foto fija) y la morosidad DPD 30+ (22.19%) está dominada por exposición castigada en 90+ — por eso el tablero muestra junto a ella la **mora vigente (2.31%)**, que es el atraso vivo.
5. **La matriz de transición NO es observable de un solo corte.** Se mantiene como supuesto calibrado y se etiqueta como tal en el tablero y aquí: nunca son roll rates medidos.
6. Moneda **USD** (los préstamos LendingClub son en dólares).
7. Los vintages de 2018-01/02/03 están poco sazonados (pocos meses de desempeño): su PD observada todavía no está madura.

## Stack

| Parte | Tecnología |
| --- | --- |
| Front | TypeScript, React 19, Vite 7, Recharts 3 |
| Datos | Paquete `@credit-risk/core` (snapshot real LendingClub + métricas, con pruebas Vitest) |
| API | Node 22, Express 5, TypeScript (`apps/api`) |
| Calidad | Vitest, ESLint, GitHub Actions (CI) |
| Despliegue | GitHub Actions → GitHub Pages |

## Estructura

```text
apps/
  web/            # App React (Vite) — el tablero
  api/            # Mini API Express con los mismos datos
packages/
  core/           # Snapshot real LendingClub + métricas (EL, morosidad, roll rates) + pruebas
scripts/
  export_portfolio.py  # Excel (5 hojas + 2 pivotes), SQLite y CSV para Tableau
  pivot_table.py       # tablas dinámicas nativas de Excel (openpyxl)
  test_export.py / test_access.py / test_layers.py  # pruebas de Python (sin API)
access/           # .accdb real + CSV/schema + constructor (Jackcess)
sql/
  schema_access.sql    # DDL para Access (todo TEXT, como la SQLite)
.github/workflows/
  ci.yml          # build + lint + tests en cada push/PR
  deploy.yml      # build del front y despliegue a GitHub Pages
```

## Capas

Tres capas; Bronce/Plata/Oro **no** aplica aquí (no hay un ETL con
staging crudo → limpio → agregado: el snapshot son agregados reales
calculados fuera del repo y servidos tal cual, así que forzarlo sería ponerle nombres a
algo que no existe). El monorepo ya separa las capas por paquete:

- **Capa del cliente (presentación)** — `apps/web` (React: el tablero
  que el usuario ve y toca) y `apps/api` (Express: sirve el snapshot y
  los agregados). Ni la web ni la API tocan SQLite directo.
- **Capa de reglas de negocio** — `packages/core`: las fórmulas
  (EL = PD x LGD x EAD, PD/LGD ponderadas, morosidad, buckets, matriz
  de transición) y el snapshot real. Pura matemática sobre el
  snapshot que le pasan: no conoce el servidor ni la web.
- **Capa de consultas o análisis** — `scripts/export_portfolio.py`
  (del snapshot de la API a SQLite, Excel y CSV para Tableau) más
  `sql/schema_access.sql` y `access/`. La tecnología aquí es la API +
  Python, no SQL directo en la web: el script consume la API por HTTP,
  nunca importando su código. Las métricas y los agregados son el
  análisis.

Las pruebas de `scripts/test_layers.py` (4 pruebas) verifican que las
capas no se mezclen (análisis estático de imports en TypeScript y
Python).

## Correr en local

Requisitos: Node.js 20+ y npm.

```bash
# Instalar dependencias de todo el monorepo
npm install

# Front (http://localhost:5173)
npm run dev -w credit-risk-dashboard-web

# API (http://localhost:4000)
npm run dev -w credit-risk-api

# Build completo y pruebas
npm run build
npm test
```

La API expone: `GET /health`, `GET /api/portfolio`, `GET /api/summary`,
`GET /api/segments`, `GET /api/segments/:id`, `GET /api/transitions`,
`GET /api/monthly` y `GET /api/buckets`.

## Exportar el portafolio a Excel, SQLite y CSV (nuevo)

El tablero vive en el navegador, pero hay preguntas que se responden
mejor fuera de él. `scripts/export_portfolio.py` le pide el snapshot
a la API local — la misma que alimenta al tablero, así que los números
son idénticos a los de la pantalla — y lo deja en tres formatos:
un libro de Excel (`portfolio.xlsx`), una base SQLite
(`portfolio.sqlite`) y dos CSV listos para importar en Tableau
(`tableau_segmentos.csv`, `tableau_mensual.csv`). Lo de Tableau son
solo archivos que Tableau puede leer: no hay conector ni tablero
construido. La API tiene que estar corriendo.

```bash
npm run dev -w credit-risk-api   # terminal 1: la API en :4000
./scripts/export_portfolio.sh    # terminal 2: exporta a exports/
```

Las cifras se verifican solas: la exposición total del Excel tiene
que ser la misma que la del tablero ($721,548,750 USD) y la suma de
los buckets tiene que dar lo mismo. Las pruebas de Python viven en
`scripts/test_export.py` (7 pruebas, con datos de juguete que se
pueden verificar a mano), `scripts/test_access.py` (3 pruebas: el
volcado a Access y el .accdb real) y `scripts/test_layers.py`
(4 pruebas: las capas no se mezclan). Las dependencias de Python están en
`scripts/requirements.txt` (pandas, openpyxl, pytest).

## Tablas dinámicas y Access

El Excel lleva además dos **tablas dinámicas nativas**: «Dinámica por
segmento» (exposición, pérdida esperada y cuentas por segmento) y
«Dinámica por mes» (exposición, pérdida esperada y morosidad promedio
por mes —la morosidad se promedia, no se suma—). Son nativas
—definición, caché y registros dentro del `.xlsx`—, así que Excel las
filtra y recalcula al abrir; si una tabla está vacía, su pivote se
salta sin romper la exportación. El helper que las construye está en
`scripts/pivot_table.py` y se aplica dentro de `write_excel` antes de
que pandas cierre el libro.

Y hay una base **real** de Access en `access/credit-risk-dashboard.accdb`
(formato ACE14): las 5 tablas del portafolio con sus filas, lista para
abrir en Access. Se regenera con `./access/build_access.sh
exports/portfolio.sqlite credit-risk-dashboard.accdb` (vuelca a CSV +
schema con `dump_access.py`, construye con Jackcess en Java y verifica
con mdbtools); los detalles, la nota sobre subir el `.accdb` binario
por web y la advertencia honesta de que la SQLite guarda todo como
TEXT están en `access/README.md`. El DDL de referencia está en
`sql/schema_access.sql`.

## Despliegue

Cada push a `main` que toque `apps/web`, `packages/core` o el workflow de despliegue
ejecuta `.github/workflows/deploy.yml`: instala dependencias, construye el front y
publica `apps/web/dist` en GitHub Pages. La URL en vivo es
https://wembley003.github.io/credit-risk-portfolio-dashboard/.


---

## Contacto

¿Tienes una cartera de crédito y necesitas medir su riesgo? Ofrezco diagnóstico de riesgo de crédito y tableros Power BI para cajas populares, SOFOMs y fintechs: wembleibarra@gmail.com · [LinkedIn](https://www.linkedin.com/in/wembley-ibarra) · [github.com/Wembley003](https://github.com/Wembley003)
