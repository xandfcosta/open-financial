import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventFileName,
  joinSpans,
  missingSpans,
  parseEventFile,
  parseEventFileName,
  type Span,
  writeEventFile,
} from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'

const span = (after: number, through: number): Span => ({ after, through })

test('o nome do arquivo guarda o aparelho e o trecho', () => {
  const device = '0b1c2d3e-0000-4000-8000-a1b2c3d4e5f6'
  const name = eventFileName(device, span(100, 1234567))
  assert.equal(name, device + '-000100-1234567.json')
  assert.deepEqual(parseEventFileName(name), { device, span: span(100, 1234567) })
  for (const other of ['notas.json', device + '-000001.json', 'a-000005-000005.json', 'a-000000-000005.txt'])
    assert.equal(parseEventFileName(other), undefined, other)
})

test('falta tudo o que nenhum arquivo cobre: início, meio e fim', () => {
  assert.deepEqual(missingSpans([], []), [])
  assert.deepEqual(missingSpans([], [span(0, 10)]), [span(0, 10)])
  assert.deepEqual(missingSpans([span(0, 4), span(4, 10)], [span(0, 10)]), [])
  assert.deepEqual(missingSpans([span(7, 9), span(2, 4)], [span(0, 10)]), [span(0, 2), span(4, 7), span(9, 10)])
})

test('arquivos repetidos, sobrepostos ou além do fim não criam buraco falso', () => {
  assert.deepEqual(missingSpans([span(0, 8), span(0, 4), span(2, 5), span(8, 10), span(8, 10)], [span(0, 10)]), [])
  assert.deepEqual(missingSpans([span(0, 3), span(12, 20)], [span(0, 10)]), [span(3, 10)])
})

test('só se procura buraco no trecho pedido', () => {
  assert.deepEqual(missingSpans([span(0, 3), span(5, 6)], [span(2, 4), span(5, 8)]), [span(3, 4), span(6, 8)])
})

test('trechos vizinhos se unem, e um buraco continua sendo buraco', () => {
  assert.deepEqual(joinSpans([span(5, 9), span(0, 3), span(3, 5), span(2, 4), span(12, 15)]), [
    span(0, 9),
    span(12, 15),
  ])
})

const name = 'phone-000002-000009.json'
const event = {
  type: 'BalanceRecorded',
  accountId: 'a1',
  day: '2026-12-01',
  cents: 100,
  id: 'phone:5',
  device: 'phone',
  clock: 5,
  version: 1,
}
const content = (events: unknown[], extra = {}) =>
  JSON.stringify({ format: 'open-financial', version: 1, device: 'phone', after: 2, through: 9, events, ...extra })

test('arquivo válido é aceito, mesmo com saltos nos números', () => {
  assert.deepEqual(parseEventFile(name, content([event])), { device: 'phone', span: span(2, 9), events: [event] })
})

test('o que se escreve é aceito na leitura, para todo tipo de evento', () => {
  const account = { accountId: 'a1', connectionId: 'i1', institution: 'Banco', name: 'Conta', currency: 'BRL' }
  const transaction = { transactionId: 'a1:t1', accountId: 'a1', day: '2026-12-01', cents: -500, currency: 'BRL' }
  // O editor acusa um tipo novo sem exemplo aqui; o `pnpm check` não confere os testes.
  const facts: { [T in Fact['type']]: Extract<Fact, { type: T }> } = {
    AccountImported: { type: 'AccountImported', ...account, kind: 'bank' },
    BalanceRecorded: { type: 'BalanceRecorded', accountId: 'a1', day: '2026-12-01', cents: 100 },
    AccountDetailRecorded: {
      type: 'AccountDetailRecorded',
      accountId: 'a1',
      day: '2026-12-01',
      detail: { connector: '212', lastDigits: '1234', creditLimit: 0, dueDay: '2027-01-05', brand: 'VISA' },
    },
    CardBillRecorded: {
      type: 'CardBillRecorded',
      accountId: 'a1',
      month: '2026-12',
      dueDay: '2026-12-05',
      closeDay: null,
      cents: 100,
      paid: 0,
    },
    TransactionBillRecorded: {
      type: 'TransactionBillRecorded',
      transactionId: 'a1:t1',
      accountId: 'a1',
      month: '2026-12',
    },
    TransactionOperationRecorded: {
      type: 'TransactionOperationRecorded',
      transactionId: 'a1:t1',
      accountId: 'a1',
      operation: 'PIX',
      counterparty: null,
    },
    CardBillDaysSet: { type: 'CardBillDaysSet', accountId: 'a1', closeDay: 31, dueDay: 7 },
    TransactionImported: { type: 'TransactionImported', ...transaction, description: 'Pão "doce"', pending: false },
    TransactionRemoved: { type: 'TransactionRemoved', transactionId: 'a1:t1', accountId: 'a1' },
    CountedAmountSet: { type: 'CountedAmountSet', transactionId: 'a1:t1', accountId: 'a1', cents: -121904 },
    TransactionNoteSet: {
      type: 'TransactionNoteSet',
      transactionId: 'a1:t1',
      accountId: 'a1',
      note: 'Metade em dinheiro',
    },
    TransactionRenamed: { type: 'TransactionRenamed', transactionId: 'a1:t1', accountId: 'a1', name: 'Presente' },
    ReferenceMonthSet: { type: 'ReferenceMonthSet', transactionId: 'a1:t1', accountId: 'a1', month: '2027-01' },
    ManualTransactionRecorded: {
      type: 'ManualTransactionRecorded',
      transactionId: 'manual-1',
      accountId: 'a1',
      day: '2026-12-01',
      cents: -1500,
      currency: 'BRL',
      description: 'Feira',
    },
    ManualTransactionDeleted: { type: 'ManualTransactionDeleted', transactionId: 'manual-1', accountId: 'a1' },
    TransactionsMerged: {
      type: 'TransactionsMerged',
      transactionId: 'a1:t1',
      accountId: 'a1',
      manualId: 'manual-1',
    },
    TwinDismissed: { type: 'TwinDismissed', transactionId: 'manual-1', accountId: 'a1', otherId: 'a1:t1' },
    TransactionRelinked: { type: 'TransactionRelinked', transactionId: 'a1:t2', accountId: 'a1', previousId: 'a1:t1' },
    TransactionLossAccepted: { type: 'TransactionLossAccepted', transactionId: 'a1:t1', accountId: 'a1' },
    CarryStartSet: { type: 'CarryStartSet', month: '2026-08' },
    IgnoredNameSet: { type: 'IgnoredNameSet', accountId: 'a1', description: 'Aplicação automática', ignored: true },
    NameHidden: { type: 'NameHidden', accountId: 'a1', description: 'Tarifa' },
    TransactionHidden: { type: 'TransactionHidden', transactionId: 'a1:t1', accountId: 'a1' },
    RecurrenceSet: { type: 'RecurrenceSet', description: 'Academia', recurring: false },
    AccountNamed: { type: 'AccountNamed', accountId: 'a1', name: 'Dia a dia' },
    TagCreated: { type: 'TagCreated', tagId: 'custom:viagem', name: 'Viagem' },
    TagSet: { type: 'TagSet', transactionId: 'a1:t1', accountId: 'a1', tagId: null },
  }
  const events = Object.values(facts).map((fact, i): LedgerEvent => {
    const clock = i + 1
    return { ...fact, id: 'phone:' + clock, device: 'phone', clock, version: 1 }
  })
  const file = { device: 'phone', span: span(0, events.length), events }
  const written = writeEventFile(file)
  assert.deepEqual(parseEventFile(written.name, written.content), file)
})

test('um só evento errado recusa o arquivo inteiro', () => {
  const changes = [
    { cents: 1.5 },
    { cents: '100' },
    { day: '01/12/2026' },
    { type: undefined },
    { accountId: undefined },
    { clock: 10, id: 'phone:10' },
    { clock: 2, id: 'phone:2' },
    { id: 'phone:6' },
    { device: 'desktop' },
    { version: undefined },
  ]
  for (const change of changes)
    assert.match(refusal(content([event, { ...event, ...change }])), /inválido/, JSON.stringify(change))
  const detailed = { ...event, type: 'AccountDetailRecorded' }
  for (const detail of [
    undefined,
    null,
    { lastDigits: '12345' },
    { connector: '../x' },
    { creditLimit: 1.5 },
    { dueDay: '2027-02-30' },
  ])
    assert.match(refusal(content([{ ...detailed, detail }])), /inválido/, JSON.stringify(detail))
  for (const text of [
    '',
    'null',
    '[]',
    '{}',
    content([null]),
    content([], { through: 8 }),
    content([], { device: 'x' }),
  ])
    assert.match(refusal(text), /inválido/, text)
})

test('arquivo de uma versão mais nova pede para atualizar', () => {
  assert.match(refusal(content([], { version: 2 })), /versão mais nova/)
  assert.match(refusal(content([{ ...event, type: 'Novo', version: 2 }])), /versão mais nova/)
  // Um tipo que este app não conhece só pode ter vindo de um app mais novo.
  for (const type of ['Novo', 'constructor'])
    assert.match(refusal(content([{ ...event, type }])), /versão mais nova/, type)
})

function refusal(text: string) {
  const file = parseEventFile(name, text)
  return 'problem' in file ? file.problem : 'aceito'
}
