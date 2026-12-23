/**
 * O que o app está fazendo agora, para a tela mostrar na hora. Vive só na memória: se o navegador
 * encerrar o app, o trabalho para junto. Quem diz se há trabalho em andamento é a trava dele.
 */
export type Activity = {
  /** A etapa atual, se ela tem um nome. */
  step(): string | undefined
  /** Avisa que algo começou, avançou ou terminou. */
  report(step?: string): void
  /** Resolve no próximo aviso. */
  changed(): Promise<void>
}

export function createActivity(): Activity {
  let current: string | undefined
  let waiting: (() => void)[] = []
  return {
    step: () => current,
    report(step) {
      current = step
      for (const wake of waiting) wake()
      waiting = []
    },
    changed: () => new Promise((resolve) => waiting.push(resolve)),
  }
}
