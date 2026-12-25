import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerBackup } from '../src/dados/backup.ts'
import * as c from '../src/dados/copia.ts'
import { db, lerConfig, salvarConfig } from '../src/dados/db.ts'
import { EXERCICIOS_INICIAIS } from '../src/dados/semente.ts'
import * as t from '../src/dados/treino.ts'
import { cargaLeve, proximaRotina } from '../src/dominio/calculos.ts'
import { resumoMes } from '../src/dominio/evolucao.ts'
import type { Serie, Sessao } from '../src/dominio/tipos.ts'

const EX = 'puxada-alta' // incremento 5
const relogio = (iso: string) => vi.setSystemTime(new Date(iso))
async function treinar(rotina: string | null, carga?: number, leve?: boolean) {
  const id = rotina ? await t.iniciarRotina(rotina, undefined, leve) : await t.iniciarVazio()
  if (!rotina) await t.adicionarExercicio(id, EX)
  const l = await t.seriesDe(id)
  if (carga) await t.mudarCarga(l[0].id, carga)
  const recs = []
  for (const s of l) recs.push(...await t.concluirSerie(s.id, 8))
  await t.terminar(id)
  return { id, recs }
}
beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); relogio('2026-12-01T18:00:00-03:00'); await db.delete(); await db.open() })
afterEach(() => { vi.useRealTimers() })

describe('dia e semana leve', () => {
  it('reduz em passos que existem na máquina', () => {
    expect([cargaLeve(50, 0.7, 5), cargaLeve(41, 0.7, 4), cargaLeve(12.5, 0.7, 2.5), cargaLeve(5, 0.7, 5), cargaLeve(null, 0.7, 5), cargaLeve(0, 0.7, 5)]).toEqual([35, 29, 7.5, 5, null, 0])
  })
  it('não vira última vez, recorde, sugestão nem comparação', async () => {
    const r = await t.salvarComoRotina((await treinar(null, 50)).id, 'Costas')
    relogio('2026-12-03T18:00:00-03:00')
    expect((await t.previaRotina(r, undefined, true))!.itens[0].series[0].carga).toBe(35)
    const leve = await treinar(r, undefined, true)
    expect((await t.seriesDe(leve.id)).map(s => s.carga)).toEqual([35, 35, 35])
    expect(await t.resumo(leve.id)).toMatchObject({ anterior: null, itens: [{ recordes: [] }] })
    relogio('2026-12-05T18:00:00-03:00')
    const n = await treinar(r)
    expect((await t.seriesDe(n.id))[0].carga).toBe(50)
    expect(n.recs).toEqual([])
    expect((await t.resumo(n.id))!.anterior).toEqual({ data: '2026-12-01', volume: 1200 })
  })
  it('a semana leve liga sozinha, só dentro dos dias dela', async () => {
    const r = await t.salvarComoRotina((await treinar(null, 50)).id, 'Costas')
    await salvarConfig({ semanaLeve: { de: '2026-12-02', ate: '2026-12-08' }, fatorLeve: 0.8 })
    relogio('2026-12-08T23:50:00-03:00')
    expect((await t.previaRotina(r))!.itens[0].series[0].carga).toBe(40)
    expect((await t.previaRotina(r, undefined, false))!.leve).toBe(false)
    relogio('2026-12-09T00:10:00-03:00')
    expect((await t.previaRotina(r))!.leve).toBe(false)
  })
  it('ligar no meio muda só as séries que faltam, e desligar devolve a carga', async () => {
    const r = await t.salvarComoRotina((await treinar(null, 50)).id, 'Costas')
    relogio('2026-12-03T18:00:00-03:00')
    const id = await t.iniciarRotina(r); await t.concluirSerie((await t.seriesDe(id))[0].id, 8)
    const cargas = async () => (await t.seriesDe(id)).map(s => s.carga)
    await t.mudarLeve(id, true); expect(await cargas()).toEqual([50, 35, 35])
    await t.mudarLeve(id, false); expect(await cargas()).toEqual([50, 50, 50])
    expect((await db.sessoes.get(id))!.leve).toBeUndefined()
  })
  it('metas, semana leve e treino leve sobrevivem ao backup', async () => {
    const r = await t.salvarComoRotina((await treinar(null, 50)).id, 'Costas')
    relogio('2026-12-03T18:00:00-03:00'); const l = await treinar(r, undefined, true)
    await salvarConfig({ metas: { Costas: 12 }, semanaLeve: { de: '2026-12-03', ate: '2026-12-09' } })
    const b = lerBackup(JSON.stringify(await c.criarBackup())); await c.apagarTudo(); await c.substituir(b)
    expect((await db.sessoes.get(l.id))!.leve).toBe(0.7)
    expect(await lerConfig()).toMatchObject({ metas: { Costas: 12 }, semanaLeve: { ate: '2026-12-09' } })
  })
})

describe('rotina do dia', () => {
  it('segue a ordem que costumo fazer', () => {
    const e = ['A', 'B', 'C']
    expect(proximaRotina(['A', 'B', 'C', 'A', 'B', 'C', 'A'], e)).toBe('B')
    expect(proximaRotina(['A', 'B', 'A', 'C', 'A', 'B', 'A'], e)).toBe('B')
  })
  it('sem padrão, a mais parada; ignora rotina apagada; sem rotinas, nenhuma', () => {
    expect(proximaRotina(['C', 'B', 'A'], ['A', 'B', 'C'])).toBe('C')
    expect(proximaRotina(['A', 'X', 'A'], ['A', 'B'])).toBe('A')
    expect(proximaRotina([], ['B'])).toBe('B')
    expect(proximaRotina(['A'], [])).toBeNull()
  })
})

describe('resumo do mês', () => {
  let n = 0
  const ses = (id: string, data: string, p: Partial<Sessao> = {}): Sessao => ({ id, data, inicio: null, fim: null, criadaEm: null, nome: '', grupos: [], rotinaId: null, exercicios: [], observacao: '', status: 'concluida', origem: 'app', ...p })
  const s = (sessaoId: string, carga: number, reps = 10): Serie => ({ id: `s${n++}`, sessaoId, exercicioId: EX, ordem: n, carga, reps, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: '' })
  it('compara o mês em andamento com os mesmos dias do anterior', () => {
    const l = [ses('a', '2026-11-05'), ses('b', '2026-11-28'), ses('c', '2026-12-04')]
    const r = resumoMes('2026-12', '2026-12-10', EXERCICIOS_INICIAIS, l, [s('a', 40), s('b', 45), s('c', 50)])
    expect(r).toMatchObject({ treinos: 1, series: 1, volume: 500, antes: { treinos: 1, volume: 400 }, ateDia: 10, recordes: 1, subiu: [{ de: 45, para: 50 }] })
  })
  it('mês fechado compara inteiro; estreia não é recorde; leve não sobe', () => {
    const l = [ses('a', '2026-10-05'), ses('b', '2026-11-28', { leve: 0.7 })]
    expect(resumoMes('2026-11', '2026-12-10', EXERCICIOS_INICIAIS, l, [s('a', 40), s('b', 45)])).toMatchObject({ antes: { treinos: 1 }, ateDia: null, recordes: 0, subiu: [] })
    expect(resumoMes('2026-10', '2026-12-10', EXERCICIOS_INICIAIS, l, [s('a', 40)])).toMatchObject({ antes: null, recordes: 0, subiu: [] })
  })
})
