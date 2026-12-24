/**
 * Refresh Falcon Fund grants made through Manifund.
 *
 *   npx tsx scripts/refresh-falcon.ts            # dry run: report what would be written
 *   npx tsx scripts/refresh-falcon.ts --write    # rewrite data/raw/falcon-regrants.json
 *
 * Run AFTER `npm run refresh:manifund`. Falcon (manifund.org/funds/falcon, run by Marcus
 * Abramovitch) makes animal welfare grants as donations from its Manifund fund profile.
 * It is funded by individual donors, so its rows are not regrants. See
 * scripts/manifund-fund-shares.ts.
 */
import { refreshFundShares } from './manifund-fund-shares';

refreshFundShares({
  grantmaker: 'Falcon Fund',
  profileId: '03df2bff-4bb5-436c-9b2d-9bbdf5efc2ed', // Manifund username "falcon", type "fund"
  since: '2025-06-01', // first grants are in Sept 2026; a margin for projects created earlier
  outFile: 'falcon-regrants.json',
  idPrefix: 'falcon',
  focusFallback: 'Animal welfare',
}, process.argv.includes('--write')).catch(e => { console.error(e); process.exit(1); });
