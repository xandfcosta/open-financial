import { daysApart } from './day.ts'
import { nameOf } from './edits.ts'
import type { AnyTransaction, StoredTransaction, Transaction } from './projection.ts'
import { comparable } from './text.ts'

const CODE_LENGTH = 7
const CODE = `[0-9a-z]{${CODE_LENGTH}}`
const CODES = new RegExp(`#(${CODE})(?![\\p{L}\\p{N}])`, 'giu')

/** O resumo cyrb53, de 53 bits. Não protege nada: só espalha bem os códigos. */
function digest(text: string) {
  let high = 0xdeadbeef
  let low = 0x41c6ce57
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0
    high = Math.imul(high ^ point, 2654435761)
    low = Math.imul(low ^ point, 1597334677)
  }
  high = Math.imul(high ^ (high >>> 16), 2246822507) ^ Math.imul(low ^ (low >>> 13), 3266489909)
  low = Math.imul(low ^ (low >>> 16), 2246822507) ^ Math.imul(high ^ (high >>> 13), 3266489909)
  return 4294967296 * (2097151 & low) + (high >>> 0)
}

/**
 * O código curto que cita a transação numa descrição. Sai do ID que ela tem no banco, sem a conta, que ganha outro ID
 * quando o banco é reconectado. Mudá-lo quebraria as citações que o dono já escreveu.
 */
export function codeOf(transaction: AnyTransaction) {
  const known = knownCodes.get(transaction)
  if (known) return known
  const { transactionId } = transaction
  const code = digest(transactionId.slice(transactionId.indexOf(':') + 1))
    .toString(36)
    .padStart(CODE_LENGTH, '0')
    .slice(-CODE_LENGTH)
  knownCodes.set(transaction, code)
  return code
}
/** Achar cada citada compara o código de todas. Guardado, ele se calcula uma vez por leitura. */
const knownCodes = new WeakMap<AnyTransaction, string>()

/** A que ficou no lugar da que saiu, por o dono as ter juntado ou por o banco a ter mandado de novo. */
function replacementOf(gone: StoredTransaction, all: StoredTransaction[]) {
  const passed = new Set<string>()
  let current: StoredTransaction | undefined = gone
  while (current?.removed && !passed.has(current.transactionId)) {
    const { transactionId }: StoredTransaction = current
    passed.add(transactionId)
    current = all.find(({ mergedWith, previousId }) => mergedWith === transactionId || previousId === transactionId)
  }
  return current?.removed ? undefined : current
}

/** `all` tem também as removidas. A juntada leva à que ficou, e a que o banco tirou continua dizendo qual era. */
function transactionWith(code: string, all: StoredTransaction[]) {
  const found = all.filter((transaction) => codeOf(transaction) === code)
  const present = found.filter(({ removed }) => !removed)
  if (!present.length) {
    const [gone] = found
    return gone && (replacementOf(gone, all) ?? gone)
  }
  // Com o banco reconectado, a mesma pode estar nas duas contas. Se são outras, o app não adivinha.
  if (present.some(({ cents }) => cents !== present[0].cents)) return
  return present.sort((a, b) => (a.transactionId < b.transactionId ? -1 : 1))[0]
}

/** De cada nome que aparece na descrição para o código que ele representa. */
export type CitedNames = Record<string, string>

/** Como a citada aparece no texto. Se outra já usa o nome dela, o dia as separa e, no mesmo dia, um número. */
export function citedName(transaction: AnyTransaction, code: string, taken: CitedNames) {
  // Um `#` no nome começaria outra citação.
  const name = nameOf(transaction)
    .replace(/[#\s]+/g, ' ')
    .trim()
  const day = transaction.day.slice(8) + '/' + transaction.day.slice(5, 7)
  const isFree = (wanted: string) => !Object.hasOwn(taken, wanted) || taken[wanted] === code
  if (isFree(name)) return name
  if (isFree(`${name} (${day})`)) return `${name} (${day})`
  let number = 2
  while (!isFree(`${name} (${day}, ${number})`)) number++
  return `${name} (${day}, ${number})`
}

export type NotePart = string | { name: string; transaction: StoredTransaction }

/** A descrição com o nome de cada citada no lugar do código. O código que não é de nenhuma continua sendo só texto. */
export function readNote({ transactionId, note = '' }: AnyTransaction, all: StoredTransaction[]) {
  const parts: NotePart[] = []
  const names: CitedNames = {}
  let end = 0
  for (const match of note.matchAll(CODES)) {
    const code = match[1].toLowerCase()
    const transaction = transactionWith(code, all)
    if (!transaction || transaction.transactionId === transactionId) continue
    const name = citedName(transaction, code, names)
    names[name] = code
    parts.push(note.slice(end, match.index), { name, transaction })
    end = match.index + match[0].length
  }
  parts.push(note.slice(end))
  return { parts: parts.filter((part) => part !== ''), names }
}

/** O texto do campo: a citada é `#` e o nome dela. */
export const typedNote = (parts: NotePart[]) =>
  parts.map((part) => (typeof part === 'string' ? part : '#' + part.name)).join('')

/** O contrário de `typedNote`: devolve os códigos. O nome que o dono mudou no meio vira só texto. */
export function storedNote(typed: string, names: CitedNames) {
  // O maior antes: "Mercado (19/12)" também começa com "Mercado".
  const known = Object.keys(names)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  if (!known.length) return typed
  return typed.replace(new RegExp(`#(${known.join('|')})(?![\\p{L}\\p{N}])`, 'gu'), (_, name) => '#' + names[name])
}

/** Confere o que veio do formulário. */
export function parseCitedNames(json = ''): CitedNames {
  try {
    const found = Object.entries(JSON.parse(json || '{}'))
    return Object.fromEntries(found.filter((entry): entry is [string, string] => Boolean(entry[0]) && isCode(entry[1])))
  } catch {
    return {}
  }
}
const isCode = (value: unknown) => typeof value === 'string' && new RegExp(`^${CODE}$`).test(value)

/** As que citam esta na descrição delas. */
export const citing = (transaction: AnyTransaction, all: StoredTransaction[]) =>
  all.filter(
    (other) =>
      !other.removed &&
      other.note?.includes('#') &&
      readNote(other, all).parts.some(
        (part) => typeof part !== 'string' && part.transaction.transactionId === transaction.transactionId,
      ),
  )

/** "1.219,04", "1219,04" e "1219.04" são o mesmo valor. Vazio se não é um valor. */
function typedAmount(typed: string) {
  const amount = typed.replace(/^r\$\s*/i, '')
  if (!/^\d[\d.,]*$/.test(amount)) return ''
  return amount.replace(/\.(?=\d{1,2}$)/, ',').replaceAll('.', '')
}

export const CITABLE_LIMIT = 6

/** As que o dono pode citar pelo que digitou, pelo nome ou pelo começo do valor. Primeiro, as de dia mais perto. */
export function findCitable(typed: string, from: Transaction, transactions: Transaction[]) {
  const wanted = comparable(typed)
  const amount = typedAmount(typed.trim())
  const matches = (transaction: AnyTransaction) =>
    [nameOf(transaction), transaction.description].some((name) => comparable(name).includes(wanted)) ||
    (amount !== '' && (Math.abs(transaction.cents) / 100).toFixed(2).replace('.', ',').startsWith(amount))
  const days = ({ day }: AnyTransaction) => daysApart(day, from.day)
  return transactions
    .filter((transaction) => transaction.transactionId !== from.transactionId && matches(transaction))
    .sort((a, b) => days(a) - days(b))
    .slice(0, CITABLE_LIMIT)
}
