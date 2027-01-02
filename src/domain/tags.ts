import type { Fact } from './events.ts'
import type { StoredTransaction } from './projection.ts'

export const TAG_COLORS = [
  'orange',
  'mustard',
  'brown',
  'teal',
  'sky',
  'blue',
  'violet',
  'grape',
  'pink',
  'gray',
] as const
export type TagColor = (typeof TAG_COLORS)[number]
export type Tag = { tagId: string; name: string; color: TagColor }
/** Uma tag do dono, como os eventos a contam. A cor falta nas de antes de existir cor. */
export type CreatedTag = { tagId: string; name: string; color?: string }

/** Existem em todo aparelho sem precisar de evento. O nome pode mudar; o ID, nunca: os eventos apontam para ele. */
const INITIAL_TAGS: Tag[] = [
  { tagId: 'food', name: 'Alimentação', color: 'orange' },
  { tagId: 'transport', name: 'Transporte', color: 'blue' },
  { tagId: 'bills', name: 'Contas', color: 'gray' },
  { tagId: 'education', name: 'Educação', color: 'mustard' },
  { tagId: 'investment', name: 'Investimento', color: 'violet' },
  { tagId: 'leisure', name: 'Lazer', color: 'pink' },
  { tagId: 'health', name: 'Saúde', color: 'teal' },
  { tagId: 'clothing', name: 'Vestuário', color: 'brown' },
]
export const TAG_NAME_LIMIT = 40

export const isTagColor = (color: string | undefined): color is TagColor => TAG_COLORS.some((known) => known === color)

/** Sai do ID, para ser a mesma em todo aparelho. */
function defaultColor(tagId: string): TagColor {
  const sum = [...tagId].reduce((total, letter) => total + (letter.codePointAt(0) ?? 0), 0)
  return TAG_COLORS[sum % TAG_COLORS.length] ?? 'gray'
}
const withColor = ({ tagId, name, color }: CreatedTag): Tag => ({
  tagId,
  name,
  color: isTagColor(color) ? color : defaultColor(tagId),
})

export const allTags = (created: CreatedTag[]): Tag[] =>
  [...INITIAL_TAGS, ...created.map(withColor)].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ')
const comparable = (name: string) => cleanName(name).toLocaleLowerCase('pt-BR')

/** Vazio quando o nome não serve ou já existe. */
export function createTag(tags: Tag[], typedName: string, color: TagColor): Fact[] {
  const name = cleanName(typedName)
  if (!name || name.length > TAG_NAME_LIMIT) return []
  if (tags.some((tag) => comparable(tag.name) === comparable(name))) return []
  // O ID vem do nome: a mesma tag criada em dois aparelhos sem conversar vira uma só.
  const tagId = 'custom:' + comparable(name)
  return [
    { type: 'TagCreated', tagId, name },
    { type: 'TagColorSet', tagId, color },
  ]
}

/**
 * Marca, troca ou, com `null`, tira a tag. Vazio quando nada muda ou algo não existe. Sem tag não há divisão, e a parte
 * que já ia para a tag nova se junta a ela.
 */
export function setTag(tags: Tag[], transaction: StoredTransaction | undefined, tagId: string | null): Fact[] {
  if (!transaction || (transaction.tagId ?? null) === tagId) return []
  if (tagId !== null && !tags.some((tag) => tag.tagId === tagId)) return []
  const { transactionId, accountId, split = [] } = transaction
  const facts: Fact[] = [{ type: 'TagSet', transactionId, accountId, tagId }]
  const parts = tagId === null ? [] : split.filter((part) => part.tagId !== tagId)
  if (parts.length < split.length) facts.push({ type: 'TransactionSplit', transactionId, accountId, parts })
  return facts
}
