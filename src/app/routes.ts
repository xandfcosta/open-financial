import { type Context, Hono } from 'hono'
import { html } from 'hono/html'
import { dayOf } from '../domain/day.ts'
import { createTag, setTag } from '../domain/tags.ts'
import { forgetCredential, hasCredential, isComplete, parseItemIds, saveCredential } from './credential.ts'
import type { Deps } from './deps.ts'
import { disconnectDrive, driveStatus, finishLogin, shouldRenewAlone, startLogin } from './drive.ts'
import { createExchange } from './exchange.ts'
import { type Fragment, streamFragments } from './stream.ts'
import { createSync } from './sync.ts'
import { driveCallback, driveRenewal, driveSettings } from './views/drive.ts'
import { layout, mainClass, type Section } from './views/layout.ts'
import { REVISION_HEADER } from './views/live.ts'
import { overview, syncProgress } from './views/overview.ts'
import { type SettingsData, settings } from './views/settings.ts'
import { tagPicker, tagSettings } from './views/tags.ts'
import { transactionsPage } from './views/transactions.ts'
import { versionStatus, versionUpdating } from './views/version.ts'

const SAVED = 'Guardado. Abra o Resumo para sincronizar.'

async function readFields(c: Context): Promise<Record<string, string | undefined>> {
  return Object.fromEntries([...(await c.req.formData())].map(([name, value]) => [name, String(value)]))
}

export function createApp(deps: Deps) {
  const { bank, drive, driveReports, ledger, secrets, reports, now, readDevCredential } = deps
  const app = new Hono()
  const exchange = drive && createExchange({ ...deps, drive })
  const sync = createSync({ ...deps, exchange })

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

  /** Lido antes dos dados: se eles mudarem no meio, a próxima consulta atualiza a tela. */
  async function liveRevision() {
    if (exchange && (await driveStatus(deps)).connected) return ledger.size()
  }

  async function renderOverview({ opening }: { opening: boolean }) {
    const revision = await liveRevision()
    const [accounts, recent, tags, report, isDue, connected, driveState, driveReport] = await Promise.all([
      ledger.accounts(),
      ledger.recentTransactions(8),
      ledger.tags(),
      reports.last(),
      sync.isDue(),
      hasCredential(secrets),
      drive && driveStatus(deps),
      driveReports.last(),
    ])
    return overview({
      accounts,
      recent,
      tags,
      report,
      hasCredential: connected,
      drive: driveState?.connected ? { status: driveState, report: driveReport ?? {} } : undefined,
      syncOnOpen: opening && isDue && deps.isOnline(),
      revision,
    })
  }
  async function renderTransactions(c: Context) {
    const revision = await liveRevision()
    const asked = c.req.query('month') ?? ''
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : dayOf(now()).slice(0, 7)
    const accounts = await ledger.accounts()
    const accountId = accounts.find((account) => account.accountId === c.req.query('account'))?.accountId
    const [transactions, tags] = await Promise.all([ledger.monthTransactions(month, accountId), ledger.tags()])
    return transactionsPage({ month, accountId, accounts, transactions, tags, revision })
  }
  const renderDrive = async () => driveSettings(await driveStatus(deps), await driveReports.last())
  async function renderSettings(messages: Pick<SettingsData, 'message' | 'eraseMessage'> = {}) {
    const [connected, tags, persistent, driveState] = await Promise.all([
      hasCredential(secrets),
      ledger.tags(),
      deps.isStoragePersistent(),
      drive && renderDrive(),
    ])
    return settings({
      hasCredential: connected,
      persistent,
      drive: driveState,
      hasDevCredential: Boolean(readDevCredential),
      tags,
      version: deps.version,
      ...messages,
    })
  }

  /** Leva ao Drive o que o dono acabou de mudar, sem fazer a tela esperar. */
  function sendSoon(c: Context) {
    if (exchange) c.executionCtx.waitUntil(exchange.checkSoon())
  }

  app.get('/', async (c) => page(c, 'Resumo', 'overview', await renderOverview({ opening: true })))
  app.get('/settings', async (c) => page(c, 'Ajustes', 'settings', await renderSettings()))
  app.get('/transactions', async (c) => page(c, 'Transações', 'transactions', await renderTransactions(c)))
  app.post('/transactions/tag', async (c) => {
    const { commandId, transactionId, tagId } = await readFields(c)
    if (!commandId || !transactionId) return c.text('Pedido incompleto.', 400)
    await ledger.perform({ commandId, transactionId }, ({ transaction, tags }) =>
      setTag(tags, transaction, tagId || null),
    )
    sendSoon(c)
    const [transaction, tags] = await Promise.all([ledger.transaction(transactionId), ledger.tags()])
    return transaction ? c.html(await tagPicker(transaction, tags)) : c.text('Transação não encontrada.', 404)
  })
  app.post('/tags', async (c) => {
    const { commandId, name = '' } = await readFields(c)
    if (!commandId) return c.text('Pedido incompleto.', 400)
    const created = await ledger.perform({ commandId }, ({ tags }) => createTag(tags, name))
    sendSoon(c)
    const message = created ? 'Tag criada.' : 'Escolha outro nome: este está vazio, é longo demais ou já existe.'
    return c.html(await tagSettings(await ledger.tags(), message))
  })

  app.post('/sync', (c) =>
    streamFragments(
      async (show) => {
        if (drive && (await shouldRenewAlone({ ...deps, drive }))) return show(driveRenewal())
        await sync.run((text) => show(syncProgress(text)))
        await show(renderOverview({ opening: false }))
      },
      (work) => c.executionCtx.waitUntil(work),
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
    if (!isComplete(credential)) return c.html(await renderSettings({ message: 'Preencha os três campos.' }))
    await saveCredential(secrets, credential)
    return c.html(await renderSettings({ message: SAVED }))
  })
  app.post('/credential/forget', async (c) => {
    await Promise.all([forgetCredential(secrets), bank.forgetSession()])
    return c.html(await renderSettings({ message: 'Desconectado. Suas contas e transações continuam aqui.' }))
  })

  app.get('/version', async (c) => c.html(await versionStatus(deps.version, await deps.latestVersion())))
  app.post('/version/update', async (c) => {
    const updating = await deps.updateApp().then(
      () => true,
      () => false,
    )
    return c.html(await (updating ? versionUpdating() : versionStatus(deps.version, undefined)))
  })

  app.post('/erase', async (c) => {
    // Sem sincronização nem troca junto, nada regrava o que acabou de sair.
    const erased = await sync.unlessRunning(() => (exchange ? exchange.whenIdle(deps.eraseDevice) : deps.eraseDevice()))
    const eraseMessage = erased
      ? 'Tudo foi apagado deste aparelho.'
      : 'O app está sincronizando. Nada foi apagado: tente de novo quando terminar.'
    return c.html(await renderSettings({ eraseMessage }))
  })

  if (drive && exchange) {
    const driveDeps = { drive, driveReports, secrets, now }
    app.get('/drive/connect', async (c) => {
      c.header('Cache-Control', 'no-store')
      return c.redirect(
        await startLogin(driveDeps, {
          silent: c.req.query('silent') === '1',
          fromOverview: c.req.query('from') === 'overview',
        }),
      )
    })
    // Endereço autorizado no Google Cloud: mudar aqui exige mudar lá.
    app.get('/drive', (c) => page(c, 'Google Drive', 'settings', driveCallback()))
    app.post('/drive/token', async (c) => {
      const { fromOverview, problem } = await finishLogin(driveDeps, await c.req.text())
      if (!fromOverview) return problem ? c.text(problem, 400) : c.text('/settings')
      // A sincronização parou para renovar o acesso: o Resumo a recomeça, mesmo se o Google recusou.
      await sync.resumeOnOpen()
      return c.text('/')
    })
    app.post('/drive/disconnect', async (c) => {
      await exchange.whenIdle(() => disconnectDrive(secrets, driveReports))
      return c.html(await renderDrive())
    })
    const refresh = (path: string, render: (c: Context) => Promise<Fragment>) =>
      app.post('/refresh' + path, async (c) => {
        await exchange.check()
        if (String(await ledger.size()) === c.req.header(REVISION_HEADER)) return c.body(null, 204)
        return c.html(await render(c))
      })
    refresh('/', () => renderOverview({ opening: false }))
    refresh('/transactions', renderTransactions)
    app.post('/drive/sync', async (c) => {
      await exchange.run()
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
        return c.html(await renderSettings({ message: 'Preencha os dados do Pluggy no .env e rode pnpm dev de novo.' }))
      await saveCredential(secrets, credential)
      return c.html(await renderSettings({ message: SAVED }))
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
