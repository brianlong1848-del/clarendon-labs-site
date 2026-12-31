import type { Metadata, Viewport } from 'next'
import BoreaSite from '../site'
import JsonLd from '../jsonld'
import '../site.css'
import { fr, EN_URL, FR_URL, BOREA_ICONS } from '../copy'

// The French page. Served at boreaapp.com/fr through a rewrite in
// next.config.mjs, and directly at clarendon.dev/borea/fr.

export const viewport: Viewport = { themeColor: '#F6F9FC' }

export const metadata: Metadata = {
  title: fr.meta.title,
  description: fr.meta.description,
  metadataBase: new URL('https://boreaapp.com'),
  icons: BOREA_ICONS,
  alternates: {
    canonical: FR_URL,
    languages: { en: EN_URL, 'fr-CA': FR_URL, 'x-default': EN_URL },
  },
  openGraph: {
    title: fr.meta.title,
    description: fr.meta.og,
    url: FR_URL,
    siteName: 'Borea',
    locale: 'fr_CA',
    alternateLocale: ['en_US'],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: fr.meta.title,
    description: fr.meta.og,
  },
}

export default function BoreaPageFr() {
  return <><JsonLd c={fr} /><BoreaSite c={fr} /></>
}
