import { db, lerConfig } from './db.ts'
import { calcularMescla, FORMATO, gerarCSV, VERSAO_BACKUP, type Backup, type Conteudo } from './backup.ts'
import { EXERCICIOS_INICIAIS } from './semente.ts'

const tabelas = [db.exercicios, db.rotinas, db.sessoes, db.series, db.estado]

const lerConteudo = async (): Promise<Conteudo> => ({
  exercicios: await db.exercicios.toArray(), rotinas: await db.rotinas.toArray(), sessoes: await db.sessoes.toArray(), series: await db.series.toArray(),
})

/** Lê tudo numa transação só, para o arquivo nunca misturar dois momentos. */
export const criarBackup = (): Promise<Backup> => db.transaction('r', tabelas, async () => ({
  formato: FORMATO, versao: VERSAO_BACKUP, exportadoEm: new Date().toISOString(), ...(await lerConteudo()), config: await lerConfig(),
}))
export const criarCSV = async () => gerarCSV(await db.transaction('r', tabelas, lerConteudo))

export interface Previa { treinos: number; jaTem: number; series: number; exercicios: number; rotinas: number; de: string | null; ate: string | null; totalTreinos: number; totalSeries: number }

export async function preverImportacao(b: Backup): Promise<Previa> {
  const m = calcularMescla(await db.transaction('r', tabelas, lerConteudo), b), datas = b.sessoes.map(s => s.data).sort()
  return {
    treinos: m.sessoes.length, jaTem: b.sessoes.length - m.sessoes.length, series: m.series.length, exercicios: m.exercicios.length, rotinas: m.rotinas.length,
    de: datas[0] ?? null, ate: datas.at(-1) ?? null, totalTreinos: b.sessoes.length, totalSeries: b.series.length,
  }
}

/** Tudo ou nada: se algo falhar no meio, o aparelho fica como estava. */
export async function mesclar(b: Backup, comRotinas = true) {
  await db.transaction('rw', tabelas, async () => {
    const m = calcularMescla(await lerConteudo(), b)
    await db.exercicios.bulkAdd(m.exercicios)
    if (comRotinas) await db.rotinas.bulkAdd(m.rotinas)
    await db.sessoes.bulkAdd(m.sessoes)
    await db.series.bulkAdd(m.series)
  })
}

export async function substituir(b: Backup) {
  await db.transaction('rw', tabelas, async () => {
    for (const t of [db.exercicios, db.rotinas, db.sessoes, db.series]) await t.clear()
    await db.exercicios.bulkAdd(b.exercicios)
    await db.rotinas.bulkAdd(b.rotinas)
    await db.sessoes.bulkAdd(b.sessoes)
    await db.series.bulkAdd(b.series)
    await db.estado.bulkPut([{ chave: 'ativa', valor: null }, { chave: 'descanso', valor: null }])
    // O próprio arquivo é a cópia do que acabou de entrar.
    const em = Date.parse(b.exportadoEm)
    if (Number.isFinite(em)) await db.estado.put({ chave: 'backup', valor: em })
    if (b.config) await db.estado.put({ chave: 'config', valor: b.config })
  })
}

export async function apagarTudo() {
  await db.transaction('rw', tabelas, async () => {
    for (const t of tabelas) await t.clear()
    await db.exercicios.bulkAdd(EXERCICIOS_INICIAIS)
  })
}

// ---------- Lembrete ----------
export const marcarBackup = () => db.estado.put({ chave: 'backup', valor: Date.now() })
const SEMANA = 7 * 86_400_000

export interface SituacaoBackup { ultimo: number | null; novos: number; lembrar: boolean; aoTerminar: boolean }
/**
 * Lembra quando há treino feito no app e sem cópia há 7 dias. O histórico importado já tem o próprio arquivo.
 * `aoTerminar` é mais insistente: nunca fiz backup, ou já são 3 treinos sem cópia.
 */
export async function situacaoBackup(agora = Date.now()): Promise<SituacaoBackup> {
  const e = await db.estado.get('backup'), ultimo = e?.chave === 'backup' ? e.valor : null
  const novos = (await db.sessoes.where({ status: 'concluida' }).toArray()).filter(s => s.criadaEm !== null && s.criadaEm > (ultimo ?? 0)).map(s => s.criadaEm!)
  const lembrar = novos.length > 0 && agora - (ultimo ?? Math.min(...novos)) >= SEMANA
  return { ultimo, novos: novos.length, lembrar, aoTerminar: lembrar || novos.length >= 3 || (ultimo === null && novos.length > 0) }
}
