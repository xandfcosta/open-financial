import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_BUDGETS } from './budgets.ts'
import type { Fact, LedgerEvent } from './events.ts'
import { project, type Transaction } from './projection.ts'
import { findRecurring, isConfirmed, type RecurringChoices, recurringTotals, setRecurring } from './recurring.ts'

const TODAY = '2026-12-15'
const charge = (day: string, description = 'Academia', extra: Partial<Transaction> = {}): Transaction => ({
  transactionId: day + description,
  accountId: 'a',
  cents: -1000,
  day,
  currency: 'BRL',
  description,
  pending: false,
  removed: false,
  ...extra,
})
const lists = (transactions: Transaction[], choices: RecurringChoices = {}, today = TODAY) =>
  findRecurring(
    [...transactions].sort((a, b) => (a.day < b.day ? 1 : -1)),
    { choices, budgets: NO_BUDGETS, today },
  )
/** O que o app sugere, sem nenhuma escolha do dono. */
const find = (transactions: Transaction[], today?: string) => lists(transactions, {}, today).suggested
const monthly = (description?: string, extra?: Partial<Transaction>) =>
  ['2026-10-10', '2026-11-10', '2026-12-10'].map((day) => charge(day, description, extra))

test('três meses seguidos, uma vez por mês, vira sugestão; dois ainda não', () => {
  assert.equal(find(monthly()).length, 1)
  assert.equal(find(monthly().slice(1)).length, 0)
  assert.equal(find([charge('2026-09-10'), charge('2026-11-10'), charge('2026-12-10')]).length, 0)
})

test('o dia pode variar um pouco, até virando o mês', () => {
  const [found] = find([charge('2026-08-31'), charge('2026-10-01'), charge('2026-10-30'), charge('2026-11-30')])
  assert.equal(found?.usualDay, 30)
  assert.equal(found?.status, 'expected')
})

test('o que vem mais de uma vez por mês não é sugerido', () => {
  assert.equal(find([...monthly('Mercado'), charge('2026-12-03', 'Mercado')]).length, 0)
})

test('data e código no nome não separam as cobranças, e outra moeda separa', () => {
  const named = ['FLIX*10/10 881', 'Flix 10/11 772', 'FLIX 10/12 663']
  const flix = monthly().map((each, index) => ({ ...each, description: named[index] ?? '' }))
  assert.equal(find(flix).length, 1)
  assert.equal(find(flix.map((each, index) => (index ? each : { ...each, currency: 'USD' }))).length, 0)
})

test('mês e ano no nome não são parcela', () => {
  const named = monthly().map((each) => ({ ...each, description: `Plano ${each.day.slice(5, 7)}/26` }))
  assert.equal(find(named).length, 1)
})

test('compra parcelada não é sugerida', () => {
  const parts = monthly().map((each, index) => ({ ...each, description: `Loja ${index + 2}/10` }))
  assert.equal(find(parts).length, 0)
  assert.equal(
    find(parts.map((each, index) => ({ ...each, description: `Loja parcela ${index + 2} de 10` }))).length,
    0,
  )
})

test('entrada, o que não conta no mês e o que se guarda ficam fora', () => {
  assert.equal(find(monthly('Salário', { cents: 1000 })).length, 0)
  assert.equal(find(monthly('Pix', { excluded: true })).length, 0)
  assert.equal(find(monthly('Tesouro', { tagId: 'investment' })).length, 0)
})

test('diz se já veio, se ainda vem ou se atrasou, e some depois de um mês inteiro sem vir', () => {
  const past = [charge('2026-09-10'), charge('2026-10-10'), charge('2026-11-10')]
  const status = (today: string) => find(past, today)[0]?.status
  assert.equal(status('2026-11-20'), 'came')
  assert.equal(status('2026-12-10'), 'expected')
  assert.equal(status('2026-12-11'), 'late')
  assert.equal(status('2027-01-01'), undefined)
})

test('a cobrança do dia 31 é esperada no último dia do mês curto', () => {
  const past = [charge('2026-12-31'), charge('2027-01-31'), charge('2027-03-01')]
  assert.equal(find(past, '2027-04-30')[0]?.status, 'expected')
  const winter = [charge('2026-11-30'), charge('2026-12-31'), charge('2027-01-31')]
  assert.equal(find(winter, '2027-02-28')[0]?.status, 'expected')
})

test('o que ainda vai cair não conta como cobrança', () => {
  assert.equal(find([...monthly().slice(1), charge('2027-01-10')]).length, 0)
})

test('mostra só quando o valor sobe', () => {
  const [october, november, december] = monthly()
  assert.ok(october && november && december)
  assert.equal(find([october, november, { ...december, cents: -1250 }])[0]?.rise, 250)
  assert.equal(find([october, november, { ...december, cents: -900 }])[0]?.rise, 0)
})

test('nada é recorrente até o dono confirmar', () => {
  const { confirmed, suggested } = lists(monthly())
  assert.equal(confirmed.length, 0)
  assert.equal(suggested[0]?.count, 3)
})

test('o confirmado sai das sugestões, e o recusado não volta a ser sugerido', () => {
  const yes = lists(monthly(), { academia: true })
  assert.deepEqual([yes.confirmed.length, yes.suggested.length], [1, 0])
  const no = lists(monthly(), { academia: false })
  assert.deepEqual([no.confirmed.length, no.suggested.length], [0, 0])
})

test('o confirmado vale para todos com o mesmo nome e fica na lista mesmo se parar de vir', () => {
  const { confirmed } = lists([charge('2026-08-10')], { academia: true })
  assert.equal(confirmed[0]?.status, 'stopped')
  assert.ok(isConfirmed({ academia: true }, charge('2026-12-01', 'ACADEMIA 12')))
  assert.ok(!isConfirmed({ academia: true }, charge('2026-12-01', 'Outra')))
  assert.ok(!isConfirmed({}, charge('2026-12-01')))
})

test('a soma separa o que veio do que falta, e não conta o que parou', () => {
  const rent = [charge('2026-10-20', 'Aluguel'), charge('2026-11-20', 'Aluguel')]
  const { confirmed } = lists([...monthly(), ...rent, charge('2026-06-01', 'Curso')], {
    academia: true,
    aluguel: true,
    curso: true,
  })
  assert.deepEqual(
    confirmed.map(({ status }) => status),
    ['stopped', 'came', 'expected'],
  )
  assert.deepEqual(recurringTotals(confirmed), [{ currency: 'BRL', all: 2000, came: 1000, missing: 1000 }])
})

test('a soma usa a parte que conta da última cobrança, e o aviso de alta, o valor do banco', () => {
  const [october, november, december] = monthly()
  assert.ok(october && november && december)
  const choices = { academia: true }
  const split = lists([october, november, { ...december, cents: -1200, partialCents: -600 }], choices).confirmed
  assert.deepEqual(recurringTotals(split), [{ currency: 'BRL', all: 600, came: 600, missing: 0 }])
  assert.equal(split[0]?.rise, 200)
  // A parte vale só para a cobrança em que o dono a pôs: a seguinte vem inteira.
  const next = lists([october, { ...november, partialCents: -500 }, december], choices).confirmed
  assert.deepEqual(recurringTotals(next), [{ currency: 'BRL', all: 1000, came: 1000, missing: 0 }])
  assert.equal(next[0]?.rise, 0)
})

test('repetir a escolha não grava de novo, e entrada não pode ser marcada', () => {
  const gym = charge('2026-12-10', 'Academia 12')
  const fact: Fact = { type: 'RecurrenceSet', description: 'Academia 12', recurring: true }
  assert.deepEqual(setRecurring({}, gym, true), [fact])
  assert.deepEqual(setRecurring({ academia: true }, gym, true), [])
  assert.deepEqual(setRecurring({}, { ...gym, cents: 1000 }, true), [])
  assert.deepEqual(setRecurring({}, undefined, true), [])
})

test('vale a última escolha, com eventos repetidos e fora de ordem', () => {
  const at = (clock: number, description: string, recurring: boolean): LedgerEvent => ({
    type: 'RecurrenceSet',
    description,
    recurring,
    id: 'phone:' + clock,
    device: 'phone',
    clock,
    version: 1,
  })
  const [first, second] = [at(1, 'Academia 11', true), at(2, 'ACADEMIA 12', false)]
  assert.deepEqual(project([second, first, second]).recurring, { academia: false })
  assert.deepEqual(project([first]).recurring, { academia: true })
})
