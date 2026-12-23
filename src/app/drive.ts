import type { Span } from '../domain/event-file.ts'
import type { Drive, DriveReport, DriveReports, Ledger, Secrets } from '../domain/ports.ts'

const STATE = 'drive.state'
const ACCESS = 'drive.access'
const ACCOUNT = 'drive.account'
// Folga para o acesso não vencer no meio de um envio.
const MARGIN_MS = 60_000

type Access = { token: string; expiresAt: number }
type DriveDeps = { drive: Drive; secrets: Secrets; now: () => number }
/** O que receber e enviar eventos precisam. */
export type ExchangeDeps = DriveDeps & { driveReports: DriveReports; ledger: Ledger }
export type ConnectedDrive = { connected: true; expired: boolean; account?: string }
export type DriveStatus = { connected: false } | ConnectedDrive

/** O que o Drive tinha. Os relatórios de antes deste campo só dizem isso quando nada ficou pendente. */
export const deliveredSpans = ({ delivered, settled }: DriveReport = {}): [string, Span[]][] =>
  delivered ?? JSON.parse(settled?.held ?? '[]')

export async function driveStatus({ secrets, now }: Omit<DriveDeps, 'drive'>): Promise<DriveStatus> {
  const [access, account] = await Promise.all([secrets.read(ACCESS), secrets.read(ACCOUNT)])
  if (!access) return { connected: false }
  return { connected: true, expired: (JSON.parse(access) as Access).expiresAt <= now(), account }
}

/** O acesso, se ainda estiver no prazo. */
export async function readToken({ secrets, now }: Omit<DriveDeps, 'drive'>) {
  const access = JSON.parse((await secrets.read(ACCESS)) ?? 'null') as Access | null
  return access && access.expiresAt > now() ? access.token : undefined
}

/** Trata como vencido o acesso que o Google recusou, para o app oferecer a renovação. Um mais novo continua valendo. */
export async function expireAccess(secrets: Secrets, token: string) {
  const access = JSON.parse((await secrets.read(ACCESS)) ?? 'null') as Access | null
  if (access?.token === token) await secrets.save(ACCESS, JSON.stringify({ token: '', expiresAt: 0 } satisfies Access))
}

/** `silent` não mostra tela do Google. `returnTo` é a tela que pediu a renovação; sem ela, a volta é aos Ajustes. */
type LoginRequest = { silent: boolean; returnTo?: string }
type PendingLogin = { state: string; returnTo?: string }

/** Vale sair do app para renovar o acesso sem ninguém pedir? Uma recusa encerra as tentativas. */
export async function shouldRenewAlone({ drive, driveReports, ...deps }: ExchangeDeps) {
  const status = await driveStatus(deps)
  if (!status.connected || !status.expired || (await driveReports.last())?.renewalTried) return false
  // Sem internet, o navegador trocaria o app por uma página de erro.
  return drive.isReachable()
}

/** Devolve o endereço do login. Só a renovação indica a conta: conectar de novo permite trocá-la. */
export async function startLogin(
  { drive, driveReports, secrets }: Omit<ExchangeDeps, 'ledger'>,
  { silent, returnTo }: LoginRequest,
) {
  const state = crypto.randomUUID()
  await secrets.save(STATE, JSON.stringify({ state, returnTo } satisfies PendingLogin))
  // Anotado antes de sair: se o Google não responder, voltar ao app não recomeça tudo.
  if (silent && returnTo) await driveReports.save({ ...(await driveReports.last()), renewalTried: true })
  const isRenewal = silent || Boolean(returnTo)
  return drive.loginUrl({ state, silent, account: isRenewal ? await secrets.read(ACCOUNT) : undefined })
}

/** Guarda o acesso que o Google devolveu. Se não der, devolve o motivo e mantém o que havia. */
export async function finishLogin(
  { drive, driveReports, secrets, now }: Omit<ExchangeDeps, 'ledger'>,
  answer: string,
): Promise<{ returnTo?: string; problem?: string }> {
  const login = drive.readLogin(answer)
  const pending = JSON.parse((await secrets.read(STATE)) ?? 'null') as PendingLogin | null
  await secrets.forget(STATE)
  // Sem esta conferência, outro site poderia ligar o app à conta de outra pessoa.
  if (!pending || login.state !== pending.state)
    return { problem: 'Esta resposta do Google não corresponde a um pedido deste app.' }
  const { returnTo } = pending
  if ('refusal' in login) return { returnTo, problem: login.refusal }
  await secrets.save(
    ACCESS,
    JSON.stringify({ token: login.token, expiresAt: now() + login.lifetimeMs - MARGIN_MS } satisfies Access),
  )
  // Sem o e-mail a conexão vale do mesmo jeito; só a renovação pode pedir a escolha da conta.
  const [account, previous] = await Promise.all([
    drive.accountEmail(login.token).catch(() => undefined),
    secrets.read(ACCOUNT),
  ])
  await (account ? secrets.save(ACCOUNT, account) : secrets.forget(ACCOUNT))
  // A conta pode ser outra, e aí o que se viu do Drive não vale mais.
  const report = await driveReports.last()
  const delivered = account && account === previous ? deliveredSpans(report) : undefined
  await driveReports.save({ ...report, settled: undefined, pause: undefined, delivered })
  return { returnTo }
}

/** Só neste aparelho: revogar no Google derrubaria também os outros. */
export async function disconnectDrive(secrets: Secrets, reports: DriveReports) {
  await Promise.all([STATE, ACCESS, ACCOUNT].map((name) => secrets.forget(name)))
  await reports.save({})
}
