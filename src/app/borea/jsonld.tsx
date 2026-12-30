import { APP_STORE_URL, type Copy } from './copy'

export default function JsonLd({ c }: { c: Copy }) {
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication', name: 'Borea', applicationCategory: 'HealthApplication', operatingSystem: 'iOS',
        inLanguage: c.htmlLang, description: c.meta.description, url: 'https://boreaapp.com', downloadUrl: APP_STORE_URL,
        publisher: { '@type': 'Organization', name: 'Clarendon Labs LLC', url: 'https://clarendon.dev' },
        offers: [
          { '@type': 'Offer', price: '7.99', priceCurrency: 'USD', name: 'Borea Pro monthly' },
          { '@type': 'Offer', price: '59.99', priceCurrency: 'USD', name: 'Borea Pro yearly' },
        ],
      },
      {
        '@type': 'FAQPage', inLanguage: c.htmlLang,
        mainEntity: c.faq.items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
    ],
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
}
