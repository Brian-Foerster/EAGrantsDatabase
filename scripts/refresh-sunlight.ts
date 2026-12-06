/**
 * Refresh Sunlight Fund grants made through Manifund.
 *
 *   npx tsx scripts/refresh-sunlight.ts            # dry run: report what would be written
 *   npx tsx scripts/refresh-sunlight.ts --write    # rewrite data/raw/sunlight-regrants.json
 *
 * Run AFTER `npm run refresh:manifund`. Sunlight (manifund.org/funds/sunlight, run by Austin
 * Chen and Caroline Ellison, launched November 2026) makes fast early-stage AI safety grants as
 * donations from its Manifund fund profile. See scripts/manifund-fund-shares.ts.
 */
import { refreshFundShares } from './manifund-fund-shares';

refreshFundShares({
  grantmaker: 'Sunlight Fund',
  profileId: '729f62bd-a8cd-44fb-97c8-d04b90daa33b', // Manifund username "sunlight", type "fund"
  since: '2026-01-01', // launched Nov 2026; a margin for projects created before their grant
  outFile: 'sunlight-regrants.json',
  idPrefix: 'sunlight',
  regrantOf: ['Sunlight Fund'],
  focusFallback: 'AI safety',
}, process.argv.includes('--write')).catch(e => { console.error(e); process.exit(1); });
