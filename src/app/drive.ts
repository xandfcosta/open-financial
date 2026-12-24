import type { Span } from '../domain/event-file.ts'
import type { Drive, DriveAccount, DriveReport, DriveReports, Ledger, Secrets } from '../domain/ports.ts'

const STATE = 'drive.state'
const ACCESS = 'drive.access'
const ACCOUNT = 'drive.account'
// Folga para o acesso não vencer no meio de um envio.
const MARGIN_MS = 60_000

type Access = { token: string; expiresAt: number }
type DriveDeps = { drive: Drive; secrets: Secrets; now: () => number }
/** O que receber e enviar eventos precisam. */
export type ExchangeDeps = DriveDeps & { driveReports: DriveReports; ledger: Ledger }
export type ConnectedDrive = { connected: true; expired: boolean; account?: DriveAccount }
export type DriveStatus = { connected: false } | ConnectedDrive

/** Quem conectou antes de o app guardar o nome tem só o e-mail, sem JSON. */
async function readAccount(secrets: Secrets): Promise<DriveAccount | undefined> {
  const text = await secrets.read(ACCOUNT)
  if (!text) return
  return text.startsWith('{') ? (JSON.parse(text) as DriveAccount) : { email: text }
}

/** O que o Drive tinha. Os relatórios de antes deste campo só dizem isso quando nada ficou pendente. */
export const deliveredSpans = ({ delivered, settled }: DriveReport = {}): [string, Span[]][] =>
  delivered ?? JSON.parse(settled?.held ?? '[]')

export async function driveStatus({ secrets, now }: Omit<DriveDeps, 'drive'>): Promise<DriveStatus> {
  const [access, account] = await Promise.all([secrets.read(ACCESS), readAccount(secrets)])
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

/**
 * `silent` não mostra tela do Google, e `choose` pede a escolha da conta. `returnTo` é a tela que
 * pediu a renovação; sem ela, a volta é aos Ajustes.
 */
type LoginRequest = { silent: boolean; choose?: boolean; returnTo?: string }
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
  { silent, choose, returnTo }: LoginRequest,
) {
  const state = crypto.randomUUID()
  await secrets.save(STATE, JSON.stringify({ state, returnTo } satisfies PendingLogin))
  // Anotado antes de sair: se o Google não responder, voltar ao app não recomeça tudo.
  if (silent && returnTo) await driveReports.save({ ...(await driveReports.last()), renewalTried: true })
  const isRenewal = silent || Boolean(returnTo)
  return drive.loginUrl({
    state,
    silent,
    choose,
    account: isRenewal ? (await readAccount(secrets))?.email : undefined,
  })
}

/**
 * Guarda o acesso que o Google devolveu. Se não der, devolve o motivo e mantém o que havia. Chame sem
 * nenhuma troca em andamento: o relatório dela seria da conta anterior.
 */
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
  // Sem a conta a conexão vale do mesmo jeito; só a renovação pode pedir a escolha da conta.
  const [account, previous] = await Promise.all([
    drive.account(login.token).catch(() => undefined),
    readAccount(secrets),
  ])
  await (account ? secrets.save(ACCOUNT, JSON.stringify(account)) : secrets.forget(ACCOUNT))
  // Se a conta for outra, nada do que se viu no Drive vale mais, e o histórico inteiro vai para ela.
  const isSameAccount = account && account.email === previous?.email
  const report = isSameAccount ? await driveReports.last() : undefined
  await driveReports.save({
    ...report,
    settled: undefined,
    pause: undefined,
    delivered: report && deliveredSpans(report),
  })
  return { returnTo }
}

/** Só neste aparelho: revogar no Google derrubaria também os outros. */
export async function disconnectDrive(secrets: Secrets, reports: DriveReports) {
  await Promise.all([STATE, ACCESS, ACCOUNT].map((name) => secrets.forget(name)))
  await reports.save({})
}
