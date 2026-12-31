import React, { useState, useEffect } from 'react';
import { useWindowWidth } from '@/lib/use-window-width';
import Head from 'next/head';
import Link from 'next/link';
import { HeroWash, plainHeader } from '@/lib/hero';
import { replaceUrl } from '@/lib/history';
import { GetStaticProps } from 'next';
import fs from 'fs';
import path from 'path';

const REPO_URL = 'https://github.com/Brian-Foerster/EAGrantsDatabase';
const FEEDBACK_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSceNe8T97Z36LvBmepyid68MYbyairBvZucnZFlREGROSBOZA/viewform';
const BUILD_VERSION = process.env.NEXT_PUBLIC_BUILD_TIME || Date.now().toString();

interface GrantmakerStats { count: number; minYear: string; maxYear: string; amount: number }

interface AboutStats {
  totalGrants: number;
  totalAmountB: string;
  grantmakers: Record<string, GrantmakerStats>;
  orgTotal: number;
  orgUS: number;
  orgUK: number;
}

const SECTIONS: [string, string][] = [
  ['what-this-is', 'What this is'],
  ['data-sources', 'Data sources with individual grants'],
  ['processing', 'Processing'],
  ['limitations', 'Limitations'],
  ['org-financials', 'The org financials database'],
  ['source-code', 'Source code'],
  ['feedback', 'Feedback'],
];

const fmt = (n: number) => n.toLocaleString('en-US');
const approx = (n: number, round = 10) => '~' + fmt(Math.round(n / round) * round);

export const getStaticProps: GetStaticProps<{ stats: AboutStats }> = async () => {
  const dataDir = path.join(process.cwd(), 'public', 'data');
  const grants: any[] = JSON.parse(fs.readFileSync(path.join(dataDir, 'grants.min.json'), 'utf-8'));
  const orgData = JSON.parse(fs.readFileSync(path.join(dataDir, 'recipient-orgs.json'), 'utf-8'));

  const grantmakers: Record<string, GrantmakerStats> = {};
  for (const g of grants) {
    const gm = g.grantmaker as string;
    const year = (g.date as string).slice(0, 4);
    if (!grantmakers[gm]) grantmakers[gm] = { count: 0, minYear: year, maxYear: year, amount: 0 };
    grantmakers[gm].count++;
    grantmakers[gm].amount += g.amount as number;
    if (year < grantmakers[gm].minYear) grantmakers[gm].minYear = year;
    if (year > grantmakers[gm].maxYear) grantmakers[gm].maxYear = year;
  }

  const totalAmount = grants.reduce((s: number, g: any) => s + (g.amount as number), 0);

  const orgs: any[] = orgData.orgs;
  const orgUS = orgs.filter((o: any) => o.source === 'propublica').length;
  const orgUK = orgs.filter((o: any) => o.source === 'charity_commission').length;

  return {
    props: {
      stats: {
        totalGrants: grants.length,
        totalAmountB: (totalAmount / 1e9).toFixed(1),
        grantmakers,
        orgTotal: orgs.length,
        orgUS,
        orgUK,
      },
    },
  };
};

// Lays out the page body: contents stay in view on the left (in a card above the text on
// small screens) and the text runs in one readable column. The children are a flat list
// of h2s, each followed by its text; every h2 starts a new section.
function AboutBody({ isMobile, isCompact, children }: {
  isMobile: boolean; isCompact: boolean; children: React.ReactNode;
}) {
  const groups: { h: React.ReactElement<any>; body: React.ReactNode[] }[] = [];
  for (const c of React.Children.toArray(children)) {
    if (React.isValidElement(c) && c.type === 'h2') groups.push({ h: c as React.ReactElement<any>, body: [] });
    else groups[groups.length - 1]?.body.push(c);
  }
  const heading = (h: React.ReactElement<any>) =>
    React.cloneElement(h, { style: { ...styles.sectionTitle, fontSize: isMobile ? '22px' : '30px' } });

  return (
    <div style={isCompact ? {} : { display: 'grid', gridTemplateColumns: '230px minmax(0, 760px)', gap: '72px', alignItems: 'start' }}>
      <nav aria-label="Contents" style={isCompact ? { ...styles.content, padding: '16px 20px', marginBottom: '32px' } : { position: 'sticky', top: '32px' }}>
        <div style={styles.tocTitle}>Contents</div>
        {SECTIONS.map(([id, title]) => (
          <a key={id} href={`#${id}`} style={{ ...styles.link, display: 'block', fontSize: '15px', lineHeight: 1.4, padding: '5px 0' }}>{title}</a>
        ))}
      </nav>
      <div>
        {groups.map((g, i) => (
          <div key={g.h.props.id} style={i ? { marginTop: '28px', paddingTop: '36px', borderTop: '1px solid #e2e8f0' } : {}}>
            {heading(g.h)}
            {g.body}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function About({ stats }: { stats: AboutStats }) {
  const windowWidth = useWindowWidth();


  // Remove legacy cache-bust query param without reloading
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.has('v')) {
      url.searchParams.delete('v');
      const next = url.pathname + url.search + url.hash;
      replaceUrl(next);
    }
  }, []);

  const isPhonePortrait = windowWidth < 480;
  const isTablet = windowWidth >= 800 && windowWidth < 1024;
  const isMobile = windowWidth < 800;

  return (
    <>
      <Head>
        <title>About - EA Grants Database</title>
        <meta name="description" content="About the EA Grants Database — data sources, methodology, and limitations" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href="https://brian-foerster.github.io/EAGrantsDatabase/about" />
      </Head>
      <HeroWash from="233,213,255" to="191,219,254" />
      <main style={{
        ...styles.main,
        padding: isPhonePortrait ? '12px 12px' : isMobile ? '16px 16px' : isTablet ? '20px 40px' : '20px 80px'
      }}>
        <header style={{
          ...styles.header,
          minHeight: isMobile ? '216px' : '244px',
          padding: isMobile ? '18px 0' : '32px 0',
          marginBottom: isMobile ? '20px' : '40px'
        }}>
          <nav style={styles.nav}>
            <Link href="/" style={styles.navLink}>
              Grants Database
            </Link>
            <Link href="/recipients" style={styles.navLink}>
              Org Financials
            </Link>
            <Link href="/about" style={{ ...styles.navLink, ...styles.navLinkActive }}>
              About
            </Link>
          </nav>
          <h1 style={{
            ...styles.title,
            fontSize: isPhonePortrait ? 'clamp(30px, 9.2vw, 36px)' : isMobile ? '34px' : '48px'
          }}>About</h1>
          <p style={{
            ...styles.subtitle,
            fontSize: isMobile ? '16px' : '18px'
          }}>
            Sources, methodology, and known limitations of the EA Grants Database and its companion org financials data.
          </p>
        </header>

        <section style={styles.section}>
          <AboutBody isMobile={isMobile} isCompact={windowWidth < 1024}>
            <h2 id="what-this-is" style={styles.sectionTitle}>What this is</h2>
            <p style={styles.paragraph}>
              This site aggregates publicly available grant data from grantmakers associated with
              the Effective Altruism community. It currently includes over {fmt(Math.floor(stats.totalGrants / 100) * 100)} grants
              totaling approximately ${stats.totalAmountB} billion, spanning from 2012 to {stats.grantmakers['Coefficient Giving']?.maxYear || '2026'}.
            </p>
            <p style={styles.paragraph}>
              The site has two complementary parts: a grants database of individual grants, and a
              companion org financials database showing the annual income and expenses of the
              organizations that receive EA grants.
            </p>
            <p style={styles.paragraph}>
              Grantmakers, grants, and grantees are included in this database on the basis that
              information about them will be useful to the EA community. Whether a grantee or
              grant is actually "EA" is a question outside the scope of this project.
            </p>
            <p style={styles.paragraph}>
              Because the database relies entirely on public records, it is a lower bound on
              actual EA-aligned grantmaking. Major funders that do not publicly disclose their
              grants are not captured. The largest gap is Longview Philanthropy, which reports its
              private funds and donor advising (over $50 million in 2025) only to its donors; just its
              small public fund is included. Individual donors who give directly rather than through tracked
              intermediaries are also absent. Even for grantmakers that are tracked, publication
              lag means recent years systematically undercount actual funding, and some grants are
              never publicly disclosed. Amounts are commitments as each grantmaker publishes
              them, not cash paid, and each source dates grants in its own way (see{' '}
              <a href="#dates-and-amounts" style={styles.link}>Dates and amounts</a>), which may
              differ from when funds were disbursed or spent. The FTX Future Fund's roughly $160 million in 2022
              commitments are excluded because disbursements cannot be distinguished from
              clawed-back commitments. These gaps and others are described in detail in
              the Limitations section below.
            </p>
            <p style={styles.paragraph}>
              The database is updated monthly via an automated scraping pipeline. The source
              code and full methodology documentation are available on{' '}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" style={styles.link}>GitHub</a>.
            </p>

            <h2 id="data-sources" style={styles.sectionTitle}>Data sources with individual grants</h2>

            <h3 style={styles.subheading}>Coefficient Giving (formerly Open Philanthropy)</h3>
            <p style={styles.paragraph}>
              Approximately {approx(stats.grantmakers['Coefficient Giving']?.count || 0)} grants ({stats.grantmakers['Coefficient Giving']?.minYear}–{stats.grantmakers['Coefficient Giving']?.maxYear}), sourced from the official{' '}
              <a href="https://coefficientgiving.org/wp-content/uploads/Coefficient-Giving-Grants-Archive.csv" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Coefficient Giving Grants Archive
              </a>{' '}
              and the search index behind its website's grants page, which also has grants too new
              for the archive. Where the two list the same grant with different amounts (because
              Coefficient later revised it), the website's current figure is used.
              Open Philanthropy rebranded to Coefficient Giving in 2025.
            </p>

            <h3 style={styles.subheading}>GiveWell</h3>
            <p style={styles.paragraph}>
              Approximately {approx(stats.grantmakers['GiveWell']?.count || 0)} grants ({stats.grantmakers['GiveWell']?.minYear}–{stats.grantmakers['GiveWell']?.maxYear}), exported from GiveWell's public{' '}
              <a href="https://airtable.com/appaVhon0jdLt1rVs/shrixNMUWCSC5v1lh/tblykYPizxzYj3U1L/viwJ3DyqAUsL654Rm" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Airtable database
              </a>.
              All grants are categorized as Global Health &amp; Development.
            </p>
            <p style={styles.paragraph}>
              Public grant listings can lag behind internal grantmaking and may be incomplete.
              As a result, public totals and counts may differ from grantmaker announcements
              that draw on internal systems or newer approvals.
            </p>

            <h3 style={styles.subheading}>Effective Altruism Funds</h3>
            <p style={styles.paragraph}>
              Approximately {approx(stats.grantmakers['EA Funds']?.count || 0)} grants ({stats.grantmakers['EA Funds']?.minYear}–{stats.grantmakers['EA Funds']?.maxYear}) from the public API at{' '}
              <a href="https://funds.effectivealtruism.org/api/grants" target="_blank" rel="noopener noreferrer" style={styles.link}>
                funds.effectivealtruism.org
              </a>.
              Covers four funds: Long-Term Future Fund, Animal Welfare Fund, Global Health and
              Development Fund, and Infrastructure Fund.
            </p>

            <h3 style={styles.subheading}>Survival and Flourishing Fund</h3>
            <p style={styles.paragraph}>
              Approximately {approx(stats.grantmakers['SFF']?.count || 0)} grants ({stats.grantmakers['SFF']?.minYear}–{stats.grantmakers['SFF']?.maxYear}), parsed from the HTML table on
              the{' '}
              <a href="https://survivalandflourishing.fund/recommendations" target="_blank" rel="noopener noreferrer" style={styles.link}>
                recommendations page
              </a>.
              All grants are categorized as Long-Term &amp; Existential Risk. When several funders
              share a recommendation (for example "$37,000 and $166,000" from Jaan Tallinn and
              Dustin Moskovitz), the amounts are added together; conditional matching pledges
              are not included.
            </p>

            <h3 style={styles.subheading}>Animal Charity Evaluators</h3>
            <p style={styles.paragraph}>
              Approximately {approx(stats.grantmakers['ACE']?.count || 0)} grants ({stats.grantmakers['ACE']?.minYear}–{stats.grantmakers['ACE']?.maxYear}) from{' '}
              <a href="https://animalcharityevaluators.org/" target="_blank" rel="noopener noreferrer" style={styles.link}>ACE</a>'s
              Movement Grants program, scraped from its{' '}
              <a href="https://animalcharityevaluators.org/movement-grants/past-movement-grants-recipients/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                past grant recipients page
              </a>. All grants are categorized as Animal Welfare. Where itemized coverage falls
              short of ACE's published annual giving, a residual entry covers the difference.
            </p>

            <h3 style={styles.subheading}>Future of Life Institute</h3>
            <p style={styles.paragraph}>
              Grants with individually published amounts on FLI's{' '}
              <a href="https://futureoflife.org/grant-program/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                grant program pages
              </a>: its annual grants (2015 onward) and its request-for-proposal programs
              (nuclear war research, global AI institutions, AI and the Sustainable Development
              Goals, AI-driven power concentration, multistakeholder engagement, and religious
              projects). The RFP pages name the program but not each grant&apos;s date, so those grants
              are dated to the middle of the year they were awarded. FLI&apos;s PhD and postdoctoral
              fellowships do not publish per-fellow amounts and are not included, so FLI&apos;s totals
              here understate its grantmaking.
            </p>

            <h3 style={styles.subheading}>Meta Charity Funders</h3>
            <p style={styles.paragraph}>
              All grants from this funding circle's round retrospectives published on the{' '}
              <a href="https://forum.effectivealtruism.org/topics/meta-charity-funders-mcf" target="_blank" rel="noopener noreferrer" style={styles.link}>
                EA Forum
              </a>{' '}
              (approximately ${((stats.grantmakers['Meta Charity Funders']?.amount || 0) / 1e6).toFixed(1)}M across four rounds since 2023), manually curated.
              Some grantees are anonymous in the source and are listed as anonymous here.
              One grant made in pounds is converted at the round's exchange rate.
            </p>

            <h3 style={styles.subheading}>The Navigation Fund</h3>
            <p style={styles.paragraph}>
              Grants in EA-relevant program areas from the Navigation Charitable Fund's
              complete IRS Form 990 Schedule I, manually classified. The fund publishes no grants list
              of its own and its filings carry no award dates beyond the fiscal year-end, so
              dates are approximate and coverage lags by a year.
            </p>

            <h3 style={styles.subheading}>Sentinel Bio</h3>
            <p style={styles.paragraph}>
              Biosecurity grants (2024 onward) from{' '}
              <a href="https://sentinelbio.org" target="_blank" rel="noopener noreferrer" style={styles.link}>Sentinel Bio</a>,
              parsed from its individual grant pages. Each page gives the month, focus area and
              amount; the few grant pages that publish no amount are omitted.
            </p>

            <h3 style={styles.subheading}>CLR Fund</h3>
            <p style={styles.paragraph}>
              Every grant listed on the Center on Long-Term Risk's{' '}
              <a href="https://longtermrisk.org/grantmaking/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                grantmaking page
              </a>{' '}(2018 onward), focused on reducing s-risks. Grants paid in pounds or euros
              use the USD value CLR itself reports.
            </p>

            <h3 style={styles.subheading}>Macroscopic Ventures and the Cooperative AI Foundation</h3>
            <p style={styles.paragraph}>
              <a href="https://macroscopic.org/grants" target="_blank" rel="noopener noreferrer" style={styles.link}>Macroscopic Ventures</a>{' '}
              (formerly the Center for Emerging Risk Research and Polaris Ventures) publishes only a
              selection of its grantees, with amounts for two: its $15M founding commitment to the
              Cooperative AI Foundation (2021) and $3M to Carnegie Mellon for the Foundations of
              Cooperative AI Lab (2022). Only those two are included, so Macroscopic's grantmaking is
              heavily understated. Every grant on the{' '}
              <a href="https://www.cooperativeai.com/post/grant-summaries" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Cooperative AI Foundation's grant page
              </a>{' '}is included, dated to the start of its grant period, with pound and krona
              amounts converted at that year's average rate. Because CAIF is funded by Macroscopic's
              commitment, its grants are treated as regrants (see below) and add to the total only when
              Macroscopic is filtered out.
            </p>

            <h3 style={styles.subheading}>AI Safety Tactical Opportunities Fund (AISTOF)</h3>
            <p style={styles.paragraph}>
              AISTOF publishes no grants list of its own. Its public grants are donations to{' '}
              <a href="https://manifund.org" target="_blank" rel="noopener noreferrer" style={styles.link}>Manifund</a>{' '}
              projects, read from each project page's donor list. Those projects are also Manifund
              entries, so AISTOF's share is moved off the Manifund entry rather than added on top: each
              dollar is counted once. AISTOF reports more than 150 grants in total, so grants made
              outside Manifund are not captured.
            </p>

            <h3 style={styles.subheading}>Sunlight Fund</h3>
            <p style={styles.paragraph}>
              Grants from the{' '}
              <a href="https://manifund.org/funds/sunlight" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Sunlight Fund
              </a>, Austin Chen and Caroline Ellison's fund for fast, early-stage AI safety grants,
              launched in November 2026. Its grants are donations to Manifund projects, so as with
              AISTOF its share is moved off the Manifund entry rather than added on top.
            </p>

            <h3 style={styles.subheading}>Falcon Fund</h3>
            <p style={styles.paragraph}>
              Grants from the{' '}
              <a href="https://manifund.org/funds/falcon" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Falcon Fund
              </a>, Marcus Abramovitch's animal welfare fund. As with AISTOF and the Sunlight Fund, its
              grants are donations to Manifund projects, so its share is moved off the Manifund entry.
              Grants it makes outside Manifund are not captured.
            </p>

            <h3 style={styles.subheading}>Longview Philanthropy</h3>
            <p style={styles.paragraph}>
              Every grant in the public reports of Longview's{' '}
              <a href="https://www.longview.org/emerging-challenges-fund/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Emerging Challenges Fund
              </a>{' '}(formerly the Longtermism Fund, run with Giving What We Can), from December
              2022 through 2025, manually curated. Reports that give only a year are dated mid-year.
              This fund is a small part of Longview's giving: its private Frontier AI, Digital
              Sentience and Nuclear Weapons Policy funds and its donor advising report only to
              donors. From 2025, the named US grants on Longview Philanthropy USA's Form 990 are
              also included, less any already in the Emerging Challenges Fund report; its grants
              abroad are listed only by region and are not included. Coefficient Giving and SFF have given Longview more than
              these grants total, so they are treated as regrants (see below) and add to the total
              only when those funders are filtered out.
            </p>

            <h3 style={styles.subheading}>Lightcone Commons</h3>
            <p style={styles.paragraph}>
              <a href="https://www.lightconecommons.com" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Lightcone Commons
              </a>{' '}pools funders behind evaluators, who each publish a ranked funding order.
              Where several evaluators back the same project they share its cost, so each
              project's grant is the largest amount any public order shows for it, a lower bound.
              The first round (finalized November 2026) granted $45.1 million to 147 organizations;
              10 of its 17 evaluators publish their orders, which itemize 109 grants ($32.6 million).
              The remaining $12.5 million is one unitemized entry. The Long-Term Future Fund is one of
              the round's funders, so its share may later appear again in EA Funds' own grants.
            </p>

            <h3 style={styles.subheading}>Lightcone Foundation</h3>
            <p style={styles.paragraph}>
              Grants in Lightcone Foundation's{' '}
              <a href="https://projects.propublica.org/nonprofits/organizations/920636259" target="_blank" rel="noopener noreferrer" style={styles.link}>
                IRS Form 990 filings
              </a>{' '}(2023–2024) to the Future of Life Institute and the Beneficial AI Foundation,
              made in support of the Future of Life Foundation's mission. Transfers to its
              donor-advised fund, which name no recipients, and grants outside EA cause areas are
              not included. It is unrelated to Lightcone Commons and Lightcone Infrastructure.
            </p>

            <h3 style={styles.subheading}>BlueDot Impact and Manifund (regrants)</h3>
            <p style={styles.paragraph}>
              Rapid grants from{' '}
              <a href="https://bluedot.org/grants/rapid" target="_blank" rel="noopener noreferrer" style={styles.link}>
                BlueDot Impact
              </a>{' '}and project funding from{' '}
              <a href="https://manifund.org" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Manifund
              </a>, both pulled from their own public APIs. BlueDot's{' '}
              <a href="https://bluedot.org/grants/career-transition" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Career Transition Grants
              </a>{' '}are published only as a running total, so they appear as unitemized
              entries rather than individual grants. These are regrantors whose money comes
              largely from grantmakers already tracked here (BlueDot primarily from Coefficient
              Giving; Manifund from a mix of donors). To avoid double-counting the
              funder&nbsp;&rarr;&nbsp;regrantor&nbsp;&rarr;&nbsp;recipient chain, each regrantor's
              grants are counted <strong>net of the tracked grants that funded it</strong> — so
              they add little or nothing to the headline total, and count in full only when their
              upstream funder is removed from the current view. The Cooperative AI Foundation
              (funded by Macroscopic), AISTOF and Longview's Emerging Challenges Fund are treated
              the same way.
            </p>

            <h3 style={styles.subheading}>ACX Grants</h3>
            <p style={styles.paragraph}>
              Scott Alexander's{' '}
              <a href="https://www.astralcodexten.com/p/apply-for-an-acx-grant-2025" target="_blank" rel="noopener noreferrer" style={styles.link}>
                ACX Grants
              </a>{' '}
              program, funded largely by his readers and outside donors. Later rounds
              (2024–2025) are administered through Manifund; earlier rounds (2021–2022) were
              run directly. All are consolidated here under ACX Grants. New rounds are checked against
              Manifund and added by hand, since ACX's share of each project's funding must be
              confirmed separately.
            </p>

            <h3 style={styles.subheading}>The Audacious Project and OpenAI Foundation</h3>
            <p style={styles.paragraph}>
              Individual EA-relevant grants announced by their recipients: The Audacious
              Project's support for{' '}
              <a href="https://metr.org/blog/2024-10-09-new-support-through-the-audacious-project/" target="_blank" rel="noopener noreferrer" style={styles.link}>METR</a>{' '}
              (about $17 million of a commitment shared with RAND), and the OpenAI Foundation's
              biosecurity grant to{' '}
              <a href="https://securebio.org/blog/three-day-early-warning-system/" target="_blank" rel="noopener noreferrer" style={styles.link}>SecureBio</a>.
              The OpenAI Foundation's People-First AI Fund (community nonprofits) is out of scope
              and not included.
            </p>

            <h3 style={styles.subheading}>Founders Pledge</h3>
            <p style={styles.paragraph}>
              Individual grants (2020 onward) from the grant tables on Founders Pledge's five{' '}
              <a href="https://www.founderspledge.com/funds" target="_blank" rel="noopener noreferrer" style={styles.link}>
                fund pages
              </a>{' '}(Climate, Global Catastrophic Risks, Catalytic Impact, Animal Welfare and
              Patient Philanthropy), each categorized by its fund. Grants listed as{' '}
              <em>advised</em>, which the fund's managers recommended but outside philanthropists
              paid for, are included under a separate "(Advised)" fund value so they can be
              filtered out.
            </p>
            <p style={styles.paragraph}>
              Founders Pledge also makes grants beyond its funds. For 2016–2024, the gap between
              the fund grants and the annual grants-paid totals in its IRS 990 filings (via{' '}
              <a href="https://projects.propublica.org/nonprofits/organizations/371795297" target="_blank" rel="noopener noreferrer" style={styles.link}>
                ProPublica Nonprofit Explorer
              </a>) appears as an unitemized entry for each year.
            </p>

            <h2 id="processing" style={styles.sectionTitle}>Processing</h2>

            <h3 style={styles.subheading}>Categories</h3>
            <p style={styles.paragraph}>
              Grants are classified into six categories based on the source organization's own
              labeling: Long-Term &amp; Existential Risk, Global Health &amp; Development,
              Animal Welfare, EA Community &amp; Infrastructure, Scientific Research, and Other.
              Mapping tables translate each source's terminology to this taxonomy.
            </p>

            <h3 style={styles.subheading}>Deduplication</h3>
            <p style={styles.paragraph}>
              The same grant can appear more than once, within a source or across sources:
            </p>
            <ul style={styles.list}>
              <li style={styles.listItem}>
                <strong>Grants made through GiveWell.</strong> Coefficient Giving's grants to
                GiveWell's recommended charities (Against Malaria Foundation, Malaria Consortium,
                New Incentives, and others) are excluded because GiveWell's own records include
                them. They are matched by recipient and program, since Coefficient files some of
                them under other fund labels. Likewise, when GiveWell lists another tracked funder
                among a grant's funders (the EA Funds Global Health and Development Fund, or
                Coefficient Giving), that funder's own record of its share is counted only under
                GiveWell.
              </li>
              <li style={styles.listItem}>
                <strong>Within a source.</strong> Coefficient's archive and its website list the
                same grant with different titles, revised amounts, or a renamed grantee (a
                researcher instead of their university, or a fiscal sponsor); these are paired
                one-to-one. EA Funds' payout reports repeat grants its database already has.
              </li>
              <li style={styles.listItem}>
                <strong>Across sources.</strong> Fuzzy matching merges grants to the same
                recipient in the same year with amounts within 10%.
              </li>
            </ul>
            <p style={styles.paragraph}>
              These safeguards prioritize consistent totals over perfect attribution when the
              same grant appears in multiple sources. Some grants may therefore appear under a
              different grantmaker than the original announcement.
            </p>
            <p style={styles.paragraph}>
              This means <strong>Coefficient Giving's total here is lower than its actual
              grantmaking</strong>. About $1.2 billion that it granted to GiveWell-recommended
              charities is attributed to GiveWell, since GiveWell is the one that made those grants
              to the charities. Coefficient's own published figures count that money, but in the
              database it appears only under GiveWell to avoid counting it twice. The exception is
              selecting Coefficient Giving without GiveWell in the Grantmaker filter: those grants
              are then added to Coefficient's, marked &ldquo;via GiveWell.&rdquo; Because Coefficient
              publishes them late, for 2025 onward this also uses GiveWell's records of grants that
              Coefficient funded alone.
            </p>

            <h3 style={styles.subheading}>Residual grants</h3>
            <p style={styles.paragraph}>
              For grantmakers with published annual totals, a residual grant is generated when
              the gap between the published total and the sum of scraped individual grants
              exceeds both $100,000 and 5% of the published total. This provides approximate
              dollar coverage without itemization. Grants a funder made through GiveWell count
              toward that funder's published total, so they don't also produce a residual. When
              a year's itemized grants exceed the published total, the itemized total is used
              instead; the published totals themselves are never raised to match.
            </p>

            <h3 id="dates-and-amounts" style={styles.subheading}>Dates and amounts</h3>
            <p style={styles.paragraph}>
              Amounts are the commitments each grantmaker publishes, not cash paid: a multi-year
              grant appears once, at its full amount. Dates follow each source:
            </p>
            <ul style={styles.list}>
              <li style={styles.listItem}><strong>Coefficient Giving:</strong> the month of the award.</li>
              <li style={styles.listItem}>
                <strong>GiveWell:</strong> the date GiveWell recorded the grant, which for a
                multi-year commitment is its approval date (for example, nets for 2027–29
                campaigns approved in May 2026 are dated May 2026).
              </li>
              <li style={styles.listItem}>
                <strong>EA Funds:</strong> the first day of the quarter of the grant round, or the
                month of the payout report for grants only listed there. A few grants carry
                their exact payment date.
              </li>
              <li style={styles.listItem}>
                <strong>Survival and Flourishing Fund:</strong> 1 July for annual rounds; 1 March
                and 1 September for half-year rounds.
              </li>
              <li style={styles.listItem}>
                <strong>Future of Life Institute, Cooperative AI Foundation:</strong> 1 July of
                the grant year (only the year is published).
              </li>
              <li style={styles.listItem}>
                <strong>Animal Charity Evaluators, Sentinel Bio, BlueDot Impact, Longview:</strong>{' '}
                the first of the published month (1 July when only a year is given).
              </li>
              <li style={styles.listItem}>
                <strong>Founders Pledge, CLR Fund, Manifund, ACX Grants:</strong> the date each
                source gives for the grant or project.
              </li>
              <li style={styles.listItem}>
                <strong>Meta Charity Funders, Lightcone Commons:</strong> the date of the round.
              </li>
              <li style={styles.listItem}>
                <strong>Navigation Fund, Lightcone Foundation:</strong> the last day of the tax
                year of the IRS Form 990 that reports the grant.
              </li>
            </ul>

            <h3 style={styles.subheading}>Inflation adjustment</h3>
            <p style={styles.paragraph}>
              An optional toggle on the chart converts historical amounts to constant 2025
              US dollars using{' '}
              <a href="https://www.bls.gov/cpi/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Bureau of Labor Statistics
              </a>{' '}
              CPI-U annual averages.
            </p>

            <h2 id="limitations" style={styles.sectionTitle}>Limitations</h2>

            <h3 style={styles.subheading}>Publication timing</h3>
            <p style={styles.paragraph}>
              Grants appear in public databases when they are published, not when they are
              committed or disbursed. This creates significant lag: Coefficient Giving may
              publish grants months after they are made, and some grants may never be
              published. As a result, recent years will systematically undercount actual
              grantmaking until databases catch up.
            </p>
            <p style={styles.paragraph}>
              Publication timing issues also affect completeness within a year. A grantmaker may
              publish a subset of approvals, revise entries later, or maintain internal records
              that are more comprehensive than public listings.
            </p>
            <p style={styles.paragraph}>
              This timing issue affects year-over-year trend analysis. A decline in grants
              for the current or prior year may reflect publication lag rather than actual
              funding changes. For reliable trend analysis, use data from years where
              publication is substantially complete (typically 2+ years prior).
            </p>
            <p style={styles.paragraph}>
              For more on this issue, see the{' '}
              <a href="https://forum.effectivealtruism.org/posts/NWHb4nsnXRxDDFGLy/historical-ea-funding-data-2025-update" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Historical EA Funding Data (2025 Update)
              </a>{' '}
              analysis on the EA Forum.
            </p>

            <h3 style={styles.subheading}>Other limitations</h3>
            <ul style={styles.list}>
              <li style={styles.listItem}>
                Coefficient Giving data comes from its official archive CSV, which is
                updated periodically as grants are published.
              </li>
              <li style={styles.listItem}>
                Founders Pledge's grants outside its five funds (most of its 990 totals before
                2025) are shown only as annual unitemized entries, not individual grants.
              </li>
              <li style={styles.listItem}>
                Metadata fields such as country, topics, and description are sparse for many
                sources because the upstream data does not include them.
              </li>
              <li style={styles.listItem}>
                2025 and 2026 data is partial and reflects only grants published to date.
              </li>
              <li style={styles.listItem}>
                Donation platforms (e.g.,{' '}
                <a href="https://www.givingwhatwecan.org/" target="_blank" rel="noopener noreferrer" style={styles.link}>Giving What We Can</a>,{' '}
                <a href="https://www.thelifeyoucansave.org/" target="_blank" rel="noopener noreferrer" style={styles.link}>The Life You Can Save</a>)
                are not included because their totals largely overlap with the grantmakers
                already tracked.
              </li>
            </ul>

            <h2 id="org-financials" style={styles.sectionTitle}>The org financials database</h2>
            <p style={styles.paragraph}>
              A companion org financials database shows the annual finances — income, expenses,
              assets, and liabilities — of
              about {stats.orgTotal} EA-adjacent organizations that appear as grant recipients, drawn from their
              public regulatory filings. It is meant to show how much money these organizations
              actually take in and spend, and what share of their income comes from tracked EA
              grants. Each organization has its own page with its filings year by year, which links to its grants in the grants
              database, and each grant links back to the recipient's financials.
            </p>

            <h3 style={styles.subheading}>US organizations (IRS Form 990)</h3>
            <p style={styles.paragraph}>
              Annual contributions, total revenue, expenses, and end-of-year assets, liabilities,
              and net assets for {stats.orgUS} US 501(c)(3) organizations, sourced from the{' '}
              <a href="https://projects.propublica.org/nonprofits/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                ProPublica Nonprofit Explorer
              </a>{' '}
              API, which republishes the IRS's structured extract of Form 990 filings. Income is
              shown as contributions and grants received rather than total revenue, which also
              includes investment gains and losses and can swing sharply in years when an
              organization holds large donated assets. Total revenue is in the CSV export.
            </p>

            <h3 style={styles.subheading}>UK organizations (Charity Commission)</h3>
            <p style={styles.paragraph}>
              Gross income and total expenditure for {stats.orgUK} England-and-Wales registered
              charities, taken from the{' '}
              <a href="https://register-of-charities.charitycommission.gov.uk/" target="_blank" rel="noopener noreferrer" style={styles.link}>
                Charity Commission
              </a>{' '}
              public bulk data extract (the master register and annual-return history). These
              figures are reported in pounds.
            </p>

            <h3 style={styles.subheading}>Which organizations are included</h3>
            <p style={styles.paragraph}>
              Organizations are included when they appear as recipients in the grants database and
              publish their own financials. Pure grantmakers and regranters (Open
              Philanthropy, GiveWell, Founders Pledge, Animal Charity Evaluators, ClimateWorks,
              and others) are excluded because their reported revenue reflects pass-through
              donations rather than programmatic income and would be misleading. Organizations whose tracked EA
              grants were both under 1% of total revenue and under $1M overall are also omitted, to
              keep the focus on organizations for which EA funding is material.
            </p>
            <p style={styles.paragraph}>
              Some clearly EA-funded organizations cannot be included: those that are fiscally
              sponsored by another entity and therefore have no separate filing (their finances are
              folded into the host's return), and organizations based outside the US and UK, for
              which no comparable open financial register is available.
            </p>

            <h3 style={styles.subheading}>Tracked EA grants and inferred years</h3>
            <p style={styles.paragraph}>
              Within each income bar, a darker segment marks the portion attributable to grants
              recorded in the grants database for that organization and year. For years in which an
              organization received tracked EA grants but has no filing on record (for instance
              before its first Form 990 or after its most recent one), an inferred bar is shown
              using the known grant total as a lower bound on income. These are drawn with a dashed
              outline and a faded extension to signal that actual income was likely higher.
            </p>

            <h3 style={styles.subheading}>Grant timing and carry-forward</h3>
            <p style={styles.paragraph}>
              Each grant is placed in the filing period that contains its date, using each
              filing's own period, so an organization that changes its year-end is followed.
              Grantmakers date grants when they are awarded, and often record a multi-year grant as
              a single dated entry, so the grants logged for a given period can exceed an
              organization's filed income for that period. Because organizations generally recognize
              that money as income over the following year or two, the excess is carried forward
              to the next one or two periods (up to each period's income) rather than shown above
              income or discarded. Affected figures are labeled in the chart tooltips. No grant
              money is dropped; the only amounts left above income are those landing in an
              organization's most recent filing year, where there is not yet a later filing to
              absorb them.
            </p>
            <p style={styles.paragraph}>
              A short filing period, such as an organization's first return covering a few months
              or the stub period when it changes its year-end, shows its figures but no grant share:
              a year of grants against a few months of income would be misleading. Its grants carry
              forward to the next period.
            </p>

            <h3 style={styles.subheading}>Currency and inflation</h3>
            <p style={styles.paragraph}>
              Per-organization charts are shown in each organization's reporting currency. The
              aggregate chart converts everything to US dollars using annual average GBP/USD
              exchange rates. An inflation toggle expresses amounts in constant 2025 prices, using
              Bureau of Labor Statistics CPI-U for dollar figures and{' '}
              <a href="https://www.ons.gov.uk/economy/inflationandpriceindices" target="_blank" rel="noopener noreferrer" style={styles.link}>
                ONS
              </a>{' '}
              CPI for pound figures, so each currency is deflated by the appropriate index.
            </p>

            <h3 style={styles.subheading}>Limitations</h3>
            <ul style={styles.list}>
              <li style={styles.listItem}>
                Regulatory filings lag much like grant publication: the most recent one to two years
                are frequently missing or incomplete, so recent income is undercounted.
              </li>
              <li style={styles.listItem}>
                Filings are labeled by the calendar year their period ends in, so a fiscal year
                ending in June 2024 appears as 2024.
              </li>
              <li style={styles.listItem}>
                The IRS structured extract occasionally omits a filing year, or an organization
                entirely, even when a return was filed; affected years simply do not appear.
              </li>
              <li style={styles.listItem}>
                Assets and liabilities are point-in-time, end-of-year values, whereas income and
                expenses are annual flows; all are shown together but should be read accordingly.
              </li>
              <li style={styles.listItem}>
                The org financials CSV export reflects the raw filed figures and is not
                inflation-adjusted.
              </li>
            </ul>

            <h2 id="source-code" style={styles.sectionTitle}>Source code</h2>
            <p style={styles.paragraph}>
              The full source code, scraping pipeline, and detailed methodology documentation
              are available at{' '}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" style={styles.link}>
                github.com/Brian-Foerster/EAGrantsDatabase
              </a>.
              See{' '}
              <a href={`${REPO_URL}/blob/main/DATA_SOURCES.md`} target="_blank" rel="noopener noreferrer" style={styles.link}>
                DATA_SOURCES.md
              </a>{' '}
              for the complete data sourcing notes. Contributions via pull request are welcome.
            </p>

            <h2 id="feedback" style={styles.sectionTitle}>Feedback</h2>
            <p style={styles.paragraph}>
              To report errors, suggest additional data sources, or provide other feedback,
              use the{' '}
              <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" style={styles.link}>
                feedback form
              </a>{' '}
              or{' '}
              <a href={`${REPO_URL}/issues`} target="_blank" rel="noopener noreferrer" style={styles.link}>
                open an issue on GitHub
              </a>.
            </p>
            <p style={styles.paragraph}>
              Visits are counted with GoatCounter, which uses no cookies and does not identify
              visitors. Returning visitors may see a one-question poll; to decide when to show
              it, the site stores the dates of your visits and whether you have answered in your
              browser's local storage, which never leaves your device. Poll answers are counted
              anonymously.
            </p>
          </AboutBody>
        </section>

        <footer style={styles.footer}>
          <p style={styles.footerText}>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" style={styles.footerLink}>GitHub</a>
            {' · '}
            <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" style={styles.footerLink}>Feedback</a>
            {' · '}
            <a href="https://brianfoerster.com" target="_blank" rel="noopener noreferrer" style={styles.footerLink}>brianfoerster.com</a>
          </p>
        </footer>
      </main>
    </>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  main: {
    maxWidth: '1400px',
    margin: '0 auto',
    padding: '20px 80px',
    position: 'relative', // above the HeroWash layer
    zIndex: 1,
  },
  header: plainHeader,
  nav: {
    display: 'flex',
    justifyContent: 'flex-start',
    gap: '8px',
    marginBottom: '18px',
    flexWrap: 'wrap',
  },
  navLink: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#64748b',
    textDecoration: 'none',
    padding: '5px 10px',
    borderRadius: '6px',
  },
  navLinkActive: {
    color: '#0f172a',
    backgroundColor: 'rgba(15,23,42,0.08)',
    boxShadow: 'inset 0 0 0 1px #94a3b8',
  },
  title: {
    fontSize: '48px',
    fontWeight: 'bold',
    marginBottom: '12px',
    color: '#0f172a',
    letterSpacing: '-0.02em',
  },
  subtitle: {
    fontSize: '18px',
    color: '#475569',
    lineHeight: '1.5',
    maxWidth: '720px',
  },
  section: {
    marginBottom: '40px',
  },
  content: {
    backgroundColor: 'white',
    padding: '40px',
    borderRadius: '4px',
    border: '1px solid #e5e7eb',
  },
  tocTitle: {
    fontSize: '13px',
    fontWeight: 600,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#64748b',
    marginBottom: '10px',
  },
  sectionTitle: {
    scrollMarginTop: '16px',
    fontWeight: 700,
    marginTop: 0,
    marginBottom: '16px',
    color: '#1a202c',
  },
  subheading: {
    fontSize: '18px',
    fontWeight: '600',
    marginTop: '20px',
    marginBottom: '8px',
    color: '#374151',
  },
  paragraph: {
    fontSize: '16px',
    lineHeight: '1.7',
    color: '#4b5563',
    marginBottom: '16px',
  },
  link: {
    color: '#3a6ea5',
    textDecoration: 'none',
  },
  list: {
    marginLeft: '20px',
    marginBottom: '20px',
  },
  listItem: {
    fontSize: '16px',
    lineHeight: '1.7',
    color: '#4b5563',
    marginBottom: '10px',
  },
  footer: {
    marginTop: '60px',
    paddingTop: '40px',
    borderTop: '1px solid #e5e7eb',
    textAlign: 'center',
  },
  footerText: {
    fontSize: '14px',
    color: '#666',
  },
  footerLink: {
    color: '#3a6ea5',
    textDecoration: 'none',
  },
};
