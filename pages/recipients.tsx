import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { useWindowWidth } from '@/lib/use-window-width';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Link from 'next/link';
import React from 'react';
import ReactECharts from 'echarts-for-react';
import type { ECharts } from 'echarts';
import { FONT_FAMILY } from '@/lib/fonts';
import { HeroWash, plainHeader } from '@/lib/hero';
import { replaceUrl } from '@/lib/history';
import { tagColors } from '@/lib/tag-style';
import { yAxisRange, formatMillions } from '@/lib/chart-axis';
import {
  LEGEND_TEXT_PX, LEGEND_TOP_PX, LEGEND_ROW_PX, LEGEND_PLOT_GAP_PX, legendRowCount, closeTooltipOnSecondTap, useDividerHiddenOnWrap,
} from '@/lib/chart-shared';
import {
  type Metric, type Org, US_CPI, METRIC_LABELS, METRIC_COLORS, CATEGORY_COLORS, CATEGORY_DISPLAY,
  CATEGORY_FULL_NAME, COUNTRY_DISPLAY, CATEGORY_ORDER, formatIncome, toUsd, shownOnCard,
  orgPath, metricEntries, latestEntry, Sparkline,
} from '@/lib/org-financials';

const BUILD_VERSION = process.env.NEXT_PUBLIC_BUILD_TIME || Date.now().toString();
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
const REPO_URL = 'https://github.com/Brian-Foerster/EAGrantsDatabase';
const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSceNe8T97Z36LvBmepyid68MYbyairBvZucnZFlREGROSBOZA/viewform';


const useLayoutEffectOnClient = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

// Organization | Category | Latest value | Sparkline (category folds under the name on phones).
const rowColumns = (isMobile: boolean, sparkW: number) =>
  isMobile ? `minmax(0,1fr) auto ${sparkW}px` : `minmax(0,1fr) 190px 150px ${sparkW}px`;


// Direction a column sorts in when first clicked.
const DEFAULT_DIR = { name: 'asc', category: 'asc', latest: 'desc' } as const;

// Loaded data outlives the page component, so coming back from another page skips the refetch.
let loadedOrgs: { orgs: Org[]; lastUpdated: string } | null = null;

export default function Recipients() {
  const [orgs, setOrgs] = useState<Org[]>(() => loadedOrgs?.orgs ?? []);
  const [lastUpdated, setLastUpdated] = useState<string>(() => loadedOrgs?.lastUpdated ?? '');
  const [isLoading, setIsLoading] = useState(() => !loadedOrgs);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([]);
  const [expandedFilters, setExpandedFilters] = useState<Record<string, boolean>>({});
  const [chartBreakdown, setChartBreakdown] = useState<'total' | 'byCategory'>('byCategory');
  const [showEAGrants, setShowEAGrants] = useState(false);
  const [adjustInflation, setAdjustInflation] = useState(false);
  const [globalMetric, setGlobalMetric] = useState<Metric>('income');
  const windowWidth = useWindowWidth();
  type SortKey = 'name' | 'category' | 'latest';
  const [sortBy, setSortBy] = useState<SortKey>('category');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const router = useRouter();
  // Old deep links (?org=<name>, from before organizations had their own pages)
  // go to that organization's page. Hidden meanwhile so the list doesn't flash.
  const [redirecting, setRedirecting] = useState(false);
  useLayoutEffectOnClient(() => {
    const org = new URLSearchParams(window.location.search).get('org');
    if (org) { setRedirecting(true); router.replace(orgPath(org)); }
  }, []);
  const fetchAttempted = useRef(false);


  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('v')) {
      url.searchParams.delete('v');
      replaceUrl(url.pathname + url.search + url.hash);
    }
  }, []);

  // Deep link: hydrate the controls from the URL (shareable views). Read in an
  // effect — not the useState initializers — so server and first client render match.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const p = new URLSearchParams(window.location.search);
    const csv = (k: string) => { const v = p.get(k); return v ? v.split(',').filter(Boolean) : null; };
    const q = p.get('q'); if (q) setSearchTerm(q);
    const cat = csv('cat'); if (cat) setSelectedCategories(cat);
    const country = csv('country'); if (country) setSelectedCountries(country);
    const m = p.get('metric');
    if (m === 'income' || m === 'expenses' || m === 'assets' || m === 'liabilities') setGlobalMetric(m);
    const bd = p.get('bd'); if (bd === 'total' || bd === 'byCategory') setChartBreakdown(bd);
    if (p.get('ea') === '1') setShowEAGrants(true);
    if (p.get('infl') === '1') setAdjustInflation(true);
    const sort = p.get('sort');
    if (sort === 'name' || sort === 'category' || sort === 'latest') {
      setSortBy(sort);
      const dir = p.get('dir');
      setSortDir(dir === 'asc' || dir === 'desc' ? dir : DEFAULT_DIR[sort]);
    }
  }, []);

  // Reflect the controls back into the URL. Skip the first run so we never clobber
  // an incoming filter link before the reader above applies.
  const urlSyncReady = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!urlSyncReady.current) { urlSyncReady.current = true; return; }
    const p = new URLSearchParams();
    if (searchTerm) p.set('q', searchTerm);
    if (selectedCategories.length) p.set('cat', selectedCategories.join(','));
    if (selectedCountries.length) p.set('country', selectedCountries.join(','));
    if (globalMetric !== 'income') p.set('metric', globalMetric);
    if (chartBreakdown !== 'byCategory') p.set('bd', chartBreakdown);
    if (showEAGrants) p.set('ea', '1');
    if (adjustInflation) p.set('infl', '1');
    if (sortBy !== 'category' || sortDir !== 'asc') p.set('sort', sortBy);
    if (sortDir !== DEFAULT_DIR[sortBy]) p.set('dir', sortDir);
    const qs = p.toString();
    replaceUrl(window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
  }, [searchTerm, selectedCategories, selectedCountries, globalMetric, chartBreakdown, showEAGrants, adjustInflation, sortBy, sortDir]);

  useEffect(() => {
    if (fetchAttempted.current || loadedOrgs) return;
    fetchAttempted.current = true;
    fetch(`${BASE_PATH}/data/recipient-orgs.json?v=${BUILD_VERSION}`)
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(d => {
        loadedOrgs = { orgs: d.orgs || [], lastUpdated: d.generated_at || '' };
        setOrgs(loadedOrgs.orgs); setLastUpdated(loadedOrgs.lastUpdated); setIsLoading(false);
      })
      .catch(() => { setLoadError(true); setIsLoading(false); });
  }, []);

  const isPhonePortrait = windowWidth < 480;
  const isMobile = windowWidth < 800;
  const isTablet = windowWidth >= 800 && windowWidth < 1024;

  // Uniform sizing for chart-control tabs (matches the grants database), so they
  // shrink together on smaller screens and stay on one row as long as reasonable.
  const chartTabSize = isPhonePortrait
    ? { padding: '8px 12px', fontSize: '13px' }
    : isMobile
    ? { padding: '9px 15px', fontSize: '14px' }
    : { padding: '10px 17px', fontSize: '15px' };

  const categories = useMemo(() => {
    const seen = new Set<string>();
    orgs.forEach(o => seen.add(o.category));
    return CATEGORY_ORDER.filter(c => seen.has(c));
  }, [orgs]);

  const countries = useMemo(() => {
    const seen = new Set<string>();
    orgs.forEach(o => seen.add(o.country));
    return Array.from(seen).sort();
  }, [orgs]);

  const filteredOrgs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return orgs.filter(o => {
      if (selectedCategories.length > 0 && !selectedCategories.includes(o.category)) return false;
      if (selectedCountries.length > 0 && !selectedCountries.includes(o.country)) return false;
      if (q) {
        const nameMatch = o.name.toLowerCase().includes(q);
        const legalMatch = o.legal_name ? o.legal_name.toLowerCase().includes(q) : false;
        if (!nameMatch && !legalMatch) return false;
      }
      return true;
    });
  }, [orgs, searchTerm, selectedCategories, selectedCountries]);

  const { globalMinYear, globalMaxYear } = useMemo(() => {
    let min = Infinity, max = -Infinity;
    filteredOrgs.forEach(o =>
      o.filings.filter(f => shownOnCard(o, f) && f.income != null && f.income > 0).forEach(f => {
        if (f.year < min) min = f.year;
        if (f.year > max) max = f.year;
      })
    );
    return { globalMinYear: isFinite(min) ? min : 2010, globalMaxYear: isFinite(max) ? max : 2023 };
  }, [filteredOrgs]);

  const toggleCategory = (cat: string) =>
    setSelectedCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]);
  const toggleCountry = (c: string) =>
    setSelectedCountries(prev => prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]);
  const clearFilters = () => { setSearchTerm(''); setSelectedCategories([]); setSelectedCountries([]); };

  // The chart legend mirrors the Category filter: clicking an entry adds or removes it.
  const toggleCategoryFromLegend = (name: string) => {
    const code = categories.find(c => (CATEGORY_DISPLAY[c] || c) === name);
    const keep = () => setSelectedCategories(prev => [...prev]);
    if (!code) { keep(); return; }
    let next: string[];
    if (!selectedCategories.length || selectedCategories.includes(code)) {
      next = (selectedCategories.length ? selectedCategories : categories).filter(c => c !== code);
      // Turning off the last entry would read as "no filter" and bring everything back.
      if (!next.length) { keep(); return; }
    } else {
      next = [...selectedCategories, code];
      if (categories.every(c => next.includes(c))) next = [];
    }
    setSelectedCategories(next);
  };
  const legendClickRef = useRef(toggleCategoryFromLegend);
  legendClickRef.current = toggleCategoryFromLegend;
  const chartEvents = useMemo(
    () => ({
      // Apply on the next tick: ECharts' own handling of the click schedules a tooltip
      // redisplay, and rebuilding the chart before it runs leaves it a removed tooltip.
      legendselectchanged: (e: { name: string }) => { setTimeout(() => legendClickRef.current(e.name)); },
    }),
    [],
  );
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;
  const handleChartReady = useCallback(
    (chart: ECharts) => closeTooltipOnSecondTap(chart, () => isMobileRef.current),
    [],
  );
  const inflationDividerRef = useRef<HTMLSpanElement>(null);
  const inflationToggleRef = useRef<HTMLLabelElement>(null);
  useDividerHiddenOnWrap(inflationDividerRef, inflationToggleRef, [isLoading, isMobile]);

  const csvEscape = (value: string | number | boolean | null | undefined) => {
    if (value === null || value === undefined) return '';
    const str = String(value);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const downloadFilteredCsv = () => {
    const headers = [
      'name', 'legal_name', 'category', 'country', 'currency', 'ein', 'cc_number',
      'year', 'period_end', 'period_months', 'income', 'total_revenue', 'contributions', 'expenses',
      'assets', 'liabilities', 'net_assets', 'ea_grants', 'inferred',
    ];
    const rows: (string | number | null)[][] = [];
    filteredOrgs.forEach(o => {
      [...o.filings].sort((a, b) => a.year - b.year).forEach(f => {
        rows.push([
          o.name, o.legal_name, o.category, o.country, o.currency, o.ein, o.cc_number,
          f.year, f.period_end ?? null, f.period_months ?? (f.inferred ? null : 12), f.income, f.total_revenue ?? null,
          f.contributions, f.expenses, f.assets, f.liabilities, f.net_assets, f.grants, f.inferred ? 'true' : '',
        ]);
      });
    });
    const csv = [
      headers.map(csvEscape).join(','),
      ...rows.map(row => row.map(csvEscape).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ea-org-financials-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Rows the desktop legend wraps into; the chart grows by a row for each extra one, so the
  // bars keep their height.
  const chartWidthPx = Math.min(windowWidth, 1400) - 2 * (isTablet ? 40 : 80) - 2;
  const legendRows = useCallback(
    (names: string[]) => legendRowCount(names, `12px ${FONT_FAMILY}`, chartWidthPx * 0.85),
    [chartWidthPx],
  );
  const chartOption = useMemo(() => {
    if (!filteredOrgs.length) return {};

    // The aggregate chart is in USD; deflate by US CPI to constant 2025 USD.
    const realUsd = (amount: number, currency: string, year: number) =>
      toUsd(amount, currency, year) * (adjustInflation ? (US_CPI[year] ?? 1) : 1);

    const yearsSet = new Set<number>();
    filteredOrgs.forEach(o =>
      o.filings.filter(f => f.income != null && f.income > 0 && !f.inferred).forEach(f => yearsSet.add(f.year))
    );
    if (!yearsSet.size) return {};
    const minY = Math.min(...yearsSet);
    const maxY = Math.max(...yearsSet);
    const years: number[] = [];
    for (let y = minY; y <= maxY; y++) years.push(y);
    const yearLabels = years.map(String);

    // EA grants by year: real filings use f.grants, inferred filings use f.income
    const eaGrantsByYear: Record<number, number> = {};
    filteredOrgs.forEach(o =>
      o.filings.forEach(f => {
        const amount = f.inferred ? (f.income || 0) : (f.grants || 0);
        if (amount > 0) eaGrantsByYear[f.year] = (eaGrantsByYear[f.year] || 0) + realUsd(amount, o.currency, f.year);
      })
    );
    // Categories the filter excludes stay in the legend, greyed out, so they can be clicked back on.
    const offCats = selectedCategories.length ? categories.filter(c => !selectedCategories.includes(c)) : [];
    const legendNames = (activeCats: string[]) =>
      CATEGORY_ORDER.filter(c => activeCats.includes(c) || offCats.includes(c)).map(c => CATEGORY_DISPLAY[c] || c);
    // Desktop: the legend wraps in rows above the plot (phones have none).
    const categoryLegend = (activeCats: string[]): object => isMobile ? { show: false } : {
      type: 'plain', orient: 'horizontal', top: LEGEND_TOP_PX, left: 'center', width: '90%',
      data: legendNames(activeCats),
      textStyle: { fontSize: 12, color: '#1f2937', width: LEGEND_TEXT_PX, overflow: 'truncate' as const },
      tooltip: {
        show: true,
        formatter: (p: { name: string }) => {
          const code = CATEGORY_ORDER.find(c => (CATEGORY_DISPLAY[c] || c) === p.name);
          return (code && CATEGORY_FULL_NAME[code]) || p.name;
        },
      },
      selected: Object.fromEntries(offCats.map(c => [CATEGORY_DISPLAY[c] || c, false])),
    };
    const offSeries = offCats.map(c => ({
      name: CATEGORY_DISPLAY[c] || c, type: 'bar' as const, stack: 'total', legendHoverLink: false,
      data: [] as number[], itemStyle: { color: CATEGORY_COLORS[c] },
    }));

    // The plot starts below the legend rows (none in the total view).
    const grid = (activeCats?: string[]) => isMobile
      ? { left: '45px', right: '8px', top: '30px', bottom: '10%' }
      : { left: '7%', right: '24px', bottom: '32px',
          top: activeCats ? `${LEGEND_TOP_PX + legendRows(legendNames(activeCats)) * LEGEND_ROW_PX + LEGEND_PLOT_GAP_PX}px` : '55px' };

    const yAxis = {
      type: 'value' as const,
      name: isMobile ? '' : (adjustInflation ? 'Constant 2025 USD' : 'Amount (USD)'),
      nameTextStyle: { fontSize: 12 },
      axisLabel: {
        fontSize: isMobile ? 11 : 12,
        formatter: formatMillions,
      },
    };
    const yAxisFor = (dataMax: number) => {
      const { showMaxLabel, ...range } = yAxisRange(dataMax);
      return { ...yAxis, ...range, axisLabel: { ...yAxis.axisLabel, showMaxLabel } };
    };

    const tooltip = {
      trigger: 'axis' as const,
      axisPointer: { type: 'shadow' as const },
      confine: true,
      formatter: (params: any) => {
        const items = Array.isArray(params) ? params : [params];
        let total = 0;
        const lines = items
          .filter((p: any) => p.value > 0)
          .map((p: any) => { total += p.value; return `${p.marker} ${p.seriesName}: $${p.value.toFixed(1)}M`; });
        return `${items[0].name}<br/>${lines.join('<br/>')}<br/><b>Total: $${total.toFixed(1)}M</b>`;
      },
    };

    // EA Grants mode: completely replace the chart with grants-only data
    if (showEAGrants) {
      if (chartBreakdown === 'total') {
        const data = years.map(y => parseFloat(((eaGrantsByYear[y] || 0) / 1e6).toFixed(2)));
        const maxVal = Math.max(...data);
        return {
          animation: false,
          title: isMobile ? { show: false } : { text: 'Tracked EA Grants by Year', left: 'center', top: 8 },
          tooltip: {
            trigger: 'axis' as const,
            axisPointer: { type: 'shadow' as const },
            confine: true,
            formatter: (params: any) => {
              const p = Array.isArray(params) ? params[0] : params;
              return `${p.name}<br/>${p.marker} Tracked EA Grants: $${p.value}M`;
            },
          },
          xAxis: { type: 'category' as const, data: yearLabels, axisLabel: { fontSize: isMobile ? 10 : 12, fontWeight: !isMobile ? 600 : 400 } },
          yAxis: yAxisFor(maxVal),
          series: [{ name: 'Tracked EA Grants', type: 'bar', data, itemStyle: { color: '#059669' } }],
          grid: grid(),
        };
      }
      // By category: break EA grants down by org category
      const catGrantTotals: Record<string, Record<number, number>> = {};
      CATEGORY_ORDER.forEach(cat => { catGrantTotals[cat] = {}; });
      filteredOrgs.forEach(o =>
        o.filings.forEach(f => {
          const amount = f.inferred ? (f.income || 0) : (f.grants || 0);
          if (amount > 0) {
            const usd = realUsd(amount, o.currency, f.year);
            catGrantTotals[o.category][f.year] = (catGrantTotals[o.category][f.year] || 0) + usd;
          }
        })
      );
      const activeCatsG = CATEGORY_ORDER.filter(cat => years.some(y => (catGrantTotals[cat][y] || 0) > 0));
      const maxTotalG = years.reduce((m, y) => {
        const s = activeCatsG.reduce((sum, cat) => sum + (catGrantTotals[cat][y] || 0), 0);
        return Math.max(m, s);
      }, 0);
      return {
        animation: false,
        title: isMobile ? { show: false } : { text: 'Tracked EA Grants by Year (by Category)', left: 'center', top: 8 },
        tooltip,
        legend: categoryLegend(activeCatsG),
        xAxis: { type: 'category' as const, data: yearLabels, axisLabel: { fontSize: isMobile ? 10 : 12, fontWeight: !isMobile ? 600 : 400 } },
        yAxis: yAxisFor(maxTotalG / 1e6),
        series: [...activeCatsG.map(cat => ({
          name: CATEGORY_DISPLAY[cat] || cat,
          type: 'bar' as const,
          stack: 'total',
          legendHoverLink: false,
          data: years.map(y => parseFloat(((catGrantTotals[cat][y] || 0) / 1e6).toFixed(2))),
          itemStyle: { color: CATEGORY_COLORS[cat] },
        })), ...offSeries],
        grid: grid(activeCatsG),
      };
    }

    if (chartBreakdown === 'total') {
      const totals: Record<number, number> = {};
      filteredOrgs.forEach(o =>
        o.filings.forEach(f => {
          if (f.income != null && f.income > 0 && !f.inferred)
            totals[f.year] = (totals[f.year] || 0) + realUsd(f.income, o.currency, f.year);
        })
      );
      const data = years.map(y => parseFloat(((totals[y] || 0) / 1e6).toFixed(2)));
      const maxVal = Math.max(...data);
      return {
        animation: false,
        title: isMobile ? { show: false } : { text: 'Total Income by Year', left: 'center', top: 8 },
        tooltip: {
          trigger: 'axis' as const,
          axisPointer: { type: 'shadow' as const },
          confine: true,
          formatter: (params: any) => {
            const p = Array.isArray(params) ? params[0] : params;
            return `${p.name}<br/>${p.marker} Total: $${p.value}M`;
          },
        },
        xAxis: { type: 'category' as const, data: yearLabels, axisLabel: { fontSize: isMobile ? 10 : 12, fontWeight: !isMobile ? 600 : 400 } },
        yAxis: yAxisFor(maxVal),
        series: [{ name: 'Total', type: 'bar', data, itemStyle: { color: '#10b981' } }],
        grid: grid(),
      };
    }

    const catYearTotals: Record<string, Record<number, number>> = {};
    CATEGORY_ORDER.forEach(cat => { catYearTotals[cat] = {}; });
    filteredOrgs.forEach(o =>
      o.filings.forEach(f => {
        if (f.income != null && f.income > 0 && !f.inferred)
          catYearTotals[o.category][f.year] =
            (catYearTotals[o.category][f.year] || 0) + realUsd(f.income, o.currency, f.year);
      })
    );
    const activeCats = CATEGORY_ORDER.filter(cat => years.some(y => (catYearTotals[cat][y] || 0) > 0));
    const maxTotal = years.reduce((m, y) => {
      const s = activeCats.reduce((sum, cat) => sum + (catYearTotals[cat][y] || 0), 0);
      return Math.max(m, s);
    }, 0);
    const series = activeCats.map(cat => ({
      name: CATEGORY_DISPLAY[cat] || cat,
      type: 'bar' as const,
      stack: 'total',
      legendHoverLink: false,
      data: years.map(y => parseFloat(((catYearTotals[cat][y] || 0) / 1e6).toFixed(2))),
      itemStyle: { color: CATEGORY_COLORS[cat] },
    }));

    return {
      animation: false,
      title: isMobile ? { show: false } : { text: 'Income by Year (by Category)', left: 'center', top: 8 },
      tooltip,
      legend: categoryLegend(activeCats),
      xAxis: { type: 'category' as const, data: yearLabels, axisLabel: { fontSize: isMobile ? 10 : 12, fontWeight: !isMobile ? 600 : 400 } },
      yAxis: yAxisFor(maxTotal / 1e6),
      series: [...series, ...offSeries],
      grid: grid(activeCats),
    };
  }, [filteredOrgs, isMobile, chartBreakdown, showEAGrants, adjustInflation, selectedCategories, categories, legendRows]);
  // One stable object, so re-renders that don't change the chart don't rebuild it.
  const shownLegend = (chartOption as { legend?: { data?: string[] } }).legend?.data;
  const extraLegendRows = !isMobile && shownLegend ? Math.max(0, legendRows(shownLegend) - 1) : 0;
  const chartOptionWithFont = useMemo(() => ({ textStyle: { fontFamily: FONT_FAMILY }, ...chartOption }), [chartOption]);

  const mainPadding = isPhonePortrait ? '12px 12px' : isMobile ? '16px 16px' : isTablet ? '20px 40px' : '20px 80px';
  // Rendered while loading too, so the page keeps its shape when the data arrives
  // (a full-screen spinner swapped for the page read as a jump).
  const header = (
    <header style={{ ...styles.header, minHeight: isMobile ? '216px' : '244px', padding: isMobile ? '18px 0' : '32px 0', marginBottom: isMobile ? '20px' : '40px' }}>
      <nav style={styles.nav}>
        <Link href="/" style={styles.navLink}>Grants Database</Link>
        <Link href="/recipients" style={{ ...styles.navLink, ...styles.navLinkActive }}>Org Financials</Link>
        <Link href="/about" style={styles.navLink}>About</Link>
      </nav>
      <h1 style={{ ...styles.title, fontSize: isPhonePortrait ? 'clamp(30px, 9.2vw, 36px)' : isMobile ? '34px' : '48px' }}>
        Org Financials
      </h1>
      <p style={{ ...styles.subtitle, fontSize: isMobile ? '16px' : '18px' }}>
        Annual income and spending for {orgs.length || ''} EA-adjacent organizations, from IRS Form 990 (US) and UK Charity Commission filings.
      </p>
    </header>
  );

  if (isLoading) {
    return (
      <>
        <Head>
          <title>Org Financials — EA Grants Database</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <style>{`@keyframes spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}`}</style>
        </Head>
        <HeroWash from="167,243,208" to="191,219,254" />
        <main style={{ ...styles.main, padding: mainPadding }}>
          {header}
          <div style={{ ...styles.loadingContent, minHeight: '100vh' }}>
            <div style={styles.loadingSpinner} />
            <p style={styles.loadingText}>Loading…</p>
          </div>
        </main>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <Head>
          <title>Org Financials — EA Grants Database</title>
          <meta name="viewport" content="width=device-width, initial-scale=1" />
        </Head>
        <main style={styles.loadingContainer}>
          <div style={styles.loadingContent}>
            <p style={{ color: '#ef4444', fontSize: '16px' }}>Failed to load data.</p>
            <button onClick={() => window.location.reload()} style={styles.retryButton}>Retry</button>
          </div>
        </main>
      </>
    );
  }

  const hasData = (o: Org) => o.filings.some(f => f.income != null && f.income > 0);
  const rows = filteredOrgs.filter(hasData).map(org => {
    const entries = metricEntries(org, globalMetric, adjustInflation);
    const latest = latestEntry(entries);
    return { org, entries, latest, latestUsd: latest ? toUsd(latest.income, org.currency, latest.year) : -1 };
  });
  // Ties (and the category sort within a category) fall back to the name.
  const catRank = (c: string) => { const i = CATEGORY_ORDER.indexOf(c); return i < 0 ? 99 : i; };
  const sign = sortDir === 'asc' ? 1 : -1;
  rows.sort((a, b) => {
    const byName = a.org.name.toLowerCase().localeCompare(b.org.name.toLowerCase());
    if (sortBy === 'name') return sign * byName;
    // Rows with no figure for this metric stay at the bottom either way.
    if (sortBy === 'latest' && (a.latestUsd < 0) !== (b.latestUsd < 0)) return a.latestUsd < 0 ? 1 : -1;
    const d = sortBy === 'latest' ? a.latestUsd - b.latestUsd : catRank(a.org.category) - catRank(b.org.category);
    return sign * d || byName;
  });
  const orgsNoData = filteredOrgs.filter(o => !hasData(o));
  const sparkW = isPhonePortrait ? 72 : isMobile ? 110 : 180;
  // Clicking the active column flips its direction; another column starts in its usual one.
  const sortHeader = (key: SortKey, label: string, align: 'left' | 'right' = 'left') => (
    <button type="button"
      onClick={() => {
        if (sortBy === key) setSortDir(d => (d === 'asc' ? 'desc' : 'asc'));
        else { setSortBy(key); setSortDir(DEFAULT_DIR[key]); }
      }}
      aria-sort={sortBy === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
      style={{ ...styles.listHeaderButton, textAlign: align, color: sortBy === key ? '#0f172a' : '#64748b' }}>
      {label}{sortBy === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
    </button>
  );

  return (
    <>
      <Head>
        <title>Org Financials — EA Grants Database</title>
        <meta name="description" content="Annual income and spending for EA-adjacent organizations from public financial filings" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script data-goatcounter="https://brian-foerster.goatcounter.com/count" async src="//gc.zgo.at/count.js" />
        <style>{`.org-row:hover{background-color:#f8fafc !important}`}</style>
      </Head>
      <HeroWash from="167,243,208" to="191,219,254" />
      <main style={{
        ...styles.main,
        padding: mainPadding,
        opacity: redirecting ? 0 : 1,
        transition: 'opacity 0.2s ease',
      }}>
        {header}

        {/* Filters */}
        <section style={styles.section}>
          <h2 style={{ ...styles.sectionTitle, fontSize: isMobile ? '22px' : '28px' }}>Search and Filter</h2>
          <div style={{ ...styles.filtersContainer, padding: isMobile ? '12px' : '20px' }}>
            <div style={styles.searchContainer}>
              <input
                type="text"
                placeholder="Search organizations..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                style={styles.searchInput}
              />
            </div>
            <div style={styles.filterMetaRow}>
              <div style={styles.resultCount}>
                {filteredOrgs.length === orgs.length
                  ? `${orgs.length} organizations`
                  : `${filteredOrgs.length} of ${orgs.length} organizations`}
              </div>
              <button type="button" onClick={clearFilters} style={styles.clearFiltersButton}>Clear all</button>
            </div>
            <div style={styles.filterAccordion}>
              <div style={styles.filterSection}>
                <button onClick={() => setExpandedFilters(p => ({ ...p, country: !p.country }))} style={styles.filterHeader}>
                  <span style={styles.filterHeaderLabel}>Country</span>
                  <span style={styles.filterHeaderIcon}>{expandedFilters.country ? '−' : '+'}</span>
                </button>
                {expandedFilters.country && (
                  <div style={styles.filterOptions}>
                    {countries.map(c => (
                      <label key={c} style={styles.filterOption}>
                        <input type="checkbox" checked={selectedCountries.includes(c)} onChange={() => toggleCountry(c)} style={styles.checkbox} />
                        {COUNTRY_DISPLAY[c] || c}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div style={styles.filterSection}>
                <button onClick={() => setExpandedFilters(p => ({ ...p, category: !p.category }))} style={styles.filterHeader}>
                  <span style={styles.filterHeaderLabel}>Category</span>
                  <span style={styles.filterHeaderIcon}>{expandedFilters.category ? '−' : '+'}</span>
                </button>
                {expandedFilters.category && (
                  <div style={styles.filterOptions}>
                    {categories.map(cat => (
                      <label key={cat} style={styles.filterOption}>
                        <input
                          type="checkbox"
                          checked={selectedCategories.includes(cat)}
                          onChange={() => toggleCategory(cat)}
                          style={styles.checkbox}
                        />
                        {CATEGORY_DISPLAY[cat] || cat}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Chart */}
        <section style={styles.section}>
          <h2 style={{ ...styles.sectionTitle, fontSize: isMobile ? '22px' : '28px' }}>Charts</h2>
          <div style={{
            ...styles.chartControlsRow,
            ...(isPhonePortrait ? { gap: '6px' } : {}),
          }}>
            {!isMobile && <span style={styles.breakdownLabel}>Break down by:</span>}
            <button
              onClick={() => setChartBreakdown('total')}
              style={{ ...styles.breakdownTab, ...(chartBreakdown === 'total' ? styles.breakdownTabActive : {}), ...chartTabSize }}
            >
              Total
            </button>
            <button
              onClick={() => setChartBreakdown('byCategory')}
              style={{ ...styles.breakdownTab, ...(chartBreakdown === 'byCategory' ? styles.breakdownTabActive : {}), ...chartTabSize }}
            >
              {isMobile ? 'Category' : 'By Category'}
            </button>
            <button
              onClick={() => setShowEAGrants(v => !v)}
              style={{ ...styles.breakdownTab, ...(showEAGrants ? { ...styles.breakdownTabActive, backgroundColor: '#059669', borderColor: '#059669' } : {}), ...chartTabSize, marginLeft: '8px' }}
            >
              Tracked EA Grants
            </button>
            {!isMobile && <span ref={inflationDividerRef} style={styles.controlsDivider} />}
            <label ref={inflationToggleRef} style={{ ...styles.inflationToggle, marginLeft: isMobile && !isPhonePortrait ? '8px' : '0' }}>
              <input
                type="checkbox"
                checked={adjustInflation}
                onChange={() => setAdjustInflation(v => !v)}
                style={{ cursor: 'pointer' }}
              />
              {isMobile ? 'Inflation-adjusted (2025$)' : 'Adjust for inflation (constant 2025 dollars)'}
            </label>
          </div>
          <div style={{ ...styles.chartContainer, padding: isPhonePortrait ? '4px 0' : '6px 0' }}>
            {Object.keys(chartOption).length > 0 ? (
              <ReactECharts
                option={chartOptionWithFont}
                notMerge={true}
                onEvents={chartEvents}
                onChartReady={handleChartReady}
                style={{ height: isPhonePortrait ? '260px' : isMobile ? '300px' : `${400 + (shownLegend && !isMobile ? LEGEND_PLOT_GAP_PX - 30 + extraLegendRows * LEGEND_ROW_PX : 0)}px`, width: '100%' }}
                opts={{ renderer: 'canvas' }}
              />
            ) : (
              <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
                No data for selected filters
              </div>
            )}
            <div style={{ fontSize: isMobile ? '11px' : '12px', color: '#999', fontStyle: 'italic', padding: '0 16px 8px' }}>
              Only publicly available financial filings are shown; organizations without public filings are not included, and recent years lag as filings are published. UK figures (GBP) converted using annual average exchange rates (Bank of England / FRED) for chart only; native currency shown on cards. Sources: IRS Form 990 via ProPublica · UK Charity Commission annual returns.
            </div>
          </div>
        </section>

        {/* Organizations */}
        <section style={styles.section}>
          <div style={{ ...styles.grantsHeader, ...(isMobile ? { flexDirection: 'column', alignItems: 'flex-start', gap: '10px' } : {}) }}>
            <h2 style={{ ...styles.sectionTitle, fontSize: isMobile ? '22px' : '30px', fontWeight: 700, marginBottom: 0 }}>Organizations</h2>
            <button
              onClick={downloadFilteredCsv}
              style={{ ...styles.downloadButton, ...(isMobile ? { padding: '8px 12px', fontSize: '13px' } : {}) }}
            >
              Download Results CSV
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {!isPhonePortrait && <span style={styles.breakdownLabel}>Show:</span>}
            {(['income', 'expenses', 'assets', 'liabilities'] as Metric[]).map(m => {
              const active = globalMetric === m;
              const mColor = METRIC_COLORS[m];
              return (
                <button
                  key={m}
                  onClick={() => setGlobalMetric(m)}
                  style={{
                    padding: '7px 14px', fontSize: '13px', fontWeight: '600',
                    border: `1px solid ${active ? mColor : '#ddd'}`,
                    borderRadius: '4px', cursor: 'pointer',
                    backgroundColor: active ? mColor : 'white',
                    color: active ? 'white' : '#333',
                    // On phones lay the four metrics out as a balanced 2×2 grid rather
                    // than a 3-then-1 orphaned wrap.
                    ...(isPhonePortrait ? { flex: '1 1 calc(50% - 4px)' } : {}),
                  }}
                >
                  {METRIC_LABELS[m]}
                </button>
              );
            })}
          </div>

          <div style={{ ...styles.orgList, borderRadius: '4px', padding: isMobile ? '0 10px' : '0 16px' }}>
            <div style={{ ...styles.orgRow, ...styles.listHeader, backgroundColor: 'white', borderBottom: '2px solid #e5e7eb', color: '#888', letterSpacing: '0.05em', padding: '10px 0', gridTemplateColumns: rowColumns(isMobile, sparkW) }}>
              {sortHeader('name', 'Organization')}
              {!isMobile && sortHeader('category', 'Category')}
              {sortHeader('latest', `Latest ${METRIC_LABELS[globalMetric].toLowerCase()}`, 'right')}
              <span style={{ textAlign: 'right' }}>{isPhonePortrait ? '' : `${globalMinYear}–${globalMaxYear}`}</span>
            </div>
            {rows.map(({ org, entries, latest }) => {
              const catColor = CATEGORY_COLORS[org.category] || '#9ca3af';
              const category = (
                <span style={{ ...styles.tagColored, ...(!isMobile ? { padding: '4px 10px', fontSize: '13.5px', fontWeight: 700, border: '1.5px solid', borderRadius: '4px' } : {}), ...tagColors(catColor, 'main') }}>
                  {CATEGORY_DISPLAY[org.category] || org.category}
                </span>
              );
              return (
                <Link
                  key={`${org.country}-${org.ein || org.cc_number}`}
                  href={orgPath(org.name)}
                  className="org-row"
                  style={{ ...styles.orgRow, padding: '14px 0', borderTop: 'none', borderBottom: '1px solid #e5e7eb', gridTemplateColumns: rowColumns(isMobile, sparkW) }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span style={{ ...styles.orgRowName, fontSize: '16px', fontWeight: 700 }}>{org.name}</span>
                    {isMobile && <span style={{ display: 'block', marginTop: '4px' }}>{category}</span>}
                  </span>
                  {!isMobile && <span>{category}</span>}
                  <span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {latest ? (
                      <>
                        <span style={{ fontWeight: 700, color: latest.inferred ? '#94a3b8' : '#1a202c', fontSize: isMobile ? '14px' : '16px' }}>
                          {formatIncome(latest.income, org.currency)}
                        </span>
                        <span style={{ display: 'block', fontSize: isMobile ? '12px' : '13px', color: '#94a3b8', marginTop: '1px' }}>
                          {latest.year}{latest.inferred ? ' · EA grants only' : ''}
                        </span>
                      </>
                    ) : <span style={{ color: '#d1d5db' }}>—</span>}
                  </span>
                  <span style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Sparkline entries={entries} color={METRIC_COLORS[globalMetric]}
                      minYear={globalMinYear} maxYear={globalMaxYear} width={sparkW} height={isMobile ? 30 : 36} />
                  </span>
                </Link>
              );
            })}
            {!rows.length && (
              <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>No organizations match these filters.</div>
            )}
          </div>

          {orgsNoData.length > 0 && (
            <div style={{ marginTop: '32px' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
                No financial data available ({orgsNoData.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {orgsNoData.map(org => (
                  <Link
                    key={`${org.country}-${org.ein || org.cc_number}`}
                    href={orgPath(org.name)}
                    className="org-row"
                    style={{ padding: '6px 12px', border: '1px solid #e5e7eb', borderRadius: '6px', fontSize: '13px', color: '#1a202c', backgroundColor: 'white', display: 'flex', gap: '8px', alignItems: 'center', textDecoration: 'none' }}
                  >
                    {org.name}
                    <span style={{ fontSize: '11px', color: CATEGORY_COLORS[org.category] || '#9ca3af', fontWeight: 600 }}>{CATEGORY_DISPLAY[org.category]}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <footer style={{ ...styles.footer, marginTop: isMobile ? '30px' : '60px', paddingTop: isMobile ? '20px' : '40px' }}>
          {lastUpdated && (
            <p style={styles.footerText}>
              Data last updated on {new Date(lastUpdated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          )}
          <p style={styles.footerLinks}>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" style={styles.footerLink}>GitHub</a>
            {' · '}
            <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" style={styles.footerLink}>Feedback</a>
            {' · '}
            <a href="https://brianfoerster.com" target="_blank" rel="noopener noreferrer" style={styles.footerLink}>brianfoerster.com</a>
          </p>
        </footer>
      </main>
    </>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  loadingContainer: { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', backgroundColor: '#f9fafb' },
  loadingContent: { textAlign: 'center', padding: '40px' },
  loadingSpinner: { width: '50px', height: '50px', border: '4px solid #e5e7eb', borderTop: '4px solid #3a6ea5', borderRadius: '50%', margin: '0 auto 20px', animation: 'spin 1s linear infinite' },
  loadingText: { fontSize: '16px', color: '#6b7280' },
  retryButton: { marginTop: '20px', padding: '12px 24px', fontSize: '16px', fontWeight: '600', color: 'white', backgroundColor: '#3a6ea5', border: 'none', borderRadius: '6px', cursor: 'pointer' },
  main: { maxWidth: '1400px', margin: '0 auto', padding: '20px 80px', position: 'relative', zIndex: 1 }, // above the hero wash
  header: plainHeader,
  nav: { display: 'flex', justifyContent: 'flex-start', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' },
  navLink: { fontSize: '14px', fontWeight: '600', color: '#64748b', textDecoration: 'none', padding: '5px 10px', borderRadius: '6px' },
  navLinkActive: { color: '#0f172a', backgroundColor: 'rgba(15,23,42,0.08)', boxShadow: 'inset 0 0 0 1px #94a3b8' },
  title: { fontSize: '48px', fontWeight: 'bold', marginBottom: '12px', color: '#0f172a', letterSpacing: '-0.02em' },
  subtitle: { fontSize: '18px', color: '#475569', lineHeight: '1.5', maxWidth: '720px' },
  section: { marginBottom: '40px' },
  sectionTitle: { fontSize: '28px', fontWeight: 'bold', marginBottom: '20px', color: '#1a202c' },
  filtersContainer: { backgroundColor: 'white', padding: '20px', borderRadius: '4px', border: '1px solid #e5e7eb' },
  searchContainer: { display: 'flex', gap: '10px', marginBottom: '15px' },
  searchInput: { flex: 1, padding: '12px', fontSize: '16px', border: '1px solid #ddd', borderRadius: '4px' },
  filterAccordion: { display: 'flex', flexDirection: 'column' },
  filterSection: { borderBottom: '1px solid #e5e7eb' },
  filterHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', padding: '20px 0', fontSize: '17px', fontWeight: '500', color: '#1a202c', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left' },
  filterHeaderLabel: { fontSize: '17px' },
  filterHeaderIcon: { fontSize: '22px', lineHeight: '1', color: '#666' },
  filterOptions: { display: 'flex', flexWrap: 'wrap', gap: '8px 20px', paddingBottom: '16px' },
  filterOption: { display: 'flex', alignItems: 'center', gap: '10px', fontSize: '15px', color: '#333', cursor: 'pointer' },
  checkbox: { width: '18px', height: '18px', cursor: 'pointer', accentColor: '#3a6ea5' },
  filterMetaRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '8px', flexWrap: 'wrap' },
  resultCount: { fontSize: '13px', color: '#888', marginTop: '6px' },
  clearFiltersButton: { fontSize: '12px', fontWeight: '600', color: '#1f2937', backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' },
  downloadButton: { fontSize: '14px', fontWeight: '600', color: '#1a202c', backgroundColor: '#fff', border: '1.5px solid #1a202c', borderRadius: '4px', padding: '10px 16px', cursor: 'pointer' },
  grantsHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '15px' },
  chartControlsRow: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' },
  controlsDivider: { width: '1px', height: '24px', backgroundColor: '#ddd', margin: '0 6px' },
  breakdownLabel: { fontSize: '14px', color: '#666', marginRight: '4px' },
  inflationToggle: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#555', cursor: 'pointer', userSelect: 'none' },
  breakdownTab: { padding: '7px 16px', fontSize: '14px', border: '1px solid #ddd', borderRadius: '4px', backgroundColor: 'white', cursor: 'pointer', color: '#333' },
  breakdownTabActive: { backgroundColor: '#3a6ea5', color: 'white', borderColor: '#3a6ea5' },
  chartContainer: { backgroundColor: 'white', padding: '6px 0', borderRadius: '4px', border: '1px solid #e5e7eb' },
  orgList: { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', overflow: 'hidden' },
  orgRow: { display: 'grid', alignItems: 'center', gap: '16px', padding: '10px 16px', borderTop: '1px solid #f1f5f9', textDecoration: 'none', color: 'inherit', backgroundColor: 'white', transition: 'background-color 0.1s' },
  orgRowName: { fontSize: '15px', fontWeight: 600, color: '#1a202c', lineHeight: 1.3 },
  listHeader: { borderTop: 'none', borderBottom: '1px solid #e5e7eb', backgroundColor: '#f9fafb', fontSize: '12px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', padding: '8px 16px' },
  listHeaderButton: { width: '100%', background: 'none', border: 'none', padding: 0, font: 'inherit', textTransform: 'inherit', letterSpacing: 'inherit', cursor: 'pointer' },
  tagColored: { display: 'inline-block', padding: '2px 8px', fontSize: '12px', fontWeight: '600', border: '1px solid', borderRadius: '3px', whiteSpace: 'nowrap' },
  footer: { marginTop: '60px', paddingTop: '40px', borderTop: '1px solid #e5e7eb', textAlign: 'center' },
  footerText: { fontSize: '14px', color: '#666', marginBottom: '10px' },
  footerLinks: { fontSize: '14px', color: '#666', marginBottom: '10px' },
  footerLink: { color: '#3a6ea5', textDecoration: 'none' },
};
