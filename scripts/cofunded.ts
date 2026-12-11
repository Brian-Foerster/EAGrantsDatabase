/**
 * GiveWell co-funding
 *
 * GiveWell's grants list names every funder of each grant ("Funders: Coefficient Giving,
 * Effective Altruism Funds, Individual donor"). When another tracked grantmaker co-funded
 * a GiveWell grant, the same money also appears in that grantmaker's own list: EA Funds'
 * Global Health and Development Fund publishes its share (e.g. Pure Earth, July 2021:
 * GiveWell $8M = EA Funds $5.67M + Coefficient $2.13M), and Coefficient lists a few of
 * its GiveWell-routed grants directly.
 *
 * As with Coefficient's GiveWell-recommended grants, the money stays under GiveWell, which
 * made the grant, and the co-funder's row is flagged `exclude_from_total`. Flagged rows
 * are dropped from the database but still count toward the co-funder's published annual
 * total, so its residual doesn't re-add them.
 */

import { Grant } from '../types/grants';

const CO_FUNDERS: { funder: string; grantmaker: string; fund?: RegExp; exactOnly: boolean }[] = [
  // GHDF grants follow GiveWell's recommendations, so a GiveWell grant that names EA Funds
  // can be made up of several GHDF payments.
  { funder: 'Effective Altruism Funds', grantmaker: 'EA Funds', fund: /global health/i, exactOnly: false },
  // Coefficient also makes direct grants to many GiveWell grantees (universities, CHAI),
  // so only an exact-amount twin is treated as the same money.
  { funder: 'Coefficient Giving', grantmaker: 'Coefficient Giving', exactOnly: true },
];

const STOP = /\b(the|inc|incorporated|ltd|limited|llc|foundation|international|usa|us|blacksmith institute)\b/g;
function core(name: string): string {
  return name.toLowerCase()
    .replace(/ - \d{1,2}\/\d{1,2}\/\d{4}.*$/, '') // EA Funds "Org - 10/3/2022" suffix
    .replace(/\(.*?\)/g, ' ')
    .replace(STOP, ' ')
    .replace(/[^a-z0-9]/g, '');
}
export function sameOrg(a: string, b: string): boolean {
  const x = core(a), y = core(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 4 && l.includes(s);
}
const monthIndex = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, b * 0.005);

/**
 * SFF rounds co-funded by FLI ("FLI and Jaan Tallinn": "$162,000 and $179,000") record
 * every funder's share in one SFF row. FLI's part is FLI's money; when FLI's own grants
 * list also has it (AI Impacts, 2023), that part is taken off the SFF row so it is counted
 * once, under FLI. FLI shares that FLI doesn't list itself stay in the SFF row.
 */
export function netSffFliShares(grants: Grant[]): { netted: Grant[] } {
  const netted: Grant[] = [];
  const fli = grants.filter(g => g.grantmaker === 'FLI' && !g.is_residual);
  for (const s of grants) {
    if (s.grantmaker !== 'SFF' || !/^FLI\b/.test(s.fund || '')) continue;
    const split = (s.description || '').match(/Amounts by funder: \$([\d,]+)/);
    if (!split) continue;
    const fliPart = Number(split[1].replace(/,/g, ''));
    const year = Number(s.date.slice(0, 4));
    const twin = fli.find(f => sameOrg(f.recipient, s.recipient) && near(f.amount, fliPart)
      && Math.abs(Number(f.date.slice(0, 4)) - year) <= 1);
    if (!twin) continue;
    s.amount -= fliPart;
    s.description += ` FLI's $${fliPart.toLocaleString('en-US')} is counted under FLI.`;
    netted.push(s);
  }
  return { netted };
}

export function netGiveWellCofunding(grants: Grant[]): { flagged: Grant[] } {
  const flagged: Grant[] = [];
  const givewell = grants.filter(g => g.grantmaker === 'GiveWell' && !g.is_residual && g.funders?.length);
  for (const cf of CO_FUNDERS) {
    const pool = grants.filter(g => g.grantmaker === cf.grantmaker && !g.is_residual && !g.exclude_from_total
      && (!cf.fund || cf.fund.test(g.fund || '')));
    for (const gw of givewell.filter(g => g.funders!.includes(cf.funder))) {
      const m = monthIndex(gw.date);
      const window = pool.filter(g => !g.exclude_from_total && Math.abs(monthIndex(g.date) - m) <= 4);
      let picks: Grant[];
      if (cf.exactOnly) {
        const twin = window.find(g => near(g.amount, gw.amount) && sameOrg(g.recipient, gw.recipient));
        picks = twin ? [twin] : [];
      } else {
        // Same recipient, or an exact-amount payment to a fiscal sponsor (Agency Fund via
        // GDI Solutions), filling up to the GiveWell grant's amount, nearest dates first.
        const cands = window
          .filter(g => sameOrg(g.recipient, gw.recipient) || near(g.amount, gw.amount))
          .sort((a, b) => Math.abs(monthIndex(a.date) - m) - Math.abs(monthIndex(b.date) - m));
        picks = [];
        let sum = 0;
        for (const g of cands) if (sum + g.amount <= gw.amount * 1.01) { picks.push(g); sum += g.amount; }
      }
      for (const g of picks) {
        g.exclude_from_total = true;
        g.description = [g.description, `Part of GiveWell's grant to ${gw.recipient} (${gw.date.slice(0, 7)}), where it is counted.`]
          .filter(Boolean).join(' ');
        flagged.push(g);
      }
    }
  }
  return { flagged };
}
