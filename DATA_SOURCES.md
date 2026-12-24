# EA Grants Database — Data Sources & Methodology

## Overview

The EA Grants Database aggregates individual grant data from the major Effective Altruism grantmakers. Where individual grant data is unavailable, residual grants are computed from published annual totals to ensure complete coverage of the EA funding universe.

**Current totals:** See the live site for the latest totals (counts and amounts change with each data refresh).

**Pipeline:** `npm run scrape` → `npm run build:data` → site rebuild

---

## Licensing & Attribution

The application **code** is MIT-licensed ([LICENSE](LICENSE)). The aggregated
**dataset** is published under **CC BY 4.0** ([LICENSE-DATA](LICENSE-DATA)) —
reuse freely with credit to "EA Grants Database (www.eagrantsdatabase.org)".
The programmatic data contract is documented in [API.md](API.md).

Grant *facts* are compiled from the sources below; each has its own terms.
Credit the original grantmaker alongside this database when reusing their
records.

| Source | Grantmaker(s) surfaced | Underlying terms |
|---|---|---|
| Coefficient Giving grants archive (CSV + public Algolia index) | Coefficient Giving | Publicly published grants archive; facts. Algolia access uses Coefficient's own public, read-only search key. |
| EA Funds API + payout reports | EA Funds (LTFF, EAIF, AWF, GHDF), incl. Rapid Grants | Public API, no auth. |
| GiveWell Airtable shared view | GiveWell | Publicly shared grants database; manual CSV export. |
| Survival and Flourishing Fund recommendations | SFF | Public recommendations table. |
| Animal Charity Evaluators grants page | ACE | Public Movement Grants page. |
| Founders Pledge fund pages + 990 filings | Founders Pledge | Publicly published fund grant tables; IRS 990 filings (public record) via ProPublica. |
| BlueDot Impact public grants API | BlueDot (regrants) | Publicly listed grantees and program totals. |
| Manifund public API | Manifund | Public project data. |
| Sentinel Bio grant pages; CLR Fund grantmaking page | Sentinel Bio, CLR Fund | Publicly published grant listings. |
| Cooperative AI Foundation grant summaries; Macroscopic Ventures grants page; Manifund project pages | Cooperative AI Foundation, Macroscopic Ventures, AISTOF, Sunlight Fund, Falcon Fund | Publicly published grant listings and donation records. |
| ACX Grants results posts (astralcodexten.com) and Manifund project pages | ACX Grants | Publicly published grant announcements and donation records. |
| Grantee announcements (METR, SecureBio) | The Audacious Project, OpenAI Foundation | Publicly published announcements by the grantees. |
| IRS Form 990 filings (ProPublica, IRS e-file XML) | Lightcone Foundation, Navigation Fund, Longview Philanthropy | Public record. |
| FLI grant program pages | FLI | Publicly published grant listings; manually curated into `data/raw/supplemental/`. |
| Meta Charity Funders; Navigation Fund | Meta Charity Funders, Navigation Fund | Publicly published grant listings; manually curated. |
| Longview Emerging Challenges Fund reports (GWWC, longview.org, public Google Drive PDFs) | Longview Philanthropy | Publicly published grant reports; manually curated. |
| Lightcone Commons public evaluator profiles (`lightconecommons.com/profiles/<code>`) | Lightcone Commons | Publicly published funding orders and round totals. |

Every grant comes from its grantmaker's or grantee's own publication (or a public
regulatory filing); aggregators such as Trace are not used as a source.
Residual and regrant-apportioned figures are **derived estimates** produced by
this project's methodology (below), not values reported by the grantmakers —
attribute those to the EA Grants Database.

> **Sources not yet detailed below:** FLI, Meta Charity Funders, Navigation
> Fund, Manifund, ACX Grants, The Audacious Project and the OpenAI Foundation
> have no numbered section; "Refresh workflow & cadence" says how
> each is maintained. The table above is the authoritative source list.

---

## Data Sources

### 1. EA Funds

| Field | Value |
|-------|-------|
| **Endpoint** | `https://funds.effectivealtruism.org/api/grants` (CSV) |
| **Supplement** | Payout reports listed in `https://funds.effectivealtruism.org/sitemap.xml` (`/payouts/` pages) |
| **Format** | CSV (served directly from API) |
| **Scraper** | `scripts/scrapers/ea-funds.ts` |
| **Grants** | ~1,595 |
| **Coverage** | 2017–2025 |
| **Update frequency** | Quarterly (after each funding round) |

**How it works:** A single HTTP GET to the API returns a CSV with columns: `id, fund, description, grantee, amount, round, published, year, highlighted`. The `round` field (e.g., "2025 Q3") is converted to a date. Funds are mapped to the sector taxonomy via `scripts/mappings/eaf-funds.json`. We also scrape payout report pages (from the public sitemap) to capture grants that appear on the site before they land in the API. Payout grants are parsed from the "All Grants We Approved" lists on each report page and deduplicated against the API: a payout grant is dropped when the API has a grant from the same fund with the same amount, a matching name (ignoring parentheticals and "Ltd"/"Inc", or one name a prefix of the other) and a date within six months. (A report published early in a year lists grants the API dates to the previous year's last round, so matching by calendar year missed them.)

A few API grantees carry a payment date in the name ("One Acre Fund - 10/3/2022"); the date is split off and used as the grant's date.

**GiveWell co-funding:** GHDF grants that are part of a GiveWell grant listing "Effective Altruism Funds" among its funders are counted under GiveWell (see Deduplication below).

- Long-Term Future Fund → LTXR
- EA Infrastructure Fund → Meta
- Animal Welfare Fund → AW
- Global Health and Development Fund → GH

**Reliability:** Excellent. Clean API, stable format, no authentication required.

---

### 2. Coefficient Giving (formerly Open Philanthropy)

| Field | Value |
|-------|-------|
| **Endpoint** | `https://coefficientgiving.org/wp-content/uploads/Coefficient-Giving-Grants-Archive.csv` |
| **Format** | CSV (official archive) |
| **Scraper** | `scripts/scrapers/open-phil.ts` |
| **Grants** | ~2,713 |
| **Coverage** | 2012–2025 |
| **Update frequency** | Updated periodically by Coefficient Giving |

**How it works:** We scrape the official Coefficient Giving Grants Archive CSV, which is published at `coefficientgiving.org`. This replaced the previous GitHub archive which only had data through October 2024. To capture newer grants not yet reflected in the CSV (and to attach per-grant URLs), we also pull the public Algolia grants index used on Coefficient’s site and merge any additional grants.

The CSV is a frozen archive (its newest grant is from September 2025); the index is live. The two often list the same grant differently, so after the exact `org|amount|month` match they are paired one-to-one (`pairArchiveWithLiveIndex` in `open-phil.ts`) on award month plus project title (the CSV's "Org —" prefix and any "(2024)" suffix removed), when either:
- the recipients are compatible (by name, by the CSV title's "Org —" prefix, or both "Various …" programme grants), or
- the title is specific (not "General Support" and the like), the amounts are equal, and only one CSV row fits (a grant re-filed under a researcher or fiscal sponsor).

The CSV row is kept for its richer title and co-funders and takes the index's amount, which reflects later revisions (e.g. Rational Animations, Feb 2024: CSV $1,495,355, index $2,095,355). CSV rows with a blank organisation (mostly grants to individuals) are named from their title *before* matching. Grant-page links on any host other than `coefficientgiving.org` (the index sometimes returns its development host) are dropped like the site's broken grant pages.

CSV columns: `Grant, Organization Name, Focus Area, Amount, Date, Details`. The `Focus Area` field is mapped to the sector taxonomy via `scripts/mappings/op-focus-areas.json`. Date is in "Month Year" format (e.g., "October 2024").

**Deduplication:** Grants through the GiveWell channel (focus area containing "GiveWell", or a GiveWell top-charity recipient/program) are flagged `exclude_from_total = true` to avoid double-counting with GiveWell's own data. This removes ~170 grants (~$1.2B). They still count toward Coefficient's annual totals in the residual step.

**Out of scope:** Coefficient's US policy focus areas (Criminal Justice Reform, Housing Policy Reform, Land Use Reform, Immigration Policy, Macroeconomic Stabilization Policy, Innovation Policy, Abundance & Growth) are dropped in `scripts/scrape-all.ts`, using the list in `scripts/scope.ts`, consistent with leaving out other grantmakers' non-EA grants. They are still passed to the residual step as known grants, so Coefficient's published annual totals (which include them) are not backfilled with an equivalent unitemized residual. The dropped count and amount are written to `lib/out-of-scope-summary.json` for the About page.

**2024 annual total ($650M):** Multiple sources support this figure:

- Good Ventures' 2024 report states they "funded $593 million in grants recommended by Open Philanthropy, including $113 million to GiveWell's top charities" ([Good Ventures](https://www.goodventures.org/our-portfolio/grantmaking-approach/))
- Inside Philanthropy reports Open Phil "directed over $100 million to causes from donors besides Good Ventures in 2024" ([Inside Philanthropy, Nov 2025](https://www.insidephilanthropy.com/home/open-philanthropy-is-now-coefficient-giving-heres-what-has-and-hasnt-changed))
- The MCF 2025 memo lists Open Phil at "~$650M" ([EA Forum](https://forum.effectivealtruism.org/posts/dm2uawLLeLbY8WNKM/updates-on-the-effective-giving-ecosystem-mcf-2025-memo))

We use $650M as a conservative estimate. Prior years (2014–2023) use the EA historical grantmaking spreadsheet figures. These totals include grants to GiveWell-recommended charities.

---

### 3. Survival and Flourishing Fund (SFF)

| Field | Value |
|-------|-------|
| **Endpoint** | `https://survivalandflourishing.fund/recommendations` |
| **Format** | HTML table |
| **Scraper** | `scripts/scrapers/sff.ts` |
| **Grants** | ~471 |
| **Coverage** | 2019–2025 |
| **Update frequency** | ~2x per year (after each funding round) |

**How it works:** The recommendations page contains a single `<table>` with all historical grants. Parsed with cheerio. Columns: `Round, Source, Organization, Amount, Receiving Charity, Purpose`.

The `Round` field (e.g., "SFF-2024") is converted to a date. An amount cell holds one amount per funder named in `Source`, joined by "and" (`Jaan Tallinn & Dustin Moskovitz`: "$37,000 and $166,000"); these are summed. Matching pledges ("$1,535,000 +$500,000‡") are conditional and excluded. The per-funder split is kept in the description. When a source names FLI and FLI's own grants list also has that grant (AI Impacts, 2023), FLI's share is taken off the SFF row so it is counted once (`netSffFliShares` in `scripts/cofunded.ts`). All SFF grants are categorized as LTXR.

**Reliability:** Good. Stable HTML structure. Occasionally the amount column includes footnote markers that need parsing.

---

### 4. GiveWell

| Field | Value |
|-------|-------|
| **Endpoint** | Manual CSV export from Airtable shared view |
| **Airtable URL** | `https://airtable.com/appaVhon0jdLt1rVs/shrixNMUWCSC5v1lh/tblykYPizxzYj3U1L/viwJ3DyqAUsL654Rm` |
| **Format** | CSV |
| **Scraper** | `scripts/scrapers/givewell.ts` |
| **Grants** | ~440 |
| **Coverage** | 2014–2026 |
| **Update frequency** | Ongoing (Airtable is kept current by GiveWell) |

**How it works:** GiveWell publishes its grants database as an Airtable shared view. There is no public API or CSV endpoint — the CSV must be downloaded manually:

1. Open the Airtable link above in a browser
2. Click the view menu (⋮) → "Download CSV"
3. Save to `data/raw/givewell-grants.csv`
4. Run `npm run scrape`

CSV columns: `Grant, Recipient, Amount, Date, Link to grant description, Topics, Funders, Countries`. All grants are categorized as GH (Global Health). The `Funders` and `Topics` fields are comma-separated lists preserved in the grant record.

**Reliability:** Good data quality. Manual download step is the main friction point.

---

### 5. Founders Pledge (Fund Grants + 990 Residuals)

| Field | Value |
|-------|-------|
| **Source (itemized)** | The five fund pages, `https://www.founderspledge.com/funds/<slug>` |
| **Source (totals)** | IRS 990 filings via [ProPublica Nonprofit Explorer](https://projects.propublica.org/nonprofits/organizations/371795297) |
| **Scraper** | `scripts/scrapers/founders-pledge.ts` |
| **Grants** | ~147 fund grants + ~8 advised grants + annual residuals |
| **Coverage** | 2020–present (fund grants); 2016–2024 (990 totals) |
| **Category** | By fund: Climate → Other, GCR → LTXR, Catalytic Impact (GHD) → GH, Animal Welfare → AW, Patient Philanthropy → LTXR |

**How it works:** each fund page is a Next.js page whose complete grant table ships
inside the page's flight payload (`self.__next_f.push(...)`) as
`content-blocks.fund-recipients` blocks — `{ id, date, name, recipientUrl, grant,
amount, grantUrl }`, with day-precision dates and exact amounts. The visible table shows
only the first rows behind "Load More"; the payload has them all. Names ending in `*`
were paid in a non-USD currency; FP's "converted reference value" is used as the USD
amount.

**Advised grants** (a separate block on some fund pages) were "identified, evaluated
and advised on by Fund Managers; resources were deployed by external philanthropists
through their giving infrastructure, separately from the Fund." They are included
under their own fund value — `<Fund> (Advised)` — and flagged `outside_baseline`, so
they do **not** reduce the 990 residual (that money never passed through FP's books).
As a result FP's yearly total can exceed its 990 total by the advised amount.

**Residuals:** the US entity's 990 grants-paid totals live in
`scripts/mappings/annual-totals.json`; a year's residual is the 990 total minus that
year's itemized fund grants. This is approximate, in both directions:
- Fund pages list grants when **committed**; 990s record **cash paid** (e.g. DeployUS:
  $1.75M committed in Dec 2023, $875K paid in 2023).
- Some fund grants are paid by **Founders Pledge Ltd (UK)**, which files no 990, so
  they are not part of the US total they are subtracted from. Only ~55% of 2020–24 fund
  grants appear in the US 990 grant lists.
- The 990 totals also include member-directed and pass-through grants (e.g. to CEA USA
  for the Long-Term Future Fund) that are not FP fund grantmaking.

**990 totals used:**
| Year | Grants Paid |
|------|------------|
| 2016 | $180K |
| 2017 | $630K |
| 2018 | $1.3M |
| 2020 | $4.9M |
| 2021 | $26.5M |
| 2022 | $28.1M |
| 2023 | $36.8M |
| 2024 | $30.1M |

**Not yet used: the 990 grant lists.** FP Inc filed 990-PF for 2020–2023 (Part XV lists
every grant paid, foreign included, with purpose) and a 990 for 2024 (Schedule I:
102 US grants, $26.3M; foreign grants by region only). These itemize 70–94% of each
year's total and could itemize the residual, but would first need reconciling against
the fund grants (commitment vs payment) and a scope decision on member-directed gifts.
ProPublica's XML download is bot-protected; its rendered schedule pages
(`/nonprofits/full_text/<object_id>/IRS990PF` or `/IRS990ScheduleI`) parse cleanly.

---

### 5a. Sentinel Bio

| Field | Value |
|-------|-------|
| **Source** | `https://sentinelbio.org/grant-sitemap.xml` → one page per grant |
| **Scraper** | `scripts/scrapers/sentinel-bio.ts` |
| **Coverage** | 2024–present, month precision |
| **Category** | LTXR (biosecurity) |

Each grant page carries the recipient (`<h1>`), "Month Year / focus area"
(`h3.title`) and a narrative opening "We provided $X to …". Pages that publish no
amount (a few, some with no text at all) are skipped and logged.

### 5b. CLR Fund (Center on Long-Term Risk)

| Field | Value |
|-------|-------|
| **Source** | `https://longtermrisk.org/grantmaking/` |
| **Scraper** | `scripts/scrapers/clr-fund.ts` |
| **Coverage** | 2018–present, day precision |
| **Category** | LTXR (s-risks) |

One page; each grant is a `<tbody class="grant" data-date data-amount data-type>`.
`data-amount` is CLR's own USD-converted value; the original GBP/EUR figure is kept in
the description. The page states its own grant count, which the scraper checks.

### 5c. BlueDot Impact (regrants)

| Field | Value |
|-------|-------|
| **Source** | bluedot.org tRPC API: `grants.getAllPublicRapidGrantees`, `grants.getCareerTransitionGrantStats` |
| **Script** | `npm run refresh:bluedot -- --write` (adds new grants, drops ones no longer public) |
| **Data file** | `data/raw/bluedot-regrants.json` |
| **Category** | LTXR |

Rapid grants are matched to existing rows by first name + amount + month (multiset),
because older rows have paraphrased project titles. Grants BlueDot stops listing are
removed (and logged locally). Career Transition Grants publish only a
cumulative count and total, so they are carried as `Career Transition Grants
(Unitemized)` residual rows: the backlog as one row, then one row per refresh for
the increase. Rapid grants that BlueDot counts but does not list publicly are not
residualized.

### 5d. Cooperative AI Foundation (regrants) and Macroscopic Ventures

| Field | Value |
|-------|-------|
| **Source (CAIF)** | `https://www.cooperativeai.com/post/grant-summaries` |
| **Scraper (CAIF)** | `scripts/scrapers/cooperative-ai.ts` |
| **Source (Macroscopic)** | `https://macroscopic.org/grants` (amounts for two grants only) |
| **Data file (Macroscopic)** | `data/raw/supplemental/macroscopic-grants.json` (curated) |
| **Category** | LTXR |

CAIF lists every grant with currency, amount and grant period ("2021-2025"). The start
year is dated mid-year, and GBP/EUR/SEK amounts are converted at that year's annual
average rate (table in the scraper). A grantee with no institution line (e.g. SIPRI) is
its own recipient.

Macroscopic Ventures (formerly the Center for Emerging Risk Research, then Polaris
Ventures) lists "a selection of the organizations we have supported" and gives amounts
for two: the $15M founding commitment to CAIF (May 2021) and $3M to Carnegie Mellon for
FOCAL (announced February 2022). Only those are included, so Macroscopic is heavily
understated. It publishes no grants-paid total, so there is no residual.

**Double counting:** CAIF's grants are `regrant: true, regrant_of: ["Cooperative AI
Foundation"]`, so they count net of tracked grants to CAIF, the same rule as BlueDot and
Manifund. Macroscopic's $15M commitment exceeds CAIF's ~$4.7M of grants, so CAIF adds $0
to the headline total and counts in full only when Macroscopic is filtered out. CAIF's
$500K and Macroscopic's $3M to FOCAL are separate grants and both count.

### 5e. AISTOF (AI Safety Tactical Opportunities Fund)

| Field | Value |
|-------|-------|
| **Source** | Manifund project pages: donations from AISTOF's account (JueYan Zhang / AISTOF) |
| **Script** | `npm run refresh:aistof -- --write` (run after `refresh:manifund`; rewrites the file) |
| **Data file** | `data/raw/aistof-regrants.json` |
| **Category** | From the Manifund project |

AISTOF publishes no grants list. Manifund's projects API has no donor on each txn, but
each project page's flight payload does, so the script reads AISTOF's donations from the
pages of Manifund projects we hold (dated 2024+), filtered to that page's own project id.

**Double counting:** those projects are already Manifund rows at their all-donor total.
`lib/aggregator.ts` subtracts AISTOF's share from the matching Manifund row (by URL) and
drops rows AISTOF funded entirely, so the money moves to AISTOF rather than being added.
This follows the ACX precedent (a funder's Manifund-hosted grants are tracked under that
funder). AISTOF is funded by individual donors, none of them tracked, so its rows are not
flagged as regrants and count in full. AISTOF reports 150+ grants;
those made outside Manifund are not captured, and the anonymised rows on aisafety.fund
have no public source. Act Write Here (`building-an-infrastructure-to-create-high-impact-narratives`)
is excluded in `refresh-manifund.ts`: AISTOF's $250K there is a SAFE investment, not a grant.

### 5f. Longview Philanthropy (Emerging Challenges Fund and US Form 990)

| Field | Value |
|-------|-------|
| **Source** | ECF grant reports: Dec 2022 and Aug 2023 (GWWC, as the Longtermism Fund), Dec 2023 (longview.org), 2024 and 2025 annual reports (Google Drive PDFs linked from `longview.org/emerging-challenges-fund/`) |
| **Source (990)** | Longview Philanthropy USA (EIN 93-2664730) Form 990 Schedule I, from the IRS e-file XML (FY2025: object 202632619349300938, batch `2026_TEOS_XML_09A`) |
| **Data file** | `data/raw/supplemental/longview-grants.json` (curated: 28 ECF grants, $3.67M; 13 Form 990 grants, $5.57M) |
| **Category** | LTXR |

Longview's private Frontier AI, Digital Sentience and Nuclear Weapons Policy funds and its
donor advising (over $50M in 2025 by its own count) report only to donors, but grants paid
by its US entity appear on its Form 990. FY2025's Schedule I names 15 US grants ($6,187,483);
its foreign grants ($6,411,747) are listed by region only and are not included. Those 990
rows (`fund: "Longview Philanthropy USA (Form 990)"`, dated 2025-12-31) skip grants already
in the ECF 2025 report: Panoplia ($97,000, exact match) and METR ($173,000, under the ECF's
$450,000); Horizon Institute is entered as $1,250,000, its $1,600,000 less the ECF's $350,000.
Only the public ECF reports are used before FY2025. The Drive PDFs block downloads, so their grant lists were copied
from the viewer by hand. The 2024 and 2025 reports give only the year, so those grants
are dated mid-year. The 2025 report gives Horizon Institute $350,000 on its summary page
and $150,000 on the grant page; $350,000 is used because it matches the report's $1.5M total.
The 2024 report's "grant updates" repeat 2023 grants and are not entered again.

**Double counting:** ECF money comes from Giving What We Can donors, who are not tracked,
but Coefficient Giving and SFF have given Longview about $27.6M (mostly general support).
ECF rows are regrants (`regrant_of: ["Longview Philanthropy"]`) under the same rule as
BlueDot, Manifund and CAIF, so they add $0 to the headline and count in full only when
those funders are filtered out. This is conservative, since most of that inflow paid for
operations rather than ECF grants.

### 5g. Lightcone Commons

| Field | Value |
|-------|-------|
| **Source** | Public evaluator profiles `lightconecommons.com/profiles/<code>` (Next.js flight payload: `order.funded`, `order.names`) and the homepage round summary (`finalizedAt`, `granted`, `orgsFunded`) |
| **Scraper** | `scripts/scrapers/lightcone-commons.ts` (automatic, in `npm run scrape`) |
| **Archive** | `data/raw/lightcone-commons-rounds.json` (versioned; one entry per round) |
| **Category** | LTXR, with a few Meta/Other overrides in the scraper |

Lightcone Commons funders back evaluators, and money flows down each backed evaluator's
ranked order. The grants list is behind a login, but each public profile embeds that
evaluator's full order, including how much of each line was funded. Where several
evaluators recommend one project, funders share its cost rather than adding to it (the
site's FAQ: "up to $100k" plus "up to $150k" makes $150k), so a project's grant is the
**largest** funded figure across the public orders. Summing them instead exceeds the
round's published total. Each figure is a lower bound, since the project may also be in an
order that isn't public.

Round 1 (finalized 2026-11-02): $45,066,734 granted to 147 organisations by 23 funders
through 17 evaluators. Ten evaluators publish orders (four of them marked "withheld" on
the homepage, but their profile pages still carry the order), itemizing 109 grants,
$32.60M. The scraper adds the remaining $12.47M as one unitemized residual row
(`is_residual`), so the round total is right. Grants are dated at finalization; funders
pay through February 2027.

Recipient names are the project names Lightcone shows, which for individuals are often
project titles. Recipient types (501(c)(3), fiscally sponsored, individual, ...) are kept
in the round archive.

**Archive:** the site shows only the current round, and the profiles will show the next
round's orders once it finalizes. Each scrape saves the live round under its
`finalizedAt`; a live round only replaces its archived copy when it itemizes at least as
much. Never delete past rounds from the archive.

**Double counting:** rows are regrants of "Lightcone Commons" (nothing tracked funds the
Commons directly today, so they count in full). The Long-Term Future Fund is one of the
round's funders: once EA Funds publishes those grants they will duplicate Commons rows.
`scrape-all.ts` prints a warning listing LTFF grants to Commons recipients dated on or
after their round; net those out by hand (for example by lowering the Commons row) when it
fires. Other funders are anonymous, so overlap with SFF or Coefficient Giving grants made
through the Commons can't be detected; the cross-source fuzzy dedup catches only exact
repeats (same recipient, close date, amount within 10%).

---

### 5h. Sunlight Fund and Falcon Fund (via Manifund)

| Field | Value |
|-------|-------|
| **Source** | Donations from the Sunlight Fund's Manifund profile (`manifund.org/funds/sunlight`, username `sunlight`) on Manifund project pages |
| **Script** | `npm run refresh:sunlight -- --write` (run after `refresh:manifund`; rewrites the file) |
| **Data file** | `data/raw/sunlight-regrants.json` |
| **Category** | From the Manifund project (LTXR fallback) |

Austin Chen and Caroline Ellison's fast early-stage AI safety fund, launched November 2026. Same
mechanism as AISTOF (shared code in `scripts/manifund-fund-shares.ts`): the fund's share of each
project is moved off the Manifund row by `lib/aggregator.ts`, so it counts once. Only completed
donations are counted; the fund page's "recommended" total also includes grants not yet paid.
Both are funded by individual donors (Sunlight: Scott Alexander personally, Keri Warr and
others), none of them tracked, so their rows are not regrants and count in full.

**Falcon Fund** (`manifund.org/funds/falcon`, username `falcon`): Marcus Abramovitch's animal
welfare fund. `npm run refresh:falcon -- --write` → `data/raw/falcon-regrants.json`, same
mechanism. Its fund page counts 6 grants; only those made as donations to Manifund projects
are captured.

### 5i. Lightcone Foundation (Form 990)

| Field | Value |
|-------|-------|
| **Source** | IRS Form 990 Schedule I, FY2023 and FY2024 (EIN 92-0636259, via ProPublica) |
| **Data file** | `data/raw/supplemental/lightcone-foundation-grants.json` (curated) |
| **Category** | LTXR |

A foundation in the Future of Life Institute / Future of Life Foundation family (its filings call FLI,
the Beneficial AI Foundation and Improve the News related organizations); unrelated to Lightcone
Commons and Lightcone Infrastructure. Included: grants to FLI ($4.25M 2023, $21.05M 2024 non-cash)
and the Beneficial AI Foundation ($1.765M, $0.125M), dated to the fiscal year-end. Excluded: transfers
to its donor-advised fund at Silicon Valley Community Foundation ($10M 2022, $2.25M 2023, $8.5M 2024;
no recipients named) and grants outside EA cause areas (Improve the News Foundation, Civil Liberties
Foundation). Grants to FLI are not netted against FLI's own grants, consistent with Coefficient
Giving's and SFF's earlier grants to FLI: FLI's grant program is funded from its endowment.

### 6. Animal Charity Evaluators (Movement Grants + Residuals)

| Field | Value |
|-------|-------|
| **Source** | Movement grants recipients page + annual totals from EA historical grantmaking spreadsheet |
| **Grants** | Itemized movement grants + residual entries |
| **Coverage** | 2014–2025 (movement grants), 2014–2024 (totals) |
| **Category** | AW (Animal Welfare) |

**How it works:** ACE publishes a "past movement grants recipients" page with recipient + amount lines. We scrape those into itemized grants and use annual totals from `scripts/mappings/annual-totals.json` to compute residuals for remaining unitemized grantmaking.

---

## Processing Pipeline

### Deduplication (`scripts/dedup.ts`)

Before `dedup.ts`, `scripts/cofunded.ts` handles co-funded GiveWell grants. GiveWell's CSV lists every funder of a grant (`funders[]`). When it names another tracked grantmaker, that grantmaker's own record of its share is flagged `exclude_from_total`, so the money is counted once, under GiveWell (which made the grant), as with Coefficient's GiveWell channel:
- **EA Funds GHDF:** GHDF rows to the same recipient (or an exact-amount payment to a fiscal sponsor, e.g. GDI Solutions for the Agency Fund) within four months, up to the GiveWell grant's amount. Pure Earth, July 2021: GiveWell $8M = GHDF $5.67M + Coefficient $2.13M.
- **Coefficient Giving:** only an exact-amount twin to the same recipient, since Coefficient also makes direct grants to many GiveWell grantees.

Then two layers:

1. **Source-level flags:** Grants marked `exclude_from_total = true` are removed (Coefficient's GiveWell channel, and the co-funded shares above). They are still passed to the residual step as known grants of their own funder.

2. **Cross-source fuzzy matching:** For grants to the same recipient (normalized) within the same year with amounts within 10%, the duplicate is merged. The surviving grant gains a `funders[]` array listing all co-funding sources.

### Residual Computation (`scripts/residuals.ts`)

For each grantmaker with published annual totals in `scripts/mappings/annual-totals.json`:

```
Residual = Published Annual Total − Sum(Itemized Grants for that year)
```

"Itemized grants" here means every known grant of that grantmaker: the ones shown, plus its out-of-scope grants and the ones counted under GiveWell (`exclude_from_total`), because the published totals include them.

A residual grant is generated only if the gap exceeds both $100K and 5% of the baseline; smaller gaps are mostly timing and rounding between published totals and itemized grants. Baseline total is `max(published annual total, known itemized total)` to prevent stale annual totals from creating negative coverage artifacts. Residual grants are marked `is_residual = true` with the calculation in `residual_note`.

**Never raise a published total to match the scraped total.** `annual-totals.json` holds the published figures. The runtime `max()` already handles a year whose itemized grants exceed its published total; a raised baseline would instead turn every later de-duplication fix into an equal "unitemized" residual. (Totals raised this way in 2026 were restored to the published figures in December 2026.)

### Category Taxonomy

| Code | Name | Description |
|------|------|-------------|
| LTXR | Long-Term & X-Risk | AI safety, biosecurity, pandemic preparedness, nuclear, forecasting |
| GH | Global Health | Global health & development, malaria, nutrition, deworming |
| AW | Animal Welfare | Farm animal welfare, cage-free campaigns |
| Meta | EA Meta | EA infrastructure, effective giving, careers, capacity building |
| Science | Scientific Research | Scientific research grants |
| Other | Other | Grants that don't fit other categories |

Mappings from source-specific categories to this taxonomy are in:
- `scripts/mappings/op-focus-areas.json` (Coefficient Giving focus areas → category)
- `scripts/mappings/eaf-funds.json` (EA Funds fund names → category)

### Sub-category tagging (level-2, AI-assisted)

Every grant also gets a level-2 `sub_category` (e.g. `gh-malaria`, `ltxr-ai-tech`)
within its category. The taxonomy and the assignment logic live in
`scripts/sub-categories.ts`; `build:data` applies it automatically, so coverage
is always 100%. Assignment is, in priority order:

1. **Deterministic rules** on the structured signal (`focus_area` + `fund`), then
   on the grant title — pure, auditable lookups (~71% of grants).
2. **AI recipient map** (`scripts/mappings/sub-categories-ai.json`) — fills what
   the rules leave at the broad "— general" level, keyed by recipient. This map is
   produced by a tagging agent using the organization's identity + grant titles,
   constrained to the fixed sub-category ids.
3. **Fallbacks:** a rule match on a *weak* bucket (`ltxr-ai-general`, which any mention
   of "AI" hits, including in recipient names), then the bucket a funder-wide program
   label points to, then the **"— general"** bucket for aggregate/residual rows and
   unidentifiable recipients (anonymous/unknown).

Funder-wide program labels (`GENERIC_PROGRAM_LABELS`: Coefficient's "Navigating
Transformative AI" and "Global Catastrophic Risks (Opportunities)", SFF's "Long-Term &
X-Risk", the EA Infrastructure and Long-Term Future Fund names, etc.) name a whole
portfolio, not a grant's topic, so they are only a fallback; they are also stripped from
titles that repeat them. Before November 2026 they were decisive, which put $916M of
Coefficient AI grants (CSET, GovAI, Epoch…) in "AI (Unspecified)" and every SFF grant in
"GCR Capacity". Coefficient's "GCR Capacity Building" is a real fieldbuilding program and
stays decisive. Recipients a tagging agent reviewed but found no specific topic for are
listed under `reviewed` in the AI map: they keep their program's bucket and are not
re-sent for labelling.

**This step is part of the grant-update workflow.** After a scrape adds grants,
run `npm run tag:subcats` to regenerate the work list of *new* residual
recipients (`data/raw/subcat-worklist.json`); if any appear, have a tagging agent
extend `sub-categories-ai.json` for them, then `npm run tag:subcats validate`
(must report `Invalid ids: 0`) before building. Existing labels are keyed by
recipient and reused, so each refresh only classifies genuinely new recipients —
cheap and stable.

---

## Refresh workflow & cadence

```
npm run scrape             # auto sources + source guard
npm run refresh:manifund -- --write  # Manifund projects + ACX review list
npm run refresh:bluedot -- --write   # BlueDot rapid grants + career-transition total
npm run refresh:aistof -- --write    # AISTOF's share of Manifund projects (after refresh:manifund)
npm run refresh:sunlight -- --write  # Sunlight Fund's share of Manifund projects (after refresh:manifund)
npm run refresh:falcon -- --write    # Falcon Fund's share of Manifund projects (after refresh:manifund)
npm run refresh:orgs       # Org Financials filings: ProPublica + Charity Commission
npm run tag:subcats        # list NEW recipients needing sub-categories
                           #   → tag them, then: npm run tag:subcats validate
npm run build              # rebuild public/data (incl. Org Financials) + the site
```

`npm run scrape -- --skip-public-diff` skips the no-longer-public log for a run where a pipeline change (not a source change) rewrites rows, such as a parser fix that changes amounts; otherwise those rows would be logged as if the sources had dropped them.

**Only currently public information is published.** When a source stops publishing a grant
(a Manifund project made private, a grant dropped from a funder's database, a published total
revised down), the refresh scripts remove it rather than keep the old figure, and append the
dropped rows to `data/local/no-longer-public.json`. That folder is gitignored: it is a
personal record on the machine that runs the refresh, never committed or deployed.

**Automatic** (handled by `npm run scrape`): Coefficient Giving, EA Funds, SFF,
ACE, Founders Pledge (fund pages), Sentinel Bio, CLR Fund, Cooperative AI Foundation, Lightcone Commons, and the residual
computation. The source guard aborts
the run if any source returns zero or regresses more than 10%.

**Manual, per refresh:**

| Source | How to refresh |
|---|---|
| **GiveWell** | No public API. Download the CSV from the Airtable shared view to `data/raw/givewell-grants.csv` (the file is gitignored), then re-scrape. This is the only step that cannot be automated. |
| **Manifund** | `npm run refresh:manifund -- --write` — pages Manifund's own API, adds new funded projects and drops held ones whose page now says "403 Access denied" (made private). Do **not** import Manifund from Trace: our rows are project-level aggregates, while Trace stores the same money as per-donation rows keyed by individual donors, so a Trace import would double-count at the wrong granularity. |
| **BlueDot** | `npm run refresh:bluedot -- --write` — BlueDot's own public API, the only source. Adds new rapid grants; drops held ones BlueDot no longer lists; follows the published career-transition total up or down. |
| **AISTOF** | `npm run refresh:aistof -- --write` after `refresh:manifund` — re-reads AISTOF's donations from Manifund project pages. |
| **Sunlight Fund** | `npm run refresh:sunlight -- --write` after `refresh:manifund` — same mechanism as AISTOF. |
| **Falcon Fund** | `npm run refresh:falcon -- --write` after `refresh:manifund` — same mechanism as AISTOF. |
| **Lightcone Foundation** | Each new Form 990 (filed roughly 10 months after the December year-end): add Schedule I grants to FLI / Beneficial AI Foundation (or other in-scope recipients) to `supplemental/lightcone-foundation-grants.json`. |
| **Longview Philanthropy** | The ECF is winding down (final round for donations received by 30 Sep 2026). Add any final report's grants to `data/raw/supplemental/longview-grants.json`. Each new Longview Philanthropy USA Form 990 (filed ~9 months after the December year-end): add its named Schedule I grants, skipping or netting ones already in an ECF report. |
| **Lightcone Commons** | Automatic, but after each round check the scrape log: the archive should gain a round, and the LTFF-overlap warning lists grants to net out by hand. New recipients need sub-category tags (`npm run tag:subcats`). |
| **Macroscopic Ventures** | Check `macroscopic.org/grants` for newly published amounts; add to `data/raw/supplemental/macroscopic-grants.json`. |
| **ACX Grants** | `refresh:manifund` prints an **ACX REVIEW** list of funded ACX-tagged Manifund projects we don't hold. Manifund's API doesn't say which transactions were ACX's, so confirm ACX's grant (results post / project page) and add rows to `data/raw/supplemental/acx-grants.json` by hand. Some listed projects are ACX Forecasting mini-grants / impact certificates, not ACX Grants. |
| **Audacious, OpenAI Foundation** | No feed; curated in `data/raw/supplemental/audacious-openai-grants.json` from the grantees' own announcements (METR: ~$17M of the Canary commitment; SecureBio: $17.2M). Check the OpenAI Foundation for a published grants list. OpenAI's People-First AI Fund is out of EA scope. |
| **FLI, Meta Charity Funders, Navigation Fund** | Hand-curated in `data/raw/supplemental/`; check the funders' pages for new rounds. FLI publishes grant *year* only, so dates are set to mid-year. FLI's yearly grants pages and its request-for-proposal programs (`futureoflife.org/grant-program/`: religious projects, multistakeholder engagement, power concentration, global AI institutions, AI and the SDGs, nuclear war research) are all included; the RFP rows are dated mid-year of the award year and carry `focus_area: "AI governance"` (except nuclear war research) so the sub-category rules read them as governance. The PhD and postdoctoral fellowships publish no per-fellow amounts and are not included. |

### IRS Form 990 timing (Founders Pledge + Org Financials)

Founders Pledge's residuals are computed from 990 annual totals, and the Org
Financials dataset is built from 990 filings — so both are gated by the IRS
filing calendar, not by our scrape schedule. (FP's fund-page grants are not.)

For a calendar fiscal year, Form 990 is due the 15th day of the 5th month after
year end (**May 15**), and an automatic six-month extension (Form 8868) pushes
that to **November 15**. Most larger nonprofits extend. The IRS then releases
e-file data on a rolling, roughly monthly basis, and ProPublica/Candid ingest it
with a further lag — so a filing typically becomes queryable one to three months
after it is submitted.

Practical cadence: **check in January and again in March** for the prior fiscal
year's filings, which captures most extension filers; expect good coverage by
mid-year. Organisations with non-calendar fiscal years shift accordingly, so a
given fiscal year never arrives all at once.

### Org Financials (`public/data/recipient-orgs.json`)

| File | Role |
|---|---|
| `data/orgs/registry.json` | The organisations shown: EIN (US) or charity number (GB), category, notes, and `grant_aliases` (grant-recipient names that refer to the organisation beyond what name normalisation matches). |
| `data/orgs/filings.json` | Cached filings, written by `npm run refresh:orgs`. US: ProPublica's API (`filings_with_data`, plus the period ends of `filings_without_data`, and the IRS ruling date). GB: the Charity Commission register extract (period start and end, registration date). Kept in the repo because the Charity Commission's history extract only carries about five years. |
| `scripts/build-orgs.ts` | Builds the public file from the two files above and `public/data/grants.min.json`; runs as part of `npm run build:data`. No network access. |

How it is built:
- **Income** is contributions and grants received when the filing reports it (US 990), else total revenue / gross income. Total revenue includes investment gains and losses, which can swing sharply for organisations holding large donated assets. Total revenue is kept as `total_revenue`.
- **Grant matching:** recipient names are normalised (case, punctuation, a leading "The", a trailing "Inc"/"Ltd"/"LLC", parentheticals such as "(AMF)", EA Funds date suffixes), so "Against Malaria Foundation (AMF)" matches. A recipient name that would match two organisations fails the build.
- **Periods:** each filing is its own period, ending at its `period_end`; it starts after the previous filing's end (US) or at its stated start (GB). Grants go to the period containing their date, so year-end changes are followed (EV Foundation USA moved to a June year-end in 2021). Filings are labelled by the calendar year their period ends in. Grants after the last filing go to 12-month periods continuing from it, shown as inferred bars.
- **Short periods** (under 11 months: a first return, or the stub of a year-end change; a first return is also cut short by the registration or IRS ruling date when that falls inside it) get `short_period: true` and `period_months`, show no grant overlay, and carry their grants into the next period.
- **Carry-forward:** a period's grants above its income carry into the next one or two periods' headroom, then are deposited in full, so nothing is dropped.

Build checks (the build fails if either breaks): every cached filing appears as a real (not inferred) filing year; and each organisation's grant figures add back up to the grants matched to it in `grants.min.json`. `npm run build:orgs -- --check` rebuilds in memory and fails if the committed file differs from what its inputs produce.

---

## Known Limitations

### Itemization gaps

Not all grantmakers publish individual grant data. The database has full itemization for EA Funds, SFF, and GiveWell. Other sources have partial or zero itemization:

| Source | Itemization | Notes |
|--------|-------------|-------|
| EA Funds | ~100% | Full individual grant data via API + payout reports |
| GiveWell | ~90%+ | Full for 2019+, sparse for earlier years; Airtable CSV may not include all historical grants |
| SFF | ~100% | Full via HTML table |
| Coefficient Giving | Partial for 2024+ | The official archive CSV is updated periodically as grants are published. Earlier years are well-covered. |
| Founders Pledge | Partial | Fund grants itemized from fund pages (2020+); grants outside the funds remain 990 residuals. |
| ACE | Partial | Movement grants are itemized; remaining funding is residual. |

Residual grants fill the dollar-amount gaps but cannot provide recipient/project-level detail. ~100% dollar coverage does not mean ~100% itemization.

### Sparse metadata fields

- **SFF:** No country, topics, or URL data published. Description is limited to "General support" in many cases.
- **Coefficient Giving:** No country or topics data in the archive CSV. Only 5 columns available (Grant, Organization, Focus Area, Amount, Date).
- **EA Funds:** No country or topics. Description quality varies (some entries are detailed, many are brief).

These fields are empty because the upstream sources don't provide them, not because of scraping failures.

### Publication timing and year-over-year comparisons

Grants appear in public databases when they are **published**, not when they are committed or disbursed. This creates significant lag:

- **Coefficient Giving** may publish grants months after they are made, and some grants (particularly in global catastrophic risk areas) may never be published publicly
- **GiveWell** anticipated ~$350M in 2025 grantmaking but the database may show substantially less due to publication timing
- **EA Funds** publishes quarterly after each funding round

This timing issue affects year-over-year trend analysis. A decline in grants for the current or prior year may reflect publication lag rather than actual funding changes. For reliable trend analysis, use data from years where publication is substantially complete (typically 2+ years prior).

For more on this issue, see the [Historical EA Funding Data (2025 Update)](https://forum.effectivealtruism.org/posts/NWHb4nsnXRxDDFGLy/historical-ea-funding-data-2025-update) analysis on the EA Forum.

### Coefficient Giving data freshness

The Coefficient Giving archive at `coefficientgiving.org/wp-content/uploads/Coefficient-Giving-Grants-Archive.csv` is updated periodically by Coefficient Giving as grants are published. Per their [grant publishing process](https://coefficientgiving.org/grant-publishing-process/), grants are typically published within a few months of being made.

### Founders Pledge category assignment

Itemized fund grants take their fund's category (Climate → Other, GCR → LTXR, Catalytic Impact → GH, Animal Welfare → AW). The 990 residuals span every cause area with no breakdown, so they remain "Other".

### FTX Future Fund

The FTX Future Fund committed approximately $160M in grants during 2022 before the collapse of FTX. These grants are excluded because it is unclear which commitments were actually disbursed and which were clawed back during bankruptcy proceedings. There is no authoritative source distinguishing paid grants from unfulfilled commitments.

---

## Validation

The pipeline prints a validation report comparing scraped totals against baseline annual totals. Baseline uses `max(published, known itemized)` for each grantmaker-year and reports stale published baselines when itemized grants exceed published totals. Grants counted under GiveWell are added back to their own funder's side of the comparison (the `incl. via GiveWell` row), since the baselines include them. Dollar coverage should be ~100% (within rounding). This validates that itemized grants + residuals account for the baseline funding universe. It does not validate itemization depth.

---

## Output Files

| File | Description |
|------|-------------|
| `data/raw/all-grants.json` | Full grant data with all fields |
| `data/ea-grants-database.csv` | CSV export for external use |
| `lib/scraped-grants.json` | Lean JSON consumed by the build pipeline |
| `data/raw/{source}-result.json` | Per-source scrape results with error logs |
| `data/raw/{source}-{date}.json` | Raw data snapshots for debugging |
| `public/data/grants.min.json` | Grant data for the UI (includes descriptions) |
