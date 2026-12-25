import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerBackup } from '../src/dados/backup.ts'
import * as c from '../src/dados/copia.ts'
import { db } from '../src/dados/db.ts'
import { EXERCICIOS_INICIAIS } from '../src/dados/semente.ts'
import * as t from '../src/dados/treino.ts'
import { sugerirCarga } from '../src/dominio/calculos.ts'
import { parados } from '../src/dominio/evolucao.ts'
import type { Serie, Sessao } from '../src/dominio/tipos.ts'

const EX = 'puxada-alta'
let n = 0
const s = (carga: number | null, reps: number | null, p: Partial<Serie> = {}): Serie => ({ id: `s${n++}`, sessaoId: 'a', exercicioId: EX, ordem: n, carga, reps, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: '', ...p })

describe('hora de subir a carga', () => {
  it('com meta, só quando todas as séries chegam ao topo', () => {
    expect(sugerirCarga([[s(50, 8), s(50, 8), s(50, 9)]], [6, 8], 5)).toEqual({ de: 50, para: 55, motivo: 'topo', reps: 8 })
    expect(sugerirCarga([[s(50, 8), s(50, 8), s(50, 7)]], [6, 8], 5)).toBeNull()
  })
  it('faixa sem número exato não prova nada', () => expect(sugerirCarga([[s(50, 6, { repsMax: 8 }), s(50, 6, { repsMax: 8 })]], [6, 8], 5)).toBeNull())
  it('sem meta, precisa de dois treinos seguidos iguais ou melhores', () => {
    const a = [s(20, 8), s(20, 8)]
    expect(sugerirCarga([a], undefined, 2.5)).toBeNull()
    expect(sugerirCarga([a, [s(20, 8), s(20, 8)]], undefined, 2.5)).toMatchObject({ para: 22.5, motivo: 'repetiu' })
    expect(sugerirCarga([a, [s(17.5, 8), s(17.5, 8)]], undefined, 2.5)).toBeNull()
    expect(sugerirCarga([a, [s(20, 8), s(20, 6)]], undefined, 2.5)).toBeNull()
  })
  it('anotação "aumentar carga" vale; "aumentou" e "não aumentar" não', () => {
    const com = (observacao: string) => sugerirCarga([[s(50, 6, { repsMax: 8, observacao })]], [6, 8], 5)?.motivo ?? null
    expect(['da pra aumentar carga', 'Aumentar a carga', 'aumentou carga', 'não aumentar carga', ''].map(com)).toEqual(['anotou', 'anotou', null, null, null])
  })
  it('ignora aquecimento e não sugere sem carga ou com cargas diferentes', () => {
    expect(sugerirCarga([[s(20, 5, { tipo: 'aquecimento' }), s(50, 8)]], [6, 8], 5)?.para).toBe(55)
    expect(sugerirCarga([[s(null, 8)]], [6, 8], 5)).toBeNull()
    expect(sugerirCarga([[s(50, 8), s(45, 8)]], [6, 8], 5)).toBeNull()
    expect(sugerirCarga([], [6, 8], 5)).toBeNull()
  })
})

describe('meta de repetições no treino', () => {
  beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-01T18:00:00-03:00')); await db.delete(); await db.open() })
  afterEach(() => { vi.useRealTimers() })
  const novo = async () => { const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX); return id }

  it('grava o número exato em um toque e volta a perguntar no treino seguinte', async () => {
    const a = await novo()
    await t.mudarCarga((await t.seriesDe(a))[0].id, 50); await t.mudarFaixa(a, EX, [6, 8])
    for (const [i, x] of (await t.seriesDe(a)).entries()) await t.concluirSerie(x.id, [8, 7, 6][i])
    expect((await t.seriesDe(a)).map(x => [x.reps, x.repsMax, x.faixa])).toEqual([[8, null, [6, 8]], [7, null, [6, 8]], [6, null, [6, 8]]])
    await t.terminar(a)
    vi.setSystemTime(new Date('2026-12-04T18:00:00-03:00'))
    const b = await novo()
    expect((await t.seriesDe(b)).map(x => [x.carga, x.reps, x.repsMax])).toEqual([[50, 6, 8], [50, 6, 8], [50, 6, 8]])
    expect(await t.sugestaoCarga((await db.exercicios.get(EX))!, (await db.sessoes.get(b))!, [6, 8])).toBeNull()
    for (const x of await t.seriesDe(b)) await t.concluirSerie(x.id, 8)
    await t.terminar(b)
    vi.setSystemTime(new Date('2026-12-07T18:00:00-03:00'))
    const d = await novo()
    expect((await t.sugestaoCarga((await db.exercicios.get(EX))!, (await db.sessoes.get(d))!, [6, 8]))?.para).toBe(55)
  })
  it('reabrir volta a perguntar; mudar a meta vale para a rotina', async () => {
    const a = await novo(); await t.mudarFaixa(a, EX, [6, 8])
    const [x] = await t.seriesDe(a); await t.concluirSerie(x.id, 7); await t.reabrirSerie(x.id)
    expect(await db.series.get(x.id)).toMatchObject({ reps: 6, repsMax: 8, concluida: false })
    await t.concluirSerie(x.id, 8); await t.terminar(a)
    const r = await t.salvarComoRotina(a, 'Costas')
    expect((await db.rotinas.get(r))!.itens[0]).toMatchObject({ repsMin: 6, repsMax: 8 })
    const b = await t.iniciarRotina(r); await t.mudarFaixa(b, EX, [8, 12])
    expect((await db.rotinas.get(r))!.itens[0]).toMatchObject({ repsMin: 8, repsMax: 12 })
    await t.mudarFaixa(b, EX, undefined)
    expect((await t.seriesDe(b))[0].faixa).toBeUndefined()
  })
  it('a meta sobrevive ao backup, e backup antigo sem meta continua valendo', async () => {
    const a = await novo(); await t.mudarFaixa(a, EX, [6, 8]); await t.concluirSerie((await t.seriesDe(a))[0].id, 8); await t.terminar(a)
    const b = lerBackup(JSON.stringify(await c.criarBackup())); await c.apagarTudo(); await c.substituir(b)
    expect((await db.series.toArray())[0].faixa).toEqual([6, 8])
    for (const x of b.series) delete x.faixa
    expect(() => lerBackup(JSON.stringify(b))).not.toThrow()
    b.series[0].faixa = [8, 6]; expect(() => lerBackup(JSON.stringify(b))).toThrow('série')
  })
})

describe('exercícios parados', () => {
  const ex = EXERCICIOS_INICIAIS.filter(e => e.id === EX)
  const dia = (i: number) => `2026-${String(9 + Math.floor(i / 4)).padStart(2, '0')}-${String(1 + (i % 4) * 7).padStart(2, '0')}`
  const monta = (l: [number, number][]) => { const ses: Sessao[] = l.map((_, i) => ({ id: `d${i}`, data: dia(i), inicio: null, fim: null, criadaEm: null, nome: '', grupos: [], rotinaId: null, exercicios: [], observacao: '', status: 'concluida', origem: 'app' })); return parados(ex, ses, l.map(([c, r], i) => s(c, r, { sessaoId: `d${i}` })), '2026-11-25') }
  const igual = (n: number): [number, number][] => Array.from({ length: n }, () => [50, 8])
  it('aponta desde quando não melhora', () => expect(monta([[45, 8], ...igual(11)])).toMatchObject([{ carga: 50, desde: '2026-09-08', treinos: 10 }]))
  it('subir repetições na mesma carga conta como progresso', () => expect(monta([...igual(11), [50, 9]])).toEqual([]))
  it('baixar a carga não conta como progresso', () => expect(monta([...igual(9), [45, 8], [45, 8], [45, 8]])).toMatchObject([{ carga: 45, desde: '2026-09-01' }]))
  it('poucos treinos não entram', () => expect(monta(igual(5))).toEqual([]))
})
