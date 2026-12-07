// Kept separate from org-financials.tsx so the grants database can link to
// organization pages without pulling in the chart code.

/** URL path segment for an organization's page: "Against Malaria Foundation" → "against-malaria-foundation". */
export function orgSlug(name: string): string {
  return name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const orgPath = (name: string) => `/orgs/${orgSlug(name)}`;
