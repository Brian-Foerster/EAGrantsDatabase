/**
 * Coefficient Giving's grants made through GiveWell.
 *
 * These are counted under GiveWell everywhere, so the pipeline drops Coefficient's own
 * records of them. This keeps them in a separate file (lib/via-givewell.json) that the
 * site adds only when Coefficient is selected and GiveWell isn't, so nothing is ever
 * counted twice. They never enter scraped-grants.json, totals, or org data.
 *
 * Two sources:
 *  1. Coefficient's own records (flagged `exclude_from_total`): its exact share.
 *  2. Coefficient publishes these late, so from SUPPLEMENT_FROM on, GiveWell's grants
 *     funded by Coefficient ALONE are added unless Coefficient already lists them.
 *     Grants with other funders are left out because GiveWell doesn't publish the split.
 *
 * Runs inside scrape-all. To rebuild from the last scrape: npx tsx scripts/via-givewell.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { Grant } from '../types/grants';
import { isOutOfScope } from './scope';
import { netGiveWellCofunding, sameOrg } from './cofunded';

export const VIA_GIVEWELL_PATH = path.join(process.cwd(), 'lib', 'via-givewell.json');
const CG = 'Coefficient Giving';
const SUPPLEMENT_FROM = '2025-01-01';
const YEAR_MS = 365 * 86400e3;

// Coefficient often lists a GiveWell grant at a slightly different amount and title
// ("Chlorine Dispenser Pilot in Nigeria"), so a loose amount match also needs a shared word.
const titleWords = (t: string) => t.toLowerCase().split(/[^a-z]+/)
  .filter(w => w.length >= 5 && !/^(programs?|grants?|support|general)$/.test(w));

/** Expects the combined scrape, after netGiveWellCofunding has flagged its rows. */
export function buildViaGiveWell(all: Grant[]): Grant[] {
  const cg = all.filter(g => g.grantmaker === CG && !g.is_residual);
  const own = cg.filter(g => g.exclude_from_total && !isOutOfScope(g));
  const alreadyListed = (gw: Grant) => cg.some(c =>
    sameOrg(c.recipient, gw.recipient)
    && Math.abs(Date.parse(c.date) - Date.parse(gw.date)) < YEAR_MS
    && Math.abs(c.amount - gw.amount) <= gw.amount * 0.25
    && titleWords(c.title).some(w => titleWords(gw.title).includes(w)));
  const supplement = all.filter(g => g.grantmaker === 'GiveWell' && !g.is_residual
    && g.date >= SUPPLEMENT_FROM
    && g.funders?.length === 1 && g.funders[0] === CG
    && g.recipient !== CG
    && !alreadyListed(g));
  return [...own, ...supplement]
    .map(g => ({
      ...g,
      id: `via-${g.id}`,
      grantmaker: CG,
      fund: undefined,
      funders: undefined,
      exclude_from_total: undefined,
      via: 'GiveWell',
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function writeViaGiveWell(rows: Grant[]) {
  fs.writeFileSync(VIA_GIVEWELL_PATH, JSON.stringify(rows));
  const sum = rows.reduce((s, g) => s + g.amount, 0);
  console.log(`Coefficient grants via GiveWell: ${rows.length} rows, $${(sum / 1e6).toFixed(1)}M (${rows.filter(g => g.id.startsWith('via-gw-')).length} from GiveWell's records)`);
}

if (/via-givewell\.ts$/.test(process.argv[1] || '')) {
  const load = (f: string) => { const j = JSON.parse(fs.readFileSync(path.join(process.cwd(), f), 'utf8')); return (j.grants || j) as Grant[]; };
  const all = [
    ...load('data/raw/coefficient-giving-result.json'),
    ...load('lib/scraped-grants.json').filter(g => g.grantmaker === 'GiveWell'),
  ];
  netGiveWellCofunding(all);
  const rows = buildViaGiveWell(all);
  writeViaGiveWell(rows);
}
