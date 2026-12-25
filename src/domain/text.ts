/** Sem acento e sem diferença entre maiúscula e minúscula: "farmacia" acha "Farmácia". */
export const comparable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
