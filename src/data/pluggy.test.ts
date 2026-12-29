import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { BankKeyRefused, type Secrets } from '../domain/ports.ts'
import {
  createPluggy,
  type PluggyAccount,
  type PluggyInvestment,
  type PluggyTransaction,
  toBillMonths,
  toBills,
  toDetail,
  toInvestments,
  toOperations,
  toTransactions,
} from './pluggy.ts'

afterEach(() => mock.restoreAll())
const bank: PluggyAccount = {
  id: 'a1',
  type: 'BANK',
  name: 'Conta',
  balance: 10.1,
  currencyCode: 'BRL',
  updatedAt: '2026-12-20T12:00:00.000Z',
}
const card: PluggyAccount = { ...bank, id: 'a2', type: 'CREDIT', name: 'Cartão', balance: 250.55 }
const raw = (extra: Partial<PluggyTransaction>): PluggyTransaction => ({
  id: 't1',
  description: 'Compra',
  currencyCode: 'BRL',
  amount: 1,
  date: '2026-12-01T03:00:00.000Z',
  ...extra,
})

test('entrada é positiva e saída é negativa, na conta e no cartão', () => {
  const cents = (account: PluggyAccount, extra: Partial<PluggyTransaction>) =>
    toTransactions(account, [raw(extra)])[0].cents
  assert.equal(cents(bank, { amount: -10.29, type: 'DEBIT' }), -1029)
  assert.equal(cents(bank, { amount: 10.29, type: 'CREDIT' }), 1029)
  assert.equal(cents(card, { amount: 10.29, type: 'DEBIT' }), -1029)
  assert.equal(cents(card, { amount: -10.29, type: 'CREDIT' }), 1029)
  assert.equal(cents(card, { amount: 10.29 }), -1029)
  assert.ok(Object.is(cents(card, { amount: 0 }), 0))
})

test('compra em outra moeda usa o valor na moeda da conta, quando existe', () => {
  const [converted, original] = toTransactions(card, [
    raw({ amount: 10, currencyCode: 'USD', amountInAccountCurrency: 55.5, type: 'DEBIT' }),
    raw({ id: 't2', amount: 10, currencyCode: 'USD', type: 'DEBIT' }),
  ])
  assert.deepEqual([converted.cents, converted.currency], [-5550, 'BRL'])
  assert.deepEqual([original.cents, original.currency], [-1000, 'USD'])
})

test('providerId identifica a transação, menos quando se repete', () => {
  const ids = toTransactions(bank, [
    raw({ id: '1', providerId: 'p' }),
    raw({ id: '2', providerId: 'q' }),
    raw({ id: '3', providerId: 'q' }),
    raw({ id: '4' }),
  ]).map((t) => t.transactionId)
  assert.deepEqual(ids, ['a1:p', 'a1:2', 'a1:3', 'a1:4'])
})

test('do detalhe só entra o que o banco informou, e zero informado continua zero', () => {
  assert.deepEqual(toDetail(bank, undefined), {})
  // O número da conta inteiro nunca entra, nem um pedaço dele.
  assert.deepEqual(toDetail({ ...bank, number: '0001/12345-6' }, undefined), {})
  assert.deepEqual(
    toDetail({ ...card, creditData: { creditLimit: null, brand: null, minimumPayment: 0 } }, undefined),
    {
      minimumPayment: 0,
    },
  )
  const creditData = {
    brand: 'VISA',
    level: 'GOLD',
    creditLimit: 5000.1,
    availableCreditLimit: 4019.6,
    balanceDueDate: '2027-01-05T00:00:00.000Z',
    balanceCloseDate: '2026-12-29',
  }
  assert.deepEqual(toDetail({ ...card, number: '5555 **** 1234', creditData }, { name: 'Banco', connector: '212' }), {
    connector: '212',
    lastDigits: '1234',
    creditLimit: 500010,
    availableLimit: 401960,
    dueDay: '2027-01-05',
    closeDay: '2026-12-29',
    brand: 'VISA',
    level: 'GOLD',
  })
})

test('valor estranho do banco fica de fora, sem impedir o resto', () => {
  const creditData = { creditLimit: Number.NaN, balanceDueDate: 'em breve', availableCreditLimit: 10 }
  assert.deepEqual(toDetail({ ...card, number: 'xx', creditData }, { name: 'Banco', connector: '../x' }), {
    availableLimit: 1000,
  })
})

test('o bloqueado é o que o saldo contábil tem a mais, menos quando o saldo já é o aplicado', () => {
  const detail = (bankData: PluggyAccount['bankData']) => toDetail({ ...bank, bankData }, undefined)
  assert.deepEqual(detail({ closingBalance: 15.15 }), { blocked: 505 })
  assert.deepEqual(detail({ closingBalance: 10.1 }), { blocked: 0 })
  assert.deepEqual(detail({ closingBalance: 5 }), {})
  assert.deepEqual(detail({ closingBalance: 15.15, automaticallyInvestedBalance: 10.1 }), { invested: 1010 })
  assert.deepEqual(detail({ overdraftContractedLimit: 500, overdraftUsedLimit: 0 }), {
    overdraftLimit: 50000,
    overdraftUsed: 0,
  })
})

test('a fatura vale pelo mês do vencimento, e a previsão só para a compra que ainda não está em uma', () => {
  const bills = [
    {
      id: 'b1',
      dueDate: '2026-12-01T00:00:00.000Z',
      billClosingDate: '2026-11-24T00:00:00.000Z',
      totalAmount: 100.1,
      payments: [{ amount: 60 }, { amount: 40.1 }],
    },
    { id: 'b2', dueDate: 'xx', totalAmount: 1 },
    { id: 'b3', dueDate: '2026-11-01T00:00:00.000Z', totalAmount: 1, totalAmountCurrencyCode: 'USD' },
  ]
  assert.deepEqual(toBills(card, bills), [
    { month: '2026-12', dueDay: '2026-12-01', closeDay: '2026-11-24', cents: 10010, paid: 10010 },
  ])
  const transactions = [
    raw({ id: 't1', creditCardMetadata: { billId: 'b1', billForecastDate: '2026-11' } }),
    raw({ id: 't2', creditCardMetadata: { billForecastDate: '2027-01' } }),
    raw({ id: 't3', creditCardMetadata: { billForecastDate: 'xx' } }),
    raw({ id: 't4' }),
  ]
  assert.deepEqual(
    [...toBillMonths(card, transactions, bills)],
    [
      ['a2:t1', '2026-12'],
      ['a2:t2', '2027-01'],
    ],
  )
})

test('da operação ficam o tipo e o nome da outra ponta, sem o documento e sem o nome do dono', () => {
  const side = (name: string | null) => ({ name, documentNumber: { type: 'CPF', value: '000.000.000-00' } })
  const paymentData = { payer: side('Dona do App'), receiver: side('Maria Inventada 00000000000') }
  const operations = toOperations(bank, [
    raw({ id: 't1', type: 'DEBIT', operationType: 'PIX', paymentData }),
    raw({ id: 't2', type: 'CREDIT', operationType: 'TED', paymentData: { payer: side('Loja'), receiver: side('Eu') } }),
    raw({ id: 't3', type: 'DEBIT', operationType: null, paymentData: { payer: side('Eu'), receiver: side(null) } }),
    raw({ id: 't4' }),
  ])
  assert.deepEqual(
    [...operations],
    [
      ['a1:t1', { operation: 'PIX', counterparty: 'Maria Inventada' }],
      ['a1:t2', { operation: 'TED', counterparty: 'Loja' }],
      ['a1:t3', { operation: undefined, counterparty: undefined }],
      ['a1:t4', { operation: undefined, counterparty: undefined }],
    ],
  )
})

test('sem as faturas do banco a leitura segue; outra falha não passa por "sem faturas"', async () => {
  let status = 404
  mockApi((path) => {
    if (path === '/auth') return Response.json({ apiKey: 'k1' })
    if (path === '/items/i1') return Response.json({ status: 'UPDATED', connector: { name: 'Banco' } })
    if (path === '/accounts') return Response.json({ results: [card] })
    if (path === '/bills') return Response.json({}, { status })
    return Response.json({ next: null, results: [raw({ id: 't1' })] })
  })
  const read = async () => {
    const connection = await createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() }).open(
      credential,
      'i1',
    )
    return Array.fromAsync(connection.accounts)
  }
  assert.deepEqual(
    (await read()).map(({ bills, transactions }) => [bills, transactions.length]),
    [[[], 1]],
  )
  status = 500
  await assert.rejects(read)
})

function memorySecrets(): Secrets {
  const saved = new Map<string, string>()
  return {
    has: async (n) => saved.has(n),
    read: async (n) => saved.get(n),
    save: async (n, t) => void saved.set(n, t),
    forget: async (n) => void saved.delete(n),
  }
}
const credential = { clientId: 'id', clientSecret: 'segredo-inventado', itemIds: ['i1'] }

function mockApi(respond: (path: string, key: string | undefined, after: string | null) => Response) {
  const paths: string[] = []
  mock.method(globalThis, 'fetch', async (address: string, init: RequestInit) => {
    const url = new URL(address)
    paths.push(url.pathname)
    return respond(url.pathname, (init.headers as Record<string, string>)['X-API-KEY'], url.searchParams.get('after'))
  })
  return paths
}

test('percorre o cursor, inverte o saldo do cartão e reaproveita a API key', async () => {
  const paths = mockApi((path, _key, after) => {
    if (path === '/auth') return Response.json({ apiKey: 'k1' })
    if (path === '/items/i1')
      return Response.json({
        status: 'UPDATED',
        lastUpdatedAt: '2026-12-21T01:00:00.000Z',
        connector: { name: 'Banco' },
      })
    if (path === '/accounts') return Response.json({ results: [card] })
    return after
      ? Response.json({ next: null, results: [raw({ id: 't2' })] })
      : Response.json({ next: '?after=x%2By', results: [raw({ id: 't1' })] })
  })
  const pluggy = createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() })
  for (let round = 0; round < 2; round++) {
    const connection = await pluggy.open(credential, 'i1')
    assert.equal(connection.updatedAt, Date.parse('2026-12-21T01:00:00.000Z'))
    for await (const snapshot of connection.accounts) {
      assert.deepEqual(snapshot.balance, { day: '2026-12-20', cents: -25055 })
      assert.deepEqual(
        snapshot.transactions.map((t) => t.transactionId),
        ['a2:t1', 'a2:t2'],
      )
      assert.equal(snapshot.complete, true)
    }
  }
  assert.equal(paths.filter((path) => path === '/auth').length, 1)
})

test('API key revogada é trocada uma vez; credencial errada vira erro', async () => {
  let issued = 0
  mockApi((path, key) => {
    if (path === '/auth') return Response.json({ apiKey: 'k' + ++issued })
    return key === 'k1' ? Response.json({}, { status: 403 }) : Response.json({ status: 'OUTDATED' })
  })
  const secrets = memorySecrets()
  assert.equal((await createPluggy({ apiUrl: 'https://pluggy.test', secrets }).open(credential, 'i1')).healthy, false)
  assert.equal(issued, 2)
  mock.restoreAll()
  mockApi(() => Response.json({ codeDescription: 'CLIENT_KEYS_UNAUTHORIZED' }, { status: 401 }))
  await assert.rejects(
    createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() }).open(credential, 'i1'),
    (error: Error) =>
      error instanceof BankKeyRefused && /401 em autenticação \(CLIENT_KEYS_UNAUTHORIZED\)/.test(error.message),
  )
})

test('cursor que não avança vira erro, não histórico incompleto', async () => {
  mockApi((path) => {
    if (path === '/auth') return Response.json({ apiKey: 'k' })
    if (path === '/items/i1') return Response.json({ status: 'UPDATED' })
    if (path === '/accounts') return Response.json({ results: [bank] })
    return Response.json({ next: '?after=x', results: [] })
  })
  const connection = await createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() }).open(
    credential,
    'i1',
  )
  await assert.rejects(async () => {
    for await (const _ of connection.accounts);
  }, /cursor inválido/)
})

test('conferir a chave diz o motivo da recusa e mantém a sessão que havia', async () => {
  const secrets = memorySecrets()
  const pluggy = createPluggy({ apiUrl: 'https://pluggy.test', secrets })
  mockApi(() => Response.json({ apiKey: 'k1' }))
  await pluggy.authenticate(credential)
  const session = await secrets.read('pluggy.apiKey')
  assert.match(session ?? '', /k1/)
  mock.restoreAll()
  mockApi(() => Response.json({ codeDescription: 'CLIENT_KEYS_UNAUTHORIZED' }, { status: 401 }))
  await assert.rejects(pluggy.authenticate({ clientId: 'id', clientSecret: 'errado' }), /recusou a chave: confira/)
  assert.equal(await secrets.read('pluggy.apiKey'), session)
})

test('a conexão traz a validade da autorização, e um Item ID desconhecido é explicado', async () => {
  mockApi((path) => {
    if (path === '/auth') return Response.json({ apiKey: 'k1' })
    if (path === '/items/i1') return Response.json({ status: 'UPDATED', consentExpiresAt: '2027-12-02T15:00:00.000Z' })
    if (path === '/items/i2') return Response.json({ status: 'UPDATED', consentExpiresAt: null })
    return Response.json({ codeDescription: 'ITEM_NOT_FOUND' }, { status: 404 })
  })
  const pluggy = createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() })
  assert.equal((await pluggy.open(credential, 'i1')).authorizedUntil, Date.parse('2027-12-02T15:00:00.000Z'))
  assert.equal((await pluggy.open(credential, 'i2')).authorizedUntil, undefined)
  await assert.rejects(pluggy.open(credential, 'i3'), /não encontrou esse Item ID/)
})

test('pelo Meu Pluggy, o nome do banco sai do código da conta e vale para o cartão', async () => {
  const read = async (connector: object, transferNumber: string | null) => {
    mockApi((path) => {
      if (path === '/auth') return Response.json({ apiKey: 'k1' })
      if (path === '/items/i1') return Response.json({ status: 'UPDATED', connector })
      if (path === '/accounts') return Response.json({ results: [card, { ...bank, bankData: { transferNumber } }] })
      return Response.json({ next: null, results: [] })
    })
    const connection = await createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() }).open(
      credential,
      'i1',
    )
    const names = [connection.institution]
    for await (const { account } of connection.accounts) names.push(account.institution)
    mock.restoreAll()
    return names
  }
  const proxy = { id: 200, name: 'MeuPluggy' }
  assert.deepEqual(await read(proxy, '260/0001/12345-6'), ['Nubank', 'Nubank', 'Nubank'])
  // Sem código, com um desconhecido ou só com agência e conta, fica o nome que o Pluggy deu.
  for (const number of [null, '999/0001/12345-6', '001/12345-6'])
    assert.deepEqual(await read(proxy, number), ['MeuPluggy', 'MeuPluggy', 'MeuPluggy'])
  assert.deepEqual((await read({ id: 601, name: 'Itaú' }, '260/0001/12345-6'))[0], 'Itaú')
})

test('o logo é do banco: do código da conta pelo Meu Pluggy, ou do conector direto', async () => {
  const read = async (connector: object) => {
    mockApi((path) => {
      if (path === '/auth') return Response.json({ apiKey: 'k1' })
      if (path === '/items/i1') return Response.json({ status: 'UPDATED', connector })
      if (path === '/accounts')
        return Response.json({ results: [card, { ...bank, bankData: { transferNumber: '260/0001/12345-6' } }] })
      return Response.json({ next: null, results: [] })
    })
    const pluggy = createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() })
    const found = []
    for await (const { detail } of (await pluggy.open(credential, 'i1')).accounts) found.push(detail)
    mock.restoreAll()
    return found
  }
  const nubank = { connector: '212' }
  assert.deepEqual(await read({ id: 200, name: 'MeuPluggy' }), [nubank, nubank])
  const direct = { connector: '601' }
  assert.deepEqual(await read({ id: 601, name: 'Itaú' }), [direct, direct])
})

const investment = (extra: Partial<PluggyInvestment>): PluggyInvestment => ({
  id: 'inv1',
  name: 'CDB Inventado',
  type: 'FIXED_INCOME',
  subtype: 'CDB',
  status: 'ACTIVE',
  currencyCode: 'BRL',
  balance: 10.1,
  amountOriginal: 9.99,
  dueDate: '2027-03-15T03:00:00.000Z',
  ...extra,
})

test('do investimento vêm o líquido e o bruto; o já resgatado sai, e o campo ausente não vira zero', () => {
  assert.deepEqual(
    toInvestments([
      investment({ amount: 10.25 }),
      investment({ id: 'inv2', status: 'TOTAL_WITHDRAWAL', balance: 0 }),
      investment({ id: 'inv3', type: 'EQUITY', subtype: 'STOCK', amountOriginal: null, dueDate: null }),
    ]),
    [
      {
        investmentId: 'inv1',
        name: 'CDB Inventado',
        kind: 'fixed_income',
        currency: 'BRL',
        cents: 1010,
        gross: 1025,
        invested: 999,
        dueDay: '2027-03-15',
      },
      {
        investmentId: 'inv3',
        name: 'CDB Inventado',
        kind: 'equity',
        currency: 'BRL',
        cents: 1010,
        invested: null,
        dueDay: null,
      },
    ],
  )
  const kinds = (pairs: [string, string | null][]) =>
    toInvestments(pairs.map(([type, subtype]) => investment({ type, subtype }))).map(({ kind }) => kind)
  assert.deepEqual(
    kinds([
      ['FIXED_INCOME', 'TREASURY'],
      ['SECURITY', 'RETIREMENT'],
      ['MUTUAL_FUND', null],
      ['TIPO_NOVO', null],
    ]),
    ['treasury', 'retirement', 'fund', 'other'],
  )
})

test('sem acesso aos investimentos não se conclui nada; outra falha não passa por "sem investimentos"', async () => {
  const read = async (status: number, itemStatus = 'UPDATED') => {
    mockApi((path, _key, after) => {
      if (path === '/auth') return Response.json({ apiKey: 'k1' })
      if (path === '/items/i1')
        return Response.json({
          status: itemStatus,
          lastUpdatedAt: '2026-12-21T01:00:00.000Z',
          connector: { name: 'B' },
        })
      if (status !== 200) return Response.json({}, { status })
      return after
        ? Response.json({ next: null, results: [investment({ id: 'inv2' })] })
        : Response.json({ next: '?after=x', results: [investment({})] })
    })
    const pluggy = createPluggy({ apiUrl: 'https://pluggy.test', secrets: memorySecrets() })
    return (await pluggy.open(credential, 'i1')).investments().finally(() => mock.restoreAll())
  }
  const found = await read(200)
  assert.deepEqual([found?.institution, found?.day, found?.investments.length], ['B', '2026-12-20', 2])
  assert.equal(await read(200, 'OUTDATED'), undefined)
  for (const status of [400, 403, 404]) assert.equal(await read(status), undefined)
  await assert.rejects(read(500), /500 em investimentos/)
})
