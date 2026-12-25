import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lerBackup } from '../src/dados/backup.ts'
import * as c from '../src/dados/copia.ts'
import { db } from '../src/dados/db.ts'
import * as t from '../src/dados/treino.ts'
import { encurtar, minutosDe, planoParado, ritmo, type ItemTempo } from '../src/dominio/plano.ts'
import type { Serie } from '../src/dominio/tipos.ts'

let n = 0
const s = (p: Partial<Serie> = {}): Serie => ({ id: `s${n++}`, sessaoId: 'a', exercicioId: 'x', ordem: n, carga: 50, reps: 8, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: '', ...p })
const ex = { incremento: 5 }

describe('plano para exercício parado', () => {
  it('pede uma repetição a mais na série mais fraca', () => {
    const p = planoParado([[s(), s({ reps: 6 }), s({ reps: 6 })]], ex, [6, 8])!
    expect(p).toMatchObject({ tipo: 'repetir', titulo: 'Faça 7 repetições na 2ª série' })
    expect(p.texto).toContain('Ao chegar a 8 em todas, suba para 55 kg')
  })
  it('no topo da meta, sobe; e avisa quando o salto é grande', () => {
    expect(planoParado([[s(), s()]], ex, [6, 8])).toMatchObject({ tipo: 'subir', titulo: 'Suba para 55 kg', texto: expect.not.stringContaining('salto') })
    expect(planoParado([[s({ carga: 5 })]], { incremento: 2.5 }, [6, 8])!.texto).toContain('50%')
  })
  it('faixa em aberto ou sem repetições: pede para anotar, sem inventar meta', () => {
    expect(planoParado([[s({ reps: 6, repsMax: 8 })]], ex)).toMatchObject({ tipo: 'anotar', texto: expect.stringContaining('6–8') })
    expect(planoParado([[s({ reps: null })]], ex)).toMatchObject({ tipo: 'anotar' })
  })
  it('cargas diferentes: iguala primeiro; sem carga: sem plano', () => {
    expect(planoParado([[s(), s({ carga: 45 })]], ex)).toMatchObject({ tipo: 'igualar', titulo: 'Use 50 kg em todas as séries' })
    expect(planoParado([[s({ carga: null })]], ex)).toBeNull()
    expect(planoParado([], ex)).toBeNull()
  })
})

describe('treino curto', () => {
  const i = (id: string, grupo: ItemTempo['grupo'], p: Partial<ItemTempo> = {}): ItemTempo => ({ id, grupo, descansoSeg: 75, feitas: 0, aquecimento: 0, series: 3, minutos: 0, ...p })
  const itens = [i('a', 'Peito'), i('b', 'Peito'), i('c', 'Costas'), i('d', 'Cardio', { series: 1, minutos: 20 })] // 7 min cada + 21
  const cortar = (min: number) => encurtar(itens, min).map(x => x.series)
  it('corta cardio, depois séries, depois o repetido, e nunca zera tudo', () => {
    expect(minutosDe(itens)).toBe(42)
    expect(cortar(60)).toEqual([3, 3, 3, 1])
    expect(cortar(21)).toEqual([3, 3, 3, 0])
    expect(cortar(17)).toEqual([3, 2, 2, 0])
    expect(cortar(12)).toEqual([3, 0, 2, 0])
    expect(cortar(1)).toEqual([1, 0, 0, 0])
  })
  it('cabe no tempo sempre que sobra mais de um exercício', () => {
    for (let m = 1; m <= 45; m++) { const r = encurtar(itens, m); expect(minutosDe(r) <= m || r.filter(x => x.series).length === 1).toBe(true) }
  })
  it('só cardio continua lá', () => { expect(encurtar([itens[3]], 5)[0].series).toBe(1) })
  it('ritmo só vale com 15 intervalos medidos', () => {
    const l = (q: number) => Array.from({ length: q }, (_, k) => s({ concluidaEm: k * 180_000 }))
    expect(ritmo(l(10), new Map([['x', 75]]))).toBe(1)
    expect(ritmo(l(20), new Map([['x', 75]]))).toBe(1.5)
  })
})

describe('durante o treino', () => {
  const A = 'puxada-alta', B = 'low-row', C = 'supino-reto-maquina'
  beforeEach(async () => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-01T18:00:00-03:00')); await db.delete(); await db.open() })
  afterEach(() => { vi.useRealTimers() })
  const abrir = async () => {
    const ids = (await db.exercicios.toArray()).map(e => e.id)
    for (const x of [A, B, C]) expect(ids).toContain(x)
    const id = await t.iniciarVazio(); for (const x of [A, B, C]) await t.adicionarExercicio(id, x)
    await t.ativar((await t.seriesDe(id, A))[0].id)
    return id
  }
  const ativo = async () => { const a = await db.estado.get('ativa'); return a?.chave === 'ativa' ? (await db.series.get(a.valor!))!.exercicioId : null }

  it('aparelho ocupado: vai para depois do próximo, mesmo com séries feitas, e volta sozinho', async () => {
    const id = await abrir()
    await t.concluirSerie((await t.seriesDe(id, A))[0].id, 8)
    const desfazer = (await t.deixarParaDepois(id, A))!
    await t.adicionarExercicio(id, 'serrote'); await desfazer()
    expect((await db.sessoes.get(id))!.exercicios).toEqual([A, B, C, 'serrote']); expect(await ativo()).toBe(A)
    await t.removerExercicio(id, 'serrote'); await t.deixarParaDepois(id, A)
    expect((await db.sessoes.get(id))!.exercicios).toEqual([B, A, C]); expect(await ativo()).toBe(B)
    for (const x of await t.seriesDe(id, B)) await t.concluirSerie(x.id, 8)
    expect(await ativo()).toBe(A)
  })
  it('no último, passa para o que ficou para trás; sozinho, não faz nada', async () => {
    const id = await abrir()
    await t.deixarParaDepois(id, C); expect(await ativo()).toBe(A)
    expect((await db.sessoes.get(id))!.exercicios).toEqual([A, C, B])
    await t.removerExercicio(id, A); await t.removerExercicio(id, B)
    expect(await t.deixarParaDepois(id, C)).toBeNull()
  })
  it('substitutos: mesmo grupo, fora do treino, os já feitos primeiro', async () => {
    const ant = await t.iniciarVazio(); await t.adicionarExercicio(ant, 'serrote')
    const [x] = await t.seriesDe(ant); await t.mudarCarga(x.id, 20); await t.concluirSerie(x.id, 8); await t.terminar(ant)
    vi.setSystemTime(new Date('2026-12-03T18:00:00-03:00'))
    const id = await abrir(), ses = (await db.sessoes.get(id))!, l = await t.substitutos(A, ses.exercicios, ses)
    expect(l[0]).toMatchObject({ ex: { id: 'serrote' }, ultima: { data: '2026-12-01' } })
    expect(l.every(y => y.ex.grupo === 'Costas' && ![A, B].includes(y.ex.id))).toBe(true)
  })
  it('troca nas rotinas mantém séries e meta, e desfaz', async () => {
    await db.rotinas.bulkAdd([{ id: 'r1', nome: 'R1', itens: [{ exercicioId: A, series: 4, repsMin: 6, repsMax: 8 }] }, { id: 'r2', nome: 'R2', itens: [A, B].map(exercicioId => ({ exercicioId, series: 3, repsMin: null, repsMax: null })) }])
    const r = await t.trocarNasRotinas(A, B)
    expect(r.nomes).toEqual(['R1']); expect((await db.rotinas.get('r1'))!.itens).toEqual([{ exercicioId: B, series: 4, repsMin: 6, repsMax: 8 }])
    await r.desfazer(); expect((await db.rotinas.get('r1'))!.itens[0].exercicioId).toBe(A)
  })
  it('encurtar corta só o que falta, desfaz sem perder o que foi feito, e sobrevive ao backup', async () => {
    const id = await abrir(); await t.concluirSerie((await t.seriesDe(id, A))[0].id, 8)
    const antes = (await t.seriesDe(id)).length, r = (await t.encurtarTreino(id, 8))!
    expect(r.minutos).toBeLessThanOrEqual(8)
    expect((await t.seriesDe(id)).length).toBeLessThan(antes); expect((await t.seriesDe(id, A))[0].concluida).toBe(true)
    expect((await db.sessoes.get(id))!.curto).toBe(true)
    const prox = (await t.seriesDe(id)).find(x => !x.concluida)!; await t.concluirSerie(prox.id, 8)
    await r.desfazer()
    expect((await t.seriesDe(id)).length).toBe(antes); expect((await t.seriesDe(id)).filter(x => x.concluida)).toHaveLength(2)
    expect((await db.sessoes.get(id))!.curto).toBeUndefined()
    expect(await t.encurtarTreino(id, 500)).toBeNull()
    await t.encurtarTreino(id, 8); await t.terminar(id)
    await c.substituir(lerBackup(JSON.stringify(await c.criarBackup())))
    expect((await db.sessoes.get(id))!.curto).toBe(true); expect((await t.resumo(id))!.anterior).toBeNull()
  })
  it('backup ao terminar: sempre se nunca fiz; depois, a cada 3 treinos', async () => {
    const treinar = async () => { const id = await t.iniciarVazio(); await t.adicionarExercicio(id, A); await t.concluirSerie((await t.seriesDe(id))[0].id, 8); await t.terminar(id); vi.setSystemTime(Date.now() + 3_600_000) }
    const ao = async () => (await c.situacaoBackup()).aoTerminar
    expect(await ao()).toBe(false); await treinar(); expect(await ao()).toBe(true)
    await c.marcarBackup(); expect(await ao()).toBe(false)
    vi.setSystemTime(Date.now() + 1000); await treinar(); await treinar(); expect(await ao()).toBe(false); await treinar(); expect(await ao()).toBe(true)
  })
})
