// Shared by the Org Financials list (pages/recipients.tsx) and the per-organization
// pages (pages/orgs/[slug].tsx): data types, formatting, currency and inflation
// helpers, and the per-organization bar chart.
import React, { useRef, useState } from 'react';
import { FONT_FAMILY } from '@/lib/fonts';

// Annual average GBP/USD rates (source: Bank of England / FRED)
export const GBP_USD_RATES: Record<number, number> = {
  2010: 1.546, 2011: 1.604, 2012: 1.585, 2013: 1.564,
  2014: 1.648, 2015: 1.529, 2016: 1.355, 2017: 1.289,
  2018: 1.335, 2019: 1.277, 2020: 1.284, 2021: 1.376,
  2022: 1.237, 2023: 1.244, 2024: 1.281, 2025: 1.286,
};
export const GBP_USD_FALLBACK = 1.27;

// CPI multipliers to express nominal amounts in constant 2025 prices, indexed
// so the most recent full year = 1.0 (same convention as the grants database).
// US_CPI matches the grants DB's figures (BLS CPI-U All Items, 2025 avg ≈ 322.6
// vs 2024 ≈ 314.2 → +2.67%); UK_CPI (ONS CPI All Items 2015=100, 2025 avg 138.4
// vs 2024 133.9 → +3.36%) is used for GBP-denominated orgs so real values use the
// right index. 2026 is partial → held at 1.0.
export const US_CPI: Record<number, number> = {
  2010: 1.49, 2011: 1.45, 2012: 1.42, 2013: 1.40, 2014: 1.38, 2015: 1.38,
  2016: 1.36, 2017: 1.32, 2018: 1.29, 2019: 1.26, 2020: 1.25, 2021: 1.19,
  2022: 1.11, 2023: 1.07, 2024: 1.03, 2025: 1.00, 2026: 1.00,
};
export const UK_CPI: Record<number, number> = {
  2010: 1.55, 2011: 1.49, 2012: 1.45, 2013: 1.41, 2014: 1.39, 2015: 1.39,
  2016: 1.37, 2017: 1.34, 2018: 1.30, 2019: 1.28, 2020: 1.27, 2021: 1.24,
  2022: 1.14, 2023: 1.06, 2024: 1.03, 2025: 1.00, 2026: 1.00,
};
export function cpiMultiplier(year: number, currency: string): number {
  return (currency === 'GBP' ? UK_CPI : US_CPI)[year] ?? 1.0;
}

// Chart margins in viewBox units; the viewBox size itself is a chart prop.
const CL  = 52;   // left margin (y-axis labels)
const CB  = 22;   // bottom margin (x-axis labels)
const CT  = 10;   // top margin (room for top label)

export type Metric = 'income' | 'expenses' | 'assets' | 'liabilities';

export const METRIC_LABELS: Record<Metric, string> = {
  income: 'Income', expenses: 'Expenses', assets: 'Assets', liabilities: 'Liabilities',
};
export const METRIC_COLORS: Record<Metric, string> = {
  income: '#10b981',
  expenses: '#f97316',
  assets: '#3b82f6',
  liabilities: '#ef4444',
};

export interface Filing {
  year: number;
  income: number | null;
  contributions: number | null;
  expenses: number | null;
  assets: number | null;
  liabilities: number | null;
  net_assets: number | null;
  grants: number | null;
  grants_carryforward?: boolean;
  inferred?: boolean;
  total_revenue?: number | null;
  period_end?: string;
  period_months?: number;
  short_period?: boolean;
}

export interface Org {
  name: string;
  legal_name: string | null;
  category: string;
  detail_category: string;
  country: string;
  currency: string;
  source: string;
  ein: string | null;
  cc_number: string | null;
  notes: string | null;
  fy_end_month?: number;
  grant_names?: string[];
  filings: Filing[];
}

export const CATEGORY_COLORS: Record<string, string> = {
  GH: '#10b981', LTXR: '#f59e0b', AW: '#8b5cf6',
  Meta: '#06b6d4', Climate: '#14b8a6', Policy: '#ef4444', Other: '#3a6ea5',
};

export const CATEGORY_DISPLAY: Record<string, string> = {
  GH: 'Global Health', LTXR: 'Long-Term / X-Risk', AW: 'Animal Welfare',
  Meta: 'EA Meta', Climate: 'Climate', Policy: 'Policy', Other: 'Other',
};
// Full names, as the grants database uses them; shown when hovering a legend entry.
export const CATEGORY_FULL_NAME: Record<string, string> = {
  GH: 'Global Health & Development', LTXR: 'Long-Term & Existential Risk',
  Meta: 'EA Community & Infrastructure',
};

export const COUNTRY_DISPLAY: Record<string, string> = {
  US: 'United States', GB: 'United Kingdom',
};

export const CATEGORY_ORDER = ['GH', 'LTXR', 'AW', 'Meta', 'Climate', 'Policy', 'Other'];

export function niceMax(value: number): number {
  if (value <= 0) return 0;
  const magnitude = Math.pow(10, Math.floor(Math.log10(value)));
  const n = value / magnitude;
  const step = n <= 1 ? 1 : n <= 1.5 ? 1.5 : n <= 2 ? 2 : n <= 3 ? 3 : n <= 5 ? 5 : n <= 8 ? 8 : 10;
  return step * magnitude;
}

export function formatIncome(amount: number, currency: string): string {
  const sym = currency === 'GBP' ? '£' : '$';
  if (amount >= 1e9) return `${sym}${(amount / 1e9).toFixed(2)}B`;
  if (amount >= 1e6) return `${sym}${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `${sym}${(amount / 1e3).toFixed(0)}K`;
  return `${sym}${amount.toLocaleString()}`;
}

export function formatYTick(val: number, currency: string): string {
  const sym = currency === 'GBP' ? '£' : '$';
  // One decimal where needed: ticks are at 0, ½ and 1 × a "nice" maximum, so a
  // $3M axis has a $1.5M midline, which rounding to whole millions labelled "$2M".
  const fmt = (n: number) => String(Number(n.toFixed(1)));
  if (val === 0) return `${sym}0`;
  if (val >= 1e9) return `${sym}${fmt(val / 1e9)}B`;
  if (val >= 1e6) return `${sym}${fmt(val / 1e6)}M`;
  if (val >= 1e3) return `${sym}${fmt(val / 1e3)}K`;
  return `${sym}${val}`;
}

export function getLatestFiling(filings: Filing[]): Filing | null {
  const withIncome = filings.filter(f => f.income != null && f.income > 0);
  if (!withIncome.length) return null;
  return withIncome.reduce((a, b) => (a.year > b.year ? a : b));
}

export function toUsd(amount: number, currency: string, year?: number): number {
  if (currency !== 'GBP') return amount;
  const rate = year ? (GBP_USD_RATES[year] ?? GBP_USD_FALLBACK) : GBP_USD_FALLBACK;
  return amount * rate;
}

// An inferred bar stands in for a missing filing using that year's tracked grants. For a
// financial year still in progress that is only the grants so far, which reads as a collapse
// in income, so cards leave those years out (the grants still count in the aggregate chart).
export function shownOnCard(org: Org, f: Filing): boolean {
  if (!f.inferred) return true;
  const fyEnd = new Date(Date.UTC(f.year, org.fy_end_month ?? 12, 0, 23, 59, 59));
  return fyEnd < new Date();
}

export function orgUrl(org: Org): string | null {
  if (org.ein) return `https://projects.propublica.org/nonprofits/organizations/${org.ein}`;
  if (org.cc_number) {
    return 'https://register-of-charities.charitycommission.gov.uk/charity-search'
      + '?p_p_id=uk_gov_ccew_onereg_charitydetails_web_portlet_CharityDetailsPortlet&p_p_lifecycle=0&p_p_state=maximized&p_p_mode=view'
      + `&_uk_gov_ccew_onereg_charitydetails_web_portlet_CharityDetailsPortlet_regId=${org.cc_number}`
      + '&_uk_gov_ccew_onereg_charitydetails_web_portlet_CharityDetailsPortlet_subId=0';
  }
  return null;
}

export const GRANTS_COLOR = '#a7f3d0'; // emerald-200 — substantially lighter than income (#10b981 emerald-500)

export function BarChartWithAxis({
  entries, color, currency = 'USD', minYear, maxYear, idPrefix = 'bc',
  width = 360, height = 168, maxBarWidth = 38, labelEveryYear = false, yearLabel = String,
}: {
  entries: { year: number; income: number; inferred?: boolean; grants?: number; grantsCf?: boolean; shortMonths?: number }[];
  color: string;
  currency?: string;
  minYear?: number;
  maxYear?: number;
  idPrefix?: string;
  /** viewBox size: text is drawn at a fixed size in these units, so a wider
   *  viewBox keeps labels readable when the chart is shown large. */
  width?: number;
  height?: number;
  maxBarWidth?: number;
  labelEveryYear?: boolean;
  /** How a year is written on the axis and in tooltips (e.g. "FY2024"). */
  yearLabel?: (year: number) => string;
}) {
  const CVW = width, CVH = height;
  const CIW = CVW - CL, CIH = CVH - CB - CT;
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ x: number; y: number; text: string; year: number } | null>(null);
  // Anchor the tooltip to the bar (not the cursor) and only reposition when the
  // hovered bar actually changes, so sweeping across bars glides instead of
  // jittering. cx/topY are SVG coords, converted to container px on hover.
  const showBar = (year: number, cx: number, topY: number, text: string) => () => {
    setHover(prev => {
      if (prev && prev.year === year) return prev; // same bar — no re-render
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return prev;
      const scale = rect.width / CVW;
      // The tooltip is centered on the bar (translate(-50%)) and is at most
      // ~200px wide, so clamp its center to keep it inside the chart box —
      // otherwise edge-year bars push it past the card and it gets clipped.
      const half = 100; // half of maxWidth
      const pad = 4;
      let x = cx * scale;
      x = rect.width >= 2 * (half + pad)
        ? Math.max(half + pad, Math.min(x, rect.width - half - pad))
        : rect.width / 2;
      return { x, y: topY * scale, text, year };
    });
  };
  const hideTip = () => setHover(null);

  if (entries.length < 1) return null;

  const effectiveMin = minYear ?? Math.min(...entries.map(e => e.year));
  const effectiveMax = maxYear ?? Math.max(...entries.map(e => e.year));
  const totalYears = effectiveMax - effectiveMin + 1;

  const incomeByYear: Record<number, number> = {};
  const inferredByYear: Record<number, boolean> = {};
  const grantsByYear: Record<number, number> = {};
  const grantsCfByYear: Record<number, boolean> = {};
  const shortByYear: Record<number, number> = {};
  entries.forEach(e => {
    if (e.shortMonths) shortByYear[e.year] = e.shortMonths;
    incomeByYear[e.year] = e.income;
    inferredByYear[e.year] = !!e.inferred;
    if (e.grants) grantsByYear[e.year] = e.grants;
    if (e.grantsCf) grantsCfByYear[e.year] = true;
  });

  const localMax = Math.max(...entries.map(e => e.income));
  // Inferred bars draw a fade extension (up to 14px) above the bar to signal
  // "actual revenue likely higher". If the tallest bar is inferred it can hit
  // the chart ceiling, leaving no room for that fade — so reserve headroom
  // above the tallest inferred bar before snapping to a nice axis maximum.
  const inferredMax = Math.max(0, ...entries.filter(e => e.inferred).map(e => e.income));
  const headroomFloor = inferredMax > 0 ? inferredMax / (1 - 15 / CIH) : 0;
  const yMax = niceMax(Math.max(localMax, headroomFloor));

  const yTicks = [0, yMax / 2, yMax];

  const gap = 3;
  const barW = Math.min(maxBarWidth, Math.max(5, Math.floor((CIW - (totalYears - 1) * gap) / totalYears)));
  const totalUsedW = totalYears * barW + (totalYears - 1) * gap;
  const xStart = CL + (CIW - totalUsedW) / 2;
  // Gridlines span only the bars (plus a little padding), and the y labels sit just
  // left of them, so a chart with few years doesn't trail empty lines off to the side.
  const gridX0 = Math.max(CL, xStart - 8);
  const gridX1 = Math.min(CVW, xStart + totalUsedW + 8);

  const xLabelSet = new Set([effectiveMin, effectiveMax]);
  if (labelEveryYear) for (let y = effectiveMin; y <= effectiveMax; y++) xLabelSet.add(y);
  if (totalYears > 4) xLabelSet.add(Math.round((effectiveMin + effectiveMax) / 2));

  const tickY = (tick: number) => CT + CIH - (tick / yMax) * CIH;

  return (
    <div ref={containerRef} style={{ position: 'relative' }} onMouseLeave={hideTip}>
    <svg
      viewBox={`0 0 ${CVW} ${CVH}`}
      style={{ width: '100%', display: 'block' }}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* Grid lines */}
      {yTicks.map(tick => (
        <line
          key={tick}
          x1={gridX0} y1={tickY(tick)} x2={gridX1} y2={tickY(tick)}
          stroke={tick === 0 ? '#cbd5e1' : '#e5e7eb'}
          strokeWidth={1}
        />
      ))}

      {/* Y-axis labels */}
      {yTicks.map(tick => (
        <text
          key={tick}
          x={gridX0 - 4} y={tickY(tick) + 4}
          textAnchor="end"
          fontSize={13}
          fontWeight={500}
          fill="#64748b"
          fontFamily={FONT_FAMILY}
        >
          {formatYTick(tick, currency)}
        </text>
      ))}

      {/* Bars */}
      {Array.from({ length: totalYears }, (_, i) => {
        const year = effectiveMin + i;
        const income = incomeByYear[year];
        if (!income) return null;
        const isInferred = inferredByYear[year];
        const barH = Math.max(0.5, (income / yMax) * CIH);
        const x = xStart + i * (barW + gap);
        const barY = CT + CIH - barH;
        const tooltip = `${yearLabel(year)}: ${formatIncome(income, currency)}${isInferred ? ' (known EA grants only — actual income could be higher)' : ''}`;
        if (isInferred) {
          const extH = Math.min(14, Math.max(0, barY - CT));
          const extTop = barY - extH;
          const fgId = `${idPrefix}-fg-${year}`;
          const egId = `${idPrefix}-eg-${year}`;
          return (
            <g key={year}>
              <defs>
                <linearGradient id={fgId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%"   stopColor={color} stopOpacity={0.30} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.55} />
                </linearGradient>
                <linearGradient id={egId} x1="0" y1={extTop} x2="0" y2={barY} gradientUnits="userSpaceOnUse">
                  <stop offset="0%"   stopColor={color} stopOpacity={0} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.32} />
                </linearGradient>
              </defs>
              {extH > 0 && <rect x={x} y={extTop} width={barW} height={extH} fill={`url(#${egId})`} />}
              <rect x={x} y={barY} width={barW} height={barH} fill={`url(#${fgId})`} rx={1} />
              {/* Full-column hit area so tooltip fires above the bar too */}
              <rect x={x} y={CT} width={barW} height={CIH} fill="transparent"
                onMouseMove={showBar(year, x + barW / 2, barY, tooltip)} />
            </g>
          );
        }
        const grants = grantsByYear[year];
        const grantsH = grants ? Math.min(barH, Math.max(1, (Math.min(grants, income) / yMax) * CIH)) : 0;
        const grantsTooltip = grants
          ? ` (${formatIncome(grants, currency)} from tracked EA grants${grantsCfByYear[year] ? ', carryforward-adjusted' : ''})`
          : shortByYear[year] ? ` (${shortByYear[year]}-month filing period; EA grants not compared)` : '';
        return (
          <g key={year}>
            {/* Full revenue bar in light mint */}
            <rect x={x} y={barY} width={barW} height={barH} fill={GRANTS_COLOR} opacity={0.85} rx={1} />
            {/* Grants portion — dark green at bottom */}
            {grantsH > 0 && (
              <rect x={x} y={barY + barH - grantsH} width={barW} height={grantsH}
                fill={color} opacity={0.9} />
            )}
            {/* Full-column hit area so tooltip fires above the bar too */}
            <rect x={x} y={CT} width={barW} height={CIH} fill="transparent"
              onMouseMove={showBar(year, x + barW / 2, barY, `${tooltip}${grantsTooltip}`)} />
          </g>
        );
      })}

      {/* X-axis labels */}
      {Array.from({ length: totalYears }, (_, i) => {
        const year = effectiveMin + i;
        if (!xLabelSet.has(year)) return null;
        const cx = xStart + i * (barW + gap) + barW / 2;
        // With every year labelled, centre each under its bar; otherwise pin the end labels inside the chart.
        const anchor = labelEveryYear ? 'middle' : year === effectiveMax ? 'end' : year === effectiveMin ? 'start' : 'middle';
        const lx = labelEveryYear ? cx : year === effectiveMax ? Math.min(cx, CVW - 1) : year === effectiveMin ? Math.max(cx, CL) : cx;
        return (
          <text
            key={year}
            x={lx} y={CVH - 4}
            textAnchor={anchor}
            fontSize={12}
            fill="#94a3b8"
            fontFamily={FONT_FAMILY}
          >
            {yearLabel(year)}
          </text>
        );
      })}
    </svg>
      {hover && (
        <div
          style={{
            position: 'absolute',
            left: hover.x,
            top: hover.y,
            transform: 'translate(-50%, calc(-100% - 8px))',
            transition: 'left 0.12s ease, top 0.12s ease',
            background: 'rgba(17,24,39,0.92)',
            color: 'white',
            fontSize: '11px',
            lineHeight: 1.35,
            textAlign: 'center',
            padding: '4px 7px',
            borderRadius: '4px',
            maxWidth: '200px',
            width: 'max-content',
            pointerEvents: 'none',
            zIndex: 5,
          }}
        >
          {hover.text}
        </div>
      )}
    </div>
  );
}

export { orgSlug, orgPath } from '@/lib/org-slug';

export interface MetricEntry {
  year: number;
  income: number; // the metric's value (named for the chart's original use)
  inferred?: boolean;
  grants?: number;
  grantsCf?: boolean;
  shortMonths?: number;
}

/** One organization's chart series for a metric, oldest first. */
export function metricEntries(org: Org, m: Metric, adjustInflation = false): MetricEntry[] {
  return org.filings
    .filter(f => shownOnCard(org, f) && f[m] != null && (f[m] as number) > 0)
    .sort((a, b) => a.year - b.year)
    .map(f => {
      const mult = adjustInflation ? cpiMultiplier(f.year, org.currency) : 1;
      return {
        year: f.year,
        income: (f[m] as number) * mult,
        inferred: !!f.inferred,
        grants: m === 'income' && !f.inferred && f.grants ? f.grants * mult : undefined,
        grantsCf: m === 'income' && !f.inferred && f.grants_carryforward ? true : undefined,
        shortMonths: !f.inferred && f.short_period ? f.period_months : undefined,
      };
    });
}

/** Most recent filed value (an inferred year only when nothing was filed). */
export function latestEntry(entries: MetricEntry[]): MetricEntry | null {
  return entries.filter(e => !e.inferred).at(-1) ?? entries.at(-1) ?? null;
}

export function availableMetrics(org: Org): Metric[] {
  return (['income', 'expenses', 'assets', 'liabilities'] as Metric[])
    .filter(m => org.filings.some(f => shownOnCard(org, f) && f[m] != null && (f[m] as number) > 0));
}

export function sourceInfo(org: Org): { label: string; name: string } {
  return org.source === 'propublica'
    ? { label: `EIN ${org.ein ? `${org.ein.slice(0, 2)}-${org.ein.slice(2)}` : '—'}`, name: 'ProPublica' }
    : { label: `Charity No. ${org.cc_number}`, name: 'Charity Commission' };
}

/** Axis-free bar sparkline over a shared year range, so rows line up in time. */
export function Sparkline({ entries, color, minYear, maxYear, width = 160, height = 36 }: {
  entries: MetricEntry[];
  color: string;
  minYear: number;
  maxYear: number;
  width?: number;
  height?: number;
}) {
  const years = maxYear - minYear + 1;
  const max = Math.max(0, ...entries.map(e => e.income));
  const slot = width / Math.max(1, years);
  const gap = Math.min(2, slot * 0.25);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} style={{ display: 'block', flexShrink: 0 }} aria-hidden="true">
      <line x1={0} y1={height - 0.5} x2={width} y2={height - 0.5} stroke="#e5e7eb" strokeWidth={1} />
      {max > 0 && entries.map(e => {
        if (e.year < minYear || e.year > maxYear) return null;
        const h = Math.max(1, (e.income / max) * (height - 2));
        return (
          <rect key={e.year} x={(e.year - minYear) * slot + gap / 2} y={height - h} width={slot - gap} height={h}
            fill={color} opacity={e.inferred ? 0.3 : 0.85} rx={0.5} />
        );
      })}
    </svg>
  );
}
