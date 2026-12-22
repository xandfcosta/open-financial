export type Evento = {
  id: string
  aparelho: string
  relogio: number
  versao: 1
} & (
  | { tipo: 'TransacaoImportada'; transacao: string; dia: string; centavos: number; descricao: string }
  | { tipo: 'CategoriaDefinida'; transacao: string; categoria: string }
  | { tipo: 'NotaDefinida'; transacao: string; nota: string }
)

export type Transacao = { id: string; dia: string; centavos: number; descricao: string; categoria?: string; nota?: string }

// Compara por código, e não por idioma: a ordem precisa ser igual em todo aparelho.
function comparar(a: string, b: string) {
  if (a === b) return 0
  return a < b ? -1 : 1
}
export const emOrdem = (a: Evento, b: Evento) => a.relogio - b.relogio || comparar(a.aparelho, b.aparelho) || comparar(a.id, b.id)

export function projetar(eventos: Iterable<Evento>): Map<string, Transacao> {
  const unicos = new Map<string, Evento>()
  for (const e of eventos) unicos.set(e.id, e)
  const estado = new Map<string, Transacao>()
  const pegar = (id: string) => {
    let t = estado.get(id)
    if (!t) estado.set(id, (t = { id, dia: '', centavos: 0, descricao: '' }))
    return t
  }
  for (const e of [...unicos.values()].sort(emOrdem)) {
    const t = pegar(e.transacao)
    if (e.tipo === 'TransacaoImportada') Object.assign(t, { dia: e.dia, centavos: e.centavos, descricao: e.descricao })
    else if (e.tipo === 'CategoriaDefinida') t.categoria = e.categoria
    else t.nota = e.nota
  }
  return estado
}

/** Dados inventados: a cada quatro transações, uma ganha categoria. */
export function inventar(quantos: number): Evento[] {
  const saida: Evento[] = []
  for (let i = 0; saida.length < quantos; i++) {
    const transacao = 't' + i
    const base = { aparelho: i % 2 ? 'celular' : 'desktop', versao: 1 as const, transacao }
    const dia = new Date(Date.UTC(2020, 0, 1 + (i % 2000))).toISOString().slice(0, 10)
    saida.push({ ...base, id: 'imp-' + i, relogio: saida.length, tipo: 'TransacaoImportada', dia, centavos: -(100 + (i % 50000)), descricao: 'Compra inventada ' + (i % 300) })
    if (i % 4 === 0 && saida.length < quantos)
      saida.push({ ...base, id: 'cat-' + i, relogio: saida.length, tipo: 'CategoriaDefinida', categoria: 'categoria-' + (i % 12) })
  }
  return saida
}
