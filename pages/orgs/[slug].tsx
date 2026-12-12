import React, { useMemo, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import type { GetStaticPaths, GetStaticProps } from 'next';
import fs from 'fs';
import path from 'path';
import { useWindowWidth } from '@/lib/use-window-width';
import { HeroGlow, plainHeader } from '@/lib/hero';
import { tagColors } from '@/lib/tag-style';
import {
  type Metric, type Org, type Filing, METRIC_LABELS, METRIC_COLORS, CATEGORY_COLORS, CATEGORY_DISPLAY,
  COUNTRY_DISPLAY, GRANTS_COLOR, formatIncome, orgUrl, orgSlug, metricEntries, latestEntry,
  availableMetrics, sourceInfo, BarChartWithAxis,
} from '@/lib/org-financials';
import {
  type MinGrant, type RowHelpers, GrantRow, GRANTMAKER_COLORS, CATEGORY_COLORS as GRANT_CATEGORY_COLORS,
  displayCategory, displayGrantmaker, shortCategory, getGrantUrl, formatCurrency,
} from '@/lib/grant-row';

const REPO_URL = 'https://github.com/Brian-Foerster/EAGrantsDatabase';
const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSceNe8T97Z36LvBmepyid68MYbyairBvZucnZFlREGROSBOZA/viewform';
const SITE_URL = 'https://brian-foerster.github.io/EAGrantsDatabase';

type OrgGrant = MinGrant;

interface Props { org: Org; grants: OrgGrant[]; generatedAt: string }

const NO_STYLE: React.CSSProperties = {};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "YYYY-MM" period ends of the org's filed returns, oldest first. */
function periodEnds(org: Org): string[] {
  return org.filings
    .filter(f => !f.inferred && f.period_end)
    .map(f => f.period_end!.slice(0, 7))
    .sort();
}

/**
 * The org's fiscal year (labelled by the calendar year it ends in) containing a date.
 * Follows the filed periods, so a change of year-end is respected; before the first
 * and after the last filing, 12-month years continue from the nearest year-end month.
 */
function fiscalYearOf(date: string, ends: string[], fallbackEndMonth: number): number {
  const ym = date.slice(0, 7);
  const byRule = (endMonth: number) => {
    const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
    return m <= endMonth ? y : y + 1;
  };
  const i = ends.findIndex(e => ym <= e);
  if (i === -1) return byRule(ends.length ? Number(ends[ends.length - 1].slice(5, 7)) : fallbackEndMonth);
  const end = ends[i];
  if (i === 0) {
    const months = (Number(end.slice(0, 4)) - Number(ym.slice(0, 4))) * 12 + Number(end.slice(5, 7)) - Number(ym.slice(5, 7));
    if (months >= 12) return byRule(Number(end.slice(5, 7)));
  }
  return Number(end.slice(0, 4));
}

function readOrgs(): { orgs: Org[]; generated_at: string } {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/recipient-orgs.json'), 'utf-8'));
}

export const getStaticPaths: GetStaticPaths = async () => {
  const seen = new Map<string, string>();
  const paths = readOrgs().orgs.map(o => {
    const slug = orgSlug(o.name);
    if (!slug) throw new Error(`Org "${o.name}" has an empty URL slug`);
    if (seen.has(slug)) throw new Error(`Orgs "${seen.get(slug)}" and "${o.name}" share the URL slug "${slug}"`);
    seen.set(slug, o.name);
    return { params: { slug } };
  });
  return { paths, fallback: false };
};

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const data = readOrgs();
  const org = data.orgs.find(o => orgSlug(o.name) === params?.slug);
  if (!org) return { notFound: true };
  // The same recipient-name match the grants database uses for its links here.
  const names = new Set((org.grant_names || []).map(n => n.toLowerCase()));
  const all: MinGrant[] =
    JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/data/grants.min.json'), 'utf-8'));
  const keep = ['id', 'title', 'blurb', 'recipient', 'amount', 'currency', 'date', 'grantmaker',
    'category', 'fund', 'focus_area', 'url'] as const;
  const grants = all
    .filter(g => !g.is_residual && names.has(g.recipient.toLowerCase()))
    // Only the fields the grant row shows; absent ones left out (props must be JSON).
    .map(g => Object.fromEntries(keep.filter(k => g[k] != null).map(k => [k, g[k]])) as unknown as OrgGrant)
    .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
  return { props: { org, grants, generatedAt: data.generated_at } };
};

// UK returns report assets and liabilities but not net assets.
const netAssets = (f: Filing) =>
  f.net_assets ?? (f.assets != null && f.liabilities != null ? f.assets - f.liabilities : null);

const money = (v: number | null | undefined, currency: string) =>
  v == null ? '—' : v < 0 ? `−${formatIncome(-v, currency)}` : formatIncome(v, currency);

function periodLabel(f: Filing): string {
  if (f.inferred) return 'No filing available';
  if (!f.period_end) return '';
  const end = new Date(f.period_end + 'T00:00:00Z');
  const label = end.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return f.period_months && f.period_months !== 12 ? `${f.period_months} mo. to ${label}` : `Year to ${label}`;
}

export default function OrgPage({ org, grants, generatedAt }: Props) {
  const windowWidth = useWindowWidth();
  const isPhonePortrait = windowWidth < 480;
  const isMobile = windowWidth < 800;
  const isTablet = windowWidth >= 800 && windowWidth < 1024;

  const metrics = availableMetrics(org);
  const [metric, setMetric] = useState<Metric>(metrics[0] ?? 'income');
  const [adjustInflation, setAdjustInflation] = useState(false);
  const [yearBasis, setYearBasis] = useState<'calendar' | 'fiscal'>('calendar');
  const [showAllGrants, setShowAllGrants] = useState(false);
  const [expandedGrants, setExpandedGrants] = useState<Set<string>>(new Set());
  const rowHelpers = useMemo<RowHelpers>(() => ({
    getGrantUrl, formatCurrency, GRANTMAKER_COLORS, categoryColorMap: GRANT_CATEGORY_COLORS,
    shortCategory, displayCategory, displayGrantmaker,
    toggleGrantExpanded: (id: string) => setExpandedGrants(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    }),
  }), []);

  // EA grants by year, on the calendar or the org's fiscal year.
  const ends = periodEnds(org);
  const fyEndMonth = ends.length ? Number(ends[ends.length - 1].slice(5, 7)) : (org.fy_end_month ?? 12);
  // The toggle only matters when some year-end isn't December; otherwise fiscal = calendar.
  const offCalendar = ends.length ? ends.some(e => Number(e.slice(5, 7)) !== 12) : fyEndMonth !== 12;
  // Grants can be grouped by the org's fiscal year only when that year doesn't end in
  // December (older filings with other year-ends don't count: they'd group as calendar years).
  const canGroupFiscal = offCalendar && fyEndMonth !== 12;
  const fiscal = canGroupFiscal && yearBasis === 'fiscal';
  // Filed figures are per fiscal year, so the chart always says so when that isn't the calendar year.
  const chartYearLabel = offCalendar ? (y: number) => `FY${y}` : String;
  const grantYear = (g: OrgGrant) => fiscal ? fiscalYearOf(g.date, ends, fyEndMonth) : Number(g.date.slice(0, 4));
  const yearLabel = (y: number) => fiscal ? `FY${y}` : String(y);
  const shownGrants = showAllGrants ? grants : grants.slice(0, 25);
  const grantGroups: { year: number; items: OrgGrant[] }[] = [];
  shownGrants.forEach(g => {
    const y = grantYear(g);
    const last = grantGroups[grantGroups.length - 1];
    if (last && last.year === y) last.items.push(g);
    else grantGroups.push({ year: y, items: [g] });
  });
  const fyNote = fiscal
    ? `Fiscal years end in ${MONTHS[fyEndMonth - 1]}${ends.some(e => Number(e.slice(5, 7)) !== fyEndMonth) ? ' (earlier years followed the year-end of each filing)' : ''} and are named by the year they end in.`
    : '';

  const catColor = CATEGORY_COLORS[org.category] || '#9ca3af';
  const url = orgUrl(org);
  const source = sourceInfo(org);
  const entries = metricEntries(org, metric, adjustInflation);
  const tableRows = [...org.filings].sort((a, b) => b.year - a.year);
  const totalListed = grants.reduce((s, g) => s + g.amount, 0);
  const legalDiffers = org.legal_name && org.legal_name.toLowerCase() !== org.name.toLowerCase();

  const downloadCsv = () => {
    const esc = (v: string | number | null | undefined) => {
      if (v == null) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const headers = ['name', 'legal_name', 'currency', 'ein', 'cc_number', 'year', 'period_end', 'period_months',
      'income', 'total_revenue', 'contributions', 'expenses', 'assets', 'liabilities', 'net_assets', 'ea_grants', 'inferred'];
    const rows = [...org.filings].sort((a, b) => a.year - b.year).map(f => [
      org.name, org.legal_name, org.currency, org.ein, org.cc_number, f.year, f.period_end ?? null,
      f.period_months ?? (f.inferred ? null : 12), f.income, f.total_revenue ?? null, f.contributions, f.expenses,
      f.assets, f.liabilities, f.net_assets, f.grants, f.inferred ? 'true' : '',
    ]);
    const csv = [headers, ...rows].map(r => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `${orgSlug(org.name)}-financials.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(href);
  };

  const latestMetric = latestEntry(entries);
  // Calendar vs fiscal year, for the EA grants list; shown beside its heading.
  const basisToggle = canGroupFiscal && grants.length > 0 ? (
    <div style={styles.segmented} role="group" aria-label="Group grants by">
      {([['calendar', 'Calendar year'], ['fiscal', `Org fiscal year (ends ${MONTHS[fyEndMonth - 1]})`]] as const).map(([k, label]) => (
        <button key={k} onClick={() => setYearBasis(k)}
          style={{ ...styles.segment, ...(yearBasis === k ? styles.segmentActive : {}) }}>
          {label}
        </button>
      ))}
    </div>
  ) : null;
  const description = `${org.name}: annual income, expenses, assets and tracked EA grants from public financial filings.`;

  return (
    <>
      <Head>
        <title>{`${org.name} — Org Financials — EA Grants Database`}</title>
        <meta name="description" content={description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={`${SITE_URL}/orgs/${orgSlug(org.name)}`} />
        <script data-goatcounter="https://brian-foerster.goatcounter.com/count" async src="//gc.zgo.at/count.js" />
      </Head>
      <HeroGlow rgb="167, 243, 208" />
      <main style={{
        ...styles.main,
        padding: isPhonePortrait ? '12px 12px' : isMobile ? '16px 16px' : isTablet ? '20px 40px' : '20px 80px',
      }}>
        <header style={{ ...styles.header, minHeight: isMobile ? '216px' : '244px', padding: isMobile ? '18px 0' : '32px 0', marginBottom: isMobile ? '20px' : '32px' }}>
          <nav style={styles.nav}>
            <Link href="/" style={styles.navLink}>Grants Database</Link>
            <Link href="/recipients" style={{ ...styles.navLink, ...styles.navLinkActive }}>Org Financials</Link>
            <Link href="/about" style={styles.navLink}>About</Link>
          </nav>
          <Link href="/recipients" style={styles.backLink}>← All organizations</Link>
          <h1 style={{ ...styles.title, fontSize: isPhonePortrait ? '30px' : isMobile ? '34px' : '44px' }}>{org.name}</h1>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ ...styles.tag, ...tagColors(catColor, 'main') }}>
              {CATEGORY_DISPLAY[org.category] || org.category}
            </span>
            <span style={{ ...styles.tag, borderColor: '#cbd5e1', color: '#64748b' }}>
              {COUNTRY_DISPLAY[org.country] || org.country}
            </span>
          </div>
          {legalDiffers && <div style={{ fontSize: '14px', color: '#64748b', marginTop: '12px' }}>Legal name: {org.legal_name}</div>}
        </header>

        {entries.length > 0 && (
          <section style={styles.section}>
            <div style={styles.panel}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
                {metrics.map(m => {
                  const active = metric === m;
                  return (
                    <button key={m} onClick={() => setMetric(m)} style={{
                      ...styles.metricTab,
                      border: `1px solid ${active ? METRIC_COLORS[m] : '#ddd'}`,
                      backgroundColor: active ? METRIC_COLORS[m] : 'white',
                      color: active ? 'white' : '#333',
                      ...(isPhonePortrait ? { flex: '1 1 calc(50% - 4px)' } : {}),
                    }}>
                      {METRIC_LABELS[m]}
                    </button>
                  );
                })}
                <label style={{ ...styles.inflationToggle, marginLeft: isMobile ? 0 : 'auto' }}>
                  <input type="checkbox" checked={adjustInflation} onChange={() => setAdjustInflation(v => !v)} style={{ cursor: 'pointer' }} />
                  {isMobile ? `Inflation-adjusted (2025 ${org.currency === 'GBP' ? '£' : '$'})` : `Adjust for inflation (constant 2025 ${org.currency === 'GBP' ? 'pounds' : 'dollars'})`}
                </label>
              </div>
              {latestMetric && (
                <div style={{ marginBottom: '10px' }}>
                  <span style={{ fontSize: '22px', fontWeight: 700, color: latestMetric.inferred ? '#94a3b8' : '#1a202c' }}>
                    {formatIncome(latestMetric.income, org.currency)}
                  </span>
                  <span style={{ fontSize: '13px', color: '#94a3b8', marginLeft: '8px' }}>
                    {chartYearLabel(latestMetric.year)}{latestMetric.inferred ? ' · EA grants only' : ''}
                  </span>
                </div>
              )}
              <BarChartWithAxis
                entries={entries}
                color={METRIC_COLORS[metric]}
                currency={org.currency}
                idPrefix={orgSlug(org.name)}
                width={isMobile ? 360 : 1200}
                height={isMobile ? 190 : 340}
                maxBarWidth={isMobile ? 38 : 64}
                labelEveryYear={!isMobile}
                yearLabel={chartYearLabel}
              />
              {offCalendar && (
                <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '6px' }}>
                  Filings report each fiscal year (ending {MONTHS[fyEndMonth - 1]}), named by the year it ends in.
                </div>
              )}
              {metric === 'income' && (
                <div style={styles.legend}>
                  {[
                    { sw: GRANTS_COLOR, label: 'Income' },
                    { sw: METRIC_COLORS.income, label: 'From tracked EA grants' },
                    { sw: 'linear-gradient(to top, rgba(16,185,129,0.7), rgba(16,185,129,0.04))', label: 'No filing available: tracked EA grants only' },
                  ].map(({ sw, label }) => (
                    <span key={label} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ display: 'inline-block', width: '11px', height: '13px', background: sw, borderRadius: '2px', flexShrink: 0 }} />
                      {label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {grants.length > 0 && (
          <section style={styles.section}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <h2 style={{ ...styles.sectionTitle, fontSize: isMobile ? '22px' : '28px', marginBottom: 0 }}>EA grants</h2>
              {basisToggle}
            </div>
            {/* The grants database's own list, grouped by calendar or fiscal year. */}
            <div style={{ ...styles.grantList, padding: isMobile ? '0 10px' : '0 16px' }}>
              {!isMobile && (
                <div style={styles.grantListHeader}>
                  <div>Grantee</div>
                  <div>Grantmaker</div>
                  <div />
                  <div>Category</div>
                  <div style={{ textAlign: 'right' }}>Amount</div>
                  <div style={{ textAlign: 'right' }}>Date</div>
                </div>
              )}
              {grantGroups.map(group => (
                <div key={group.year}>
                  <div style={styles.yearHeading}>{yearLabel(group.year)}</div>
                  {group.items.map(g => (
                    <GrantRow
                      key={g.id}
                      grant={g}
                      isMobile={isMobile}
                      expanded={expandedGrants.has(g.id)}
                      financialsOrg={undefined}
                      expandedLabelStyle={NO_STYLE}
                      helpers={rowHelpers}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center', marginTop: '10px', fontSize: '14px' }}>
              {grants.length > 25 && (
                <button onClick={() => setShowAllGrants(v => !v)} style={styles.downloadButton}>
                  {showAllGrants ? 'Show fewer' : `Show all ${grants.length} grants`}
                </button>
              )}
              <Link href={`/?org=${encodeURIComponent(org.name)}`} style={styles.link}>Open in the grants database →</Link>
            </div>
            <p style={styles.smallPrint}>
              {fyNote && <>{fyNote} </>}Amounts in US dollars, as each grantmaker published them.
            </p>
          </section>
        )}

        {tableRows.length > 0 && (
          <section style={styles.section}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
              <h2 style={{ ...styles.sectionTitle, fontSize: isMobile ? '22px' : '28px', marginBottom: 0 }}>Filings</h2>
              <button onClick={downloadCsv} style={styles.downloadButton}>Download CSV</button>
            </div>
            <div style={{ ...styles.panel, padding: 0, overflowX: 'auto' }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {['Year', 'Period', 'Income', 'Total revenue', 'Expenses', 'Assets', 'Liabilities', 'Net assets', 'Tracked EA grants'].map((h, i) => (
                      <th key={h} style={{ ...styles.th, textAlign: i < 2 ? 'left' : 'right' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map(f => {
                    const muted = f.inferred ? { color: '#94a3b8' } : {};
                    return (
                      <tr key={`${f.year}-${f.inferred ? 'i' : 'f'}`}>
                        <td style={{ ...styles.td, fontWeight: 600, ...muted }}>{f.year}</td>
                        <td style={{ ...styles.td, textAlign: 'left', color: '#64748b', fontStyle: f.inferred ? 'italic' : 'normal' }}>
                          {periodLabel(f)}{f.short_period ? ' (short)' : ''}
                        </td>
                        {f.inferred ? (
                          <>
                            <td colSpan={6} style={{ ...styles.td, ...muted }} />
                            <td style={{ ...styles.td, ...muted }}>{money(f.income, org.currency)}</td>
                          </>
                        ) : (
                          <>
                            <td style={styles.td}>{money(f.income, org.currency)}</td>
                            <td style={styles.td}>{money(f.total_revenue, org.currency)}</td>
                            <td style={styles.td}>{money(f.expenses, org.currency)}</td>
                            <td style={styles.td}>{money(f.assets, org.currency)}</td>
                            <td style={styles.td}>{money(f.liabilities, org.currency)}</td>
                            <td style={styles.td}>{money(netAssets(f), org.currency)}</td>
                            <td style={styles.td}>
                              {f.short_period ? <span style={{ color: '#94a3b8' }}>carried forward</span> : money(f.grants, org.currency)}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p style={styles.smallPrint}>
              Income is contributions and grants received where the filing reports it, otherwise total revenue.
              Tracked EA grants are placed in the filing period containing their date, with amounts above a
              period&apos;s income carried into the next one or two periods.{' '}
              <Link href="/about#org-financials" style={styles.link}>How these figures are built</Link>
            </p>
          </section>
        )}

        <section style={styles.section}>
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', fontSize: '14px' }}>
            {url && (
              <a href={url} target="_blank" rel="noopener noreferrer" style={styles.link}>
                {source.label} on {source.name} ↗
              </a>
            )}
          </div>
        </section>

        <footer style={{ ...styles.footer, marginTop: isMobile ? '30px' : '60px', paddingTop: isMobile ? '20px' : '40px' }}>
          {generatedAt && (
            <p style={styles.footerText}>
              Data last updated on {new Date(generatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          )}
          <p style={styles.footerText}>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" style={styles.link}>GitHub</a>
            {' · '}
            <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" style={styles.link}>Feedback</a>
            {' · '}
            <a href="https://brianfoerster.com" target="_blank" rel="noopener noreferrer" style={styles.link}>brianfoerster.com</a>
          </p>
        </footer>
      </main>
    </>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  main: { maxWidth: '1400px', margin: '0 auto', padding: '20px 80px', position: 'relative', zIndex: 1 },
  header: plainHeader,
  nav: { display: 'flex', justifyContent: 'flex-start', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' },
  navLink: { fontSize: '14px', fontWeight: '600', color: '#64748b', textDecoration: 'none', padding: '5px 10px', borderRadius: '6px' },
  navLinkActive: { color: '#0f172a', backgroundColor: 'rgba(15,23,42,0.08)', boxShadow: 'inset 0 0 0 1px #94a3b8' },
  backLink: { display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '14px', fontWeight: 600, color: '#334155', textDecoration: 'none', padding: '7px 14px', border: '1px solid #d1d5db', borderRadius: '6px', backgroundColor: 'rgba(255,255,255,0.8)', marginTop: '6px', marginBottom: '22px' },
  title: { fontWeight: 'bold', margin: '0 0 18px', color: '#0f172a', letterSpacing: '-0.02em', lineHeight: 1.15 },
  tag: { display: 'inline-block', padding: '3px 10px', fontSize: '13px', fontWeight: 600, border: '1px solid', borderRadius: '3px', whiteSpace: 'nowrap', backgroundColor: 'rgba(255,255,255,0.7)' },
  section: { marginBottom: '32px' },
  sectionTitle: { fontWeight: 'bold', marginBottom: '16px', color: '#1a202c' },
  panel: { backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '8px', padding: '16px' },
  metricTab: { padding: '7px 14px', fontSize: '13px', fontWeight: 600, borderRadius: '4px', cursor: 'pointer' },
  inflationToggle: { display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#555', cursor: 'pointer', userSelect: 'none' },
  legend: { display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '12px', color: '#64748b', marginTop: '10px' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '14px', fontVariantNumeric: 'tabular-nums' },
  th: { padding: '10px 14px', fontSize: '12px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em', borderBottom: '1px solid #e5e7eb', backgroundColor: '#f9fafb', whiteSpace: 'nowrap' },
  td: { padding: '9px 14px', borderBottom: '1px solid #f1f5f9', textAlign: 'right', whiteSpace: 'nowrap', color: '#1a202c' },
  smallPrint: { fontSize: '12px', color: '#94a3b8', marginTop: '10px', lineHeight: 1.5 },
  downloadButton: { fontSize: '14px', fontWeight: 600, color: '#1a202c', backgroundColor: '#fff', border: '1.5px solid #1a202c', borderRadius: '4px', padding: '8px 14px', cursor: 'pointer' },
  segmented: { display: 'inline-flex', border: '1px solid #d1d5db', borderRadius: '6px', overflow: 'hidden', backgroundColor: 'white' },
  segment: { padding: '7px 12px', fontSize: '13px', fontWeight: 600, border: 'none', background: 'none', color: '#475569', cursor: 'pointer' },
  segmentActive: { backgroundColor: '#3a6ea5', color: 'white' },
  grantList: { backgroundColor: 'white', borderRadius: '4px', border: '1px solid #e5e7eb' },
  // Same columns and type as the grants database's list header.
  grantListHeader: { display: 'grid', gridTemplateColumns: '1fr 220px 0px 240px 110px 100px', gap: '8px', padding: '10px 0', borderBottom: '2px solid #e5e7eb', fontSize: '12px', fontWeight: 600, color: '#888', textTransform: 'uppercase', letterSpacing: '0.05em' },
  yearHeading: { padding: '14px 0 6px', borderBottom: '1px solid #e5e7eb', fontSize: '15px', fontWeight: 700, color: '#1a202c' },
  link: { color: '#3a6ea5', textDecoration: 'none' },
  footer: { borderTop: '1px solid #e5e7eb', textAlign: 'center' },
  footerText: { fontSize: '14px', color: '#666', marginBottom: '10px' },
};
