import { type Context, Hono } from 'hono'
import { html } from 'hono/html'
import { dayOf } from '../domain/day.ts'
import type { Drive } from '../domain/ports.ts'
import { forgetCredential, hasCredential, isComplete, parseItemIds, saveCredential } from './credential.ts'
import type { Deps } from './deps.ts'
import { disconnectDrive, driveStatus, finishLogin, startLogin } from './drive.ts'
import { publishEvents } from './publish.ts'
import { receiveEvents } from './receive.ts'
import { type Fragment, streamFragments, withLock } from './stream.ts'
import { syncAll } from './sync.ts'
import { driveCallback, driveSettings } from './views/drive.ts'
import { layout, mainClass, type Section } from './views/layout.ts'
import { overview, syncProgress } from './views/overview.ts'
import { settings } from './views/settings.ts'
import { transactionsPage } from './views/transactions.ts'

const SYNC_EVERY_MS = 15 * 60_000
const SAVED = 'Guardado. Abra o Resumo para sincronizar.'

export function createApp(deps: Deps) {
  const { bank, drive, driveReports, ledger, secrets, reports, now, readDevCredential } = deps
  const app = new Hono()

  function page(c: Context, title: string, section: Section, content: Fragment, status: 200 | 404 = 200) {
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    c.header(
      'Content-Security-Policy',
      `default-src 'self'; script-src 'self' 'nonce-${nonce}'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    )
    c.header('Cache-Control', 'no-store')
    c.header('Referrer-Policy', 'no-referrer')
    return c.html(layout({ title, section, nonce, content }), status)
  }

  async function renderOverview() {
    const [accounts, recent, report, connected] = await Promise.all([
      ledger.accounts(),
      ledger.recentTransactions(8),
      reports.last(),
      hasCredential(secrets),
    ])
    const syncOnOpen = now() - (report?.attemptedAt ?? 0) > SYNC_EVERY_MS
    return overview({ accounts, recent, report, hasCredential: connected, syncOnOpen })
  }
  const receive = (from: Drive) => withLock('drive', receiveEvents({ ...deps, drive: from }))
  const publish = (to: Drive) => withLock('drive', publishEvents({ ...deps, drive: to }))
  const renderDrive = async () => driveSettings(await driveStatus(deps), await driveReports.last())
  async function renderSettings(message?: string) {
    const [connected, persistent, driveState] = await Promise.all([
      hasCredential(secrets),
      deps.isStoragePersistent(),
      drive && renderDrive(),
    ])
    return settings({
      hasCredential: connected,
      persistent,
      drive: driveState,
      hasDevCredential: Boolean(readDevCredential),
      message,
    })
  }

  app.get('/', async (c) => page(c, 'Resumo', 'overview', await renderOverview()))
  app.get('/settings', async (c) => page(c, 'Ajustes', 'settings', await renderSettings()))
  app.get('/transactions', async (c) => {
    const asked = c.req.query('month') ?? ''
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : dayOf(now()).slice(0, 7)
    const accounts = await ledger.accounts()
    const accountId = accounts.find((account) => account.accountId === c.req.query('account'))?.accountId
    const transactions = await ledger.monthTransactions(month, accountId)
    return page(c, 'Transações', 'transactions', transactionsPage({ month, accountId, accounts, transactions }))
  })

  app.post('/sync', () =>
    streamFragments(
      (async function* () {
        // Primeiro o Drive: o que outro aparelho já leu do banco não vira evento de novo aqui.
        if (drive) for await (const text of receive(drive)) yield syncProgress(text)
        for await (const text of withLock('sync', syncAll(deps))) yield syncProgress(text)
        if (drive) for await (const text of publish(drive)) yield syncProgress(text)
        yield renderOverview()
      })(),
    ),
  )

  app.post('/credential', async (c) => {
    const form = await c.req.formData()
    const field = (name: string) => String(form.get(name) ?? '').trim()
    const credential = {
      clientId: field('clientId'),
      clientSecret: field('clientSecret'),
      itemIds: parseItemIds(field('itemIds')),
    }
    if (!isComplete(credential)) return c.html(await renderSettings('Preencha os três campos.'))
    await saveCredential(secrets, credential)
    return c.html(await renderSettings(SAVED))
  })
  app.post('/credential/forget', async (c) => {
    await Promise.all([forgetCredential(secrets), bank.forgetSession()])
    return c.html(await renderSettings('Desconectado. Suas contas e transações continuam aqui.'))
  })

  if (drive) {
    const driveDeps = { drive, secrets, now }
    app.get('/drive/connect', async (c) => {
      c.header('Cache-Control', 'no-store')
      return c.redirect(await startLogin(driveDeps, c.req.query('silent') === '1'))
    })
    // Endereço autorizado no Google Cloud: mudar aqui exige mudar lá.
    app.get('/drive', (c) => page(c, 'Google Drive', 'settings', driveCallback()))
    app.post('/drive/token', async (c) => {
      const problem = await finishLogin(driveDeps, await c.req.text())
      return problem ? c.text(problem, 400) : c.body(null, 204)
    })
    app.post('/drive/disconnect', async (c) => {
      await disconnectDrive(secrets, driveReports)
      return c.html(await renderDrive())
    })
    app.post('/drive/sync', async (c) => {
      for await (const _ of receive(drive));
      for await (const _ of publish(drive));
      return c.html(await renderDrive())
    })
  }

  app.get('/export', async (c) => {
    c.header('Content-Disposition', `attachment; filename="open-financial-${dayOf(now())}.json"`)
    c.header('Cache-Control', 'no-store')
    return c.json({ format: 'open-financial', version: 1, events: await ledger.events() })
  })

  if (readDevCredential) {
    app.post('/dev/credential', async (c) => {
      const credential = await readDevCredential()
      if (!credential || !isComplete(credential))
        return c.html(await renderSettings('Preencha os dados do Pluggy no .env e rode pnpm dev de novo.'))
      await saveCredential(secrets, credential)
      return c.html(await renderSettings(SAVED))
    })
  }

  app.notFound((c) =>
    page(
      c,
      'Não encontrada',
      'overview',
      html`<main class="${mainClass}"><h1 class="text-2xl font-semibold">Esta página não existe</h1><p class="mt-4"><a class="button" href="/">Ir para o Resumo</a></p></main>`,
      404,
    ),
  )
  return app
}
