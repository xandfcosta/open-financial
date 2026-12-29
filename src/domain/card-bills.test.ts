import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  type BankBill,
  billMonthOn,
  cardBills,
  currentBillCents,
  expectedDays,
  markClosingMonths,
  setBillDays,
} from './card-bills.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { type Account, project, type Transaction } from './projection.ts'
import { reconcile } from './reconcile.ts'

const card: Account = {
  accountId: 'card',
  connectionId: 'i1',
  institution: 'Banco',
  name: 'Cartão',
  kind: 'credit',
  currency: 'BRL',
}
const buy = (transactionId: string, day: string, cents: number, extra: Partial<Transaction> = {}): Transaction => ({
  transactionId,
  accountId: 'card',
  day,
  cents: -cents,
  currency: 'BRL',
  description: 'Compra',
  pending: false,
  removed: false,
  ...extra,
})
const bill = (month: string, cents: number, extra: Partial<BankBill> = {}): BankBill => ({
  month,
  dueDay: month + '-05',
  closeDay: null,
  cents,
  paid: 0,
  ...extra,
})
const shown = (account: Account, transactions: Transaction[], today: string) =>
  cardBills(account, transactions, today).map(({ month, status, cents }) => [month, status, cents].join(' '))

test('a compra até a véspera do fechamento entra na fatura que fecha, e a do próprio dia, na seguinte', () => {
  const days = { closeDay: 28, dueDay: 5 }
  assert.equal(billMonthOn('2026-11-27', days), '2026-12')
  assert.equal(billMonthOn('2026-11-28', days), '2027-01')
  assert.equal(billMonthOn('2026-12-31', days), '2027-02')
  // Fecha e vence no mesmo mês.
  assert.equal(billMonthOn('2026-12-02', { closeDay: 3, dueDay: 10 }), '2026-12')
  assert.equal(billMonthOn('2026-12-03', { closeDay: 3, dueDay: 10 }), '2027-01')
})

test('a compra conta no mês em que a fatura dela fecha: até a véspera, no mesmo; depois, no seguinte', () => {
  const months = (account: Account, ...transactions: Transaction[]) =>
    markClosingMonths(transactions, [account]).map(({ closingMonth }) => closingMonth)
  const days = { closeDay: 28, dueDay: 5 }
  const own = { ...card, billDays: days }
  const around = [buy('1', '2026-11-27', 1), buy('2', '2026-11-28', 1), buy('3', '2026-12-31', 1)]
  assert.deepEqual(months(own, ...around), ['2026-11', '2026-12', '2027-01'])
  // Fecha e vence no mesmo mês.
  const sameMonth = { ...card, billDays: { closeDay: 3, dueDay: 10 } }
  assert.deepEqual(months(sameMonth, buy('1', '2026-12-02', 1), buy('2', '2026-12-03', 1)), ['2026-12', '2027-01'])

  // O fechamento mudou de dia, e o banco disse em que fatura a compra ficou e quando ela fechou.
  const fromBank = {
    ...own,
    bills: [bill('2026-10', 1, { closeDay: '2026-10-01' }), bill('2026-12', 1, { closeDay: '2026-11-28' })],
  }
  const told = (billMonth: string) => buy('1', '2026-11-27', 1, { billMonth })
  assert.deepEqual(months(fromBank, told('2026-10'), told('2026-12'), told('2027-01')), [
    '2026-10',
    '2026-11',
    '2026-12',
  ])

  // Sem os dias não se sabe quando fecha. A criada à mão não está em fatura, e conta não tem uma.
  assert.deepEqual(months(card, told('2027-01'), buy('2', '2026-11-28', 1)), [undefined, undefined])
  assert.deepEqual(months(own, buy('1', '2026-11-28', 1, { manual: true })), [undefined])
  assert.deepEqual(months({ ...own, kind: 'bank' }, buy('1', '2026-11-28', 1)), [undefined])
})

test('o dia que não existe no mês vira o último, também em ano bissexto', () => {
  const days = { closeDay: 31, dueDay: 10 }
  assert.equal(billMonthOn('2027-02-27', days), '2027-03')
  assert.equal(billMonthOn('2027-02-28', days), '2027-04')
  assert.equal(billMonthOn('2028-02-28', days), '2028-03')
  assert.equal(billMonthOn('2028-02-29', days), '2028-04')
  assert.deepEqual(expectedDays('2027-03', days), { closeDay: '2027-02-28', dueDay: '2027-03-10' })
  assert.deepEqual(expectedDays('2027-01', days), { closeDay: '2026-12-31', dueDay: '2027-01-10' })
  assert.equal(expectedDays('2027-02', { closeDay: 20, dueDay: 30 }).dueDay, '2027-02-28')
})

test('o total e as datas do banco valem mais do que a conta feita aqui', () => {
  const account = {
    ...card,
    bills: [bill('2026-11', 5000, { paid: 5000 }), bill('2026-12', 7000, { closeDay: '2026-11-28' })],
    billDays: { closeDay: 1, dueDay: 2 },
  }
  const transactions = [
    buy('1', '2026-11-20', 6900, { billMonth: '2026-12' }),
    buy('2', '2026-12-10', 1000, { billMonth: '2027-01' }),
    // O banco não disse a fatura: vale o dia.
    buy('3', '2026-11-28', 200),
    buy('4', '2027-01-15', 300, { billMonth: '2027-02' }),
  ]
  assert.deepEqual(shown(account, transactions, '2026-12-03'), [
    '2027-02 next 300',
    '2027-01 open 1200',
    '2026-12 closed 7000',
    '2026-11 paid 5000',
  ])
  const [, open] = cardBills(account, transactions, '2026-12-03')
  assert.deepEqual([open?.closeDay, open?.dueDay, open?.isFromBank], ['2026-12-28', '2027-01-05', false])
  // A que fechou e ainda não venceu também está para pagar.
  assert.equal(currentBillCents(cardBills(account, transactions, '2026-12-03'), '2026-12-03'), 8200)
  assert.equal(currentBillCents(cardBills(account, transactions, '2026-12-06'), '2026-12-06'), 1200)
})

test('passado o dia previsto, a fatura fecha sem esperar o banco, e a seguinte abre', () => {
  const account = { ...card, bills: [bill('2026-12', 1, { closeDay: '2026-11-28', paid: 1 })] }
  const transactions = [
    buy('1', '2026-12-20', 900, { billMonth: '2027-01' }),
    // O banco ainda não disse a fatura: vale o dia.
    buy('2', '2026-12-28', 50),
  ]
  assert.deepEqual(shown(account, transactions, '2026-12-27'), [
    '2027-02 next 50',
    '2027-01 open 900',
    '2026-12 paid 1',
  ])
  assert.deepEqual(shown(account, transactions, '2026-12-28'), [
    '2027-02 open 50',
    '2027-01 closed 900',
    '2026-12 paid 1',
  ])
  const awaited = (today: string, bills = account.bills) =>
    cardBills({ ...account, bills }, transactions, today).map(({ isAwaited }) => Boolean(isAwaited))
  assert.deepEqual(awaited('2026-12-27'), [false, false, false])
  assert.deepEqual(awaited('2026-12-28'), [false, true, false])
  // Ela ainda está para pagar, e continua depois que o banco a confirma, com o total dele.
  assert.equal(currentBillCents(cardBills(account, transactions, '2026-12-28'), '2026-12-28'), 950)
  const confirmed = [...account.bills, bill('2027-01', 910, { closeDay: '2026-12-28' })]
  assert.deepEqual(shown({ ...account, bills: confirmed }, transactions, '2026-12-30'), [
    '2027-02 open 50',
    '2027-01 closed 910',
    '2026-12 paid 1',
  ])
  assert.deepEqual(awaited('2026-12-30', confirmed), [false, false, false])
  // Fechou antes do previsto: a do banco vale na hora.
  assert.equal(shown({ ...account, bills: confirmed }, transactions, '2026-12-26')[0], '2027-02 open 50')
  // Sem faturas do banco, não há o que esperar dele.
  const own = { ...card, billDays: { closeDay: 28, dueDay: 5 } }
  assert.equal(cardBills(own, transactions, '2026-12-28')[1].isAwaited, false)
})

test('a fatura leva o nome do mês em que fecha: o do banco ou, sem ele, o previsto', () => {
  const names = (account: Account, transactions: Transaction[] = []) =>
    cardBills(account, transactions, '2026-12-10').map(({ month, closingMonth }) => [month, closingMonth])
  const bills = [bill('2026-11', 1), bill('2026-12', 1, { closeDay: '2026-11-28' })]
  assert.deepEqual(names({ ...card, bills }), [
    ['2027-01', '2026-12'],
    ['2026-12', '2026-11'],
    ['2026-11', '2026-10'],
  ])
  // Fecha e vence no mesmo mês.
  assert.deepEqual(names({ ...card, billDays: { closeDay: 3, dueDay: 10 } }), [['2027-01', '2027-01']])
  // Sem os dias, não se inventa um.
  assert.deepEqual(names(card, [buy('1', '2026-12-01', 1, { billMonth: '2027-01' })]), [['2027-01', undefined]])
})

test('o pagamento da fatura anterior e outra moeda não entram na soma, e o estorno entra', () => {
  const account = { ...card, billDays: { closeDay: 28, dueDay: 5 } }
  const transactions = [
    buy('1', '2026-12-01', 1000),
    buy('2', '2026-12-02', -5000, { ownMovement: { kind: 'bill' }, excluded: true }),
    buy('3', '2026-12-03', -300),
    buy('4', '2026-12-04', 900, { currency: 'USD' }),
    // O dono a tirou do mês, mas ela será cobrada.
    buy('5', '2026-12-05', 50, { excluded: true }),
    { ...buy('6', '2026-12-06', 77), accountId: 'outra' },
  ]
  assert.deepEqual(shown(account, transactions, '2026-12-10'), ['2027-01 open 750'])
})

test('sem os dias, só aparece a fatura que o banco disse, e nenhuma data é inventada', () => {
  assert.deepEqual(cardBills(card, [buy('1', '2026-12-01', 1000)], '2026-12-10'), [])
  const known = cardBills(card, [buy('1', '2026-12-01', 1000, { billMonth: '2027-01' })], '2026-12-10')
  assert.deepEqual(known, [
    { month: '2027-01', closingMonth: undefined, status: 'open', cents: 1000, isFromBank: false, isAwaited: false },
  ])
})

test('a fatura e o mês da compra viram evento só quando mudam', () => {
  const { billMonth: _month, removed: _removed, ...purchase } = buy('1', '2026-12-01', 1000)
  const snapshot = {
    account: card,
    balance: { day: '2026-12-10', cents: 0 },
    transactions: [purchase],
    bills: [bill('2026-12', 7000)],
    billMonths: new Map([['1', '2027-01']]),
    complete: true,
  }
  const types = (facts: Fact[]) => facts.map(({ type }) => type).filter((type) => type.includes('Bill'))
  const first = reconcile({ transactions: [] }, snapshot)
  assert.deepEqual(types(first), ['CardBillRecorded', 'TransactionBillRecorded'])
  const events = first.map((fact, i): LedgerEvent => ({ ...fact, id: 'd:' + i, device: 'd', clock: i, version: 1 }))
  const { accounts, transactions } = project([...events].reverse().concat(events))
  const state = { account: accounts.get('card'), transactions: [...transactions.values()] }
  assert.equal(state.transactions[0]?.billMonth, '2027-01')
  assert.deepEqual(reconcile(state, snapshot), [])
  // O banco deixou de mostrar a fatura antiga: ela continua aqui.
  assert.deepEqual(reconcile(state, { ...snapshot, bills: [] }), [])
  const paid = reconcile(state, { ...snapshot, bills: [bill('2026-12', 7000, { paid: 7000 })] })
  assert.deepEqual(types(paid), ['CardBillRecorded'])
})

test('os dias cadastrados são conferidos, e repetir os mesmos não muda nada', () => {
  assert.equal(setBillDays(card, { closeDay: 31, dueDay: 7 }).length, 1)
  assert.deepEqual(setBillDays({ ...card, billDays: { closeDay: 31, dueDay: 7 } }, { closeDay: 31, dueDay: 7 }), [])
  assert.deepEqual(setBillDays(undefined, { closeDay: 1, dueDay: 7 }), [])
  assert.deepEqual(setBillDays({ ...card, kind: 'bank' }, { closeDay: 1, dueDay: 7 }), [])
  for (const closeDay of [0, 32, 1.5, Number.NaN]) assert.deepEqual(setBillDays(card, { closeDay, dueDay: 7 }), [])
})
