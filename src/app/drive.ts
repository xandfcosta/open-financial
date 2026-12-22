import type { Drive, DriveReports, Ledger, Secrets } from '../domain/ports.ts'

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

/** Trata o acesso como vencido, para o app oferecer a renovação. */
export const expireAccess = (secrets: Secrets) =>
  secrets.save(ACCESS, JSON.stringify({ token: '', expiresAt: 0 } satisfies Access))

/** Devolve o endereço do login. Só a renovação indica a conta: conectar de novo permite trocá-la. */
export async function startLogin({ drive, secrets }: DriveDeps, silent: boolean) {
  const state = crypto.randomUUID()
  await secrets.save(STATE, state)
  return drive.loginUrl({ state, silent, account: silent ? await secrets.read(ACCOUNT) : undefined })
}

/** Guarda o acesso que o Google devolveu. Se não der, devolve o motivo e mantém o que havia. */
export async function finishLogin({ drive, secrets, now }: DriveDeps, answer: string): Promise<string | undefined> {
  const login = drive.readLogin(answer)
  const expected = await secrets.read(STATE)
  await secrets.forget(STATE)
  // Sem esta conferência, outro site poderia ligar o app à conta de outra pessoa.
  if (!expected || login.state !== expected) return 'Esta resposta do Google não corresponde a um pedido deste app.'
  if ('refusal' in login) return login.refusal
  await secrets.save(
    ACCESS,
    JSON.stringify({ token: login.token, expiresAt: now() + login.lifetimeMs - MARGIN_MS } satisfies Access),
  )
  // Sem o e-mail a conexão vale do mesmo jeito; só a renovação pode pedir a escolha da conta.
  const account = await drive.accountEmail(login.token).catch(() => undefined)
  await (account ? secrets.save(ACCOUNT, account) : secrets.forget(ACCOUNT))
}

/** Só neste aparelho: revogar no Google derrubaria também os outros. */
export async function disconnectDrive(secrets: Secrets, reports: DriveReports) {
  await Promise.all([STATE, ACCESS, ACCOUNT].map((name) => secrets.forget(name)))
  await reports.save({})
}
