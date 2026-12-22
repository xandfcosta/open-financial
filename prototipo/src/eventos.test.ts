import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Evento, inventar, projetar } from './eventos.ts'

const retrato = (es: Evento[]) => JSON.stringify([...projetar(es)].map(([, t]) => Object.entries(t).sort()).sort())

function embaralhar<T>(xs: T[], semente: number): T[] {
  const s = [...xs]
  for (let i = s.length - 1; i > 0; i--) {
    semente = (semente * 1103515245 + 12345) & 0x7fffffff
    const j = semente % (i + 1)
    ;[s[i], s[j]] = [s[j], s[i]]
  }
  return s
}

test('ordem de chegada e repetição não mudam o resultado', () => {
  const base = inventar(500)
  const conflitos: Evento[] = [
    { id: 'a', aparelho: 'celular', relogio: 900, versao: 1, tipo: 'CategoriaDefinida', transacao: 't0', categoria: 'Alimentação' },
    { id: 'b', aparelho: 'desktop', relogio: 900, versao: 1, tipo: 'CategoriaDefinida', transacao: 't0', categoria: 'Lazer' },
    { id: 'c', aparelho: 'desktop', relogio: 899, versao: 1, tipo: 'NotaDefinida', transacao: 't0', nota: 'churrasco' },
  ]
  const todos = [...base, ...conflitos]
  const esperado = retrato(todos)
  for (let s = 1; s <= 200; s++) assert.equal(retrato(embaralhar([...todos, ...todos.slice(s)], s)), esperado)
  const t0 = projetar(todos).get('t0')!
  assert.equal(t0.categoria, 'Lazer')
  assert.equal(t0.nota, 'churrasco')
})
