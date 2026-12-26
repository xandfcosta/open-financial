/** Uma fatia do anel. `title` aparece ao parar o cursor nela, e `look` é a classe da cor. */
export type Slice = { title: string; value: number; look: string }

/**
 * Onde cada fatia começa, com a volta valendo 100. `whole` é quanto vale a volta inteira: sem ele, ou se as
 * fatias passam dele, vale a soma delas. `end` é onde a última termina, e o resto do anel fica vazio.
 */
export function donutArcs(slices: Slice[], whole = 0) {
  const shown = slices.filter(({ value }) => value > 0)
  const sum = shown.reduce((total, { value }) => total + value, 0)
  const turn = Math.max(sum, whole)
  let before = 0
  const arcs = shown.map(({ title, value, look }) => {
    const start = (before / turn) * 100
    before += value
    return { title, look, start }
  })
  return { arcs, end: turn > 0 ? (sum / turn) * 100 : 0 }
}
