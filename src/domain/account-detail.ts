import { isDay } from './day.ts'

const isCents = (value: unknown) => Number.isSafeInteger(value)
const isText = (value: unknown) => typeof value === 'string'
const isDate = (value: unknown) => typeof value === 'string' && isDay(value)

/** O que o banco pode informar de uma conta, com a conferência de cada campo. Dinheiro em centavos, na moeda dela. */
const CHECKS = {
  /** O conector do Pluggy que tem o logo do banco. */
  connector: (value: unknown) => typeof value === 'string' && /^\d{1,6}$/.test(value),
  /** Os quatro últimos números do cartão. */
  lastDigits: (value: unknown) => typeof value === 'string' && /^\d{4}$/.test(value),
  creditLimit: isCents,
  availableLimit: isCents,
  minimumPayment: isCents,
  dueDay: isDate,
  closeDay: isDate,
  brand: isText,
  level: isText,
  blocked: isCents,
  invested: isCents,
  overdraftLimit: isCents,
  overdraftUsed: isCents,
}
type Field = keyof typeof CHECKS
type AmountField =
  'creditLimit' | 'availableLimit' | 'minimumPayment' | 'blocked' | 'invested' | 'overdraftLimit' | 'overdraftUsed'
/** Campo ausente é o que o banco não informou, o que é diferente de zero. */
export type AccountDetail = { [F in Field]?: F extends AmountField ? number : string }
const FIELDS = Object.keys(CHECKS) as Field[]

export const isField = (field: Field, value: unknown) => CHECKS[field](value)

export const isAccountDetail = (value: unknown): value is AccountDetail =>
  typeof value === 'object' &&
  value !== null &&
  FIELDS.every((field) => {
    const known = (value as Record<string, unknown>)[field]
    return known === undefined || isField(field, known)
  })

/** Só os campos informados e válidos: um valor estranho do banco não pode impedir a leitura do resto. */
export const cleanDetail = (raw: { [F in Field]?: unknown }): AccountDetail =>
  Object.fromEntries(FIELDS.flatMap((field) => (isField(field, raw[field]) ? [[field, raw[field]]] : [])))

export const isSameDetail = (a: AccountDetail, b: AccountDetail) => FIELDS.every((field) => a[field] === b[field])
