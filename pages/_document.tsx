import { Html, Head, Main, NextScript } from 'next/document'

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="icon" href={`${BASE_PATH}/favicon.ico`} sizes="48x48" />
        <link rel="icon" href={`${BASE_PATH}/favicon.svg`} type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href={`${BASE_PATH}/apple-touch-icon.png`} />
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
