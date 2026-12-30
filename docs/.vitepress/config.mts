import { defineConfig } from 'vitepress';

// The app is served at the site root; the docs live below it at /docs/.
const origin = 'https://studio.e-editiones.org';

export default defineConfig({
  title: 'OPM Studio',
  description: 'The browser-based editor for the Open Processing Model: transform TEI, DocBook and JATS into web pages, PDF, EPUB or Word, entirely in your browser',
  base: '/docs/',
  // The sitemap is written to /docs/sitemap.xml. The trailing slash matters:
  // the sitemap library resolves the page paths against the hostname, and
  // without it they would point to the site root instead of /docs/.
  sitemap: { hostname: `${origin}/docs/` },
  head: [
    ['link', { rel: 'icon', href: '/docs/icon.svg', type: 'image/svg+xml' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&display=swap' }],
  ],
  cleanUrls: true,
  lastUpdated: true,
  // Markdown images below the fold should not delay the first render
  markdown: { image: { lazyLoading: true } },
  // Canonical URL and Open Graph tags for every page, so that shared links
  // show a title, a description and the social card
  transformHead: ({ page, siteData, title, description }) => {
    if (page === '404.md') return [];
    // index.md maps to the folder URL, every other page to its clean URL
    const path = page.replace(/\.md$/, '').replace(/(^|\/)index$/, '$1');
    const url = origin + siteData.base + path;
    return [
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'OPM Studio' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:image', content: `${origin}/social-card.jpg` }],
      ['meta', { property: 'og:image:width', content: '1200' }],
      ['meta', { property: 'og:image:height', content: '630' }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ];
  },
  themeConfig: {
    logo: '/icon.svg',
    nav: [
      { text: 'Tutorial', link: '/tutorials/first-project' },
      { text: 'Documentation', link: '/documentation' },
      { text: 'Open the app', link: 'https://studio.e-editiones.org/', target: '_self' },
    ],
    sidebar: [
      {
        text: 'Tutorials',
        items: [
          { text: 'Your first project', link: '/tutorials/first-project' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Documentation', link: '/documentation' },
        ],
      },
    ],
    socialLinks: [{ icon: 'github', link: 'https://github.com/eeditiones/opm-studio' }],
    search: { provider: 'local' },
    footer: {
      message: 'Released under the AGPL-3.0-or-later license.',
      copyright: 'OPM Studio is the browser-based editor for the <a href="https://opm.e-editiones.org/" target="_blank" rel="noopener">Open Processing Model</a>.',
    },
  },
});
