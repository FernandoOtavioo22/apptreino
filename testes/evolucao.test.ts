import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/dados/db.ts'
import { EXERCICIOS_INICIAIS } from '../src/dados/semente.ts'
import * as t from '../src/dados/treino.ts'
import * as ev from '../src/dominio/evolucao.ts'
import { escala } from '../src/ui/Grafico.tsx'
import type { Serie, Sessao } from '../src/dominio/tipos.ts'

const ex = (id: string) => EXERCICIOS_INICIAIS.find(e => e.id === id)!
const sessao = (id: string, data: string): Sessao => ({ id, data, inicio: null, fim: null, criadaEm: null, nome: '', grupos: [], rotinaId: null, exercicios: [], observacao: '', status: 'concluida', origem: 'app' })
let n = 0
const serie = (sessaoId: string, exercicioId: string, carga: number | null, reps: number | null, p: Partial<Serie> = {}): Serie => ({ id: `s${n++}`, sessaoId, exercicioId, ordem: n, carga, reps, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: '', ...p })

describe('evolução por exercício', () => {
  it('um ponto por treino, em ordem, sem contar aquecimento', () => {
    const p = ev.pontos(ex('leg-press'), [serie('b', 'leg-press', 50, 8), serie('b', 'leg-press', 99, 5, { tipo: 'aquecimento' }), serie('a', 'leg-press', 40, 8)], [sessao('b', '2026-02-01'), sessao('a', '2026-01-01')])
    expect(p.map(x => [x.data, x.carga, x.volume])).toEqual([['2026-01-01', 40, 640], ['2026-02-01', 50, 800]])
  })
  it('recorde guarda a primeira data em que foi atingido', () => {
    const p = ev.pontos(ex('puxada-alta'), [serie('a', 'puxada-alta', 50, 8), serie('b', 'puxada-alta', 50, 8), serie('c', 'puxada-alta', 45, 10)], [sessao('a', '2026-01-01'), sessao('b', '2026-01-08'), sessao('c', '2026-01-15')])
    expect(ev.recordesDe(p)).toMatchObject({ carga: { valor: 50, data: '2026-01-01' }, rm: { data: '2026-01-01' }, reps: [{ carga: 50, reps: 8, data: '2026-01-01' }, { carga: 45, reps: 10 }] })
  })
  it('sem carga ou só com minutos não quebra', () => {
    const p = ev.pontos(ex('bike'), [serie('a', 'bike', null, null, { minutos: 20 })], [sessao('a', '2026-01-01')])
    expect(p[0]).toMatchObject({ minutos: 20, carga: null, rm: null, volume: 0 })
    expect(ev.recordesDe(p)).toEqual({ carga: null, rm: null, reps: [] })
  })
})

describe('semana e calendário', () => {
  it('conta de segunda a domingo e guarda o último dia de cada grupo', () => {
    expect(ev.segundaFeira('2026-12-20')).toBe('2026-12-14')
    expect(ev.segundaFeira('2026-12-21')).toBe('2026-12-21')
    const l = ev.semana('2026-12-14', EXERCICIOS_INICIAIS, [sessao('a', '2026-12-13'), sessao('b', '2026-12-20')], [serie('a', 'leg-press', 50, 8), serie('b', 'puxada-alta', null, 8), serie('b', 'puxada-alta', 20, 8, { tipo: 'aquecimento' })])
    expect(l).toEqual([{ grupo: 'Quadríceps', series: 0, ultima: '2026-12-13' }, { grupo: 'Costas', series: 1, ultima: '2026-12-20' }])
  })
  it('monta o mês inteiro, começando na segunda', () => {
    const g = ev.grade('2026-12')
    expect([g.length % 7, g.filter(Boolean).length, g.indexOf('2026-12-01')]).toEqual([0, 31, 1])
    expect(ev.grade('2027-02').filter(Boolean).length).toBe(28)
  })
  it('anda por meses sem pular o fim do mês', () => {
    expect([ev.somarMeses('2026-12', 1), ev.somarMeses('2026-01', -1)]).toEqual(['2027-01', '2025-12'])
    expect([ev.mesesAtras('2026-05-31', 3), ev.mesesAtras('2026-12-25', 6), ev.mesesAtras('2026-12-25', 12)]).toEqual(['2026-02-28', '2026-06-25', '2025-12-25'])
  })
  it('a escala cobre os valores, inclusive quando são todos iguais', () => {
    for (const [a, b] of [[40, 65], [50, 50], [0, 0], [12.5, 15], [900, 3150]]) { const e = escala(a, b); expect(e[0]).toBeLessThanOrEqual(a); expect(e.at(-1)!).toBeGreaterThanOrEqual(b); expect(e.length).toBeLessThan(8); expect(e.length).toBeGreaterThan(1) }
  })
})

describe('aviso de recorde na hora', () => {
  beforeEach(async () => { await db.delete(); await db.open() })
  it('avisa uma vez ao superar, nunca na estreia', async () => {
    const fazer = async (carga: number, data?: string) => {
      const id = await t.iniciarVazio(data), r: string[][] = []
      await t.adicionarExercicio(id, 'puxada-alta')
      await t.mudarCarga((await t.seriesDe(id))[0].id, carga)
      for (const s of await t.seriesDe(id)) { await t.mudarReps(s.id, 8); r.push((await t.concluirSerie(s.id)).map(x => x.tipo)) }
      await t.terminar(id); return r
    }
    expect(await fazer(50, '2026-01-01')).toEqual([[], [], []])
    expect(await fazer(55)).toEqual([['carga', 'rm'], [], []])
  })
  it('treino vazio ganha o nome dos grupos ao terminar', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, 'puxada-alta')
    await t.concluirSerie((await t.seriesDe(id))[0].id); await t.terminar(id)
    expect((await db.sessoes.get(id))!.nome).toBe('Costas')
  })
})
