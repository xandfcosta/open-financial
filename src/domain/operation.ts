import type { Transaction } from './projection.ts'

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

/** O que o banco diz agora e o app ainda não sabia. O que ele deixou de dizer continua valendo. */
export function newOperation(known: Operation | undefined, told: Operation | undefined): Operation | undefined {
  const operation = told?.operation ?? known?.operation
  const counterparty = told?.counterparty ?? known?.counterparty
  if (operation === known?.operation && counterparty === known?.counterparty) return
  return { operation, counterparty }
}

const INVESTMENT = ['APLICACAO_FINANCEIRA', 'RESGATE_APLIC_FINANCEIRA']

/** Aplicação ou resgate. Só o sinal diz qual: há banco que manda a aplicação com o tipo do resgate. */
export const isInvestmentOperation = ({ operation = '' }: Transaction) => INVESTMENT.includes(operation)

/** O tipo não diz nada do que a transação é: ausente, ou o "outros" que os bancos usam para quase tudo. */
export const isVagueOperation = ({ operation = 'OUTROS' }: Transaction) => operation === 'OUTROS'
