import type { Bank, BankCredential, Ledger, Secrets, SyncReports } from '../domain/ports.ts'

export type Deps = {
  ledger: Ledger
  bank: Bank
  secrets: Secrets
  reports: SyncReports
  now: () => number
  /** O navegador prometeu não apagar os dados por falta de espaço? */
  isStoragePersistent: () => Promise<boolean>
  /** Só existe em desenvolvimento: lê o .env pelo servidor local. */
  readDevCredential?: () => Promise<BankCredential | undefined>
}
