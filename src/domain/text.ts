/** Sem acento e sem diferença entre maiúscula e minúscula: "farmacia" acha "Farmácia". */
export const comparable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()

/** Sem os números: muitos bancos põem no nome a data ou um código, que mudam a cada mês. */
export function nameKey(description: string) {
  const name = comparable(description)
  return name.replace(/[^\p{L}]+/gu, ' ').trim() || name
}
