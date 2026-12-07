/**
 * Build Org Financials (public/data/recipient-orgs.json)
 *
 *   npm run build:orgs            # rebuild from the filings cache + grants.min.json
 *   npm run build:orgs -- --check # rebuild in memory and fail if the committed file differs
 *
 * Inputs: data/orgs/registry.json (which organisations), data/orgs/filings.json (their
 * public filings, from `npm run refresh:orgs`) and public/data/grants.min.json (the
 * grants each organisation received). No network access, so CI can rebuild it.
 *
 * - Grants are matched to an organisation by normalised name (case, punctuation,
 *   "The", "Inc"/"Ltd", parenthetical acronyms like "(AMF)") plus the registry's aliases.
 * - Each grant is placed in the filing period that contains its date. Periods come from
 *   the filings themselves, so a change of year-end is followed.
 * - A short period (a first return covering part of a year, or the stub period of a
 *   year-end change) shows its figures but no grant overlay: comparing a year of grants
 *   with a few months of income is meaningless. Its grants carry into the next period.
 * - Income is contributions and grants received when the filing reports it (US), else
 *   total revenue / gross income. Total revenue includes investment gains and losses,
 *   which swing wildly for endowed organisations.
 *
 * Build checks (the build fails if either breaks):
 *   1. Every filing in the cache appears as a real (not inferred) filing year.
 *   2. Every organisation's grant figures add back up to the grants matched to it in
 *      grants.min.json (nothing is lost or invented by period bucketing or carry-forward).
 */

import * as fs from 'fs';
import { RegistryOrg, FilingsCache, CachedFiling, orgKey } from './refresh-orgs';

const REGISTRY = 'data/orgs/registry.json';
const CACHE = 'data/orgs/filings.json';
const GRANTS = 'public/data/grants.min.json';
const OUTPUT = 'public/data/recipient-orgs.json';

// Annual average GBP/USD rates (Bank of England / FRED).
const GBP_USD_RATES: Record<number, number> = {
  2010: 1.546, 2011: 1.604, 2012: 1.585, 2013: 1.564, 2014: 1.648, 2015: 1.529, 2016: 1.355,
  2017: 1.289, 2018: 1.335, 2019: 1.277, 2020: 1.284, 2021: 1.376, 2022: 1.237, 2023: 1.244,
  2024: 1.281, 2025: 1.286,
};
const GBP_USD_FALLBACK = 1.27;
const rate = (year: number) => GBP_USD_RATES[year] ?? GBP_USD_FALLBACK;

const CATEGORY_MAP: Record<string, string> = {
  global_health_delivery: 'GH', global_health_research: 'GH', global_health_meta: 'GH',
  animal_welfare: 'AW', animal_welfare_meta: 'AW', ai_safety: 'LTXR', biosecurity_nuclear: 'LTXR',
  ea_meta: 'Meta', climate: 'Climate', policy: 'Policy', other: 'Other',
};
const CAT_ORDER: Record<string, number> = { GH: 0, LTXR: 1, AW: 2, Meta: 3, Climate: 4, Policy: 5, Other: 6 };

/** Normalised organisation name used to match grant recipients. */
export function nameCore(name: string): string {
  return name.toLowerCase()
    .replace(/\s+-\s+\d{1,2}\/\d{1,2}\/\d{4}.*$/, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/&/g, ' and ')
    .trim()
    .replace(/^the\s+/, '')
    .replace(/[,.]?\s+(inc|incorporated|ltd|limited|llc|corp|corporation)\.?$/, '')
    .replace(/[^a-z0-9]/g, '');
}

const monthIdx = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
const yearOf = (m: number) => Math.floor(m / 12);
const ymOf = (m: number) => `${yearOf(m)}-${String((m % 12) + 1).padStart(2, '0')}`;

interface OutFiling {
  year: number;
  period_end?: string;
  period_months?: number;
  short_period?: boolean;
  income: number | null;
  total_revenue?: number | null;
  contributions: number | null;
  expenses: number | null;
  assets: number | null;
  liabilities: number | null;
  net_assets: number | null;
  grants?: number | null;
  grants_carryforward?: boolean;
  inferred?: boolean;
}

interface GrantRow { recipient: string; amount: number; date: string; currency?: string }

/** recipient core -> grants (USD) by month, plus the raw names seen. */
function indexGrants(grants: GrantRow[]) {
  const byCore = new Map<string, { names: Set<string>; months: Map<number, number> }>();
  for (const g of grants) {
    const raw = (g.recipient || '').trim();
    if (!raw || !/^\d{4}-\d{2}/.test(g.date || '')) continue;
    const core = nameCore(raw);
    if (!core) continue;
    const m = monthIdx(g.date);
    const usd = g.currency === 'GBP' ? g.amount * rate(yearOf(m)) : g.amount;
    if (!byCore.has(core)) byCore.set(core, { names: new Set(), months: new Map() });
    const e = byCore.get(core)!;
    e.names.add(raw.toLowerCase());
    e.months.set(m, (e.months.get(m) || 0) + usd);
  }
  return byCore;
}

/**
 * Spread grants across real filings so a year's overlay doesn't exceed its income:
 * excess carries into the next filings' headroom for up to `maxCarry` years and is then
 * deposited in full, so the total attributed always equals the total grants. Short
 * periods take no overlay; their grants carry forward like excess. Returns the amount
 * left undeposited (only possible when there is no full-period filing to hold it).
 */
function applyCarryForward(filings: OutFiling[], maxCarry = 2): number {
  const real = filings.filter(f => !f.inferred && f.income != null && f.income > 0).sort((a, b) => a.year - b.year);
  if (!real.length) return 0;
  const raw = new Map(real.map(f => [f, f.grants || 0]));
  const overlay = new Map(real.map(f => [f, 0]));
  let deferred: { amt: number; origin: number }[] = [];
  for (const f of real) {
    const own = raw.get(f)!;
    if (f.short_period) {
      if (own > 0) deferred.push({ amt: own, origin: f.year });
      continue;
    }
    const income = f.income!;
    let ov = Math.min(own, income);
    let capacity = income - ov;
    deferred.sort((a, b) => a.origin - b.origin);
    for (const d of deferred) {
      if (capacity <= 0) break;
      const take = Math.min(d.amt, capacity);
      d.amt -= take; capacity -= take; ov += take;
    }
    for (const d of deferred) if (d.amt > 0 && d.origin + maxCarry <= f.year) { ov += d.amt; d.amt = 0; }
    deferred = deferred.filter(d => d.amt > 0);
    if (own > income) deferred.push({ amt: own - income, origin: f.year });
    overlay.set(f, ov);
  }
  const leftover = deferred.reduce((s, d) => s + d.amt, 0);
  const lastFull = [...real].reverse().find(f => !f.short_period);
  if (lastFull) overlay.set(lastFull, overlay.get(lastFull)! + leftover);
  for (const f of real) {
    if (f.short_period) { f.grants = null; continue; }
    const smoothed = Math.round(overlay.get(f)!);
    f.grants = smoothed > 0 ? smoothed : null;
    f.grants_carryforward = smoothed !== Math.round(raw.get(f)!);
  }
  return lastFull ? 0 : leftover;
}

function buildOrg(o: RegistryOrg, cached: FilingsCache['orgs'][string] | undefined,
  index: ReturnType<typeof indexGrants>, claimed: Map<string, string>) {
  const currency = o.country === 'GB' ? 'GBP' : 'USD';
  const filings: CachedFiling[] = (cached?.filings || []).slice().sort((a, b) => a.period_end.localeCompare(b.period_end));

  // Matched grants.
  const cores = new Set([o.name, ...(o.grant_aliases || [])].map(nameCore));
  const months = new Map<number, number>();
  const names = new Set<string>();
  for (const core of cores) {
    const e = index.get(core);
    if (!e) continue;
    const owner = claimed.get(core);
    if (owner && owner !== o.name) throw new Error(`Grant recipient "${core}" matches both ${owner} and ${o.name}`);
    claimed.set(core, o.name);
    e.names.forEach(n => names.add(n));
    for (const [m, usd] of e.months) {
      const native = currency === 'GBP' ? usd / rate(yearOf(m)) : usd;
      months.set(m, (months.get(m) || 0) + native);
    }
  }
  const totalGrants = [...months.values()].reduce((a, b) => a + b, 0);

  // Period ends (with and without financial data) define the periods grants fall into.
  const ends = [...new Set([...filings.map(f => monthIdx(f.period_end)),
    ...(cached?.period_ends_without_data || []).map(monthIdx)])].sort((a, b) => a - b);
  const periodEndFor = (m: number): number => {
    if (!ends.length) return yearOf(m) * 12 + 11; // no filings: calendar years
    const first = ends[0], last = ends[ends.length - 1];
    if (m > last) return last + 12 * Math.ceil((m - last) / 12);
    const e = ends.find(x => x >= m)!;
    if (e === first && first - m >= 12) return first - 12 * Math.floor((first - m) / 12);
    return e;
  };
  // Grants by the period that contains them. Grants in a period with no financial filing
  // (a return without data, or a year not filed yet) go to a filing ending in the same
  // year if there is one, else to an inferred bar for that year. Keyed by period end, not
  // year, because a year-end change can put two filings in one calendar year.
  const add = (m: Map<number, number>, k: number, v: number) => m.set(k, (m.get(k) || 0) + v);
  const realEnds = filings.map(f => monthIdx(f.period_end));
  const filingGrants = new Map<number, number>();
  const inferredByYear = new Map<number, number>();
  for (const [m, amt] of months) {
    const e = periodEndFor(m);
    if (realEnds.includes(e)) { add(filingGrants, e, amt); continue; }
    const sameYear = realEnds.filter(r => yearOf(r) === yearOf(e)).pop();
    if (sameYear !== undefined) add(filingGrants, sameYear, amt);
    else add(inferredByYear, yearOf(e), amt);
  }

  // Real filings.
  const out: OutFiling[] = [];
  const seenYears = new Set<number>();
  for (const f of filings) {
    const end = monthIdx(f.period_end);
    const y = yearOf(end);
    if (seenYears.has(y)) console.warn(`  ${o.name}: two filings end in ${y}; both kept`);
    seenYears.add(y);
    // Period length: the stated start (UK), else the previous return's end. An
    // organisation's first return can also be cut short by its registration (UK) or IRS
    // ruling (US) date when that falls inside the period (80,000 Hours Foundation:
    // registered March 2025, first return "January–December 2025"). Ruling dates can
    // postdate early returns, so they only ever shorten a first period, never lengthen it.
    let months: number | undefined;
    const prev = ends.filter(x => x < end).pop();
    if (f.period_start) months = end - monthIdx(f.period_start) + 1;
    else if (prev !== undefined) months = end - prev;
    const reg = cached?.registered ? monthIdx(cached.registered) : undefined;
    if (prev === undefined && reg !== undefined && reg <= end && end - reg + 1 < (months ?? 12)) {
      months = end - reg + 1;
    }
    const contributions = f.contributions;
    out.push({
      year: y,
      period_end: ymOf(end),
      ...(months !== undefined && months !== 12 ? { period_months: months } : {}),
      ...(months !== undefined && months < 11 ? { short_period: true } : {}),
      income: contributions != null && contributions > 0 ? contributions : f.total_revenue,
      total_revenue: f.total_revenue,
      contributions,
      expenses: f.expenses,
      assets: f.assets,
      liabilities: f.liabilities,
      net_assets: f.net_assets,
      grants: filingGrants.get(end) || null,
    });
  }
  // A filing with no positive income can't hold an overlay: its grants go to another
  // filing that year, or to an inferred bar.
  const hasIncome = (f: OutFiling) => f.income != null && f.income > 0;
  for (const f of out) {
    if (hasIncome(f) || !f.grants) continue;
    const other = out.filter(x => x !== f && x.year === f.year && hasIncome(x)).pop();
    if (other) other.grants = (other.grants || 0) + f.grants;
    else add(inferredByYear, f.year, f.grants);
    f.grants = null;
  }
  for (const [y, amt] of [...inferredByYear].sort((a, b) => a[0] - b[0])) {
    if (Math.round(amt) <= 0) continue;
    out.push({ year: y, income: Math.round(amt), contributions: Math.round(amt), expenses: null, assets: null, liabilities: null, net_assets: null, inferred: true });
  }
  for (const f of out) if (f.grants) f.grants = Math.round(f.grants);
  out.sort((a, b) => a.year - b.year || Number(!!a.inferred) - Number(!!b.inferred));
  const undeposited = applyCarryForward(out);

  // Check 1: every cached filing is a real filing year.
  for (const f of filings) {
    if (!out.some(x => !x.inferred && x.period_end === f.period_end.slice(0, 7))) {
      throw new Error(`${o.name}: filing ending ${f.period_end} is missing from the output`);
    }
  }
  // Check 2: grant figures add back up to the matched grants.
  const shown = out.reduce((s, f) => s + (f.inferred ? f.income || 0 : f.grants || 0), 0);
  if (Math.abs(shown + undeposited - totalGrants) > out.length + 1) {
    throw new Error(`${o.name}: grant figures total ${Math.round(shown + undeposited)} but ${Math.round(totalGrants)} of grants are matched`);
  }

  const latestReal = filings.at(-1);
  return {
    name: o.name,
    legal_name: o.legal_name,
    category: CATEGORY_MAP[o.category] || 'Other',
    detail_category: o.category,
    country: o.country,
    currency,
    source: o.country === 'GB' ? 'charity_commission' : 'propublica',
    ein: o.ein ?? null,
    cc_number: o.cc_number ?? null,
    notes: o.notes,
    fy_end_month: latestReal ? Number(latestReal.period_end.slice(5, 7)) : 12,
    grant_names: [...names].sort(),
    filings: out,
  };
}

export function buildOrgs() {
  const registry: RegistryOrg[] = JSON.parse(fs.readFileSync(REGISTRY, 'utf8')).orgs;
  const cache: FilingsCache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  const grantsFile = JSON.parse(fs.readFileSync(GRANTS, 'utf8'));
  const grants: GrantRow[] = Array.isArray(grantsFile) ? grantsFile : Object.values(grantsFile).find(Array.isArray) as GrantRow[];
  const index = indexGrants(grants);
  const claimed = new Map<string, string>();
  const orgs = registry.map(o => buildOrg(o, cache.orgs[orgKey(o)], index, claimed));
  orgs.sort((a, b) => (CAT_ORDER[a.category] ?? 99) - (CAT_ORDER[b.category] ?? 99) || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  return {
    generated_at: new Date().toISOString(),
    filings_fetched_at: cache.fetched_at,
    org_count: orgs.length,
    filing_count: orgs.reduce((s, o) => s + o.filings.length, 0),
    orgs,
  };
}

function main() {
  const result = buildOrgs();
  const inferred = result.orgs.reduce((s, o) => s + o.filings.filter(f => f.inferred).length, 0);
  const short = result.orgs.reduce((s, o) => s + o.filings.filter(f => f.short_period).length, 0);
  if (process.argv.includes('--check')) {
    const strip = (r: any) => JSON.stringify({ ...r, generated_at: undefined });
    const committed = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'));
    if (strip(committed) !== strip(result)) {
      console.error(`${OUTPUT} is out of date: run npm run build:orgs`);
      process.exit(1);
    }
    console.log(`${OUTPUT} matches its inputs (${result.org_count} orgs)`);
    return;
  }
  fs.writeFileSync(OUTPUT, JSON.stringify(result, null, 2) + '\n');
  console.log(`Org Financials: ${result.org_count} orgs, ${result.filing_count} filing-years (${inferred} inferred from grants, ${short} short periods) -> ${OUTPUT}`);
}

if (require.main === module) {
  try { main(); } catch (e: any) { console.error(`build:orgs failed: ${e.message}`); process.exit(1); }
}
