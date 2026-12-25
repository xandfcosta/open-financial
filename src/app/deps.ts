import type {
  Bank,
  BankCredential,
  BankLogos,
  Drive,
  DriveReports,
  Ledger,
  Preferences,
  Secrets,
  SyncReports,
} from '../domain/ports.ts'

/** De qual build o app saiu. O id muda a cada build, mesmo no mesmo commit. */
export type AppVersion = { id: string; builtAt: number; commit: string }

export type Deps = {
  ledger: Ledger
  bank: Bank
  logos: BankLogos
  /** Ausente quando o app foi gerado sem o Client ID do Google. */
  drive?: Drive
  driveReports: DriveReports
  secrets: Secrets
  reports: SyncReports
  preferences: Preferences
  now: () => number
  /** Falso quando o aparelho sabe que está sem rede. Verdadeiro não garante internet. */
  isOnline: () => boolean
  /** O navegador prometeu não apagar os dados por falta de espaço? */
  isStoragePersistent: () => Promise<boolean>
  /** Apaga deste aparelho os dados, os acessos e a identidade dele. */
  eraseDevice: () => Promise<void>
  /** A versão que está rodando. */
  version: AppVersion
  /** A versão publicada no site. Ausente quando ele não responde. */
  latestVersion: () => Promise<AppVersion | undefined>
  /** Há uma versão nova esperando esta terminar o que está fazendo? */
  isUpdateWaiting: () => boolean
  /** Busca a versão publicada. Quando ela assume, a página recarrega sozinha. */
  updateApp: () => Promise<unknown>
  /** Só existe em desenvolvimento: lê o .env pelo servidor local. */
  readDevCredential?: () => Promise<BankCredential | undefined>
}
