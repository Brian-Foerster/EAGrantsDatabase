import { Html, Head, Main, NextScript } from 'next/document'

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';
const SITE_URL = `https://www.eagrantsdatabase.org${BASE_PATH}`;

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href={`${BASE_PATH}/favicon.ico`} sizes="48x48" />
        <link rel="icon" href={`${BASE_PATH}/favicon.svg`} type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href={`${BASE_PATH}/apple-touch-icon.png`} />
        {/* Link previews (Slack, X, LinkedIn, iMessage); the image URL must be absolute. */}
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="EA Grants Database" />
        <meta property="og:title" content="EA Grants Database" />
        <meta property="og:description" content="Aggregated database of Effective Altruism grants" />
        <meta property="og:image" content={`${SITE_URL}/og-image.png`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="EA Grants Database" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content={`${SITE_URL}/og-image.png`} />
        <style dangerouslySetInnerHTML={{ __html: `
          * { cursor: default; }
          a[href], button, select, label,
          input[type="checkbox"], input[type="radio"],
          [role="button"] { cursor: pointer; }
          input[type="text"], input[type="search"],
          input[type="number"], textarea { cursor: text; }
        `}} />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  )
}
