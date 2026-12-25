import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Banco, db } from '../src/dados/db.ts'
import * as t from '../src/dados/treino.ts'

const EX = 'puxada-alta', EX2 = 'remada-maquina'
const ativa = async () => { const e = await db.estado.get('ativa'); return e?.chave === 'ativa' ? e.valor : null }
const descanso = async () => { const e = await db.estado.get('descanso'); return e?.chave === 'descanso' ? e.valor : null }
const relogio = (iso: string) => vi.setSystemTime(new Date(iso))

/** Faz um treino completo com as cargas e repetições dadas. */
async function treinar(exercicio: string, series: [number | null, number][], data?: string) {
  const id = await t.iniciarVazio(data)
  await t.adicionarExercicio(id, exercicio)
  while ((await t.seriesDe(id)).length < series.length) await t.adicionarSerie(id, exercicio)
  while ((await t.seriesDe(id)).length > series.length) await t.tirarSerie(id, exercicio)
  for (const [i, s] of (await t.seriesDe(id)).entries()) {
    await t.mudarCarga(s.id, series[i][0]); await t.mudarReps(s.id, series[i][1]); await t.concluirSerie(s.id)
  }
  await t.terminar(id)
  return id
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  relogio('2026-12-01T18:00:00-03:00')
  await db.delete(); await db.open()
})
afterEach(() => { vi.useRealTimers() })

describe('pré-preenchimento pela última vez', () => {
  it('usa a sessão mais recente, mesmo de outra rotina', async () => {
    await treinar(EX, [[50, 10], [50, 9], [50, 8]])
    relogio('2026-12-05T18:00:00-03:00')
    await t.salvarComoRotina(await treinar(EX, [[55, 8], [55, 7], [52.5, 6]]), 'Costas')
    relogio('2026-12-08T18:00:00-03:00')
    const id = await t.iniciarVazio()
    await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id)).map(s => [s.carga, s.reps, s.concluida])).toEqual([[55, 8, false], [55, 7, false], [52.5, 6, false]])
    expect((await t.ultimaVez(EX, (await db.sessoes.get(id))!))?.data).toBe('2026-12-05')
  })
  it('treino lançado depois com data antiga não vira a última vez', async () => {
    await treinar(EX, [[60, 8]])
    await treinar(EX, [[40, 12]], '2026-11-10')
    relogio('2026-12-03T18:00:00-03:00')
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id))[0].carga).toBe(60)
  })
  it('num treino de data passada, olha só o que veio antes dele', async () => {
    await treinar(EX, [[40, 12]], '2026-11-10')
    await treinar(EX, [[60, 8]])
    const id = await t.iniciarVazio('2026-11-20'); await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id))[0].carga).toBe(40)
    expect((await db.sessoes.get(id))!.inicio).toBeNull()
  })
  it('dois treinos no mesmo dia: vale o mais tarde', async () => {
    await treinar(EX, [[50, 10]])
    relogio('2026-12-01T20:00:00-03:00')
    await treinar(EX, [[55, 10]])
    relogio('2026-12-01T21:00:00-03:00')
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id))[0].carga).toBe(55)
  })
  it('sem histórico, abre 3 séries vazias em vez de inventar carga', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id)).map(s => [s.carga, s.reps])).toEqual([[null, null], [null, null], [null, null]])
  })
  it('última vez sem repetições: sugere as anteriores com a carga mais nova', async () => {
    await treinar(EX, [[27.5, 8]])
    relogio('2026-12-02T18:00:00-03:00')
    const b = await treinar(EX, [[30, 1]])
    await db.series.where({ sessaoId: b }).modify({ reps: null })
    relogio('2026-12-03T18:00:00-03:00')
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    expect((await t.seriesDe(id))[0]).toMatchObject({ carga: 30, reps: 8 })
  })
  it('ver a rotina mostra as cargas da última vez e não inicia treino', async () => {
    const r = await t.salvarComoRotina(await treinar(EX, [[50, 8], [50, 7]]), 'Costas')
    relogio('2026-12-05T18:00:00-03:00')
    const antes = [await db.sessoes.count(), await db.series.count()]
    const p = (await t.previaRotina(r))!
    expect([await db.sessoes.count(), await db.series.count()]).toEqual(antes)
    expect(await t.sessaoAberta()).toBeUndefined()
    const id = await t.iniciarRotina(r), limpa = (l: { carga: number | null; reps: number | null }[]) => l.map(s => [s.carga, s.reps])
    expect(limpa(p.itens[0].series)).toEqual(limpa(await t.seriesDe(id)))
    expect(limpa(p.itens[0].series)).toEqual([[50, 8], [50, 7]])
  })
  it('mantém a faixa de repetições', async () => {
    const a = await treinar(EX, [[50, 6]])
    await db.series.where({ sessaoId: a }).modify({ repsMax: 8 })
    relogio('2026-12-02T18:00:00-03:00')
    const id = await t.repetirSessao(a)
    expect((await t.seriesDe(id))[0]).toMatchObject({ reps: 6, repsMax: 8 })
    expect([t.passoReps({ reps: 6, repsMax: 8 }, 1), t.passoReps({ reps: 6, repsMax: 8 }, -1), t.passoReps({ reps: 6, repsMax: null }, 1)]).toEqual([8, 6, 7])
  })
})

describe('durante o treino', () => {
  it('repetir um treino inteiro custa um toque por série', async () => {
    const a = await t.iniciarVazio()
    for (const ex of [EX, EX2]) {
      await t.adicionarExercicio(a, ex)
      for (const s of await t.seriesDe(a, ex)) { await t.mudarCarga(s.id, 40); await t.mudarReps(s.id, 8); await t.concluirSerie(s.id) }
    }
    await t.terminar(a)
    relogio('2026-12-04T18:00:00-03:00')
    const b = await t.repetirSessao(a)
    let toques = 0
    while ((await t.seriesDe(b)).some(s => !s.concluida)) { await t.concluirSerie((await ativa())!); toques++ }
    expect(toques).toBe(6)
    const limpo = async (id: string) => (await t.seriesDe(id)).map(s => [s.exercicioId, s.carga, s.reps]).sort()
    expect(await limpo(b)).toEqual(await limpo(a))
  })
  it('carga nova vale para as próximas pendentes, não para as feitas', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    const [a, b] = await t.seriesDe(id)
    await t.mudarCarga(a.id, 50); await t.mudarReps(a.id, 8); await t.concluirSerie(a.id)
    await t.mudarCarga(b.id, 55)
    expect((await t.seriesDe(id)).map(s => s.carga)).toEqual([50, 55, 55])
  })
  it('número de séries muda no treino e vale no próximo', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX); await t.adicionarSerie(id, EX)
    for (const s of await t.seriesDe(id)) { await t.mudarReps(s.id, 8); await t.concluirSerie(s.id) }
    await t.terminar(id)
    relogio('2026-12-02T18:00:00-03:00')
    expect((await t.seriesDe(await t.repetirSessao(id))).length).toBe(4)
  })
  it('atualizar a rotina leva o novo número de séries', async () => {
    const a = await treinar(EX, [[50, 8], [50, 8], [50, 8]]), r = await t.salvarComoRotina(a, 'Costas')
    relogio('2026-12-02T18:00:00-03:00')
    const b = await t.iniciarRotina(r); await t.adicionarSerie(b, EX)
    for (const s of await t.seriesDe(b)) await t.concluirSerie(s.id)
    await t.terminar(b); await t.atualizarRotina(r, b)
    expect((await db.rotinas.get(r))!.itens[0].series).toBe(4)
  })
  it('trocar exercício guarda o que já foi feito', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    const [a] = await t.seriesDe(id); await t.mudarReps(a.id, 8); await t.concluirSerie(a.id)
    await t.trocarExercicio(id, EX, EX2)
    expect((await db.sessoes.get(id))!.exercicios).toEqual([EX, EX2])
    expect([(await t.seriesDe(id, EX)).length, (await t.seriesDe(id, EX2)).length]).toEqual([1, 2])
  })
  it('desfaz a exclusão de série, exercício e treino', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX); await t.adicionarExercicio(id, EX2)
    const foto = async () => JSON.stringify([(await db.sessoes.get(id))?.exercicios, (await t.seriesDe(id)).sort((a, b) => a.id.localeCompare(b.id))])
    await t.ativar((await t.seriesDe(id, EX))[1].id)
    const antes = await foto(), onde = await ativa()
    await (await t.excluirSerie((await t.seriesDe(id, EX))[1].id))(); expect(await foto()).toBe(antes)
    await (await t.removerExercicio(id, EX))(); expect(await foto()).toBe(antes); expect(await ativa()).toBe(onde)
    await (await t.excluirSessao(id))(); expect(await foto()).toBe(antes)
  })
  it('não abre dois treinos ao mesmo tempo', async () => {
    await t.iniciarVazio()
    await expect(t.iniciarVazio()).rejects.toThrow('aberto')
  })
  it('fechar à força não perde nada: outra conexão lê o mesmo estado', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    const [a, b] = await t.seriesDe(id)
    await t.mudarCarga(a.id, 47.5); await t.mudarReps(a.id, 8); await t.concluirSerie(a.id)
    db.close()
    const outra = new Banco(); await outra.open()
    expect((await outra.sessoes.where({ status: 'andamento' }).first())?.id).toBe(id)
    expect(await outra.series.get(a.id)).toMatchObject({ carga: 47.5, reps: 8, concluida: true })
    expect(await outra.estado.get('ativa')).toMatchObject({ valor: b.id })
    expect(await outra.estado.get('descanso')).toMatchObject({ valor: { duracao: 90 } })
    outra.close(); await db.open()
  })
})

describe('descanso', () => {
  it('conta pelo horário de término, mesmo com o app suspenso', async () => {
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX)
    await t.concluirSerie((await ativa())!)
    expect(t.restante((await descanso())!)).toBe(90)
    relogio('2026-12-01T18:01:00-03:00')
    expect(t.restante((await descanso())!)).toBe(30)
    await t.ajustarDescanso(15); expect(t.restante((await descanso())!)).toBe(45)
    expect(await t.marcarAvisado()).toBe(false)
    relogio('2026-12-01T18:03:00-03:00')
    expect(await t.marcarAvisado()).toBe(true)
    expect(await t.marcarAvisado()).toBe(false)
  })
  it('não inicia em data passada nem ao editar treino antigo', async () => {
    const id = await t.iniciarVazio('2026-11-20'); await t.adicionarExercicio(id, EX)
    await t.concluirSerie((await ativa())!); expect(await descanso()).toBeNull()
    await t.terminar(id); await t.adicionarSerie(id, EX)
    await t.concluirSerie((await ativa())!); expect(await descanso()).toBeNull()
  })
})

describe('terminar', () => {
  it('descarta pendentes, atravessa a meia-noite no dia certo e soma o volume', async () => {
    relogio('2026-12-20T23:40:00-03:00')
    const id = await t.iniciarVazio(); await t.adicionarExercicio(id, EX); await t.adicionarExercicio(id, EX2)
    const [a] = await t.seriesDe(id, EX)
    await t.mudarCarga(a.id, 50); await t.mudarReps(a.id, 8)
    relogio('2026-12-21T00:20:00-03:00')
    await t.concluirSerie(a.id); await t.terminar(id)
    const r = (await t.resumo(id))!
    expect(r.sessao).toMatchObject({ data: '2026-12-20', status: 'concluida', exercicios: [EX], grupos: ['Costas'] })
    expect([r.series, r.volume, r.sessao.fim! - r.sessao.inicio!]).toEqual([1, 400, 40 * 60_000])
    expect((await t.seriesDe(id)).length).toBe(1)
  })
  it('aponta recorde frente a sessões anteriores', async () => {
    await treinar(EX, [[50, 8]])
    relogio('2026-12-05T18:00:00-03:00')
    const b = await treinar(EX, [[55, 8]])
    expect((await t.resumo(b))!.itens[0].recordes.map(r => r.tipo)).toEqual(['carga', 'rm'])
  })
})
