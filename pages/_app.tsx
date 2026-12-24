import '@/styles/globals.css'
import type { AppProps } from 'next/app'
import { FONT_FAMILY } from '@/lib/fonts'
import VisitorPoll from '@/lib/visitor-poll'

// Pages that load GoatCounter, which records the poll's answers.
const POLL_PAGES = new Set(['/', '/recipients', '/orgs/[slug]']);

export default function App({ Component, pageProps, router }: AppProps) {
  return (
    <>
      {/* Set on html/body so everything, including portals, picks up the site font. */}
      <style jsx global>{`
        html, body { font-family: ${FONT_FAMILY}; }
      `}</style>
      <Component {...pageProps} />
      {POLL_PAGES.has(router.pathname) && <VisitorPoll />}
    </>
  )
}
