/**
 * Refresh AISTOF (AI Safety Tactical Opportunities Fund) grants made through Manifund.
 *
 *   npx tsx scripts/refresh-aistof.ts            # dry run: report what would be written
 *   npx tsx scripts/refresh-aistof.ts --write    # rewrite data/raw/aistof-regrants.json
 *
 * Run AFTER `npm run refresh:manifund`. AISTOF publishes no grants list; its public
 * grants are donations on Manifund projects from JueYan Zhang's account ("JueYan Zhang /
 * AISTOF"). See scripts/manifund-fund-shares.ts for how the share is read and attributed.
 */
import { refreshFundShares } from './manifund-fund-shares';

refreshFundShares({
  grantmaker: 'AISTOF',
  profileId: '5a39569a-b0d6-40c3-89bf-54925c7d5ea0',
  since: '2024-01-01', // AISTOF's first Manifund donations are in 2024
  outFile: 'aistof-regrants.json',
  idPrefix: 'aistof',
  regrantOf: ['AI Safety Tactical Opportunities Fund', 'AISTOF'],
  focusFallback: 'AI safety',
}, process.argv.includes('--write')).catch(e => { console.error(e); process.exit(1); });
