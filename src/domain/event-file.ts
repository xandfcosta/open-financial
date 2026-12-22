/** Um trecho do histórico de um aparelho: tudo depois de `after`, até `through`. */
export type Span = { after: number; through: number }

const pad = (clock: number) => String(clock).padStart(6, '0')

/** O nome diz o que o arquivo cobre. Assim, um arquivo que falta aparece só pela lista de nomes. */
export const eventFileName = (device: string, { after, through }: Span) =>
  `${device}-${pad(after)}-${pad(through)}.json`

export function parseEventFileName(name: string): { device: string; span: Span } | undefined {
  const [, device, after, through] = name.match(/^(.+)-(\d+)-(\d+)\.json$/) ?? []
  const span = { after: Number(after), through: Number(through) }
  return device && span.after < span.through ? { device, span } : undefined
}

/** Os trechos, de zero até `through`, que nada cobre. Trechos repetidos ou sobrepostos não atrapalham. */
export function missingSpans(covered: Span[], through: number): Span[] {
  const missing: Span[] = []
  let reached = 0
  for (const span of [...covered].sort((a, b) => a.after - b.after)) {
    if (reached >= through) break
    if (span.after > reached) missing.push({ after: reached, through: Math.min(span.after, through) })
    reached = Math.max(reached, span.through)
  }
  if (reached < through) missing.push({ after: reached, through })
  return missing
}
