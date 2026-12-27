import { html } from 'hono/html'
import type { Account } from '../../domain/projection.ts'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')

/** No lugar do logo que não existe ou ainda não foi baixado. Também é servido como arquivo, então leva as cores junto. */
export const initialsLogo = (name: string) =>
  html`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect width="40" height="40" fill="#566088"/><text x="20" y="21" fill="#ffffff" font-family="sans-serif" font-size="15" font-weight="600" text-anchor="middle" dominant-baseline="middle">${initials(name)}</text></svg>`

/** O nome do banco sempre aparece ao lado, então o logo não é lido em voz alta. */
export function bankLogo({ institution, detail }: Account, size: 'size-10' | 'size-5' = 'size-10') {
  const logo = detail?.connector
    ? html`<img src="/bank-logos/${detail.connector}?${new URLSearchParams({ name: institution })}" alt="" width="40" height="40" class="size-full object-contain">`
    : initialsLogo(institution)
  return html`<span class="bank-logo grid ${size} shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-white [&>svg]:size-full">${logo}</span>`
}
