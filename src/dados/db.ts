import Dexie, { type Table } from 'dexie'
import type { Config, Descanso, Exercicio, Rotina, Serie, Sessao } from '../dominio/tipos.ts'
import { EXERCICIOS_INICIAIS } from './semente.ts'

export type Estado =
  | { chave: 'ativa'; valor: string | null }
  | { chave: 'descanso'; valor: Descanso | null }
  | { chave: 'config'; valor: Config }
  | { chave: 'backup'; valor: number }

export class Banco extends Dexie {
  exercicios!: Table<Exercicio, string>
  rotinas!: Table<Rotina, string>
  sessoes!: Table<Sessao, string>
  series!: Table<Serie, string>
  estado!: Table<Estado, string>

  constructor(nome = 'caderno-de-treino') {
    super(nome)
    // Mudou o formato? Acrescente this.version(2).stores(...).upgrade(...) abaixo.
    // Nunca edite nem apague uma versão já publicada: é ela que preserva os dados do aparelho.
    this.version(1).stores({
      exercicios: 'id',
      rotinas: 'id',
      sessoes: 'id, data, status',
      series: 'id, sessaoId, exercicioId',
      estado: 'chave',
    })
    this.on('populate', tx => { tx.table('exercicios').bulkAdd(EXERCICIOS_INICIAIS) })
  }
}

export const db = new Banco()

export function novoId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
}

export const CONFIG_PADRAO: Config = { tema: 'escuro', manterTela: true, som: true }

export async function lerConfig(): Promise<Config> {
  const r = await db.estado.get('config')
  return { ...CONFIG_PADRAO, ...(r?.chave === 'config' ? r.valor : {}) }
}
export async function salvarConfig(p: Partial<Config>) {
  await db.transaction('rw', db.estado, async () => { await db.estado.put({ chave: 'config', valor: { ...(await lerConfig()), ...p } }) })
}
