const formatters = new Map<string, Intl.NumberFormat>()
function currencyFormatter(currency: string, signDisplay: 'auto' | 'exceptZero') {
  const key = currency + signDisplay
  const saved = formatters.get(key)
  if (saved) return saved
  const formatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency, signDisplay })
  formatters.set(key, formatter)
  return formatter
}
// O hífen é estreito demais ao lado de algarismos; o sinal de menos tem a largura do "+".
const withMinus = (text: string) => text.replace('-', '−')
export const money = (cents: number, currency: string) =>
  withMinus(currencyFormatter(currency, 'auto').format(cents / 100))
export const movement = (cents: number, currency: string) =>
  withMinus(currencyFormatter(currency, 'exceptZero').format(cents / 100))

const utcDay = (day: string) => new Date(day + 'T00:00:00Z')
const dayFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' })
const instantFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
export const dayLabel = (day: string) => capitalize(dayFormatter.format(utcDay(day)))
export const monthLabel = (month: string) => capitalize(monthFormatter.format(utcDay(month + '-01')))
export const instantLabel = (instant: number) => instantFormatter.format(instant).replace(',', ' às')
