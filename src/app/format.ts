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

/** O valor de um campo numérico, sempre com os centavos. É o navegador que o mostra com vírgula ou ponto, pelo idioma dele. */
export const amountValue = (cents: number) => (Math.abs(cents) / 100).toFixed(2)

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
const dateFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long' })
/** "2 de dezembro de 2027". */
export const dateLabel = (instant: number) => dateFormatter.format(instant)
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' })
const compactFormatter = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
/** "5 mil", para onde o valor inteiro não cabe. */
export const compactReais = (cents: number) => compactFormatter.format(cents / 100)
/** As marcas da escala de um gráfico, de zero até caber `largest`: de duas a cinco, em passos redondos. */
export function scaleMarks(largest: number) {
  const least = Math.max(100, largest) / 4
  const power = 10 ** Math.floor(Math.log10(least))
  const step = ([1, 2, 5].find((round) => round * power >= least) ?? 10) * power
  return Array.from({ length: Math.ceil(Math.max(100, largest) / step) + 1 }, (_, index) => index * step)
}
export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
export const dayLabel = (day: string) => capitalize(dayFormatter.format(utcDay(day)))
export const monthLabel = (month: string) => capitalize(monthFormatter.format(utcDay(month + '-01')))
const monthNameFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long' })
/** "dezembro", sem o ano. */
export const monthName = (month: string) => monthNameFormatter.format(utcDay(month + '-01'))
const shortDayFormatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: 'numeric', month: 'short' })
/** "24 dez". */
export const shortDayLabel = (day: string) =>
  shortDayFormatter.format(utcDay(day)).replace(' de ', ' ').replace('.', '')
/** "dez". */
export const shortMonthLabel = (month: string) => shortMonthFormatter.format(utcDay(month + '-01')).replace('.', '')
/** "5 min", "3 h" ou "2 dias", arredondado para baixo. Menos de um minuto conta como um. */
export function durationLabel(ms: number) {
  const minutes = Math.max(1, Math.floor(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h`
  const days = Math.floor(hours / 24)
  return days === 1 ? '1 dia' : `${days} dias`
}
/** "09:42". Arredondado para cima: "00:00" só aparece quando acabou mesmo. */
export function countdownLabel(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  const twoDigits = (value: number) => String(value).padStart(2, '0')
  return `${twoDigits(Math.floor(seconds / 60))}:${twoDigits(seconds % 60)}`
}
export const instantLabel = (instant: number) => instantFormatter.format(instant).replace(',', ' às')
