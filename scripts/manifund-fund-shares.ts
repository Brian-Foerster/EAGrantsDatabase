/**
 * Shared logic for funds that give through Manifund (AISTOF, Sunlight Fund, ...).
 *
 * Their grants are donations from the fund's Manifund profile to Manifund projects. Those
 * projects are already Manifund rows at their all-donor total, so lib/aggregator.ts moves
 * each fund's share off the matching Manifund row (by project URL) and lists it under the
 * fund instead: the money is counted once. Manifund's projects API has no donor on each
 * txn, but each project page's flight payload does (from_id + amount), so the share is read
 * from there. Output files are derived and rewritten in full each run.
 *
 * Run AFTER `npm run refresh:manifund`, which decides which projects exist.
 */
import * as fs from 'fs';
import * as path from 'path';
import { recordNoLongerPublic } from './no-longer-public';

export interface ManifundFund {
  grantmaker: string;          // name used in the data
  profileId: string;           // the fund's Manifund profile id (donations come from_id this)
  since: string;               // only scan projects created on or after this date
  outFile: string;             // e.g. 'aistof-regrants.json' under data/raw
  idPrefix: string;            // row id prefix, e.g. 'aistof'
  regrantOf: string[];         // funders whose tracked grants to this fund are netted out
  focusFallback: string;
}

type Row = { id: string; title: string; recipient: string; amount: number; date: string; category?: string; focus_area?: string; url?: string };
type Txn = { id: string; from_id: string | null; amount: number; token: string; created_at: string; project: string; type: string };

const MANIFUND = path.join(process.cwd(), 'data', 'raw', 'manifund-regrants.json');
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function flightPayload(html: string): string {
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map(m => m[1]);
  try { return JSON.parse('"' + chunks.join('') + '"'); } catch { return chunks.join('').replace(/\\"/g, '"'); }
}

/**
 * Txns for the page's own project. The payload also embeds other projects' txns
 * (related projects, the creator's earlier rounds), so keep only the project id that
 * sits next to this page's slug.
 */
export function txnsFromPage(html: string, slug: string): Txn[] {
  const blob = flightPayload(html);
  const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const idm = new RegExp(`"id":"([0-9a-f-]{36})"[^{}]{0,600}?"slug":"${esc}"`).exec(blob);
  if (!idm) return [];
  const seen = new Map<string, Txn>();
  const re = /\{"id":"([0-9a-f-]{36})","from_id":(null|"[0-9a-f-]{36}"),"to_id":"[0-9a-f-]{36}","amount":([\d.]+),"token":"([^"]+)","created_at":"([^"]+)","project":"?([0-9a-f-]*)"?,[^{}]*?"type":"([^"]+)"/g;
  for (const m of blob.matchAll(re)) {
    if (m[6] !== idm[1]) continue;
    seen.set(m[1], { id: m[1], from_id: m[2] === 'null' ? null : m[2].slice(1, -1), amount: +m[3], token: m[4], created_at: m[5], project: m[6], type: m[7] });
  }
  return [...seen.values()];
}

export async function refreshFundShares(fund: ManifundFund, write: boolean): Promise<void> {
  const out_path = path.join(process.cwd(), 'data', 'raw', fund.outFile);
  const rows: Row[] = JSON.parse(fs.readFileSync(MANIFUND, 'utf8'));
  const candidates = rows.filter(r => (r.date || '') >= fund.since && /manifund\.org\/projects\//.test(r.url || ''));
  console.log(`Scanning ${candidates.length} Manifund projects (dated ${fund.since}+) for ${fund.grantmaker} donations…`);

  const out: Record<string, unknown>[] = [];
  let failed = 0;
  for (const [i, r] of candidates.entries()) {
    process.stdout.write(`\r  ${i + 1}/${candidates.length}`);
    let html = '';
    try {
      const res = await fetch(r.url!, { headers: { 'User-Agent': 'EAGrantsDatabase/1.0' } });
      if (!res.ok) throw new Error(String(res.status));
      html = await res.text();
    } catch { failed++; await sleep(300); continue; }
    const slug = r.url!.replace(/^.*\/projects\//, '').replace(/[/?#].*$/, '');
    const mine = txnsFromPage(html, slug).filter(t => t.from_id === fund.profileId && t.type === 'project donation' && t.token === 'USD');
    const amount = mine.reduce((s, t) => s + t.amount, 0);
    if (amount > 0) {
      const share = Math.min(amount, r.amount);
      const first = mine.map(t => t.created_at).sort()[0].slice(0, 10);
      out.push({
        id: `${fund.idPrefix}-${r.id}`,
        title: r.title,
        recipient: r.recipient,
        amount: share,
        currency: 'USD',
        date: first,
        grantmaker: fund.grantmaker,
        description: `${fund.grantmaker}'s donation to this Manifund project ($${share.toLocaleString('en-US')} of the project's $${r.amount.toLocaleString('en-US')}); the rest stays under Manifund.`,
        category: r.category || 'LTXR',
        focus_area: r.focus_area || fund.focusFallback,
        fund: 'Via Manifund',
        url: r.url,
        regrant: true,
        regrant_of: fund.regrantOf,
        manifund_id: r.id,
      });
    }
    await sleep(150);
  }
  process.stdout.write('\n');
  if (failed) console.warn(`  ${failed} project pages failed to load — re-run before writing.`);

  out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const total = out.reduce((s, g) => s + (g.amount as number), 0);
  console.log(`${fund.grantmaker}: ${out.length} projects, $${(total / 1e6).toFixed(2)}M`);
  for (const g of out) console.log(`  ${g.date}  $${String(g.amount).padStart(8)}  ${String(g.title).slice(0, 70)}`);

  // Donations held before but no longer visible (e.g. the project was made private).
  const previous: { manifund_id?: string; title?: string; amount?: number }[] =
    fs.existsSync(out_path) ? JSON.parse(fs.readFileSync(out_path, 'utf8')) : [];
  const nowIds = new Set(out.map(g => g.manifund_id));
  const dropped = previous.filter(g => !nowIds.has(g.manifund_id));
  if (dropped.length) {
    console.log(`  no longer visible: ${dropped.length} donation(s), $${dropped.reduce((s, g) => s + (g.amount || 0), 0).toLocaleString()}`);
    dropped.forEach(g => console.log(`    $${String(g.amount).padStart(8)}  ${String(g.title).slice(0, 70)}`));
  }

  if (!write) { console.log('\n(dry run — pass --write to save)'); return; }
  if (failed) { console.error('Not writing: some pages failed.'); process.exit(1); }
  fs.writeFileSync(out_path, JSON.stringify(out, null, 1) + '\n');
  recordNoLongerPublic(`data/raw/${fund.outFile}`, `${fund.grantmaker} donation no longer visible on its Manifund project page`, dropped);
  console.log(`Wrote ${out_path}`);
}
