import { isInvestmentOperation, isVagueOperation } from '../../domain/operation.ts'
import type { Transaction } from '../../domain/projection.ts'

const LABELS: Record<string, string> = {
  PIX: 'Pix',
  TED: 'TED',
  DOC: 'DOC',
  TRANSFERENCIA_MESMA_INSTITUICAO: 'Transferência no mesmo banco',
  BOLETO: 'Boleto',
  CONVENIO_ARRECADACAO: 'Conta ou imposto',
  PACOTE_TARIFA_SERVICOS: 'Pacote de tarifas',
  TARIFA_SERVICOS_AVULSOS: 'Tarifa',
  FOLHA_PAGAMENTO: 'Folha de pagamento',
  DEPOSITO: 'Depósito',
  SAQUE: 'Saque',
  CARTAO: 'Cartão',
  ENCARGOS_JUROS_CHEQUE_ESPECIAL: 'Juros do cheque especial',
  RENDIMENTO_APLIC_FINANCEIRA: 'Rendimento de aplicação',
  PORTABILIDADE_SALARIO: 'Portabilidade de salário',
  OPERACAO_CREDITO: 'Empréstimo ou crédito',
}

/** Vazio quando o banco não disse nada de útil. O tipo que o app não conhece aparece como veio, mais legível. */
export function operationLabel(transaction: Transaction) {
  const { operation = '', cents } = transaction
  if (isVagueOperation(transaction)) return ''
  if (isInvestmentOperation(transaction)) return cents < 0 ? 'Aplicação' : 'Resgate de aplicação'
  const words = operation.replaceAll('_', ' ').toLocaleLowerCase('pt-BR')
  return LABELS[operation] ?? words.charAt(0).toLocaleUpperCase('pt-BR') + words.slice(1)
}
