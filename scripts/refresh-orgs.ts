/**
 * Refresh Org Financials filings
 *
 *   npm run refresh:orgs            # US (ProPublica) + UK (Charity Commission)
 *   npm run refresh:orgs -- --us    # ProPublica only (fast)
 *
 * Fetches every filing for the organisations in data/orgs/registry.json and writes
 * data/orgs/filings.json, which build-orgs.ts turns into public/data/recipient-orgs.json.
 *
 * US: ProPublica Nonprofit Explorer API (IRS Form 990), one request per EIN. Filings
 *     without financial data are kept as period ends only: they mark where a filing
 *     period starts, so a short period (first return, year-end change) can be detected.
 * GB: the Charity Commission's public register extract (two ZIPs of tab-separated text).
 *     Its annual-return history only carries about five years, so years already in the
 *     cache that the extract no longer has are kept.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as readline from 'readline';
import { execSync } from 'child_process';

const REGISTRY = 'data/orgs/registry.json';
const CACHE = 'data/orgs/filings.json';
const PROPUBLICA = 'https://projects.propublica.org/nonprofits/api/v2/organizations';
const CC_BASE = 'https://ccewuksprdoneregsadata1.blob.core.windows.net/data/txt';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; EAGrantsDatabase/1.0)' };

export interface RegistryOrg {
  name: string;
  legal_name: string | null;
  country: 'US' | 'GB';
  ein?: string;
  cc_number?: string;
  category: string;
  notes: string | null;
  grant_aliases?: string[];
}

export interface CachedFiling {
  period_end: string; // YYYY-MM-DD (GB) or YYYY-MM (US)
  period_start?: string | null; // GB only (YYYY-MM-DD); US periods start after the previous one
  total_revenue: number | null;
  contributions: number | null;
  expenses: number | null;
  assets: number | null;
  liabilities: number | null;
  net_assets: number | null;
}

export interface CachedOrg {
  registered?: string | null;           // US: IRS ruling date; GB: registration date
  period_ends_without_data?: string[];   // YYYY-MM
  filings: CachedFiling[];
}

export interface FilingsCache {
  _comment?: string;
  fetched_at: string | null;
  orgs: Record<string, CachedOrg>;
}

export const orgKey = (o: RegistryOrg) => (o.country === 'GB' ? `cc:${o.cc_number}` : `ein:${o.ein}`);

const num = (v: unknown): number | null => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const ym = (taxPrd: number | string) => { const s = String(taxPrd); return `${s.slice(0, 4)}-${s.slice(4, 6)}`; };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function refreshUS(orgs: RegistryOrg[], cache: FilingsCache): Promise<void> {
  for (const o of orgs) {
    const key = orgKey(o);
    const prev = cache.orgs[key];
    let j: any;
    try {
      const res = await fetch(`${PROPUBLICA}/${o.ein}.json`, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      j = await res.json();
    } catch (e: any) {
      console.warn(`  ${o.name}: fetch failed (${e.message}); keeping cached filings`);
      continue;
    }
    const filings: CachedFiling[] = (j.filings_with_data || []).map((f: any) => ({
      period_end: ym(f.tax_prd),
      total_revenue: num(f.totrevenue),
      contributions: num(f.totcntrbgfts),
      expenses: num(f.totfuncexpns),
      assets: num(f.totassetsend),
      liabilities: num(f.totliabend),
      net_assets: num(f.totnetassetend),
    })).sort((a: CachedFiling, b: CachedFiling) => a.period_end.localeCompare(b.period_end));
    const withData = new Set(filings.map(f => f.period_end));
    const without = [...new Set<string>((j.filings_without_data || []).map((f: any) => ym(f.tax_prd)))]
      .filter(p => !withData.has(p)).sort();
    const added = filings.filter(f => !prev?.filings.some(p => p.period_end === f.period_end));
    if (prev && added.length) console.log(`  ${o.name}: new filing(s) ${added.map(f => f.period_end).join(', ')}`);
    cache.orgs[key] = { registered: j.organization?.ruling_date || null, period_ends_without_data: without, filings };
    await sleep(300);
  }
}

async function downloadAndExtract(name: string, dir: string): Promise<string> {
  const zipPath = path.join(dir, name);
  console.log(`  downloading ${name}...`);
  const res = await fetch(`${CC_BASE}/${name}`, { headers: UA });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  const out = path.join(dir, name.replace(/\.zip$/, ''));
  fs.mkdirSync(out, { recursive: true });
  try { execSync(`unzip -o -q "${zipPath}" -d "${out}"`, { stdio: 'ignore' }); }
  catch { execSync(`tar -xf "${zipPath}" -C "${out}"`); } // Windows' bsdtar reads zips
  const txt = fs.readdirSync(out).find(f => f.endsWith('.txt'));
  if (!txt) throw new Error(`${name}: no .txt inside`);
  return path.join(out, txt);
}

async function eachRow(file: string, fn: (row: Record<string, string>) => void): Promise<void> {
  const rl = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  let header: string[] | null = null;
  for await (const line of rl) {
    const cells = line.split('\t').map(c => c.trim());
    if (!header) { header = cells.map(c => c.replace(/^﻿/, '')); continue; }
    const row: Record<string, string> = {};
    header.forEach((h, i) => { row[h] = cells[i] ?? ''; });
    fn(row);
  }
}

async function refreshUK(orgs: RegistryOrg[], cache: FilingsCache): Promise<void> {
  const targets = new Map(orgs.map(o => [o.cc_number!, o]));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-extract-'));
  try {
    const master = await downloadAndExtract('publicextract.charity.zip', dir);
    const history = await downloadAndExtract('publicextract.charity_annual_return_history.zip', dir);
    const registered = new Map<string, string>();
    await eachRow(master, r => {
      // The master file has a row per linked subsidiary too; the main charity is subsidiary 0.
      if (targets.has(r.registered_charity_number) && (r.linked_charity_number || '0') === '0') {
        registered.set(r.registered_charity_number, (r.date_of_registration || '').slice(0, 10));
      }
    });
    const fresh = new Map<string, CachedFiling[]>();
    await eachRow(history, r => {
      if (!targets.has(r.registered_charity_number) || !r.fin_period_end_date) return;
      const list = fresh.get(r.registered_charity_number) || [];
      list.push({
        period_end: r.fin_period_end_date.slice(0, 10),
        period_start: (r.fin_period_start_date || '').slice(0, 10) || null,
        total_revenue: num(r.total_gross_income),
        contributions: null,
        expenses: num(r.total_gross_expenditure),
        assets: null, liabilities: null, net_assets: null,
      });
      fresh.set(r.registered_charity_number, list);
    });
    for (const o of orgs) {
      const key = orgKey(o);
      const prev = cache.orgs[key]?.filings || [];
      const now = fresh.get(o.cc_number!) || [];
      const have = new Set(now.map(f => f.period_end));
      const kept = prev.filter(f => !have.has(f.period_end)); // aged out of the extract
      const added = now.filter(f => !prev.some(p => p.period_end === f.period_end));
      if (added.length) console.log(`  ${o.name}: new filing(s) ${added.map(f => f.period_end).join(', ')}`);
      cache.orgs[key] = {
        registered: registered.get(o.cc_number!) || cache.orgs[key]?.registered || null,
        filings: [...now, ...kept].sort((a, b) => a.period_end.localeCompare(b.period_end)),
      };
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function main() {
  const orgs: RegistryOrg[] = JSON.parse(fs.readFileSync(REGISTRY, 'utf8')).orgs;
  const cache: FilingsCache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  const us = orgs.filter(o => o.country === 'US' && o.ein);
  const uk = orgs.filter(o => o.country === 'GB' && o.cc_number);
  console.log(`ProPublica: ${us.length} organisations`);
  await refreshUS(us, cache);
  if (!process.argv.includes('--us')) {
    console.log(`Charity Commission: ${uk.length} organisations`);
    await refreshUK(uk, cache);
  }
  // Drop cache entries for organisations no longer in the registry.
  const keep = new Set(orgs.map(orgKey));
  for (const k of Object.keys(cache.orgs)) if (!keep.has(k)) delete cache.orgs[k];
  cache.fetched_at = new Date().toISOString();
  const sorted = Object.fromEntries(Object.entries(cache.orgs).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(CACHE, JSON.stringify({ ...cache, orgs: sorted }, null, 2) + '\n');
  console.log(`Wrote ${CACHE}`);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
