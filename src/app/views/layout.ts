import { html } from 'hono/html'
import type { Look } from '../../domain/ports.ts'
import type { Fragment } from '../stream.ts'
import { SYNC_EVERY_MS } from '../sync.ts'
import { toastPlace } from './feedback.ts'
import { renewalPlace } from './hidden-renewal.ts'
import { lineIcon } from './icons.ts'
import { sheetPlace } from './sheet.ts'

export type Section =
  'overview' | 'transactions' | 'budget' | 'accounts' | 'bills' | 'investments' | 'tags' | 'settings'
const LINKS: { section: Section; href: string; label: string; icon: string }[] = [
  { section: 'overview', href: '/', label: 'Início', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
  {
    section: 'transactions',
    href: '/transactions',
    label: 'Transações',
    icon: 'M4 7h16M4 12h16M4 17h10',
  },
  { section: 'budget', href: '/budget', label: 'Orçamento', icon: 'M5 20V10h3v10zM10.5 20V4h3v16zM16 20v-7h3v7z' },
  {
    section: 'accounts',
    href: '/accounts',
    label: 'Contas',
    icon: 'M4 10l8-5 8 5zM6.5 10v7M12 10v7M17.5 10v7M4 19.5h16',
  },
  { section: 'bills', href: '/bills', label: 'Faturas', icon: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5' },
  {
    section: 'investments',
    href: '/investments',
    label: 'Investimentos',
    icon: 'M4 17l5.5-5.5 4 3.5L20 8M15 8h5v5',
  },
  { section: 'tags', href: '/tags', label: 'Tags', icon: 'M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01' },
  {
    section: 'settings',
    href: '/settings',
    label: 'Ajustes',
    icon: 'M4 8h9m4 0h3M4 16h3m4 0h9M15 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4M9 14a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  },
]

// No celular só cabem cinco itens. Estes ficam atrás de "Mais".
const MORE: Section[] = ['bills', 'investments', 'tags', 'settings']

const BAR_ITEM =
  'min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-[0.8125rem] md:min-h-11 md:flex-none md:flex-row md:justify-start md:gap-3 md:px-3 md:text-base'

function moreMenu(current: Section) {
  const link = ({ section, href, label, icon }: (typeof LINKS)[number]) =>
    html`<a href="${href}" ${section === current ? html`aria-current="page"` : ''} class="flex min-h-12 items-center gap-3 rounded-lg px-3 hover:bg-surface ${section === current ? 'font-semibold' : ''}">${lineIcon(icon)}${label}</a>`
  return html`<button type="button" id="more" popovertarget="more-menu" class="flex cursor-pointer md:hidden ${BAR_ITEM} ${MORE.includes(current) ? 'font-semibold text-ink' : 'font-medium text-muted'}">${lineIcon('M5 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M17 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0')}Mais</button>
<div id="more-menu" popover class="fixed inset-auto right-2 bottom-[calc(4rem+env(safe-area-inset-bottom))] w-48 rounded-xl border border-line bg-panel p-1 text-ink shadow-lg md:hidden">${LINKS.filter(({ section }) => MORE.includes(section)).map(link)}</div>`
}

function navLink({ section, href, label, icon }: (typeof LINKS)[number], current: Section) {
  const state = section === current ? 'font-semibold text-ink md:bg-surface' : 'font-medium text-muted hover:text-ink'
  return html`<a href="${href}" ${section === current ? html`aria-current="page"` : ''} class="${MORE.includes(section) ? 'hidden md:flex' : 'flex'} ${BAR_ITEM} ${state}">
${lineIcon(icon)}${label}</a>`
}

const LIGHT_BAR = '#edf0f7'
const DARK_BAR = '#11162f'
/** A cor da barra do navegador, que não enxerga os estilos do app. */
export const themeColors = (look: Look) =>
  html`<meta id="theme-light" name="theme-color" content="${look === 'dark' ? DARK_BAR : LIGHT_BAR}" media="(prefers-color-scheme: light)"><meta id="theme-dark" name="theme-color" content="${look === 'light' ? LIGHT_BAR : DARK_BAR}" media="(prefers-color-scheme: dark)">`

export const layout = ({
  title,
  section,
  nonce,
  look,
  badge,
  content,
}: {
  title: string
  section: Section
  nonce: string
  look: Look
  badge: Fragment
  content: Fragment
}) => html`<!doctype html>
<html lang="pt-BR" data-nonce="${nonce}" data-look="${look}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="sync-every-ms" content="${SYNC_EVERY_MS}">
<title>${title} · Open Financial</title>
${themeColors(look)}
<link rel="preload" href="/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="stylesheet" href="/assets/styles.css"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg">
<script type="module" src="/datastar-rocket.js" nonce="${nonce}"></script>
<script type="module" src="/assets/client.js" nonce="${nonce}"></script>
</head>
<body class="bg-surface text-ink antialiased md:flex">
<header class="sticky top-0 z-5 border-b border-line bg-panel pt-[env(safe-area-inset-top)] md:hidden"><p class="flex h-14 items-center px-4 font-semibold [font-stretch:120%]">Open Financial</p></header>
<nav aria-label="Principal" class="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:sticky md:top-0 md:h-dvh md:w-56 md:shrink-0 md:flex-col md:gap-1 md:border-r md:border-t-0 md:px-3 md:py-6">
<p class="mb-5 hidden px-3 text-lg font-semibold [font-stretch:120%] md:block">Open Financial</p>
${LINKS.map((link) => navLink(link, section))}
${moreMenu(section)}
${badge}
</nav>
${content}
${sheetPlace}
${toastPlace}
${renewalPlace}
</body></html>`

export const mainClass = 'mx-auto w-full max-w-5xl px-4 pb-28 pt-5 md:px-8 md:py-8'
