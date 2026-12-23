import type { Fact } from './events.ts'
import type { Transaction } from './projection.ts'

export type Tag = { tagId: string; name: string }

/** Existem em todo aparelho sem precisar de evento. O nome pode mudar; o ID, nunca: os eventos apontam para ele. */
const INITIAL_TAGS: Tag[] = [
  { tagId: 'food', name: 'Alimentação' },
  { tagId: 'transport', name: 'Transporte' },
  { tagId: 'bills', name: 'Contas' },
  { tagId: 'education', name: 'Educação' },
  { tagId: 'investment', name: 'Investimento' },
  { tagId: 'leisure', name: 'Lazer' },
  { tagId: 'health', name: 'Saúde' },
  { tagId: 'clothing', name: 'Vestuário' },
]
export const TAG_NAME_LIMIT = 40

export const allTags = (created: Tag[]) =>
  [...INITIAL_TAGS, ...created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')
const comparable = (name: string) => cleanName(name).toLocaleLowerCase('pt-BR')

/** Vazio quando o nome não serve ou já existe. */
export function createTag(tags: Tag[], typedName: string): Fact[] {
  const name = cleanName(typedName)
  if (!name || name.length > TAG_NAME_LIMIT) return []
  if (tags.some((tag) => comparable(tag.name) === comparable(name))) return []
  // O ID vem do nome: a mesma tag criada em dois aparelhos sem conversar vira uma só.
  return [{ type: 'TagCreated', tagId: 'custom:' + comparable(name), name }]
}

/** Marca, troca ou, com `null`, tira a tag. Vazio quando nada muda ou algo não existe. */
export function setTag(tags: Tag[], transaction: Transaction | undefined, tagId: string | null): Fact[] {
  if (!transaction || (transaction.tagId ?? null) === tagId) return []
  if (tagId !== null && !tags.some((tag) => tag.tagId === tagId)) return []
  const { transactionId, accountId } = transaction
  return [{ type: 'TagSet', transactionId, accountId, tagId }]
}
