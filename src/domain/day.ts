const brasilia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Dia em Brasília, como AAAA-MM-DD. O Pluggy manda a meia-noite de lá como 03:00 UTC. */
export const dayOf = (instant: string | number | Date) => brasilia.format(new Date(instant))

/** Mês em Brasília, como AAAA-MM. */
export const monthAt = (instant: string | number | Date) => dayOf(instant).slice(0, 7)

export const isMonth = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)

/** Quantos dias tem um AAAA-MM. */
export function daysIn(month: string) {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number, 0)).getUTCDate()
}

/** Verdadeiro só para um AAAA-MM-DD que existe. */
export const isDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  isMonth(value.slice(0, 7)) &&
  Number(value.slice(8)) >= 1 &&
  Number(value.slice(8)) <= daysIn(value.slice(0, 7))

const DAY_MS = 86_400_000
/** Quantos dias separam dois AAAA-MM-DD, em qualquer ordem. */
export const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS

/** Soma meses a um AAAA-MM. */
export function shiftMonth(month: string, delta: number) {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7)
}
