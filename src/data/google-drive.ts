import type { Drive } from '../domain/ports.ts'

// Só alcança os arquivos que o próprio app criou (ADR 0006).
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const REFUSALS: Record<string, string> = {
  access_denied: 'O acesso não foi autorizado na tela do Google.',
  interaction_required: 'O Google pediu que você confirme a conta.',
  login_required: 'O Google pediu que você entre na conta de novo.',
  consent_required: 'O Google pediu que você autorize o app de novo.',
}

type Options = { clientId: string; redirectUri: string; loginUrl: string; apiUrl: string }

export function createGoogleDrive({ clientId, redirectUri, loginUrl, apiUrl }: Options): Drive {
  return {
    loginUrl({ state, silent, account }) {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'token',
        scope: SCOPE,
        state,
      })
      if (silent) query.set('prompt', 'none')
      // Com várias contas abertas, o Google só dispensa a escolha se souber qual usar.
      if (account) query.set('login_hint', account)
      return `${loginUrl}?${query}`
    },

    readLogin(answer) {
      const fields = new URLSearchParams(answer)
      const state = fields.get('state')
      const error = fields.get('error')
      if (error) return { state, refusal: REFUSALS[error] ?? `O Google não liberou o acesso (${error}).` }
      if (!fields.get('scope')?.split(' ').includes(SCOPE))
        return { state, refusal: 'A permissão do Drive não foi marcada na tela do Google.' }
      const token = fields.get('access_token')
      const lifetimeMs = Number(fields.get('expires_in')) * 1000
      if (!token || !(lifetimeMs > 0)) return { state, refusal: 'O Google mandou uma resposta incompleta.' }
      return { state, token, lifetimeMs }
    },

    async accountEmail(token) {
      const response = await fetch(apiUrl + '/drive/v3/about?fields=user(emailAddress)', {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(30_000),
      })
      if (!response.ok) throw new Error(`o Drive respondeu ${response.status} na identificação da conta`)
      return ((await response.json()) as { user?: { emailAddress?: string } }).user?.emailAddress
    },
  }
}
