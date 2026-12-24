// The grant row used by the grants database (pages/index.tsx) and by each
// organization's page (pages/orgs/[slug].tsx), with the grantmaker colours, names
// and links it uses, so both lists look and behave the same.
import React, { memo, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { orgPath } from '@/lib/org-slug';
import { tagColors } from '@/lib/tag-style';

// Darkens a colour until it reads as text on white (contrast ≥ 4.5).
export const inkCache = new Map<string, string>();
export function readableInk(hex: string): string {
  const hit = inkCache.get(hex); if (hit) return hit;
  let rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c: number[]) => {
    const [r, g, b] = c.map(v => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  while (1.05 / (lum(rgb) + 0.05) < 4.5) rgb = rgb.map(v => Math.floor(v * 0.92));
  const ink = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
  inkCache.set(hex, ink);
  return ink;
}

export interface MinGrant {
  id: string;
  title: string;
  blurb?: string;
  recipient: string;
  amount: number;
  currency: string;
  date: string;
  grantmaker: string;
  category?: string;
  sub_category?: string;
  fund?: string;
  focus_area?: string;
  url?: string;
  description?: string;
  is_residual?: boolean;
  regrant?: boolean;
  regrant_of?: string[];
  // Made through another grantmaker, under which it is normally counted.
  via?: string;
}

export interface RowHelpers {
  getGrantUrl: (grant: MinGrant) => string | undefined;
  formatCurrency: (amount: number) => string;
  GRANTMAKER_COLORS: { [key: string]: string };
  categoryColorMap: { [key: string]: string };
  shortCategory: (code?: string) => string;
  displayCategory: (code?: string) => string;
  displayGrantmaker: (name: string) => string;
  toggleGrantExpanded: (grantId: string) => void;
}

export interface GrantRowProps {
  grant: MinGrant;
  isMobile: boolean;
  expanded: boolean;
  financialsOrg: string | undefined;
  expandedLabelStyle: React.CSSProperties;
  helpers: RowHelpers;
}

// Grantee links that describe the PERSON, not the funded project — a BlueDot grant only
// links through when the destination could actually tell you about the work, so these
// profile/social/aggregator hosts are treated as "no link".
export function isLowValueProfileLink(url?: string): boolean {
  if (!url) return false;
  let host: string;
  try { host = new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return false; }
  const BAD = new Set([
    'linkedin.com', 'x.com', 'twitter.com', 'instagram.com', 'facebook.com', 'threads.net',
    'scholar.google.com', 'orcid.org', 'researchgate.net', 'linktr.ee', 'bio.link', 'beacons.ai', 'about.me',
  ]);
  return BAD.has(host) || host.endsWith('.linkedin.com');
}

// Memoized so that scrolling — which re-renders the parent every frame —
// only re-renders rows whose props actually changed (newly mounted rows and
// the one being expanded/collapsed), not every visible row.
export const GrantRow = memo(function GrantRow({
  grant, isMobile, expanded, financialsOrg, expandedLabelStyle, helpers,
}: GrantRowProps) {
  const {
    getGrantUrl, formatCurrency, GRANTMAKER_COLORS, categoryColorMap,
    shortCategory, displayCategory, displayGrantmaker, toggleGrantExpanded,
  } = helpers;

  // One consolidated description (computeBlurb in build-data collapses the overlapping
  // title/description fields into a single clean blurb). Falls back to title for any data
  // that predates the blurb field. Desktop clamps it to 2 lines with a toggle; the toggle
  // shows (and hooks run) only when it actually overflows. Hooks run unconditionally,
  // before the mobile early-return, so hook order stays stable if a row changes layout.
  const blurb = (grant.blurb ?? grant.title ?? '').trim();
  const hasDesc = !!(blurb && blurb !== grant.recipient);
  const descRef = useRef<HTMLParagraphElement>(null);
  const [descOverflows, setDescOverflows] = useState(false);
  useEffect(() => {
    const el = descRef.current;
    if (el && !expanded) setDescOverflows(el.scrollHeight > el.clientHeight + 2);
  }, [expanded, grant.id, hasDesc]);
  const canExpand = descOverflows || expanded;

  // Clicking the grant (its recipient/title) already goes to getGrantUrl(grant), so a
  // "View on {grantmaker}" panel link would always point to the same place — omit it.
  // The expand panel only carries the org-financials cross-link (a different destination).
  const url = getGrantUrl(grant);

  if (isMobile) {
    return (
      <div
        style={styles.grantRowMobile}
        onClick={() => toggleGrantExpanded(grant.id)}
      >
        <div style={styles.grantMobileTop}>
          <h3 style={styles.grantTitle}>
            {(() => {
              const url = getGrantUrl(grant);
              return url
                ? <a href={url} target="_blank" rel="noopener noreferrer" style={styles.grantTitleLink} onClick={e => e.stopPropagation()}>{grant.recipient}</a>
                : grant.recipient;
            })()}
          </h3>
          <div style={styles.grantMobileAmount}>{formatCurrency(grant.amount)}</div>
        </div>
        {hasDesc && (
          <p style={styles.grantDesc}>{blurb}</p>
        )}
        <div style={styles.grantMobileMeta}>
          <span style={{
            ...styles.tagTiny,
            ...tagColors(GRANTMAKER_COLORS[grant.grantmaker] || '#666666', 'main'),
          }}>{grant.grantmaker}{grant.via ? ` via ${grant.via}` : ''}</span>
          {grant.category && (
            <span style={{
              ...styles.tagTiny,
              ...tagColors(categoryColorMap[grant.category] || '#999999', 'main'),
            }}>{shortCategory(grant.category)}</span>
          )}
          <span style={styles.grantMobileDate}>{format(parseISO(grant.date), 'MM/yyyy')}</span>
          <span style={styles.expandIndicator}>{expanded ? '▲' : '▼'}</span>
        </div>
        {expanded && (
          <div style={styles.grantMobileExpanded}>
            <div style={styles.expandedRow}>
              <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Grantmaker:</span>
              <span>{grant.grantmaker}</span>
            </div>
            {grant.via && (
              <div style={styles.expandedRow}>
                <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Via:</span>
                <span>{grant.via}</span>
              </div>
            )}
            {grant.fund && (
              <div style={styles.expandedRow}>
                <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Fund:</span>
                <span>{grant.fund}</span>
              </div>
            )}
            <div style={styles.expandedRow}>
              <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Category:</span>
              <span>{displayCategory(grant.category)}</span>
            </div>
            <div style={styles.expandedRow}>
              <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Date:</span>
              <span>{format(parseISO(grant.date), 'MMMM d, yyyy')}</span>
            </div>
            {hasDesc && (
              <div style={styles.expandedDescRow}>
                <span style={{ ...styles.expandedLabel, ...expandedLabelStyle }}>Description:</span>
                <span style={styles.expandedDescText}>{blurb}</span>
              </div>
            )}
            {financialsOrg && (
              <div style={styles.expandedRow}>
                <Link
                  href={orgPath(financialsOrg)}
                  style={{ ...styles.expandedLink, fontSize: '14px' }}
                  onClick={e => e.stopPropagation()}
                >
                  View org financials →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{ ...styles.grantRowWrap, ...(canExpand ? { cursor: 'pointer' } : {}) }}
      onClick={canExpand ? () => toggleGrantExpanded(grant.id) : undefined}
    >
      <div style={styles.grantRow}>
        <div style={styles.grantLeft}>
          <h3 style={styles.grantTitle}>
            {url
              ? <a href={url} target="_blank" rel="noopener noreferrer" style={styles.grantTitleLink} onClick={e => e.stopPropagation()}>{grant.recipient}</a>
              : grant.recipient}
          </h3>
          {hasDesc && (
            <div style={styles.grantDescLine}>
              <p ref={descRef} style={expanded ? styles.grantDescFull : styles.grantDescClamp}>{blurb}</p>
              {canExpand && (
                <span style={styles.grantExpandArrow}>{expanded ? '▲' : '▼'}</span>
              )}
            </div>
          )}
          {financialsOrg && !expanded && (
            <Link href={orgPath(financialsOrg)} style={styles.crossLink} onClick={e => e.stopPropagation()}>
              View org financials →
            </Link>
          )}
        </div>
        <div style={styles.grantFunderCol}>
          <span style={{
            ...styles.tagColored,
            ...tagColors(GRANTMAKER_COLORS[grant.grantmaker] || '#666666', 'main'),
          }}>{displayGrantmaker(grant.grantmaker)}</span>
          {grant.via && (
            <span style={{
              ...styles.subTag,
              ...tagColors(GRANTMAKER_COLORS[grant.grantmaker] || '#666666', 'sub'),
            }}>via {grant.via}</span>
          )}
          {grant.fund && (
            <span style={{
              ...styles.subTag,
              ...tagColors(GRANTMAKER_COLORS[grant.grantmaker] || '#666666', 'sub'),
            }} title={grant.fund}>{grant.fund === 'EA Infrastructure Fund' ? 'Infrastructure Fund' : grant.fund}</span>
          )}
        </div>
        <div />
        <div style={styles.grantCategoryCol}>
          {grant.category && (
            <span style={{
              ...styles.tagColored,
              ...tagColors(categoryColorMap[grant.category] || '#999999', 'main'),
            }}>{displayCategory(grant.category)}</span>
          )}
        </div>
        <div style={styles.grantAmountCol}>{formatCurrency(grant.amount)}</div>
        <div style={styles.grantDateCol}>{format(parseISO(grant.date), 'MM/dd/yyyy')}</div>
      </div>
      {expanded && financialsOrg && (
        <div style={styles.grantDesktopExpanded}>
          <div style={styles.grantExpandedLinks}>
            <Link href={orgPath(financialsOrg)} style={styles.expandedLink} onClick={e => e.stopPropagation()}>
              View org financials →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
});

// Grantmaker colours come from each grantmaker's own branding (site theme colours,
// CSS palette or logo), picking whichever palette colour keeps the funders that appear
// separately in the by-funder chart distinguishable (CIEDE2000 ΔE ≥ 14 between every
// pair, ≥ 16 for all but Founders Pledge / Macroscopic, which never stack adjacently).
export const GRANTMAKER_COLORS: { [key: string]: string } = {
  'Coefficient Giving': '#064d49',    // brand green
  'GiveWell': '#669bb5',              // logo blue
  'Founders Pledge': '#2e2250',       // brand dark purple
  'SFF': '#348469',                   // site green
  'EA Funds': '#f59469',              // accent salmon (its teal is too close to GiveWell)
  'ACE': '#00a6a1',                   // logo teal
  'Lightcone Commons': '#6e1322',     // accent burgundy
  'FLI': '#f09e25',                   // site orange
  'Navigation Fund': '#3171d1',       // primary blue
  'Sentinel Bio': '#56e39f',          // accent mint
  'Macroscopic Ventures': '#113d6e',  // site navy
  'OpenAI Foundation': '#111111',     // black
  'The Audacious Project': '#7801ff', // brand violet
  // Smaller grantmakers: shown individually in tags and when picked in the filters.
  'Manifund': '#f97316',              // brand orange
  'BlueDot Impact': '#1144cc',        // brand blue
  'ACX Grants': '#67bdfc',            // blog accent blue
  'Cooperative AI Foundation': '#ff005a', // accent pink
  'Longview Philanthropy': '#3b878c', // brand teal
  'Meta Charity Funders': '#d51635',  // brand red
  'CLR Fund': '#2b5e8a',              // accent blue
  'AISTOF': '#78716c',                // no published branding
  'Lightcone Foundation': '#8a6d3b',  // no branding of its own; a brown distinct from FLI and Lightcone Commons
  'Sunlight Fund': '#92400e',         // rust (gold darkened for white tag text came out nearly FLI's orange)
  'Falcon Fund': '#4d7c0f',           // no published branding; olive, clear of SFF's green
};

// Fixed per-cause palette, matching the org-financials database so a funder's
// cause-tied color lines up with its category color across both databases.
export const CATEGORY_COLORS: Record<string, string> = {
  GH: '#10b981', LTXR: '#f59e0b', AW: '#8b5cf6', Meta: '#06b6d4',
  Science: '#14b8a6', Policy: '#ef4444', Other: '#3a6ea5',
};

export const CATEGORY_DISPLAY: Record<string, string> = {
  'LTXR': 'Long-Term & Existential Risk',
  'GH': 'Global Health & Development',
  'AW': 'Animal Welfare',
  'Meta': 'EA Community & Infrastructure',
  'Science': 'Scientific Research',
  'Other': 'Other',
};

export const GRANTMAKER_DISPLAY: Record<string, string> = {
  'EA Funds': 'Effective Altruism Funds',
  'SFF': 'Survival and Flourishing Fund',
  'ACE': 'Animal Charity Evaluators',
  'FLI': 'Future of Life Institute',
  'Macroscopic': 'Macroscopic Ventures',
  'AISTOF': 'AI Safety Tactical Opportunities Fund',
};

export const displayCategory = (code?: string): string => code ? (CATEGORY_DISPLAY[code] || code) : '';
export const displayGrantmaker = (name: string): string => GRANTMAKER_DISPLAY[name] || name;

// Short names for mobile display
export const CATEGORY_SHORT: Record<string, string> = {
  'LTXR': 'LTXR',
  'GH': 'Global Health',
  'AW': 'Animal Welfare',
  'Meta': 'EA Infra',
  'Science': 'Science',
  'Other': 'Other',
};
export const shortCategory = (code?: string): string => code ? (CATEGORY_SHORT[code] || CATEGORY_DISPLAY[code] || code) : '';

export const isBrokenCoefficientGrantUrl = (url?: string): boolean => {
  if (!url) return false;
  return /^https?:\/\/coefficientgiving\.org\/grants\//i.test(url);
};

export const getCoefficientFallbackUrl = (grant: MinGrant): string => {
  const focus = (grant.fund || grant.focus_area || '').trim();
  if (focus) {
    const COEFFICIENT_FUND_URLS: Record<string, string> = {
      'Navigating Transformative AI': 'https://coefficientgiving.org/funds/navigating-transformative-ai',
      'Potential Risks from Advanced Artificial Intelligence': 'https://coefficientgiving.org/funds/navigating-transformative-ai',
      'Global Catastrophic Risks': 'https://coefficientgiving.org/funds/global-catastrophic-risks-opportunities/',
      'Global Catastrophic Risks Opportunities': 'https://coefficientgiving.org/funds/global-catastrophic-risks-opportunities/',
      'Global Catastrophic Risks Capacity Building': 'https://coefficientgiving.org/funds/global-catastrophic-risks-opportunities/',
      'Biosecurity & Pandemic Preparedness': 'https://coefficientgiving.org/funds/biosecurity-pandemic-preparedness/',
      'Biosecurity and Pandemic Preparedness': 'https://coefficientgiving.org/funds/biosecurity-pandemic-preparedness/',
      'Science Supporting Biosecurity': 'https://coefficientgiving.org/funds/biosecurity-pandemic-preparedness/',
      'Science Supporting Biosecurity and Pandemic Preparedness': 'https://coefficientgiving.org/funds/biosecurity-pandemic-preparedness/',
      'Farm Animal Welfare': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Farm Animal Welfare in Asia': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Broiler Chicken Welfare': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Cage-Free Reforms': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Alternatives to Animal Products': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Fish Welfare': 'https://coefficientgiving.org/funds/farm-animal-welfare/',
      'Global Health & Development': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Global Health & Wellbeing': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Human Health and Wellbeing': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Global Health R&D': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Science for Global Health': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Global Public Health Policy': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Global Health & Wellbeing Opportunities': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Infectious Diseases': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Noninfectious Diseases': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Maternal and Newborn Health': 'https://coefficientgiving.org/funds/global-health-wellbeing-opportunities/',
      'Science and Global Health R&D': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Strep A Vaccine Fund': 'https://coefficientgiving.org/funds/strep-a-vaccine-fund/',
      'Global Aid Policy': 'https://coefficientgiving.org/funds/global-aid-policy/',
      'Economic Growth in LMICs': 'https://coefficientgiving.org/funds/global-growth',
      'Global Growth': 'https://coefficientgiving.org/funds/global-growth',
      'South Asian Air Quality': 'https://coefficientgiving.org/funds/air-quality',
      'Air Quality': 'https://coefficientgiving.org/funds/air-quality',
      'Lead Exposure Action Fund': 'https://coefficientgiving.org/funds/lead-exposure-action-fund/',
      'Effective Giving': 'https://coefficientgiving.org/funds/effective-giving-and-careers/',
      'Effective Giving & Careers': 'https://coefficientgiving.org/funds/effective-giving-and-careers/',
      'Forecasting': 'https://coefficientgiving.org/funds/forecasting/',
      'Scientific Research': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Transformative Basic Science': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Scientific Innovation: Tools and Techniques': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
      'Other Scientific Research Areas': 'https://coefficientgiving.org/funds/science-and-global-health-rd/',
    };
    const direct = COEFFICIENT_FUND_URLS[focus];
    if (direct) return direct;
  }
  return 'https://coefficientgiving.org/funds/';
};

// Get URL for grant - use grant URL if available, otherwise link to grantmaker page
export const getGrantUrl = (grant: MinGrant): string | undefined => {
  if (grant.grantmaker === 'Coefficient Giving') {
    if (grant.url && !isBrokenCoefficientGrantUrl(grant.url)) return grant.url;
    return getCoefficientFallbackUrl(grant);
  }
  // BlueDot has no grant page: link straight to the grantee's provided link, but skip
  // profile/social links (LinkedIn, X, Scholar, …) that describe the person, not the work.
  if (grant.grantmaker === 'BlueDot Impact') {
    return grant.url && !isLowValueProfileLink(grant.url) ? grant.url : undefined;
  }
  if (grant.url) return grant.url;
  // Fallback to grantmaker's grants page
  switch (grant.grantmaker) {
    case 'GiveWell':
      return 'https://www.givewell.org/research/all-grants';
    case 'EA Funds':
      return 'https://funds.effectivealtruism.org/grants';
    case 'SFF':
      return 'https://survivalandflourishing.fund/recommendations';
    default:
      return undefined;
  }
};

export const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
};

const styles: { [key: string]: React.CSSProperties } = {
  crossLink: {
    display: 'inline-block',
    marginTop: '4px',
    fontSize: '12px',
    fontWeight: 600,
    color: '#3a6ea5',
    textDecoration: 'none',
  },
  expandIndicator: {
    fontSize: '10px',
    color: '#999',
    marginLeft: 'auto',
  },
  expandedDescRow: {
    display: 'flex',
    gap: '8px',
    fontSize: '14px',
    color: '#4b5563',
    flexWrap: 'wrap',
  },
  expandedDescText: {
    flex: 1,
    lineHeight: '1.4',
  },
  expandedLabel: {
    fontWeight: '600',
    color: '#6b7280',
    minWidth: '80px',
    flexShrink: 0,
  },
  expandedLink: {
    color: '#3a6ea5',
    textDecoration: 'none',
    fontSize: '12px',
    fontWeight: '500',
  },
  expandedRow: {
    display: 'flex',
    gap: '8px',
    fontSize: '14px',
    color: '#4b5563',
  },
  grantAmountCol: {
    // Tabular figures only where numbers line up in a column: Inter's tabular set also
    // fixes the width of hyphens and dashes, which spaces out ordinary text.
    fontVariantNumeric: 'tabular-nums',
    fontSize: '16px',
    fontWeight: '700',
    color: '#1a202c',
    whiteSpace: 'nowrap',
    textAlign: 'right',
    paddingTop: '1px',
  },
  grantCategoryCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    alignItems: 'flex-start',
    paddingTop: '2px',
  },
  grantDateCol: {
    fontVariantNumeric: 'tabular-nums',
    fontSize: '15px',
    fontWeight: '500',
    color: '#1a202c',
    whiteSpace: 'nowrap',
    textAlign: 'right',
    minWidth: '80px',
    paddingTop: '2px',
  },
  grantDesc: {
    margin: '3px 0 0 0',
    fontSize: '15px',
    color: '#1a202c',
    lineHeight: '1.35',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  grantDescClamp: {
    flex: 1,
    minWidth: 0,
    margin: '3px 0 0 0',
    fontSize: '14px',
    color: '#4b5563',
    lineHeight: '1.4',
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  grantDescFull: {
    flex: 1,
    minWidth: 0,
    margin: '3px 0 0 0',
    fontSize: '14px',
    color: '#4b5563',
    lineHeight: '1.4',
  },
  grantDescLine: {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '8px',
  },
  grantDesktopExpanded: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    marginTop: '8px',
    paddingTop: '8px',
    borderTop: '1px dashed #e5e7eb',
  },
  grantExpandArrow: {
    flexShrink: 0,
    fontSize: '10px',
    color: '#9ca3af',
    userSelect: 'none',
    paddingBottom: '2px',
  },
  grantExpandedLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '18px',
  },
  grantFunderCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    alignItems: 'flex-start',
    paddingTop: '2px',
  },
  grantLeft: {
    minWidth: 0,
  },
  grantMobileAmount: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#1a202c',
    whiteSpace: 'nowrap',
  },
  grantMobileDate: {
    fontSize: '12px',
    color: '#888',
  },
  grantMobileExpanded: {
    marginTop: '6px',
    paddingTop: '6px',
    borderTop: '1px solid #e5e7eb',
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
  },
  grantMobileMeta: {
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  grantMobileTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '12px',
  },
  grantRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 220px 0px 240px 110px 100px',
    alignItems: 'start',
    gap: '8px',
  },
  grantRowMobile: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '12px 0',
    borderBottom: '1px solid #e5e7eb',
    cursor: 'pointer',
  },
  grantRowWrap: {
    padding: '12px 0',
    borderBottom: '1px solid #e5e7eb',
  },
  grantTitle: {
    fontSize: '16px',
    fontWeight: 'bold',
    color: '#1a202c',
    margin: 0,
    lineHeight: '1.3',
  },
  grantTitleLink: {
    color: '#1a202c',
    textDecoration: 'none',
  },
  listHeaderCell: {
    fontSize: '12px',
    fontWeight: '600',
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  listHeaderRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 220px 0px 240px 110px 100px',
    gap: '8px',
    padding: '10px 0',
    borderBottom: '2px solid #e5e7eb',
    position: 'sticky',
    top: 0,
    backgroundColor: 'white',
    zIndex: 1,
  },
  subTag: {
    display: 'inline-block',
    padding: '3px 8px',
    fontSize: '11px',
    fontWeight: '500',
    border: '1px solid',
    borderRadius: '4px',
    // One line, cut with an ellipsis (full name on hover): a wrapped label keeps the
    // box at its full max width, leaving a ragged gap after the shorter second line.
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '100%',
    lineHeight: '1.3',
    verticalAlign: 'top',
  },
  tagColored: {
    display: 'inline-block',
    padding: '4px 10px',
    fontSize: '13.5px',
    fontWeight: '700',
    border: '1.5px solid',
    borderRadius: '4px',
    maxWidth: '100%',
    lineHeight: '1.3',
    // Wrap rather than spill into the category column (e.g. "AI Safety Tactical
    // Opportunities Fund" is wider than the 220px funder column).
    whiteSpace: 'normal',
    overflowWrap: 'anywhere',
  },
  tagTiny: {
    display: 'inline-block',
    padding: '1px 5px',
    fontSize: '10px',
    fontWeight: '600',
    border: '1px solid',
    borderRadius: '3px',
    whiteSpace: 'nowrap',
  },
};
