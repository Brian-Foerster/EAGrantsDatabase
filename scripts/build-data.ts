/**
 * Data build pipeline
 * Processes raw grant data and generates:
 * 1. Minimized JSON for UI
 * 2. Pre-aggregated data cubes for charts
 * 3. Search index for client-side search
 */

import * as fs from 'fs';
import * as path from 'path';
import { Grant } from '../types/grants';
import { aggregateAllGrants } from '../lib/aggregator';
import { assignSubCategory, subCategoryList, type AiOverrides } from './sub-categories';

// Lifetime total (USD, gross) under which a grantmaker is grouped as "smaller". $15M
// sits in a wide gap in the data (Manifund ~$10M, the next up ~$17M), so routine
// refreshes don't move anyone across the line.
const SMALL_GRANTMAKER_THRESHOLD = 15_000_000;

// Output directories
const PUBLIC_DATA_DIR = path.join(process.cwd(), 'public', 'data');

// Level-2 sub-category tagging: deterministic rules + an AI-generated recipient map
// (scripts/mappings/sub-categories-ai.json). Absent map → rules only (still 100% coverage).
const AI_SUBCAT_PATH = path.join(process.cwd(), 'scripts', 'mappings', 'sub-categories-ai.json');
const CURATED_PATH = path.join(process.cwd(), 'scripts', 'mappings', 'sub-categories-curated.json');
const aiSubcats: AiOverrides = fs.existsSync(AI_SUBCAT_PATH)
  ? JSON.parse(fs.readFileSync(AI_SUBCAT_PATH, 'utf8')) : {};
if (fs.existsSync(CURATED_PATH)) aiSubcats.curated = JSON.parse(fs.readFileSync(CURATED_PATH, 'utf8')).curated;
const AGG_DIR = path.join(PUBLIC_DATA_DIR, 'agg');

// Ensure directories exist
function ensureDirectories() {
  [PUBLIC_DATA_DIR, AGG_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
}

// Normalize grant data at build time
function normalizeGrant(grant: Grant): Grant {
  // Preserve YYYY-MM-DD dates, only convert if it's a different format
  let date = grant.date;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const parsed = new Date(date);
    if (!isNaN(parsed.getTime())) {
      date = parsed.toISOString().slice(0, 10);
    }
  }

  return {
    ...grant,
    date,
    amount: grant.amount,
    currency: 'USD',
    title: grant.title.trim(),
    recipient: grant.recipient.trim(),
    grantmaker: grant.grantmaker.trim(),
    description: grant.description?.trim() || '',
    category: grant.category?.trim() || '',
    focus_area: grant.focus_area?.trim() || '',
    fund: grant.fund?.trim() || '',
  };
}

// Extract year and month from date
function getYearMonth(dateString: string): { year: number; month: number; yearMonth: string } {
  const date = new Date(dateString);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const yearMonth = `${year}-${String(month).padStart(2, '0')}`;
  return { year, month, yearMonth };
}

// Generate pre-aggregated data by year
function aggregateByYear(grants: Grant[]) {
  const byYear: { [year: string]: { count: number; total: number } } = {};
  
  grants.forEach(grant => {
    const { year } = getYearMonth(grant.date);
    const yearKey = String(year);
    
    if (!byYear[yearKey]) {
      byYear[yearKey] = { count: 0, total: 0 };
    }
    
    byYear[yearKey].count += 1;
    byYear[yearKey].total += grant.amount;
  });
  
  return Object.entries(byYear)
    .map(([year, data]) => ({
      year: parseInt(year),
      count: data.count,
      total: data.total,
      average: data.total / data.count,
    }))
    .sort((a, b) => a.year - b.year);
}

// Generate pre-aggregated data by year and month
function aggregateByYearMonth(grants: Grant[]) {
  const byYearMonth: { [yearMonth: string]: { count: number; total: number } } = {};
  
  grants.forEach(grant => {
    const { yearMonth } = getYearMonth(grant.date);
    
    if (!byYearMonth[yearMonth]) {
      byYearMonth[yearMonth] = { count: 0, total: 0 };
    }
    
    byYearMonth[yearMonth].count += 1;
    byYearMonth[yearMonth].total += grant.amount;
  });
  
  return Object.entries(byYearMonth)
    .map(([yearMonth, data]) => ({
      yearMonth,
      count: data.count,
      total: data.total,
      average: data.total / data.count,
    }))
    .sort((a, b) => a.yearMonth.localeCompare(b.yearMonth));
}

// Generate pre-aggregated data by funder
function aggregateByFunder(grants: Grant[]) {
  const byFunder: { [funder: string]: { count: number; total: number } } = {};
  
  grants.forEach(grant => {
    const funder = grant.grantmaker;
    
    if (!byFunder[funder]) {
      byFunder[funder] = { count: 0, total: 0 };
    }
    
    byFunder[funder].count += 1;
    byFunder[funder].total += grant.amount;
  });
  
  return Object.entries(byFunder)
    .map(([funder, data]) => ({
      funder,
      count: data.count,
      total: data.total,
      average: data.total / data.count,
    }))
    .sort((a, b) => b.total - a.total);
}

// Generate pre-aggregated data by category
function aggregateByCategory(grants: Grant[]) {
  const byCategory: { [category: string]: { count: number; total: number } } = {};
  
  grants.forEach(grant => {
    const category = grant.category || 'Uncategorized';
    
    if (!byCategory[category]) {
      byCategory[category] = { count: 0, total: 0 };
    }
    
    byCategory[category].count += 1;
    byCategory[category].total += grant.amount;
  });
  
  return Object.entries(byCategory)
    .map(([category, data]) => ({
      category,
      count: data.count,
      total: data.total,
      average: data.total / data.count,
    }))
    .sort((a, b) => b.total - a.total);
}

// Generate pre-aggregated data by year and category
function aggregateByYearAndCategory(grants: Grant[]) {
  const byYearCategory: { [key: string]: { count: number; total: number } } = {};
  
  grants.forEach(grant => {
    const { year } = getYearMonth(grant.date);
    const category = grant.category || 'Uncategorized';
    const key = `${year}:${category}`;
    
    if (!byYearCategory[key]) {
      byYearCategory[key] = { count: 0, total: 0 };
    }
    
    byYearCategory[key].count += 1;
    byYearCategory[key].total += grant.amount;
  });
  
  return Object.entries(byYearCategory)
    .map(([key, data]) => {
      const [year, category] = key.split(':');
      return {
        year: parseInt(year),
        category,
        count: data.count,
        total: data.total,
        average: data.total / data.count,
      };
    })
    .sort((a, b) => a.year - b.year || a.category.localeCompare(b.category));
}

// Boilerplate suffixes some sources append to the description field (they carry metadata
// that duplicates other columns: focus area, country, topics, round, source).
function stripDescSuffix(d: string): string {
  return d
    .replace(/\s*\.?\s*Focus area:.*$/i, '')
    .replace(/\s*\.?\s*Countr(?:y|ies):.*$/i, '')
    .replace(/\s*\.?\s*Topics?:.*$/i, '')
    .replace(/\s*\.?\s*Round:.*$/i, '')
    .replace(/\s*\.?\s*Source:.*$/i, '')
    .replace(/\s*\.?\s*Receiving charity:.*$/i, '')
    .trim();
}

// A description that's just comma-separated cause tags (Manifund), not prose.
function looksLikeTags(s: string): boolean {
  return /^[A-Za-z][\w .&/'-]*(?:,\s*[A-Za-z][\w .&/'-]*)+$/.test(s) && !/[.!?]\s/.test(s);
}

// Collapse the overlapping title/description fields into ONE clean, always-meaningful blurb.
// The informative text lives in a different field by source: `description` for auto-titled
// sources (EA Funds "Recipient - Fund", SFF, ACE), otherwise `title`; and where the
// description is a fuller superset of a clipped title (GiveWell, OpenAI Foundation), the
// full description wins so nothing is truncated mid-word.
function computeBlurb(grant: Grant): string {
  const title = (grant.title || '').trim();
  const recip = (grant.recipient || '').trim();
  const descClean = stripDescSuffix((grant.description || '').trim());
  const autoTitle = !!recip && (title === recip || title.startsWith(recip + ' - ') || title.startsWith(recip + ' — '));
  if (autoTitle) {
    if (descClean && descClean.toLowerCase() !== recip.toLowerCase() && !looksLikeTags(descClean)) return descClean;
    // No prose description — fall back to the part of the title after the recipient (the fund/program).
    return title.slice(recip.length).replace(/^\s*[-—]\s*/, '').trim();
  }
  // Title is the real content; prefer a fuller description that supersets it.
  if (descClean && descClean.length > title.length) {
    const cut = title.lastIndexOf(' ');
    const stem = (cut > 12 ? title.slice(0, cut) : title).toLowerCase();
    if (stem.length > 12 && descClean.toLowerCase().startsWith(stem)) return descClean;
  }
  return title;
}

// Create minimized grant data (only essential fields for listing)
function createMinimizedGrants(grants: Grant[]) {
  return grants.map(grant => ({
    id: grant.id,
    title: grant.title,
    recipient: grant.recipient,
    // Single consolidated description shown in the UI (see computeBlurb).
    blurb: computeBlurb(grant),
    amount: grant.amount,
    currency: grant.currency,
    date: grant.date,
    grantmaker: grant.grantmaker,
    category: grant.category,
    sub_category: assignSubCategory(grant, aiSubcats).id,
    focus_area: grant.focus_area,
    fund: grant.fund,
    url: grant.url,
    description: grant.description || '',
    ...(grant.via ? { via: grant.via } : {}),
    ...(grant.is_residual ? { is_residual: true } : {}),
    ...(grant.regrant ? { regrant: true, regrant_of: grant.regrant_of } : {}),
  }));
}

// Main build function
async function buildData() {
  console.log('🚀 Starting data build pipeline...');
  
  // Ensure output directories exist
  ensureDirectories();
  
  // Fetch and normalize all grants
  console.log('📦 Fetching grants data...');
  const rawGrants = await aggregateAllGrants();
  const grants = rawGrants.map(normalizeGrant);
  console.log(`✅ Fetched ${grants.length} grants`);
  
  // Generate minimized grants
  console.log('📝 Generating minimized grants data...');
  const minGrants = createMinimizedGrants(grants);
  fs.writeFileSync(
    path.join(PUBLIC_DATA_DIR, 'grants.min.json'),
    JSON.stringify(minGrants)
  );
  console.log('✅ Created grants.min.json');

  // Coefficient's grants via GiveWell: a separate file, because grants.min.json already
  // has this money under GiveWell. See scripts/via-givewell.ts.
  const viaPath = path.join(process.cwd(), 'lib', 'via-givewell.json');
  const viaGrants: Grant[] = fs.existsSync(viaPath) ? JSON.parse(fs.readFileSync(viaPath, 'utf8')) : [];
  fs.writeFileSync(
    path.join(PUBLIC_DATA_DIR, 'via-givewell.min.json'),
    JSON.stringify(createMinimizedGrants(viaGrants.map(normalizeGrant)))
  );
  
  // Full grants and prebuilt search index removed to reduce payload size.
  // If needed later, re-enable here.
  // Generate aggregations
  console.log('📊 Generating aggregations...');
  
  const byYear = aggregateByYear(grants);
  fs.writeFileSync(
    path.join(AGG_DIR, 'by_year.json'),
    JSON.stringify(byYear)
  );
  console.log('✅ Created by_year.json');
  
  const byYearMonth = aggregateByYearMonth(grants);
  fs.writeFileSync(
    path.join(AGG_DIR, 'by_year_month.json'),
    JSON.stringify(byYearMonth)
  );
  console.log('✅ Created by_year_month.json');
  
  const byFunder = aggregateByFunder(grants);
  fs.writeFileSync(
    path.join(AGG_DIR, 'by_funder.json'),
    JSON.stringify(byFunder)
  );
  console.log('✅ Created by_funder.json');
  
  const byCategory = aggregateByCategory(grants);
  fs.writeFileSync(
    path.join(AGG_DIR, 'by_category.json'),
    JSON.stringify(byCategory)
  );
  console.log('✅ Created by_category.json');
  
  const byYearCategory = aggregateByYearAndCategory(grants);
  fs.writeFileSync(
    path.join(AGG_DIR, 'by_year_category.json'),
    JSON.stringify(byYearCategory)
  );
  console.log('✅ Created by_year_category.json');
  
  // Generate metadata
  // Regrant apportioning (all-context). A regrantor's dollars count net of the tracked
  // upstream grants that funded it — factor = max(0, (R - U) / R) where R is the
  // regrantor's total regranting and U is the tracked grants to it (matched by
  // regrant_of recipient names) — so funder -> regrantor -> recipient isn't double
  // counted. BlueDot (U > R) floors to 0; Manifund (U << R) keeps almost all.
  const normName = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const regrantorTotal: Record<string, number> = {};
  const regrantorAliases: Record<string, string[]> = {};
  const upstreamByRecipient: Record<string, number> = {};
  for (const g of grants) {
    upstreamByRecipient[normName(g.recipient)] = (upstreamByRecipient[normName(g.recipient)] || 0) + g.amount;
    if (g.regrant) {
      regrantorTotal[g.grantmaker] = (regrantorTotal[g.grantmaker] || 0) + g.amount;
      if (g.regrant_of) regrantorAliases[g.grantmaker] = g.regrant_of;
    }
  }
  const regrantFactor: Record<string, number> = {};
  for (const name of Object.keys(regrantorTotal)) {
    const R = regrantorTotal[name];
    const U = (regrantorAliases[name] || []).reduce((s, a) => s + (upstreamByRecipient[normName(a)] || 0), 0);
    regrantFactor[name] = R > 0 ? Math.max(0, (R - U) / R) : 1;
  }
  const countedAmount = (g: Grant) => (g.regrant ? g.amount * (regrantFactor[g.grantmaker] ?? 1) : g.amount);

  const metadata = {
    // Public data API contract version. Bump the minor for additive fields, the
    // major for breaking changes. Documented in API.md.
    schemaVersion: '1.1',
    totalGrants: grants.length,
    // Regrants contribute net of the tracked upstream funding that already counts them.
    totalAmount: grants.reduce((sum, g) => sum + countedAmount(g), 0),
    grantmakers: Array.from(new Set(grants.map(g => g.grantmaker))),
    // Grantmakers whose lifetime total (gross) is under the threshold, largest first.
    // The UI folds these into one "Smaller grantmakers" entry in the filters and chart.
    smallGrantmakerThreshold: SMALL_GRANTMAKER_THRESHOLD,
    smallGrantmakers: byFunder
      .filter(f => f.total < SMALL_GRANTMAKER_THRESHOLD)
      .map(f => f.funder),
    categories: Array.from(new Set(grants.map(g => g.category).filter(Boolean))),
    // Level-2 sub-categories: { id, label, category } — see assignSubCategory.
    subCategories: subCategoryList(),
    dateRange: {
      earliest: grants.reduce((min, g) => g.date < min ? g.date : min, grants[0]?.date || ''),
      latest: grants.reduce((max, g) => g.date > max ? g.date : max, grants[0]?.date || ''),
    },
    lastUpdated: new Date().toISOString(),
  };
  
  fs.writeFileSync(
    path.join(PUBLIC_DATA_DIR, 'metadata.json'),
    JSON.stringify(metadata, null, 2)
  );
  console.log('✅ Created metadata.json');
  
  console.log('🎉 Data build complete!');
  console.log(`   Total grants: ${grants.length}`);
  console.log(`   Total amount: $${(metadata.totalAmount / 1000000).toFixed(2)}M`);
}

// Run the build
buildData().catch(error => {
  console.error('❌ Build failed:', error);
  process.exit(1);
});
