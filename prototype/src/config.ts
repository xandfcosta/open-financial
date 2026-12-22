/**
 * Identifica o app no login do Google. Não é segredo: aparece na URL de login, e o
 * Google só devolve o acesso para os endereços autorizados no console.
 * O Client Secret não é usado e nunca deve aparecer aqui.
 */
export const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
