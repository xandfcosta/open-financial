import type { Bank, BankCredential, Drive, DriveReports, Ledger, Secrets, SyncReports } from '../domain/ports.ts'

export type Deps = {
  ledger: Ledger
  bank: Bank
  /** Ausente quando o app foi gerado sem o Client ID do Google. */
  drive?: Drive
  driveReports: DriveReports
  secrets: Secrets
  reports: SyncReports
  now: () => number
  /** Falso quando o aparelho sabe que está sem rede. Verdadeiro não garante internet. */
  isOnline: () => boolean
  /** O navegador prometeu não apagar os dados por falta de espaço? */
  isStoragePersistent: () => Promise<boolean>
  /** Apaga deste aparelho os dados, os acessos e a identidade dele. */
  eraseDevice: () => Promise<void>
  /** Só existe em desenvolvimento: lê o .env pelo servidor local. */
  readDevCredential?: () => Promise<BankCredential | undefined>
}
