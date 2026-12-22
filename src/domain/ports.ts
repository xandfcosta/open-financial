import type { Span } from './event-file.ts'
import type { Fact, LedgerEvent } from './events.ts'
import type { Account, Transaction } from './projection.ts'
import type { AccountSnapshot, AccountState } from './reconcile.ts'

export interface Ledger {
  /** Lê a conta, decide e grava eventos e projeção numa transação só. Devolve quantos eventos gravou. */
  record(accountId: string, decide: (current: AccountState) => Fact[]): Promise<number>
  accounts(): Promise<Account[]>
  recentTransactions(limit: number): Promise<Transaction[]>
  monthTransactions(month: string, accountId?: string): Promise<Transaction[]>
  events(): Promise<LedgerEvent[]>
  /** Este aparelho e o último evento que ele criou. */
  ownHead(): Promise<{ device: string; clock: number } | undefined>
  /** Eventos criados neste aparelho dentro do trecho, em ordem. */
  ownEvents(span: Span, limit: number): Promise<LedgerEvent[]>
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
  /** Endereço da tela de login. `silent` pede para renovar sem mostrar nada. */
  loginUrl(request: { state: string; silent: boolean; account?: string }): string
  readLogin(answer: string): DriveLogin
  accountEmail(token: string): Promise<string | undefined>
  /** Acha a pasta do app ou a cria, e devolve o ID dela. */
  openFolder(token: string): Promise<string>
  /** Nomes dos arquivos de eventos, de todos os aparelhos. */
  listEventFiles(token: string): Promise<string[]>
  /** Só cria: nenhum arquivo muda depois de enviado. */
  createEventFile(token: string, folderId: string, name: string, json: string): Promise<void>
}
/** O Drive não aceita mais este acesso, mesmo antes do prazo. */
export class DriveAccessRefused extends Error {}

export type DriveReport = { finishedAt?: number; problem?: string }
export interface DriveReports {
  last(): Promise<DriveReport | undefined>
  save(report: DriveReport): Promise<void>
}

export type SyncReport = { attemptedAt: number; finishedAt?: number; problems: string[] }
export interface SyncReports {
  last(): Promise<SyncReport | undefined>
  save(report: SyncReport): Promise<void>
}
