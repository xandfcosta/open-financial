import { html } from 'hono/html'

/** Fica em toda tela, vazio até a hora de renovar o acesso. */
export const renewalPlace = html`<div id="drive-renewal"></div>`

/**
 * Renova o acesso ao Google sem tirar o dono da tela. `at` muda o endereço, para a página abrir de novo na
 * próxima vez. O `sandbox` não a deixa trocar a tela em volta.
 */
export const hiddenRenewal = (at: number) =>
  html`<div id="drive-renewal"><iframe hidden title="Renovação do acesso ao Google" sandbox="allow-scripts allow-same-origin" src="/drive/renew?at=${at}"></iframe></div>`
