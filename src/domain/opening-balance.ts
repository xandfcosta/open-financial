import { BUDGET_CURRENCY } from './budgets.ts'
import { billDaysOf, billMonthOf, cardBills } from './card-bills.ts'
import { monthOf, usualMonth } from './edits.ts'
import type { Account, Transaction } from './projection.ts'

const sum = (transactions: Transaction[]) => transactions.reduce((total, { cents }) => total + cents, 0)

/**
 * O que havia de verdade quando `start` (AAAA-MM) começou, em real: o saldo das contas menos as faturas que já tinham
 * fechado e ainda não estavam pagas. As compras delas contam antes do começo, e o pagamento nunca conta: sem isto, esse
 * dinheiro sairia da conta sem aparecer em mês nenhum. Pede as transações já marcadas pela leitura.
 */
export function openingBalance(accounts: Account[], transactions: Transaction[], start: string): number {
  return accounts
    .filter(({ currency }) => currency === BUDGET_CURRENCY)
    .reduce((total, account) => {
      // A criada à mão não mexe no saldo do banco nem na fatura.
      const own = transactions.filter(({ accountId, manual }) => accountId === account.accountId && !manual)
      return total + (account.kind === 'credit' ? -cardDebt(account, own, start) : bankBalance(account, own, start))
    }, 0)
}

/** Do saldo de hoje para trás: tira tudo o que se mexeu desde então, até o que não conta no mês. */
function bankBalance({ balance }: Account, transactions: Transaction[], start: string) {
  if (!balance) return 0
  return balance.cents - sum(transactions.filter((each) => monthOf(each) >= start && each.day <= balance.day))
}

function cardDebt(card: Account, transactions: Transaction[], start: string) {
  const firstDay = start + '-01'
  const days = billDaysOf(card)
  const unpaid = cardBills(card, transactions, firstDay).filter(
    ({ closeDay, dueDay }) => closeDay && dueDay && closeDay.slice(0, 7) < start && dueDay >= firstDay,
  )
  const debt = unpaid.reduce((total, { cents, closeDay = '' }) => {
    const paidBefore = transactions.filter(
      ({ ownMovement, day }) => ownMovement?.kind === 'bill' && day >= closeDay && day < firstDay,
    )
    return total + Math.max(0, cents - sum(paidBefore))
  }, 0)

  // A compra que o dono pôs do outro lado do começo já conta, ou deixou de contar, nos meses da sobra.
  const counted = transactions.filter(({ excluded, hidden }) => !excluded || hidden)
  const broughtIn = counted.filter(
    (each) =>
      usualMonth(each) < start &&
      monthOf(each) >= start &&
      unpaid.some(({ month }) => month === billMonthOf(each, days)),
  )
  const sentBack = counted.filter((each) => usualMonth(each) >= start && monthOf(each) < start)
  return debt + sum(broughtIn) - sum(sentBack)
}
