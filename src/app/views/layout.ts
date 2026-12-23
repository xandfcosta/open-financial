import { html } from 'hono/html'
import type { Fragment } from '../stream.ts'
import { SYNC_EVERY_MS } from '../sync.ts'

export type Section = 'overview' | 'transactions' | 'settings'
const LINKS: { section: Section; href: string; label: string; icon: string }[] = [
  { section: 'overview', href: '/', label: 'Resumo', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
  {
    section: 'transactions',
    href: '/transactions',
    label: 'Transações',
    icon: 'M4 7h13m0 0-3-3m3 3-3 3M20 17H7m0 0 3-3m-3 3 3 3',
  },
  { section: 'settings', href: '/settings', label: 'Ajustes', icon: 'M4 8h9m4 0h3M4 16h3m4 0h9M15 6v4M9 14v4' },
]

function navLink({ section, href, label, icon }: (typeof LINKS)[number], current: Section) {
  const state = section === current ? 'text-accent' : 'text-muted hover:text-ink'
  return html`<a href="${href}" ${section === current ? html`aria-current="page"` : ''} class="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-3 md:text-base ${state}">
<svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>${label}</a>`
}

export const layout = ({
  title,
  section,
  nonce,
  badge,
  content,
}: {
  title: string
  section: Section
  nonce: string
  badge: Fragment
  content: Fragment
}) => html`<!doctype html>
<html lang="pt-BR" data-nonce="${nonce}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="sync-every-ms" content="${SYNC_EVERY_MS}">
<title>${title} · Open Financial</title>
<link rel="stylesheet" href="/assets/styles.css"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg">
<script type="module" src="/datastar.js" nonce="${nonce}"></script>
<script type="module" src="/assets/client.js" nonce="${nonce}"></script>
</head>
<body class="bg-surface text-ink antialiased md:flex">
<nav aria-label="Principal" class="fixed inset-x-0 bottom-0 z-10 flex flex-wrap border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:flex-col md:flex-nowrap md:gap-1 md:border-r md:border-t-0 md:p-6">
<p class="mb-6 hidden font-semibold md:block">Open Financial</p>
${LINKS.map((link) => navLink(link, section))}
${badge}
</nav>
${content}
</body></html>`

export const mainClass = 'mx-auto w-full max-w-3xl px-4 pb-28 pt-6 md:px-8 md:py-10'
