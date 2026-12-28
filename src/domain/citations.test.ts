import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CITABLE_LIMIT,
  citing,
  codeOf,
  findCitable,
  parseCitedNames,
  readNote,
  storedNote,
  typedNote,
} from './citations.ts'
import type { Transaction } from './projection.ts'

const make = (transactionId: string, extra: Partial<Transaction> = {}): Transaction => ({
  transactionId,
  accountId: 'a1',
  day: '2026-12-10',
  cents: -1000,
  currency: 'BRL',
  description: 'PG *LOJA 123',
  pending: false,
  removed: false,
  ...extra,
})
const present = make('a1:x1', { cents: 30000, description: 'Presente da Ana' })
const citingWith = (note: string) => make('a1:x2', { note })
const citedIn = (transaction: Transaction, all: Transaction[]) =>
  readNote(transaction, all).parts.flatMap((part) => (typeof part === 'string' ? [] : [part.transaction]))
const ids = (transactions: Transaction[]) => transactions.map(({ transactionId }) => transactionId)

test('o código é curto e não muda: as descrições já escritas dependem dele', () => {
  assert.equal(codeOf(present), '02ycz3a')
  assert.equal(codeOf(make('manual-1')), '8usodp6')
  for (let index = 0; index < 500; index++) assert.match(codeOf(make('a1:' + index)), /^[0-9a-z]{7}$/)
})

test('milhares de transações têm códigos diferentes', () => {
  const codes = new Set(Array.from({ length: 20_000 }, (_, index) => codeOf(make('a1:transacao-' + index))))
  assert.equal(codes.size, 20_000)
})

test('o código vira a transação citada, e o resto continua sendo texto', () => {
  const code = codeOf(present)
  const all = [present, make('a1:x3')]
  const cited = (note: string) => ids(citedIn(citingWith(note), all))
  assert.deepEqual(cited(`O resto saiu do #${code}.`), ['a1:x1'])
  assert.deepEqual(cited(`#${code.toUpperCase()} e #${code}`), ['a1:x1', 'a1:x1'])
  assert.deepEqual(cited(`#${codeOf(all[1])}, #${code}`), ['a1:x3', 'a1:x1'])
  for (const text of ['', 'pedido #1234567', '#', code, `#${code}x`, `#${code}é`]) assert.deepEqual(cited(text), [])
})

test('a transação não cita a si mesma', () => {
  const own = make('a1:x9')
  assert.deepEqual(citedIn({ ...own, note: '#' + codeOf(own) }, [own]), [])
})

test('a citação continua valendo quando o banco é reconectado e a conta ganha outro ID', () => {
  const note = '#' + codeOf(present)
  const again = { ...present, transactionId: 'a2:x1', accountId: 'a2' }
  assert.deepEqual(ids(citedIn(citingWith(note), [again])), ['a2:x1'])
  assert.deepEqual(ids(citedIn(citingWith(note), [{ ...present, removed: true }, again])), ['a2:x1'])
  // As duas contas ainda no app: é a mesma transação, e todo aparelho escolhe a mesma.
  assert.deepEqual(ids(citedIn(citingWith(note), [again, present])), ['a1:x1'])
  assert.deepEqual(citedIn(citingWith(note), [{ ...again, cents: 5 }, present]), [])
})

test('a citada que o banco tirou continua dizendo qual era, e a juntada leva à que ficou', () => {
  const manual = make('manual-1', { manual: true, removed: true, description: 'Sorvete' })
  const note = '#' + codeOf(manual)
  assert.deepEqual(citedIn(citingWith(note), [manual]), [manual])
  const kept = make('a1:x5', { mergedWith: 'manual-1' })
  assert.deepEqual(ids(citedIn(citingWith(note), [manual, kept])), ['a1:x5'])
  assert.deepEqual(ids(citing(kept, [manual, kept, citingWith(note)])), ['a1:x2'])
})

test('a citada mostra quem a cita, menos as que já saíram', () => {
  const other = citingWith('Veio do #' + codeOf(present))
  assert.deepEqual(ids(citing(present, [present, other, make('a1:x3', { note: 'nada' })])), ['a1:x2'])
  assert.deepEqual(citing(present, [present, { ...other, removed: true }]), [])
})

test('a busca acha pelo nome do dono, pelo do banco e pelo começo do valor, do dia mais perto ao mais longe', () => {
  const from = make('a1:x0', { day: '2026-12-10' })
  const store = make('a1:x3', { day: '2026-12-01', cents: -121904, description: 'MAGALU', name: 'Geladeira' })
  const pharmacy = make('a1:x4', { day: '2026-12-09', cents: -1219, description: 'Farmácia' })
  const all = [from, present, store, pharmacy]
  const found = (typed: string) => ids(findCitable(typed, from, all))
  assert.deepEqual(found('geladeira'), ['a1:x3'])
  assert.deepEqual(found('magalu'), ['a1:x3'])
  assert.deepEqual(found('FARMACIA '), ['a1:x4'])
  for (const typed of ['1.219,04', '1219,04', '1219.04', 'R$ 1.219']) assert.deepEqual(found(typed), ['a1:x3'], typed)
  assert.deepEqual(found('12'), ['a1:x4', 'a1:x3'])
  assert.deepEqual(found(''), ['a1:x1', 'a1:x4', 'a1:x3'])
  assert.deepEqual(found('nada disso'), [])
  const many = Array.from({ length: 20 }, (_, index) => make('a1:m' + index))
  assert.equal(findCitable('', from, many).length, CITABLE_LIMIT)
})

test('no campo aparece o nome, e ele volta a ser o código ao guardar', () => {
  const note = `O resto saiu do #${codeOf(present)}, de dezembro.`
  const { parts, names } = readNote(citingWith(note), [present])
  assert.equal(typedNote(parts), 'O resto saiu do #Presente da Ana, de dezembro.')
  assert.equal(storedNote(typedNote(parts), names), note)
  // Renomeada, o texto acompanha.
  const renamed = readNote(citingWith(note), [{ ...present, name: 'Aniversário' }])
  assert.equal(typedNote(renamed.parts), 'O resto saiu do #Aniversário, de dezembro.')
  assert.equal(storedNote('#Presente da Anabela', names), '#Presente da Anabela')
  assert.equal(storedNote('#Presente', names), '#Presente')
  assert.equal(storedNote('sem citação', {}), 'sem citação')
})

test('citadas de mesmo nome continuam separadas pelo dia e, no mesmo dia, por um número', () => {
  const same = [
    make('a1:m1', { description: 'Mercado (1+1)' }),
    make('a1:m2', { description: 'Mercado (1+1)', day: '2026-12-19' }),
    make('a1:m3', { description: 'Mercado (1+1)', day: '2026-12-19' }),
    make('a1:m4', { description: 'Mercado (1+1)', day: '2026-12-19' }),
  ]
  const note = same.map((transaction) => '#' + codeOf(transaction)).join(' ')
  const { parts, names } = readNote(citingWith(note), same)
  assert.equal(
    typedNote(parts),
    '#Mercado (1+1) #Mercado (1+1) (19/12) #Mercado (1+1) (19/12, 2) #Mercado (1+1) (19/12, 3)',
  )
  assert.equal(storedNote(typedNote(parts), names), note)
})

test('um # ou espaços a mais no nome do banco não começam outra citação', () => {
  const odd = make('a1:o1', { description: 'PIX  #12\nLOJA' })
  const note = '#' + codeOf(odd)
  const { parts, names } = readNote(citingWith(note), [odd])
  assert.equal(typedNote(parts), '#PIX 12 LOJA')
  assert.equal(storedNote(typedNote(parts), names), note)
})

test('o que veio do formulário só vale se for de nome para código', () => {
  assert.deepEqual(parseCitedNames('{"Ana":"02ycz3a","Beto":"não","":"02ycz3a","Caio":7}'), { Ana: '02ycz3a' })
  for (const json of [undefined, '', 'null', '[', '7']) assert.deepEqual(parseCitedNames(json), {})
})
