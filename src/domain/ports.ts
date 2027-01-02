import type { Budgets } from './budgets.ts'
import type { BankNames } from './chosen-names.ts'
import type { EventFile, Span } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import type { BankInvestments, Investments } from './investments.ts'
import type { Account, StoredTransaction, Transaction } from './projection.ts'
import type { AccountSnapshot, AccountState } from './reconcile.ts'
import type { RecurringChoices } from './recurring.ts'
import type { Tag } from './tags.ts'

export interface Ledger {
  /** Lê a conta, decide e grava eventos e projeção numa transação só. Devolve quantos eventos gravou. */
  record(accountId: string, decide: (current: AccountState) => Fact[]): Promise<number>
  /** Como `record`, para as aplicações de uma conexão, que não são de nenhuma conta. */
  recordInvestments(decide: (current: Investments) => Fact[]): Promise<number>
  /**
   * Grava o que o dono mudou. Um comando repetido não grava de novo. Falso quando não havia o que mudar.
   */
  perform(
    command: { commandId: string; transactionId?: string; otherTransactionId?: string },
    decide: (current: {
      transaction?: StoredTransaction
      otherTransaction?: StoredTransaction
      accounts: Account[]
      tags: Tag[]
      bankNames: BankNames
      budgets: Budgets
      recurring: RecurringChoices
    }) => Fact[],
  ): Promise<boolean>
  /** As iniciais e as que o dono criou, em ordem alfabética. */
  tags(): Promise<Tag[]>
  /** Como está gravada: sem dizer se é dinheiro que só mudou de lugar. */
  transaction(transactionId: string): Promise<StoredTransaction | undefined>
  /** Com os nomes que vieram do Pluggy. Os que o dono escolheu estão em `bankNames` e em `chosenName`. */
  accounts(): Promise<Account[]>
  bankNames(): Promise<BankNames>
  budgets(): Promise<Budgets>
  /** O que o dono disse que se repete todo mês, ou que não. */
  recurring(): Promise<RecurringChoices>
  /** Com o nome de banco que veio do Pluggy, como as contas. */
  investments(): Promise<Investments>
  /** Todas as que o banco ainda mostra, da mais nova para a mais antiga, com as marcas de `markTransactions`. */
  transactions(): Promise<Transaction[]>
  /** Todas como estão gravadas, também as que o banco tirou ou o dono apagou. */
  storedTransactions(): Promise<StoredTransaction[]>
  events(): Promise<LedgerEvent[]>
  /** Quantos eventos há. O histórico só cresce, então o mesmo número é o mesmo estado. */
  size(): Promise<number>
  /** A identidade deste aparelho. Ausente antes do primeiro evento dele. */
  ownDevice(): Promise<string | undefined>
  /** Os trechos que este aparelho tem por inteiro, de cada aparelho, inclusive dele mesmo. */
  heldSpans(): Promise<Map<string, Span[]>>
  /** Eventos que o aparelho `device` criou dentro do trecho, em ordem. */
  eventsOf(device: string, span: Span, limit: number): Promise<LedgerEvent[]>
  /** Junta ao histórico os eventos do Drive ou de um arquivo importado e refaz o que eles mudam. Repetidos são ignorados. */
  receive(files: EventFile[]): Promise<void>
}

export type BankKey = { clientId: string; clientSecret: string }
/** A chave e as conexões que o dono adicionou. Sem nenhuma, a chave vale, mas não há o que ler. */
export type BankCredential = BankKey & { itemIds: string[] }
export type Connection = {
  institution: string
  /** Falso quando o banco não terminou a última atualização. */
  healthy: boolean
  /** Quando o Pluggy buscou os dados no banco pela última vez. Ausente se ele não informou. */
  updatedAt?: number
  /** Quando a autorização do banco vence. Ausente se ela não vence ou se o Pluggy não informou. */
  authorizedUntil?: number
  accounts: AsyncIterable<AccountSnapshot>
  /** Ausente quando o banco não terminou de atualizar ou não informa investimentos: não prova que não há nenhum. */
  investments(): Promise<BankInvestments | undefined>
}
export interface Bank {
  /** Confere a chave. Falha com o motivo se ela não servir, e aí a sessão que havia continua valendo. */
  authenticate(key: BankKey): Promise<void>
  /** Confere a conexão. As contas só são lidas quando alguém as percorre. */
  open(credential: BankCredential, connectionId: string): Promise<Connection>
  /** Apaga o que guardou para não se autenticar a cada pedido. */
  forgetSession(): Promise<void>
}

/** Guarda segredos cifrados neste aparelho. */
export interface Secrets {
  has(name: string): Promise<boolean>
  read(name: string): Promise<string | undefined>
  save(name: string, text: string): Promise<void>
  forget(name: string): Promise<void>
}

/** Resposta do login no Drive. `state` diz a qual pedido ela responde. */
export type DriveLogin = { state: string | null } & ({ token: string; lifetimeMs: number } | { refusal: string })
export type DriveAccount = { email: string; name?: string }
export interface Drive {
  /** Há internet até o Google? Não usa o acesso do dono. */
  isReachable(): Promise<boolean>
  /** De onde vem a tela de login: o único site que o app aceita dentro de uma página dele. */
  loginOrigin: string
  /** Endereço da tela de login. `silent` pede para renovar sem mostrar nada, e `choose`, para escolher a conta. */
  loginUrl(request: { state: string; silent: boolean; choose?: boolean; account?: string }): string
  readLogin(answer: string): DriveLogin
  account(token: string): Promise<DriveAccount | undefined>
  /** Onde o dono vê a pasta do app. Ausente se ela ainda não existe. */
  folderUrl(token: string): Promise<string | undefined>
  /** Acha a pasta dos eventos do aparelho ou a cria, e devolve o ID dela. */
  openFolder(token: string, device: string): Promise<string>
  /** Os arquivos de eventos, de todos os aparelhos. */
  listEventFiles(token: string): Promise<{ id: string; name: string }[]>
  readEventFile(token: string, id: string): Promise<string>
  /** Só cria, e devolve o ID: nenhum arquivo muda depois de enviado. */
  createEventFile(token: string, folderId: string, name: string, json: string): Promise<string>
  /** Manda para a lixeira do Drive, de onde o dono ainda pode recuperar. */
  trashEventFile(token: string, id: string): Promise<void>
  /** Um ponto na história do Drive, para depois perguntar o que mudou desde ele. */
  newsMarker(token: string): Promise<string>
  /** Algum arquivo do app surgiu, mudou ou sumiu desde `marker`? */
  hasNews(token: string, marker: string): Promise<boolean>
}
/** O Pluggy não aceita a chave do dono. */
export class BankKeyRefused extends Error {}
/** O Drive não aceita mais este acesso, mesmo antes do prazo. */
export class DriveAccessRefused extends Error {}
/** O Google recusa o app, e não só o acesso: renovar não resolve. */
export class DriveAppRefused extends Error {}
/** O Drive está com problemas ou pediu para diminuir os pedidos. */
export class DriveOverloaded extends Error {}

export type DriveReport = {
  /** Fim da última troca em que receber e enviar deram certo. */
  finishedAt?: number
  problem?: string
  /** O Google recusou o próprio app. Vale até uma troca dar certo ou o dono conectar de novo. */
  isRefused?: boolean
  /** Por que a última ida ao Google não deu acesso. Vale até uma dar certo. */
  loginProblem?: string
  /** O app já tentou renovar o acesso sozinho desde que o Drive o aceitou. De novo, só com um toque. */
  renewalTried?: boolean
  /**
   * Quando nada ficou pendente: até onde a história do Drive foi vista e o que este aparelho
   * tinha. Se nenhum dos dois mudou, não há o que trocar.
   */
  settled?: { marker: string; held: string }
  /** Os trechos que o Drive tinha na última vez que se viu. O que está aqui e não neles ainda falta enviar. */
  delivered?: [device: string, spans: Span[]][]
  /** Até quando as trocas automáticas esperam, depois de o Drive reclamar. */
  pause?: { until: number; ms: number }
}
export interface DriveReports {
  last(): Promise<DriveReport | undefined>
  save(report: DriveReport): Promise<void>
}

/** Como foi a última leitura de uma conexão. */
export type ConnectionReport = {
  /** A última vez em que o app leu o banco ou viu que ele não tinha mudado. */
  readAt?: number
  /** O `updatedAt` da conexão na última leitura completa. */
  bankUpdatedAt?: number
  /** A versão do app que a leu. Uma mais nova pode buscar o que esta não buscava. */
  readBy?: string
  authorizedUntil?: number
  problem?: string
}
export type SyncReport = {
  attemptedAt: number
  finishedAt?: number
  /** A versão do app que a fez. Ausente nos relatórios de antes deste campo. */
  appVersion?: string
  problems: string[]
  /** O Pluggy recusou a chave, e nenhum banco foi lido. */
  isKeyRefused?: boolean
  /** Por conexão. Ausente nos relatórios de antes deste campo. */
  connections?: Record<string, ConnectionReport>
  /** Ainda em andamento, ou interrompida antes do fim. */
  unfinished?: boolean
}
export interface SyncReports {
  last(): Promise<SyncReport | undefined>
  save(report: SyncReport): Promise<void>
}

export interface BankLogos {
  /** O SVG do logo. Baixado uma vez e guardado no aparelho. Ausente se nunca se conseguiu baixar. */
  read(connector: string): Promise<string | undefined>
}

export const LOOKS = ['system', 'light', 'dark'] as const
/** A aparência do app. `system` acompanha o aparelho. */
export type Look = (typeof LOOKS)[number]
/** O que o dono escolheu só para este aparelho. */
export interface Preferences {
  look(): Promise<Look>
  saveLook(look: Look): Promise<void>
}
