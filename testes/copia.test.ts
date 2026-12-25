import { beforeEach, describe, expect, it } from 'vitest'
import { lerBackup, type Backup } from '../src/dados/backup.ts'
import * as c from '../src/dados/copia.ts'
import { db, salvarConfig } from '../src/dados/db.ts'
import { novoExercicio } from '../src/dados/semente.ts'
import * as t from '../src/dados/treino.ts'

const EX = 'puxada-alta', DIA = 86_400_000
const ordenar = (l: { id: string }[]) => [...l].sort((a, b) => a.id.localeCompare(b.id))
const foto = async () => ({ exercicios: ordenar(await db.exercicios.toArray()), rotinas: ordenar(await db.rotinas.toArray()), sessoes: ordenar(await db.sessoes.toArray()), series: ordenar(await db.series.toArray()), config: await db.estado.get('config') })
const ida = (b: Backup) => lerBackup(JSON.stringify(b))

async function treino(carga: number | null, data?: string) {
  const id = await t.iniciarVazio(data)
  await t.adicionarExercicio(id, EX)
  for (const s of await t.seriesDe(id)) { await t.mudarCarga(s.id, carga); await t.mudarReps(s.id, 8); await t.concluirSerie(s.id) }
  await t.terminar(id)
  return id
}
beforeEach(async () => { await db.delete(); await db.open() })

describe('exportar e restaurar', () => {
  it('exportar, apagar tudo e restaurar devolve exatamente os mesmos dados', async () => {
    await t.salvarComoRotina(await treino(52.5), 'Costas; "pesado"')
    const b = await treino(null, '2026-11-02')
    await t.editarSessao(b, { observacao: 'linha 1\nlinha 2 🏋️' })
    await t.anotarSerie((await t.seriesDe(b))[0].id, 'ombro doeu')
    await db.exercicios.update(EX, { observacao: 'banco no furo 4', arquivado: true })
    await db.exercicios.add(novoExercicio({ id: 'novo', nome: 'Meu exercício', grupo: 'Glúteos', tipoCarga: 'corporal' }))
    await salvarConfig({ tema: 'claro', som: false })
    const antes = await foto(), arquivo = ida(await c.criarBackup())
    await c.apagarTudo()
    expect([await db.sessoes.count(), await db.series.count(), await db.rotinas.count()]).toEqual([0, 0, 0])
    await c.substituir(arquivo)
    expect(await foto()).toEqual(antes)
  })
  it('um treino aberto sobrevive à restauração', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    const b = ida(await c.criarBackup())
    await c.apagarTudo(); await c.substituir(b)
    expect((await t.sessaoAberta())?.id).toBe(id)
  })
})

describe('importar', () => {
  it('importar o mesmo arquivo duas vezes não duplica nada', async () => {
    await t.salvarComoRotina(await treino(50), 'Costas')
    const b = ida(await c.criarBackup())
    await c.apagarTudo()
    await c.mesclar(b); const uma = await foto()
    expect(await c.preverImportacao(b)).toMatchObject({ treinos: 0, jaTem: 1, series: 0, exercicios: 0, rotinas: 0 })
    await c.mesclar(b); expect(await foto()).toEqual(uma)
  })
  it('mesclar mantém os treinos daqui e as correções feitas neles', async () => {
    const a = await treino(50), b = ida(await c.criarBackup())
    await t.mudarCarga((await t.seriesDe(a))[0].id, 55)
    const nova = await treino(60)
    await c.mesclar(b)
    expect((await t.seriesDe(a))[0].carga).toBe(55)
    expect(await db.sessoes.get(nova)).toBeTruthy()
  })
  it('exercício de mesmo nome não vira dois', async () => {
    await treino(50)
    const b = ida(await c.criarBackup())
    b.exercicios.push(novoExercicio({ id: 'outro-id', nome: 'Remada CURVADA', grupo: 'Costas' }))
    b.sessoes[0].exercicios.push('outro-id'); b.series[0].exercicioId = 'outro-id'
    await c.apagarTudo()
    await db.exercicios.add(novoExercicio({ id: 'meu-id', nome: 'remada curvada', grupo: 'Costas' }))
    await c.mesclar(b)
    expect(await db.exercicios.get('outro-id')).toBeUndefined()
    expect((await db.series.get(b.series[0].id))!.exercicioId).toBe('meu-id')
    expect((await db.sessoes.get(b.sessoes[0].id))!.exercicios).toContain('meu-id')
  })
  it('não deixa dois treinos abertos', async () => {
    await t.iniciarVazio(); const b = ida(await c.criarBackup())
    await c.apagarTudo(); const aqui = await t.iniciarVazio()
    await c.mesclar(b)
    expect((await db.sessoes.where({ status: 'andamento' }).toArray()).map(s => s.id)).toEqual([aqui])
  })
  it('recusa arquivo errado, estragado ou de versão futura, sem gravar', async () => {
    await treino(50)
    const b = await c.criarBackup(), antes = await foto(), com = (m: (x: Backup) => void) => { const x = structuredClone(b); m(x); return JSON.stringify(x) }
    expect(() => lerBackup('oi')).toThrow('JSON')
    expect(() => lerBackup('{}')).toThrow('não é um backup')
    expect(() => lerBackup('null')).toThrow('não é um backup')
    expect(() => lerBackup(com(x => { x.versao = 99 }))).toThrow('mais nova')
    expect(() => lerBackup(com(x => { x.sessoes[0].data = '2026-02-30' }))).toThrow('treino nº 1')
    expect(() => lerBackup(com(x => { x.series[0].carga = '50' as never }))).toThrow('série nº 1')
    expect(() => lerBackup(com(x => { x.series[0].sessaoId = 'sumiu' }))).toThrow('soltos')
    expect(() => lerBackup(com(x => { x.series.push(x.series[0]) }))).toThrow('repetido')
    expect(await foto()).toEqual(antes)
  })
})

describe('CSV e lembrete', () => {
  it('uma linha por série, com vírgula decimal e texto protegido', async () => {
    const id = await treino(52.5); await t.anotarSerie((await t.seriesDe(id))[0].id, 'dor; "leve"')
    const l = (await c.criarCSV()).trim().split('\r\n')
    expect(l.length).toBe(4)
    expect(l[1]).toContain(';1;52,5;total;8;;;normal;sim;"dor; ""leve"""')
  })
  it('lembra só depois de 7 dias com treino novo', async () => {
    await treino(50); const agora = Date.now()
    expect((await c.situacaoBackup(agora + 6 * DIA)).lembrar).toBe(false)
    expect((await c.situacaoBackup(agora + 7 * DIA + 1000)).lembrar).toBe(true)
    await new Promise(r => setTimeout(r, 5)); await c.marcarBackup()
    expect(await c.situacaoBackup(agora + 30 * DIA)).toMatchObject({ novos: 0, lembrar: false })
  })
})
