import type { EventFile, Span } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import type { Account, Transaction } from './projection.ts'
import type { AccountSnapshot, AccountState } from './reconcile.ts'
import type { Tag } from './tags.ts'

export interface Ledger {
  /** Lê a conta, decide e grava eventos e projeção numa transação só. Devolve quantos eventos gravou. */
  record(accountId: string, decide: (current: AccountState) => Fact[]): Promise<number>
  /**
   * Grava o que o dono mudou. Um comando repetido não grava de novo. Falso quando não havia o que mudar.
   */
  perform(
    command: { commandId: string; transactionId?: string },
    decide: (current: { transaction?: Transaction; tags: Tag[] }) => Fact[],
  ): Promise<boolean>
  /** As iniciais e as que o dono criou, em ordem alfabética. */
  tags(): Promise<Tag[]>
  transaction(transactionId: string): Promise<Transaction | undefined>
  accounts(): Promise<Account[]>
  recentTransactions(limit: number): Promise<Transaction[]>
  monthTransactions(month: string, accountId?: string): Promise<Transaction[]>
  events(): Promise<LedgerEvent[]>
  /** Quantos eventos há. O histórico só cresce, então o mesmo número é o mesmo estado. */
  size(): Promise<number>
  /** Os trechos que este aparelho tem por inteiro, de cada aparelho, inclusive dele mesmo. */
  heldSpans(): Promise<Map<string, Span[]>>
  /** Eventos que o aparelho `device` criou dentro do trecho, em ordem. */
  eventsOf(device: string, span: Span, limit: number): Promise<LedgerEvent[]>
  /** Junta ao histórico os eventos de outros aparelhos e refaz o que eles mudam. Repetidos são ignorados. */
  receive(files: EventFile[]): Promise<void>
}

export type BankCredential = { clientId: string; clientSecret: string; itemIds: string[] }
export type Connection = {
  institution: string
  /** Falso quando o banco não terminou a última atualização. */
  healthy: boolean
  accounts: AsyncIterable<AccountSnapshot>
}
export interface Bank {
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
export interface Drive {
  /** Há internet até o Google? Não usa o acesso do dono. */
  isReachable(): Promise<boolean>
  /** Endereço da tela de login. `silent` pede para renovar sem mostrar nada. */
  loginUrl(request: { state: string; silent: boolean; account?: string }): string
  readLogin(answer: string): DriveLogin
  accountEmail(token: string): Promise<string | undefined>
  /** Acha a pasta dos eventos do aparelho ou a cria, e devolve o ID dela. */
  openFolder(token: string, device: string): Promise<string>
  /** Os arquivos de eventos, de todos os aparelhos. */
  listEventFiles(token: string): Promise<{ id: string; name: string }[]>
  readEventFile(token: string, id: string): Promise<string>
  /** Só cria: nenhum arquivo muda depois de enviado. */
  createEventFile(token: string, folderId: string, name: string, json: string): Promise<void>
  /** Um ponto na história do Drive, para depois perguntar o que mudou desde ele. */
  newsMarker(token: string): Promise<string>
  /** Algum arquivo do app surgiu, mudou ou sumiu desde `marker`? */
  hasNews(token: string, marker: string): Promise<boolean>
}
/** O Drive não aceita mais este acesso, mesmo antes do prazo. */
export class DriveAccessRefused extends Error {}
/** O Drive está com problemas ou pediu para diminuir os pedidos. */
export class DriveOverloaded extends Error {}

export type DriveReport = {
  /** Fim da última troca em que receber e enviar deram certo. */
  finishedAt?: number
  problem?: string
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

export type SyncReport = {
  attemptedAt: number
  finishedAt?: number
  problems: string[]
  /** Ainda em andamento, ou interrompida antes do fim. */
  unfinished?: boolean
}
export interface SyncReports {
  last(): Promise<SyncReport | undefined>
  save(report: SyncReport): Promise<void>
}
