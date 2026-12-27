import { html } from 'hono/html'
import type { Account } from '../../domain/projection.ts'
import { bankLogo } from './bank-logo.ts'
import { smallCard } from './card-face.ts'

/** De onde veio a transação: o logo do banco ou o cartão, e o nome. Cabe no meio de uma frase. */
export function accountOrigin(account: Account | undefined) {
  if (!account) return 'Conta'
  const mark = account.kind === 'credit' ? smallCard(account) : bankLogo(account, 'size-5')
  return html`<span class="-my-1 mr-1.5 inline-block align-middle">${mark}</span>${account.name}`
}
