import { html } from 'hono/html'

// O ID nasce no toque, e a repetição automática leva o mesmo. Se nascesse com o HTML, uma
// segunda escolha feita antes da resposta pareceria repetição e se perderia.
export const NEW_COMMAND = 'el.commandId.value = crypto.randomUUID()'
export const commandInput = html`<input type="hidden" name="commandId">`
