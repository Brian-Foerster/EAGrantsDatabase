/**
 * EA Funds Scraper
 * Source: https://funds.effectivealtruism.org/api/grants (CSV)
 * Supplements with payout report pages from https://funds.effectivealtruism.org/payouts
 */

import { parse } from 'csv-parse/sync';
import * as cheerio from 'cheerio';
import { Grant, ScrapeResult } from '../../types/grants';
import { fetchWithRetry, normalizeDate, saveRawData, parseDollarAmount, makeGrantId, withTextFragment } from '../scraper-utils';
import fundMapping from '../mappings/eaf-funds.json';

const API_URL = 'https://funds.effectivealtruism.org/api/grants';
const PAYOUT_SITEMAP_URL = 'https://funds.effectivealtruism.org/sitemap.xml';
const FUND_URLS: Record<string, string> = {
  'Long-Term Future Fund': 'https://funds.effectivealtruism.org/funds/far-future',
  'EA Infrastructure Fund': 'https://funds.effectivealtruism.org/funds/ea-community',
  'Animal Welfare Fund': 'https://funds.effectivealtruism.org/funds/animal-welfare',
  'Global Health and Development Fund': 'https://funds.effectivealtruism.org/funds/global-development',
};

interface EAFRawGrant {
  id: string;
  fund: string;
  description: string;
  grantee: string;
  amount: string;
  round: string;
  published: string;
  year: string;
  highlighted: string;
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function mapFundToCategory(fund: string): string {
  return (fundMapping as Record<string, string>)[fund] || 'Other';
}

function normalizeFundName(fund: string): string {
  if (!fund) return '';
  const cleaned = fund.trim();
  if (/^EA Meta Fund$/i.test(cleaned)) return 'EA Infrastructure Fund';
  if (/^EA Community Fund$/i.test(cleaned)) return 'EA Infrastructure Fund';
  if (/^Effective Altruism Infrastructure Fund$/i.test(cleaned)) return 'EA Infrastructure Fund';
  if (/^Global Development Fund$/i.test(cleaned)) return 'Global Health and Development Fund';
  if (/^Far Future Fund$/i.test(cleaned)) return 'Long-Term Future Fund';
  return cleaned;
}

function parseRound(round: string): string {
  if (!round) return '';
  // "2025 Q3" â†’ "2025-07-01"
  const match = round.match(/(\d{4})\s*Q(\d)/i);
  if (match) {
    const year = match[1];
    const quarter = parseInt(match[2], 10);
    const month = String((quarter - 1) * 3 + 1).padStart(2, '0');
    return `${year}-${month}-01`;
  }
  return normalizeDate(round);
}

function fundUrl(fund: string): string | undefined {
  return FUND_URLS[fund] || 'https://funds.effectivealtruism.org/grants';
}

function normalizeRecipient(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferFundFromTitle(title: string): string | null {
  if (/Animal Welfare Fund/i.test(title)) return 'Animal Welfare Fund';
  if (/Long-Term Future Fund/i.test(title)) return 'Long-Term Future Fund';
  if (/EA Infrastructure Fund/i.test(title)) return 'EA Infrastructure Fund';
  if (/EA Meta Fund/i.test(title)) return 'EA Infrastructure Fund';
  if (/EA Community Fund/i.test(title)) return 'EA Infrastructure Fund';
  if (/Global Health and Development Fund/i.test(title)) return 'Global Health and Development Fund';
  if (/Global Development Fund/i.test(title)) return 'Global Health and Development Fund';
  if (/Far Future Fund/i.test(title)) return 'Long-Term Future Fund';
  return null;
}

function inferDateFromTitle(title: string): string {
  const yearMatches = title.match(/\b(20\d{2})\b/g) || [];
  const year = yearMatches.length ? yearMatches[yearMatches.length - 1] : '';
  const monthMatches: { month: string; index: number }[] = [];
  for (const month of MONTHS) {
    const regex = new RegExp(`\\b${month}\\b`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(title)) !== null) {
      monthMatches.push({ month, index: match.index });
    }
  }
  monthMatches.sort((a, b) => a.index - b.index);
  if (year && monthMatches.length > 0) {
    const firstMonth = monthMatches[0].month;
    const monthIndex = MONTHS.indexOf(firstMonth) + 1;
    const month = String(monthIndex).padStart(2, '0');
    return `${year}-${month}-01`;
  }
  if (year) return `${year}-07-01`;
  return '';
}

function extractGrantItems($: cheerio.CheerioAPI): string[] {
  const items: string[] = [];
  const headings = $('h2,h3,h4').filter((_, el) => {
    const text = $(el).text();
    return /All Grants|Grants We Approved|Grant Recommendations|Grant recommendations|All grants/i.test(text);
  });

  headings.each((_, el) => {
    let node = $(el).next();
    while (node.length && !node.is('h2,h3,h4')) {
      node.find('li').each((__, li) => {
        const text = $(li).text().replace(/\s+/g, ' ').trim();
        if (text) items.push(text);
      });
      node = node.next();
    }
  });

  if (items.length === 0) {
    $('li').each((_, li) => {
      const text = $(li).text().replace(/\s+/g, ' ').trim();
      if (text && /\$/.test(text)) items.push(text);
    });
  }

  return items;
}

function parseGrantItem(text: string): { recipient: string; amount: number; description: string } | null {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned.includes('$')) return null;

  const parseMoney = (rawAmount: string, suffix?: string): number => {
    let normalized = rawAmount.trim();
    // Handle occasional upstream thousands separator typo, e.g. "30.000" -> "30000".
    if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '');
    }
    // Handle european-style formatting if it appears, e.g. "12.345,67" -> "12345.67".
    if (/^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    }
    const base = parseDollarAmount(normalized);
    if (base <= 0) return 0;
    const s = (suffix || '').toLowerCase();
    if (s === 'k') return base * 1_000;
    if (s === 'm') return base * 1_000_000;
    if (s === 'b') return base * 1_000_000_000;
    return base;
  };

  const extract = (
    match: RegExpMatchArray,
    recipientIndex: number,
    amountIndex: number,
    suffixIndex: number,
    descIndex: number
  ) => {
    const recipient = (match[recipientIndex] || '').trim().replace(/[:\-–—\s]+$/, '');
    const amount = parseMoney(match[amountIndex] || '', match[suffixIndex] || '');
    const description = (match[descIndex] || '').trim();
    if (!recipient || amount <= 0) return null;
    if (recipient.length > 120) return null;
    // Filter narrative sentence fragments that are not organizations.
    if (/^(we|in|by|if|of|for|our|their|these|this|it)\b/i.test(recipient)) return null;
    if (/[.!?]{2,}/.test(recipient)) return null;
    return { recipient, amount, description };
  };

  // Common payout format: "Recipient $123,456: Description"
  const formatA = cleaned.match(/^(.{1,120}?)\s+\$([0-9][0-9,]*(?:\.\d+)?)\s*([kKmMbB]?)\s*[:\-–—]\s*(.+)$/);
  if (formatA) {
    const parsed = extract(formatA, 1, 2, 3, 4);
    if (parsed) return parsed;
  }

  // Format: "Recipient ($123,456) - Description"
  const formatB = cleaned.match(/^(.{1,120}?)\s*\(\s*\$([0-9][0-9,]*(?:\.\d+)?)\s*([kKmMbB]?)\s*\)\s*[:\-–—]\s*(.+)$/);
  if (formatB) {
    const parsed = extract(formatB, 1, 2, 3, 4);
    if (parsed) return parsed;
  }

  return null;
}

async function fetchPayoutUrls(): Promise<string[]> {
  const response = await fetchWithRetry(PAYOUT_SITEMAP_URL);
  const xml = await response.text();
  const urls: string[] = [];
  const regex = /<loc>([^<]+)<\/loc>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const url = match[1];
    if (url.includes('/payouts/')) urls.push(url);
  }
  return [...new Set(urls)];
}

const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7) || '7');

// Some API grantees carry a payment date: "One Acre Fund - 10/3/2022". Split it off the
// name and use it as the grant's date (more precise than the round's quarter).
export function splitGranteeDate(grantee: string): { name: string; date?: string } {
  const m = grantee.match(/^(.*?)\s+-\s+(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/);
  if (!m) return { name: grantee };
  return { name: m[1].trim(), date: `${m[4]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` };
}

// Grants already listed, by amount|fund, with each one's name core and month. Payout
// reports name grantees a little differently from the API ("Shrimp Welfare Project" vs
// "Shrimp Welfare Project, Ltd"; "Humánny pokrok" vs "Humánny pokrok (Humane progress)").
type Listed = Map<string, { core: string; month: number }[]>;
function nameCore(name: string): string {
  return normalizeRecipient(name.replace(/\(.*?\)/g, ' '))
    .replace(/\b(the|inc|incorporated|ltd|limited|llc|gmbh|e v|cic|ngo)\b/g, ' ')
    .replace(/\s+/g, '');
}
function sameName(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 5 && l.startsWith(s);
}
function addListed(listed: Listed, name: string, amount: number, fund: string, month: number) {
  const key = `${Math.round(amount)}|${fund}`;
  listed.set(key, [...(listed.get(key) || []), { core: nameCore(name), month }]);
}
function isListed(listed: Listed, name: string, amount: number, fund: string, month: number): boolean {
  const core = nameCore(name);
  return (listed.get(`${Math.round(amount)}|${fund}`) || []).some(e => sameName(e.core, core) && Math.abs(e.month - month) <= 6);
}

async function scrapePayoutReports(existingKeys: Listed): Promise<Grant[]> {
  const payoutUrls = await fetchPayoutUrls();
  console.log(`[EA Funds] Found ${payoutUrls.length} payout pages in sitemap`);

  const grants: Grant[] = [];
  let index = 0;

  for (const url of payoutUrls) {
    try {
      const response = await fetchWithRetry(url);
      const html = await response.text();
      const $ = cheerio.load(html);
      const title = $('meta[property=\"og:title\"]').attr('content') || $('title').text() || '';
      const cleanTitle = title.replace(/\s+\|.*$/, '').trim();
      const fundName = inferFundFromTitle(cleanTitle);
      if (!fundName) continue;

      const date = inferDateFromTitle(cleanTitle);
      const items = extractGrantItems($);
      if (items.length === 0) continue;

      for (const item of items) {
        const parsed = parseGrantItem(item);
        if (!parsed) continue;
        // A payout report published early in a year lists grants the API dates to the
        // previous year's last round, so match within six months rather than by year.
        const reportMonth = monthIndex(date || normalizeDate(cleanTitle));
        if (isListed(existingKeys, parsed.recipient, parsed.amount, fundName, reportMonth)) continue;
        addListed(existingKeys, parsed.recipient, parsed.amount, fundName, reportMonth);

        grants.push({
          id: makeGrantId('eaf-payout', index++, parsed.recipient),
          title: `${parsed.recipient} - ${fundName}`,
          recipient: parsed.recipient,
          amount: parsed.amount,
          currency: 'USD',
          date: date || normalizeDate(cleanTitle),
          grantmaker: 'EA Funds',
          description: parsed.description || undefined,
          category: mapFundToCategory(fundName),
          fund: fundName,
          url: withTextFragment(url, parsed.recipient),
          source_id: `payout:${url.split('/').pop()}`,
        });
      }
    } catch (err: any) {
      console.warn(`[EA Funds] Payout page failed ${url}: ${err.message}`);
    }
  }

  return grants;
}

export async function scrapeEAFunds(): Promise<ScrapeResult> {
  const errors: string[] = [];
  console.log('[EA Funds] Fetching grants from API...');

  const response = await fetchWithRetry(API_URL);
  const csvText = await response.text();
  console.log(`[EA Funds] Received ${(csvText.length / 1024).toFixed(0)}KB of CSV data`);

  saveRawData('ea-funds', csvText);

  const records: EAFRawGrant[] = parse(csvText, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });

  console.log(`[EA Funds] Parsed ${records.length} records`);

  const grants: Grant[] = [];
  const existingKeys: Listed = new Map();
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const split = splitGranteeDate(r.grantee || '');
    r.grantee = split.name;

    const amount = parseDollarAmount(r.amount);
    if (amount <= 0) {
      errors.push(`Row ${i}: invalid amount "${r.amount}" for ${r.grantee}`);
      continue;
    }

    const date = split.date || parseRound(r.round);
    if (!date) {
      // Fall back to year field
      const fallbackDate = r.year ? `${r.year}-07-01` : '';
      if (!fallbackDate) {
        errors.push(`Row ${i}: no date for ${r.grantee}`);
        continue;
      }
    }

    const fundName = normalizeFundName(r.fund);
    addListed(existingKeys, r.grantee || 'Anonymous', amount, fundName, monthIndex(date || `${r.year}-07-01`));

    // Build a meaningful title from grantee + fund, keep full description separate
    const descText = r.description || '';
    const titleText = r.grantee
      ? `${r.grantee} - ${fundName || 'EA Funds'}`
      : descText.slice(0, 200) || 'EA Funds Grant';

    const grant: Grant = {
      id: `eaf-${String(i).padStart(5, '0')}`,
      title: titleText,
      recipient: r.grantee || 'Anonymous',
      amount,
      currency: 'USD',
      date: date || `${r.year}-07-01`,
      grantmaker: 'EA Funds',
      description: descText,
      category: mapFundToCategory(fundName),
      fund: fundName,
      // The grants database (funds.effectivealtruism.org/grants) reads ?search= from the
      // URL, so named grantees open pre-searched; anonymous ones keep the fund page.
      url: r.grantee && !/^\(?anonymous\)?$/i.test(r.grantee.trim())
        ? `https://funds.effectivealtruism.org/grants?search=${encodeURIComponent(r.grantee.trim())}`
        : fundUrl(fundName),
      source_id: r.id,
    };

    grants.push(grant);
  }

  const payoutGrants = await scrapePayoutReports(existingKeys);
  if (payoutGrants.length > 0) {
    console.log(`[EA Funds] Added ${payoutGrants.length} payout grants`);
    grants.push(...payoutGrants);
  }

  console.log(`[EA Funds] Processed ${grants.length} grants (${errors.length} errors)`);

  return {
    source: 'ea-funds',
    grants,
    errors,
    scrapedAt: new Date().toISOString(),
  };
}
