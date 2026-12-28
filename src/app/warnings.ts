/** O que a sincronização sabe de si e pode pedir a atenção do dono. */
export type SyncState = {
  hasBanks: boolean
  /** O Pluggy não aceita mais a chave. */
  isKeyRefused: boolean
  bankProblems: string[]
  /** Ausente quando o app foi gerado sem o Drive. */
  drive?: { isConnected: boolean; isExpired: boolean; isRefused: boolean; problem?: string; loginProblem?: string }
}

export type Warning =
  | { kind: 'drive-refused' | 'key-refused' | 'banks-missing' }
  /** `reason` é por que a última ida ao Google não resolveu. */
  | { kind: 'drive-expired' | 'drive-missing'; reason?: string }
  | { kind: 'bank' | 'drive'; problem: string }

/**
 * Do mais importante ao menos: o que para de funcionar até o dono agir, o que pode passar sozinho e o que nunca foi
 * configurado.
 */
export function syncWarnings({ hasBanks, isKeyRefused, bankProblems, drive }: SyncState): Warning[] {
  const warnings: Warning[] = []
  const connected = drive?.isConnected ? drive : undefined
  if (connected?.isRefused) warnings.push({ kind: 'drive-refused' })
  if (hasBanks && isKeyRefused) warnings.push({ kind: 'key-refused' })
  // Recusado, renovar o acesso não resolve.
  if (connected?.isExpired && !connected.isRefused)
    warnings.push({ kind: 'drive-expired', reason: drive?.loginProblem })
  if (hasBanks) for (const problem of bankProblems) warnings.push({ kind: 'bank', problem })
  // Com o acesso parado, o que falhou antes só se confere depois de ele voltar.
  if (connected?.problem && !connected.isRefused && !connected.isExpired)
    warnings.push({ kind: 'drive', problem: connected.problem })
  if (drive && !connected) warnings.push({ kind: 'drive-missing', reason: drive.loginProblem })
  if (!hasBanks) warnings.push({ kind: 'banks-missing' })
  return warnings
}
