import type { Span } from '../domain/event-file.ts'
import type { Drive, DriveAccount, DriveReport, DriveReports, Ledger, Secrets } from '../domain/ports.ts'

const STATE = 'drive.state'
const ACCESS = 'drive.access'
const ACCOUNT = 'drive.account'
// Folga para o acesso não vencer no meio de um envio.
const MARGIN_MS = 60_000
/** Quanto antes de o acesso vencer o app tenta renová-lo sem sair da tela. */
const RENEW_BEFORE_MS = 5 * 60_000

/** `renewalAsked`: a página escondida já tentou renovar este acesso. Cada um só tem uma tentativa. */
type Access = { token: string; expiresAt: number; renewalAsked?: boolean }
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

const readAccess = async (secrets: Secrets) => JSON.parse((await secrets.read(ACCESS)) ?? 'null') as Access | null
const saveAccess = (secrets: Secrets, access: Access) => secrets.save(ACCESS, JSON.stringify(access))

/** O acesso, se ainda estiver no prazo. */
export async function readToken({ secrets, now }: Omit<DriveDeps, 'drive'>) {
  const access = await readAccess(secrets)
  return access && access.expiresAt > now() ? access.token : undefined
}

/** Trata como vencido o acesso que o Google recusou, para o app oferecer a renovação. Um mais novo continua valendo. */
export async function expireAccess(secrets: Secrets, token: string) {
  const access = await readAccess(secrets)
  if (access?.token === token) await saveAccess(secrets, { token: '', expiresAt: 0 })
}

/**
 * `silent` não mostra tela do Google, e `choose` pede a escolha da conta. `returnTo` é a tela que
 * pediu a renovação; sem ela, a volta é aos Ajustes.
 */
type LoginRequest = { silent: boolean; choose?: boolean; returnTo?: string; isHidden?: boolean }
type PendingLogin = { state: string; returnTo?: string; isHidden?: boolean }

/** Vale sair do app para renovar o acesso sem ninguém pedir? Uma recusa encerra as tentativas. */
export async function shouldRenewAlone({ drive, driveReports, ...deps }: ExchangeDeps) {
  const status = await driveStatus(deps)
  if (!status.connected || !status.expired || (await driveReports.last())?.renewalTried) return false
  // Sem internet, o navegador trocaria o app por uma página de erro.
  return drive.isReachable()
}

/** Está na hora de renovar pela página escondida? Depois de uma ida ao Google sem sucesso, só com um toque. */
export async function isHiddenRenewalDue({
  driveReports,
  secrets,
  now,
}: Pick<ExchangeDeps, 'driveReports' | 'secrets' | 'now'>) {
  const access = await readAccess(secrets)
  if (!access || access.renewalAsked || access.expiresAt - now() > RENEW_BEFORE_MS) return false
  return !(await driveReports.last())?.renewalTried
}

/** O endereço para a página escondida, ou nada se não for a hora, se outra aba já pediu ou se falta internet. */
export async function startHiddenRenewal(deps: Omit<ExchangeDeps, 'ledger'>) {
  const { drive, secrets } = deps
  if (!(await isHiddenRenewalDue(deps)) || !(await drive.isReachable())) return
  const access = await readAccess(secrets)
  if (!access) return
  // Anotado antes de pedir: o navegador que barra a página escondida não dá resposta nenhuma.
  await saveAccess(secrets, { ...access, renewalAsked: true })
  return startLogin(deps, { silent: true, isHidden: true })
}

/** Devolve o endereço do login. Só a renovação indica a conta: conectar de novo permite trocá-la. */
export async function startLogin(
  { drive, driveReports, secrets }: Omit<ExchangeDeps, 'ledger'>,
  { silent, choose, returnTo, isHidden }: LoginRequest,
) {
  const state = crypto.randomUUID()
  await secrets.save(STATE, JSON.stringify({ state, returnTo, isHidden } satisfies PendingLogin))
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

type Granted = Extract<ReturnType<Drive['readLogin']>, { token: string }>
export type LoginAnswer = {
  returnTo?: string
  isHidden?: boolean
  /** Por que não deu certo. O acesso que havia continua valendo. */
  problem?: string
  /** Ausente se o Google recusou. Entregue a `connectDrive`. */
  granted?: Granted
}

/** Confere a volta do Google. Não espera por nada, para o dono voltar logo à tela dele. Ausente se o app não a pediu. */
export async function readAnswer(
  { drive, secrets }: Pick<ExchangeDeps, 'drive' | 'secrets'>,
  answer: string,
): Promise<LoginAnswer | undefined> {
  const login = drive.readLogin(answer)
  const pending = JSON.parse((await secrets.read(STATE)) ?? 'null') as PendingLogin | null
  // Sem esta conferência, outro site poderia ligar o app à conta de outra pessoa. O pedido continua
  // valendo: a resposta estranha pode ser a da página escondida, com outra ida ao Google em andamento.
  if (!pending || login.state !== pending.state) return
  await secrets.forget(STATE)
  const { returnTo, isHidden } = pending
  return 'refusal' in login ? { returnTo, isHidden, problem: login.refusal } : { returnTo, isHidden, granted: login }
}

/** Guarda o acesso novo. Chame sem nenhuma troca em andamento: o relatório dela seria da conta anterior. */
export async function connectDrive(
  { drive, driveReports, secrets, now }: Omit<ExchangeDeps, 'ledger'>,
  granted: Granted,
) {
  const lifetimeMs = granted.lifetimeMs - MARGIN_MS
  // Um acesso que já nasce perto do fim faria a página escondida pedir outro sem parar.
  const renewalAsked = lifetimeMs <= RENEW_BEFORE_MS || undefined
  await saveAccess(secrets, { token: granted.token, expiresAt: now() + lifetimeMs, renewalAsked })
  // Sem a conta a conexão vale do mesmo jeito; só a renovação pode pedir a escolha da conta.
  const [account, previous] = await Promise.all([
    drive.account(granted.token).catch(() => undefined),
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
    isRefused: undefined,
    loginProblem: undefined,
    delivered: report && deliveredSpans(report),
  })
}

/**
 * Guarda por que o Google não deu acesso, para o badge explicar. Com um acesso valendo, como ao desistir de trocar de
 * conta, nada parou.
 */
export async function keepLoginProblem(deps: Omit<ExchangeDeps, 'ledger'>, loginProblem?: string) {
  const status = await driveStatus(deps)
  if (status.connected && !status.expired) return
  await deps.driveReports.save({ ...(await deps.driveReports.last()), loginProblem })
}

/** Só neste aparelho: revogar no Google derrubaria também os outros. */
export async function disconnectDrive(secrets: Secrets, reports: DriveReports) {
  await Promise.all([STATE, ACCESS, ACCOUNT].map((name) => secrets.forget(name)))
  await reports.save({})
}
