import { markClosingMonths } from './card-bills.ts'
import { markIgnoredNames } from './ignored-names.ts'
import { markTwins } from './manual.ts'
import { markOwnMovements } from './own-movements.ts'
import type { Account, StoredTransaction, Transaction } from './projection.ts'

/**
 * O que as telas e as somas leem: as guardadas, sem as removidas, com tudo o que o app calcula delas e nunca grava. A
 * ordem da lista não muda. Precisa de todas as transações: com só um mês, a outra ponta de uma transferência poderia faltar.
 */
export function markTransactions(stored: StoredTransaction[], accounts: Account[]): Transaction[] {
  const present = stored.filter(({ removed }) => !removed)
  const withMonths = markClosingMonths(present, accounts)
  // Antes dos nomes: a que o nome manda só esconder não forma par, e a outra ponta da transferência voltaria a contar.
  const withMovements = markOwnMovements(withMonths, accounts)
  const withNames = markIgnoredNames(withMovements, accounts)
  // Por último: a repetida leva dentro dela uma cópia da outra, que precisa já ter as outras marcas.
  return markTwins(withNames)
}
