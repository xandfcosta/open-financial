import { rocket } from '/datastar-rocket.js'
import { donutArcs, type Slice } from '../donut-arcs.ts'

/** O espaço entre as partes, com a volta valendo 100. */
const GAP = 0.6

/**
 * O anel de um gráfico de rosca. Redesenha-se quando um atributo muda, seja por um sinal da tela, seja pelo HTML
 * que o service worker mandou. O texto do centro e a legenda são de quem o usa: veja `views/donut.ts`.
 */
rocket<{ slices: Slice[]; whole: number; label: string }>('share-donut', {
  mode: 'light',
  props: ({ json, number, string }) => ({ slices: json.default([]), whole: number, label: string }),
  // O HTML do service worker traz o componente vazio. Sem isto, a conexão ao vivo apagaria o anel.
  ignoredByMorph: 'children',
  render: ({ props: { slices, whole, label }, svg }) => {
    const { arcs, end } = donutArcs(slices, whole)
    const parts = end < 100 ? [...arcs, { title: '', look: 'stroke-line', start: end }] : arcs
    // Com este raio, a volta mede 100. O `pathLength` faria o mesmo, mas o Chrome mede o círculo um pouco menor do
    // que ele é: as fatias saíam do lugar, e o anel não fechava. O raio vai escrito, e não numa variável, porque o
    // Rocket põe antes um texto provisório no lugar dela, e o navegador reclama de um raio que não é número.
    const arc = (look: string, start: number, length: number, title = '') =>
      svg`<circle cx="21" cy="21" r="15.9155" stroke-width="6" class="${look}" stroke-dasharray="${length} 200" stroke-dashoffset="${-start}"><title>${title}</title></circle>`
    // Cada parte entra um pouco debaixo do espaço que a separa da seguinte: nenhum fundo aparece na emenda.
    const drawn = parts.map(({ title, look, start }, index) => {
      const next = parts[index + 1]
      return arc(look, start, next ? next.start - start + GAP / 2 : 200, title)
    })
    const gaps = parts.length > 1 ? parts.map(({ start }) => arc('stroke-panel', start, GAP)) : []
    return svg`<svg viewBox="0 0 42 42" class="w-full -rotate-90" fill="none" role="img" aria-label="${label}">${drawn}${gaps}</svg>`
  },
})
