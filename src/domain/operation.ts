import type { AnyTransaction } from './projection.ts'

/** O que o banco informou de como o dinheiro andou. Ausente é o que ele não disse. */
export type Operation = {
  /** O tipo, como o banco o escreve: `PIX`, `RESGATE_APLIC_FINANCEIRA`. */
  operation?: string
  /** Quem pagou o que entrou, ou recebeu o que saiu. */
  counterparty?: string
}

/** O nome sem CPF nem CNPJ, inteiro ou em parte, que alguns bancos põem junto dele. "99 Tecnologia" continua igual. */
export function withoutDocument(name: string) {
  const isDocument = (piece: string) => piece.replace(/\D/g, '').length >= 6
  return name
    .replace(/[\d*][\d*./-]*/g, (piece) => (isDocument(piece) ? ' ' : piece))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Com pontuação, inteiro, só o começo do CNPJ ou escondido em parte, como o banco escreve. */
const WRITTEN_DOCUMENT =
  /(?<![\d*.])([\d*]{3}\.[\d*]{3}\.[\d*]{3}-[\d*]{2}|[\d*]{2}\.\d{3}\.\d{3}(\/\d{4}-\d{2})?)(?![\d*,.])/

/** Os dois últimos algarismos do CPF e do CNPJ saem dos outros. Num contrato ou num horário, quase nunca batem. */
function isBareDocument(number: string) {
  if (/^(\d)\1*$/.test(number)) return false
  const digits = [...number].map(Number)
  // No CNPJ, os pesos recomeçam depois do 9.
  const cycle = digits.length === 14 ? 8 : 10
  const isRight = (at: number) => {
    const sum = digits.slice(0, at).reduce((all, digit, index) => all + digit * (((at - 1 - index) % cycle) + 2), 0)
    return digits[at] === ((sum * 10) % 11) % 10
  }
  return isRight(digits.length - 2) && isRight(digits.length - 1)
}

/** O texto traz um CPF ou um CNPJ. Data, valor e outros números não contam. */
export const hasDocument = (text: string) =>
  WRITTEN_DOCUMENT.test(text) || (text.match(/(?<!\d)(\d{11}|\d{14})(?!\d)/g) ?? []).some(isBareDocument)

/** O que o banco diz agora e o app ainda não sabia. O que ele deixou de dizer continua valendo. */
export function newOperation(known: Operation | undefined, told: Operation | undefined): Operation | undefined {
  const operation = told?.operation ?? known?.operation
  const counterparty = told?.counterparty ?? known?.counterparty
  if (operation === known?.operation && counterparty === known?.counterparty) return
  return { operation, counterparty }
}

const INVESTMENT = ['APLICACAO_FINANCEIRA', 'RESGATE_APLIC_FINANCEIRA']

/** Aplicação ou resgate. Só o sinal diz qual: há banco que manda a aplicação com o tipo do resgate. */
export const isInvestmentOperation = ({ operation = '' }: AnyTransaction) => INVESTMENT.includes(operation)

/** O tipo não diz nada do que a transação é: ausente, ou o "outros" que os bancos usam para quase tudo. */
export const isVagueOperation = ({ operation = 'OUTROS' }: AnyTransaction) => operation === 'OUTROS'
