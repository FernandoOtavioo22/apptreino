import { encurtar, itemTempo, minutosDe, ritmo, type ItemTempo } from '../dominio/plano.ts'
import { db, lerConfig, novoId } from './db.ts'
import { dataLocal } from '../dominio/datas.ts'
import { juntar } from '../dominio/formato.ts'
import { cargaLeve, proximaRotina, recordes, sugerirCarga, valida, volumeSerie, type Recorde, type Sugestao } from '../dominio/calculos.ts'
import type { Config, Descanso, Exercicio, Faixa, Grupo, ItemRotina, Rotina, Serie, Sessao, TipoSerie } from '../dominio/tipos.ts'

export type Desfazer = () => Promise<void>
const tudo = [db.sessoes, db.series, db.exercicios, db.rotinas, db.estado]
const porOrdem = (a: Serie, b: Serie) => a.ordem - b.ordem
const chaveTempo = (s: Sessao) => `${s.data}|${String(s.inicio ?? 0).padStart(15, '0')}`

export const seriesDe = async (sessaoId: string, exercicioId?: string) =>
  (await db.series.where({ sessaoId }).toArray()).filter(s => !exercicioId || s.exercicioId === exercicioId).sort(porOrdem)

export const sessaoAberta = () => db.sessoes.where({ status: 'andamento' }).first()

// ---------- Última vez ----------

export interface UltimaVez { data: string; series: Serie[] }

/** Última sessão concluída com o exercício, em qualquer rotina, até a data da sessão informada. */
export const ultimaVez = async (exercicioId: string, sessao: Sessao, soComReps = false): Promise<UltimaVez | null> => (await ultimasVezes(exercicioId, sessao, 1, soComReps))[0] ?? null

/** Os últimos `n` treinos em que o exercício foi feito antes desta sessão, do mais novo ao mais antigo. */
async function ultimasVezes(exercicioId: string, sessao: Sessao, n: number, soComReps = false): Promise<UltimaVez[]> {
  const feitas = (await db.series.where({ exercicioId }).toArray()).filter(s => s.concluida && s.sessaoId !== sessao.id && (!soComReps || s.reps !== null))
  const sessoes = (await db.sessoes.bulkGet([...new Set(feitas.map(s => s.sessaoId))]))
    .filter((s): s is Sessao => !!s && s.status === 'concluida' && !s.leve && s.data <= sessao.data)
    .filter(s => s.data < sessao.data || s.inicio === null || sessao.inicio === null || s.inicio < sessao.inicio)
    .sort((a, b) => (chaveTempo(a) < chaveTempo(b) ? 1 : -1))
  return sessoes.slice(0, n).map(a => ({ data: a.data, series: feitas.filter(s => s.sessaoId === a.id).sort(porOrdem) }))
}

export async function sugestaoCarga(ex: Exercicio, sessao: Sessao, faixa: Faixa | undefined): Promise<Sugestao | null> {
  return ex.tipoCarga === 'cardio' || sessao.leve ? null : sugerirCarga((await ultimasVezes(ex.id, sessao, 2)).map(u => u.series), faixa, ex.incremento)
}

export const faixaDe = (min: number | null, max: number | null): Faixa | undefined => (min !== null && max !== null && min < max ? [min, max] : undefined)

const serieVazia = (sessaoId: string, exercicioId: string, ordem: number): Serie => ({
  id: novoId(), sessaoId, exercicioId, ordem, carga: null, reps: null, repsMax: null, minutos: null,
  tipo: 'normal', concluida: false, concluidaEm: null, observacao: '',
})

/** Copia carga e repetições da última vez. `n` conta só séries de trabalho; o aquecimento vem junto. */
async function montar(sessao: Sessao, exercicioId: string, n?: number, faixa?: Pick<ItemRotina, 'repsMin' | 'repsMax'>): Promise<Serie[]> {
  const ex = await db.exercicios.get(exercicioId)
  if (!ex) return []
  const ult = (await ultimaVez(exercicioId, sessao))?.series ?? []
  let trabalho = ult.filter(s => s.tipo !== 'aquecimento')
  // Última vez anotada sem repetições: sugere as da vez anterior que as tinha, mantendo a carga mais recente.
  if (trabalho.some(s => s.reps === null && s.minutos === null)) {
    const m = (await ultimaVez(exercicioId, sessao, true))?.series.find(s => s.tipo !== 'aquecimento')
    if (m) trabalho = trabalho.map(s => (s.reps === null ? { ...s, reps: m.reps, repsMax: m.repsMax } : s))
  }
  const qtd = Math.max(1, n ?? (trabalho.length || ex.seriesPadrao))
  const modelos: (Serie | undefined)[] = [...ult.filter(s => s.tipo === 'aquecimento'), ...Array.from({ length: qtd }, (_, i) => trabalho[i] ?? trabalho.at(-1))]
  // A meta vem da rotina; sem ela, da última vez. Com meta, a série volta a perguntar quantas repetições saíram.
  const meta = faixaDe(faixa?.repsMin ?? null, faixa?.repsMax ?? null) ?? trabalho.map(s => s.faixa ?? faixaDe(s.reps, s.repsMax)).find(Boolean)
  return modelos.map((m, i) => ({
    ...serieVazia(sessao.id, exercicioId, i),
    ...(m ? { carga: sessao.leve && m.tipo !== 'aquecimento' ? cargaLeve(m.carga, sessao.leve, ex.incremento) : m.carga, reps: m.reps, repsMax: m.repsMax, minutos: m.minutos, tipo: m.tipo } : { reps: faixa?.repsMin ?? null, repsMax: faixa?.repsMax ?? null }),
    ...(meta && m?.tipo !== 'aquecimento' && !m?.minutos && { reps: meta[0], repsMax: meta[1], faixa: meta }),
  }))
}

// ---------- Começar ----------

interface ItemInicial { exercicioId: string; series?: number; repsMin?: number | null; repsMax?: number | null }

export const FATOR_LEVE = 0.7
export const naSemanaLeve = (c: Config, data: string) => !!c.semanaLeve && data >= c.semanaLeve.de && data <= c.semanaLeve.ate
/** `leve` indefinido segue a semana leve, se houver. */
async function fatorLeve(data: string, leve?: boolean): Promise<{ leve?: number }> {
  const c = await lerConfig()
  return leve ?? naSemanaLeve(c, data) ? { leve: c.fatorLeve ?? FATOR_LEVE } : {}
}

async function criar(nome: string, rotinaId: string | null, itens: ItemInicial[], dataPassada?: string, leve?: boolean): Promise<string> {
  return db.transaction('rw', tudo, async () => {
    if (await sessaoAberta()) throw new Error('Já existe um treino aberto')
    const existentes = new Set((await db.exercicios.bulkGet(itens.map(i => i.exercicioId))).filter(Boolean).map(e => e!.id))
    const validos = itens.filter(i => existentes.has(i.exercicioId))
    const sessao: Sessao = {
      id: novoId(), data: dataPassada ?? dataLocal(), inicio: dataPassada ? null : Date.now(), fim: null, criadaEm: Date.now(), nome, grupos: [], rotinaId,
      exercicios: validos.map(i => i.exercicioId), observacao: '', status: 'andamento', origem: 'app', ...(await fatorLeve(dataPassada ?? dataLocal(), leve)),
    }
    await db.sessoes.add(sessao)
    let primeira: string | null = null
    for (const i of validos) {
      const s = await montar(sessao, i.exercicioId, i.series, { repsMin: i.repsMin ?? null, repsMax: i.repsMax ?? null })
      await db.series.bulkAdd(s)
      primeira ??= s[0]?.id ?? null
    }
    await db.estado.bulkPut([{ chave: 'ativa', valor: primeira }, { chave: 'descanso', valor: null }])
    return sessao.id
  })
}

export const iniciarVazio = (data?: string) => criar('Treino', null, [], data)

export async function iniciarRotina(id: string, data?: string, leve?: boolean) {
  const r = await db.rotinas.get(id)
  if (!r) throw new Error('Rotina não encontrada')
  return criar(r.nome, r.id, r.itens, data, leve)
}

/** Só para consultar o histórico "como se" um treino começasse agora. Nunca é gravada. */
const sessaoFicticia = (data: string): Sessao => ({ id: '', data, inicio: data === dataLocal() ? Date.now() : null, fim: null, criadaEm: Date.now(), nome: '', grupos: [], rotinaId: null, exercicios: [], observacao: '', status: 'andamento', origem: 'app' })

export interface PreviaRotina { rotina: Rotina; leve: boolean; itens: { ex: Exercicio; series: Serie[]; ultima: string | null; sugestao: Sugestao | null }[] }
/** Mostra o que a rotina traria, com as mesmas cargas do início de verdade, sem gravar nada. */
export async function previaRotina(id: string, data = dataLocal(), leve?: boolean): Promise<PreviaRotina | null> {
  const rotina = await db.rotinas.get(id)
  if (!rotina) return null
  const s: Sessao = { ...sessaoFicticia(data), ...(await fatorLeve(data, leve)) }
  const itens = await Promise.all(rotina.itens.map(async i => {
    const ex = await db.exercicios.get(i.exercicioId)
    if (!ex) return null
    const series = await montar(s, ex.id, i.series, i)
    return { ex, series, ultima: (await ultimaVez(ex.id, s))?.data ?? null, sugestao: await sugestaoCarga(ex, s, series.find(x => x.faixa)?.faixa) }
  }))
  return { rotina, leve: !!s.leve, itens: itens.filter(i => i !== null) }
}

export async function itensDaSessao(id: string): Promise<ItemRotina[]> {
  const s = await db.sessoes.get(id)
  const series = (await seriesDe(id)).filter(x => x.concluida && x.tipo !== 'aquecimento')
  return (s?.exercicios ?? [])
    .map(exercicioId => {
      const l = series.filter(x => x.exercicioId === exercicioId), f = l.find(x => x.faixa)?.faixa
      return { exercicioId, series: l.length, repsMin: f?.[0] ?? null, repsMax: f?.[1] ?? null }
    })
    .filter(i => i.series > 0)
}

export async function repetirSessao(id: string, data?: string) {
  const s = await db.sessoes.get(id)
  if (!s) throw new Error('Treino não encontrado')
  return criar(s.nome, s.rotinaId, await itensDaSessao(id), data)
}

// ---------- Séries ----------

/** Só há descanso num treino ao vivo: nem ao editar um antigo, nem ao registrar data passada. */
const aoVivo = (s: Sessao) => s.status === 'andamento' && s.inicio !== null

/** Próxima série pendente: no mesmo exercício e, depois, nos seguintes (voltando ao começo se preciso). */
export function proximaPendente(sessao: Sessao, series: Serie[], atual?: Serie): Serie | undefined {
  const pend = (ex: string) => series.filter(s => s.exercicioId === ex && !s.concluida).sort(porOrdem)
  if (atual) {
    const mesmas = pend(atual.exercicioId)
    const prox = mesmas.find(s => s.ordem > atual.ordem) ?? mesmas[0]
    if (prox) return prox
  }
  const i = atual ? sessao.exercicios.indexOf(atual.exercicioId) + 1 : 0
  for (const ex of [...sessao.exercicios.slice(i), ...sessao.exercicios.slice(0, i)]) {
    const p = pend(ex)[0]
    if (p) return p
  }
}

/** Conclui, escolhe a próxima, inicia o descanso e devolve os recordes batidos por esta série. */
export async function concluirSerie(id: string, reps?: number): Promise<Recorde[]> {
  return db.transaction('rw', tudo, async () => {
    const lida = await db.series.get(id)
    if (!lida || lida.concluida) return []
    const s: Serie = reps === undefined ? lida : { ...lida, reps, repsMax: null }
    const sessao = (await db.sessoes.get(s.sessaoId))!, ex = await db.exercicios.get(s.exercicioId)
    await db.series.update(id, { reps: s.reps, repsMax: s.repsMax, concluida: true, concluidaEm: Date.now() })
    const prox = proximaPendente(sessao, await seriesDe(s.sessaoId), { ...s, concluida: true })
    await db.estado.put({ chave: 'ativa', valor: prox?.id ?? id })
    if (aoVivo(sessao) && ex) {
      const descansa = prox && ex.tipoCarga !== 'cardio' && ex.descansoSeg > 0
      await db.estado.put({ chave: 'descanso', valor: descansa ? { fim: Date.now() + ex.descansoSeg * 1000, duracao: ex.descansoSeg, avisado: false } : null })
    }
    if (sessao.status !== 'andamento' || sessao.leve) return []
    const outras = (await db.series.where({ exercicioId: s.exercicioId }).toArray()).filter(x => x.id !== id && x.concluida)
    const antes = outras.filter(x => x.sessaoId !== s.sessaoId), anteriores = await sessoesAntes(antes, sessao)
    const historico = antes.filter(x => anteriores.has(x.sessaoId))
    return historico.length ? recordes([...historico, ...outras.filter(x => x.sessaoId === s.sessaoId)], [{ ...s, concluida: true }]) : []
  })
}

/** Ids das sessões concluídas, entre as das séries dadas, que vieram antes desta. */
async function sessoesAntes(series: Serie[], sessao: Sessao): Promise<Set<string>> {
  const l = await db.sessoes.bulkGet([...new Set(series.map(s => s.sessaoId))])
  return new Set(l.filter(s => s && s.status === 'concluida' && !s.leve && chaveTempo(s) < chaveTempo(sessao)).map(s => s!.id))
}

export async function reabrirSerie(id: string) {
  await db.transaction('rw', tudo, async () => {
    // Com meta, reabrir volta a perguntar as repetições.
    const f = (await db.series.get(id))?.faixa
    await db.series.update(id, { concluida: false, concluidaEm: null, ...(f && { reps: f[0], repsMax: f[1] }) })
    await db.estado.bulkPut([{ chave: 'ativa', valor: id }, { chave: 'descanso', valor: null }])
  })
}

export const ativar = (serieId: string) => db.estado.put({ chave: 'ativa', valor: serieId })

/** A carga nova vale também para as próximas séries pendentes do mesmo tipo (aquecimento não altera as de trabalho). */
export async function mudarCarga(id: string, carga: number | null) {
  await db.transaction('rw', db.series, async () => {
    const s = await db.series.get(id)
    if (!s) return
    const seguintes = (await seriesDe(s.sessaoId, s.exercicioId))
      .filter(x => x.ordem > s.ordem && !x.concluida && (x.tipo === 'aquecimento') === (s.tipo === 'aquecimento'))
    await db.series.bulkPut([s, ...seguintes].map(x => ({ ...x, carga })))
  })
}

/** Liga ou desliga o treino leve no meio do caminho: refaz a carga só das séries que faltam. */
export async function mudarLeve(sessaoId: string, leve: boolean) {
  await db.transaction('rw', tudo, async () => {
    const { leve: _, ...antes } = (await db.sessoes.get(sessaoId))!
    const sessao: Sessao = { ...antes, ...(leve && { leve: (await lerConfig()).fatorLeve ?? FATOR_LEVE }) }
    await db.sessoes.put(sessao)
    for (const id of sessao.exercicios) {
      const atuais = await seriesDe(sessaoId, id), novas = await montar(sessao, id, Math.max(1, atuais.filter(s => s.tipo !== 'aquecimento').length))
      const cargas = novas.filter(s => s.tipo !== 'aquecimento')
      await db.series.bulkPut(atuais.filter(s => s.tipo !== 'aquecimento').flatMap((s, i) => (s.concluida || !cargas[i] || cargas[i].carga === null ? [] : [{ ...s, carga: cargas[i].carga }])))
    }
  })
}

/** Meta de repetições do exercício: vale para as séries pendentes, para a rotina de origem e para as próximas vezes. */
export async function mudarFaixa(sessaoId: string, exercicioId: string, faixa: Faixa | undefined) {
  await db.transaction('rw', tudo, async () => {
    const sessao = await db.sessoes.get(sessaoId), series = await seriesDe(sessaoId, exercicioId)
    await db.series.bulkPut(series.filter(s => s.tipo !== 'aquecimento').map(({ faixa: _, ...s }) => ({
      ...s, ...(faixa && { faixa }), ...(!s.concluida && (faixa ? { reps: faixa[0], repsMax: faixa[1] } : { repsMax: null })),
    })))
    const rotina = sessao?.rotinaId ? await db.rotinas.get(sessao.rotinaId) : undefined
    if (rotina) await db.rotinas.update(rotina.id, { itens: rotina.itens.map(i => (i.exercicioId === exercicioId ? { ...i, repsMin: faixa?.[0] ?? null, repsMax: faixa?.[1] ?? null } : i)) })
  })
}

/** Repetições mudam só nesta série; as seguintes herdam apenas se ainda estiverem vazias. */
export async function mudarReps(id: string, reps: number | null) {
  await db.transaction('rw', db.series, async () => {
    const s = await db.series.get(id)
    if (!s) return
    const vazias = (await seriesDe(s.sessaoId, s.exercicioId)).filter(x => x.ordem > s.ordem && !x.concluida && x.reps === null)
    await db.series.bulkPut([s, ...vazias].map(x => ({ ...x, reps, repsMax: null })))
  })
}

/** − e + a partir de uma faixa vão para as pontas dela: "6–8" vira 6 ou 8. */
export function passoReps(s: Pick<Serie, 'reps' | 'repsMax'>, sinal: 1 | -1): number {
  if (s.reps === null) return 10
  if (s.repsMax !== null && s.repsMax !== s.reps) return sinal > 0 ? s.repsMax : s.reps
  return Math.max(1, s.reps + sinal)
}
export function passoCarga(carga: number | null, incremento: number, sinal: 1 | -1): number | null {
  if (carga === null) return sinal > 0 ? incremento : null
  return Math.max(0, Math.round((carga + sinal * incremento) * 100) / 100)
}

export const mudarMinutos = (id: string, minutos: number | null) => db.series.update(id, { minutos })
export const mudarTipo = (id: string, tipo: TipoSerie) => db.series.update(id, { tipo })
export const anotarSerie = (id: string, observacao: string) => db.series.update(id, { observacao })

export async function adicionarSerie(sessaoId: string, exercicioId: string) {
  await db.transaction('rw', tudo, async () => {
    const series = await seriesDe(sessaoId, exercicioId), u = series.at(-1)
    const nova = { ...serieVazia(sessaoId, exercicioId, (u?.ordem ?? -1) + 1), ...(u && { carga: u.carga, reps: u.reps, repsMax: u.repsMax, minutos: u.minutos, tipo: u.tipo }), ...(u?.faixa && { reps: u.faixa[0], repsMax: u.faixa[1], faixa: u.faixa }) }
    await db.series.add(nova)
    const a = await db.estado.get('ativa'), atual = a?.chave === 'ativa' && a.valor ? await db.series.get(a.valor) : undefined
    if (!atual || atual.concluida) await ativar(nova.id)
  })
}

async function reposicionarAtiva(sessaoId: string, perto?: Serie) {
  const sessao = await db.sessoes.get(sessaoId)
  if (!sessao) return
  const series = await seriesDe(sessaoId), a = await db.estado.get('ativa')
  if (a?.chave === 'ativa' && series.some(s => s.id === a.valor)) return
  await db.estado.put({ chave: 'ativa', valor: (proximaPendente(sessao, series, perto) ?? series.at(-1))?.id ?? null })
}

export async function excluirSerie(id: string): Promise<Desfazer> {
  const s = await db.series.get(id), antes = await db.estado.get('ativa')
  if (!s) return async () => {}
  await db.transaction('rw', tudo, async () => { await db.series.delete(id); await reposicionarAtiva(s.sessaoId, s) })
  return async () => { await db.series.put(s); if (antes) await db.estado.put(antes) }
}

/** Tira a última série ainda não feita; séries concluídas só saem pela exclusão. */
export async function tirarSerie(sessaoId: string, exercicioId: string) {
  const u = (await seriesDe(sessaoId, exercicioId)).filter(s => !s.concluida).at(-1)
  return u ? excluirSerie(u.id) : null
}

// ---------- Exercícios do treino ----------

export async function adicionarExercicio(sessaoId: string, exercicioId: string) {
  await db.transaction('rw', tudo, async () => {
    const s = (await db.sessoes.get(sessaoId))!
    let series = await seriesDe(sessaoId, exercicioId)
    if (!s.exercicios.includes(exercicioId)) {
      series = await montar(s, exercicioId)
      await db.sessoes.update(sessaoId, { exercicios: [...s.exercicios, exercicioId] })
      await db.series.bulkAdd(series)
    }
    const alvo = series.find(x => !x.concluida) ?? series.at(-1)
    if (alvo) await ativar(alvo.id)
  })
}

export async function removerExercicio(sessaoId: string, exercicioId: string): Promise<Desfazer> {
  const s = (await db.sessoes.get(sessaoId))!, series = await seriesDe(sessaoId, exercicioId), pos = s.exercicios.indexOf(exercicioId), antes = await db.estado.get('ativa')
  await db.transaction('rw', tudo, async () => {
    await db.sessoes.update(sessaoId, { exercicios: s.exercicios.filter(e => e !== exercicioId) })
    await db.series.bulkDelete(series.map(x => x.id))
    await reposicionarAtiva(sessaoId)
  })
  return () => db.transaction('rw', tudo, async () => {
    const agora = await db.sessoes.get(sessaoId)
    if (!agora || agora.exercicios.includes(exercicioId)) return
    await db.sessoes.update(sessaoId, { exercicios: agora.exercicios.toSpliced(pos, 0, exercicioId) })
    await db.series.bulkPut(series)
    if (antes) await db.estado.put(antes)
  })
}

export async function moverExercicio(sessaoId: string, exercicioId: string, sinal: 1 | -1) {
  await db.transaction('rw', db.sessoes, async () => {
    const s = (await db.sessoes.get(sessaoId))!, l = [...s.exercicios], i = l.indexOf(exercicioId), j = i + sinal
    if (i < 0 || j < 0 || j >= l.length) return
    ;[l[i], l[j]] = [l[j], l[i]]
    await db.sessoes.update(sessaoId, { exercicios: l })
  })
}

/** Troca as séries pendentes pelo exercício novo. O que já foi feito no antigo continua registrado. */
export async function trocarExercicio(sessaoId: string, de: string, para: string) {
  await db.transaction('rw', tudo, async () => {
    const s = (await db.sessoes.get(sessaoId))!
    if (de === para || s.exercicios.includes(para)) return
    const antigas = await seriesDe(sessaoId, de), pendentes = antigas.filter(x => !x.concluida)
    const novas = await montar(s, para, pendentes.filter(x => x.tipo !== 'aquecimento').length || undefined)
    await db.series.bulkDelete(pendentes.map(x => x.id))
    await db.series.bulkAdd(novas)
    const manter = antigas.length > pendentes.length
    await db.sessoes.update(sessaoId, { exercicios: s.exercicios.flatMap(e => (e === de ? (manter ? [de, para] : [para]) : [e])) })
    if (novas[0]) await ativar(novas[0].id)
  })
}

/** Aparelho ocupado: passa para depois do próximo exercício com séries por fazer, e já vai para ele. */
export async function deixarParaDepois(sessaoId: string, exercicioId: string): Promise<Desfazer | null> {
  return db.transaction('rw', tudo, async () => {
    const s = (await db.sessoes.get(sessaoId))!, series = await seriesDe(sessaoId), i = s.exercicios.indexOf(exercicioId)
    const pendente = (e: string) => series.filter(x => x.exercicioId === e && !x.concluida).sort(porOrdem)[0]
    const prox = [...s.exercicios.slice(i + 1), ...s.exercicios.slice(0, i)].find(pendente)
    if (i < 0 || !prox) return null
    const l = s.exercicios.filter(e => e !== exercicioId)
    l.splice(l.indexOf(prox) + 1, 0, exercicioId)
    await db.sessoes.update(sessaoId, { exercicios: l })
    await ativar(pendente(prox)!.id)
    return () => db.transaction('rw', tudo, async () => {
      const agora = await db.sessoes.get(sessaoId), p = (await seriesDe(sessaoId, exercicioId)).find(x => !x.concluida)
      if (!agora?.exercicios.includes(exercicioId)) return
      await db.sessoes.update(sessaoId, { exercicios: agora.exercicios.filter(e => e !== exercicioId).toSpliced(i, 0, exercicioId) })
      if (p) await ativar(p.id)
    })
  })
}

export interface Substituto { ex: Exercicio; ultima: UltimaVez | null }
/** Do mesmo grupo: primeiro os que já fiz, depois os que trabalham os mesmos grupos secundários, depois os mais recentes. */
export async function substitutos(exercicioId: string, fora: string[], sessao?: Sessao): Promise<Substituto[]> {
  const ex = await db.exercicios.get(exercicioId)
  if (!ex) return []
  const s = sessao ?? sessaoFicticia(dataLocal())
  const l = (await db.exercicios.toArray()).filter(e => e.grupo === ex.grupo && e.id !== ex.id && !e.arquivado && !fora.includes(e.id))
  const comum = (e: Exercicio) => e.secundarios.filter(g => ex.secundarios.includes(g)).length
  return (await Promise.all(l.map(async e => ({ ex: e, ultima: await ultimaVez(e.id, s) }))))
    .sort((a, b) => Number(!!b.ultima) - Number(!!a.ultima) || comum(b.ex) - comum(a.ex) || (b.ultima?.data ?? '').localeCompare(a.ultima?.data ?? '') || a.ex.nome.localeCompare(b.ex.nome, 'pt-BR'))
}

/** Troca em todas as rotinas que usam o exercício, mantendo séries e meta. Rotina que já tem o novo fica como está. */
export async function trocarNasRotinas(de: string, para: string): Promise<{ nomes: string[]; desfazer: Desfazer }> {
  const antes = (await db.rotinas.toArray()).filter(r => r.itens.some(i => i.exercicioId === de) && !r.itens.some(i => i.exercicioId === para))
  await db.rotinas.bulkPut(antes.map(r => ({ ...r, itens: r.itens.map(i => (i.exercicioId === de ? { ...i, exercicioId: para } : i)) })))
  return { nomes: antes.map(r => r.nome), desfazer: async () => { await db.rotinas.bulkPut(antes) } }
}

// ---------- Treino curto ----------

export const meuRitmo = async () => ritmo((await db.series.toArray()).filter(s => s.concluidaEm !== null), new Map((await db.exercicios.toArray()).map(e => [e.id, e.descansoSeg])))

const temposDa = async (sessao: Sessao): Promise<ItemTempo[]> => {
  const series = await seriesDe(sessao.id)
  return (await db.exercicios.bulkGet(sessao.exercicios)).filter((e): e is Exercicio => !!e).map(e => itemTempo(e, series.filter(s => s.exercicioId === e.id)))
}
export const minutosQueFaltam = async (sessaoId: string) => { const s = await db.sessoes.get(sessaoId); return s ? minutosDe(await temposDa(s), await meuRitmo()) : 0 }

/** Corta só o que falta fazer. Desfazer devolve os cortes sem mexer no que foi feito depois. */
export async function encurtarTreino(sessaoId: string, minutos: number): Promise<{ minutos: number; desfazer: Desfazer } | null> {
  const r = await meuRitmo()
  return db.transaction('rw', tudo, async () => {
    const s = (await db.sessoes.get(sessaoId))!, antes = await temposDa(s), depois = encurtar(antes, minutos, r), series = await seriesDe(sessaoId)
    const cortes = depois.flatMap((d, i) => {
      const p = series.filter(x => x.exercicioId === d.id && !x.concluida).sort(porOrdem)
      if (d.series === 0 && antes[i].series > 0) return p
      const n = antes[i].series - d.series
      return n > 0 ? p.filter(x => x.tipo !== 'aquecimento').slice(-n) : []
    })
    if (!cortes.length) return null
    const ids = new Set(cortes.map(x => x.id)), ficam = s.exercicios.filter(e => series.some(x => x.exercicioId === e && !ids.has(x.id)))
    await db.series.bulkDelete([...ids])
    await db.sessoes.update(sessaoId, { exercicios: ficam, curto: true })
    await reposicionarAtiva(sessaoId)
    return {
      minutos: minutosDe(depois, r),
      desfazer: () => db.transaction('rw', tudo, async () => {
        const agora = await db.sessoes.get(sessaoId)
        if (!agora || agora.status !== 'andamento') return
        const { curto: _, ...resto } = agora
        await db.sessoes.put({ ...resto, ...(s.curto && { curto: true }), exercicios: [...s.exercicios, ...agora.exercicios.filter(e => !s.exercicios.includes(e))] })
        await db.series.bulkPut(cortes)
      }),
    }
  })
}

// ---------- Terminar, editar, excluir ----------

/** Remove o que não foi feito e recalcula os grupos. Usado ao terminar e ao sair da edição de um treino antigo. */
async function limpar(sessaoId: string): Promise<Serie[]> {
  const s = (await db.sessoes.get(sessaoId))!, series = await seriesDe(sessaoId), feitas = series.filter(x => x.concluida)
  await db.series.bulkDelete(series.filter(x => !x.concluida).map(x => x.id))
  const exercicios = s.exercicios.filter(e => feitas.some(x => x.exercicioId === e))
  const grupos = [...new Set((await db.exercicios.bulkGet(exercicios)).filter(Boolean).map(e => e!.grupo))] as Grupo[]
  await db.sessoes.update(sessaoId, { exercicios, grupos })
  return feitas
}

export async function terminar(sessaoId: string) {
  await db.transaction('rw', tudo, async () => {
    const s = (await db.sessoes.get(sessaoId))!, feitas = await limpar(sessaoId), grupos = (await db.sessoes.get(sessaoId))!.grupos
    // Esqueceu de terminar? Vale a hora da última série, não a de agora.
    const ultima = Math.max(0, ...feitas.map(x => x.concluidaEm ?? 0)), agora = Date.now()
    const fim = s.inicio === null ? null : ultima && agora - ultima > 30 * 60_000 ? ultima : agora
    await db.sessoes.update(sessaoId, { status: 'concluida', fim, ...(s.nome === 'Treino' && grupos.length ? { nome: juntar(grupos) } : {}) })
    await db.estado.bulkPut([{ chave: 'ativa', valor: null }, { chave: 'descanso', valor: null }])
  })
}

export const concluirEdicao = (sessaoId: string) => db.transaction('rw', tudo, async () => { await limpar(sessaoId) })

export async function excluirSessao(id: string): Promise<Desfazer> {
  const s = await db.sessoes.get(id), series = await seriesDe(id)
  if (!s) return async () => {}
  await db.transaction('rw', tudo, async () => {
    await db.sessoes.delete(id)
    await db.series.bulkDelete(series.map(x => x.id))
    if (s.status === 'andamento') await db.estado.bulkPut([{ chave: 'ativa', valor: null }, { chave: 'descanso', valor: null }])
  })
  return () => db.transaction('rw', tudo, async () => {
    if (s.status === 'andamento' && (await sessaoAberta())) return
    await db.sessoes.put(s)
    await db.series.bulkPut(series)
  })
}

export const editarSessao = (id: string, p: Partial<Pick<Sessao, 'data' | 'nome' | 'observacao'>>) => db.sessoes.update(id, p)

// ---------- Descanso ----------

export const restante = (d: Descanso, agora = Date.now()) => (d.fim - agora) / 1000

export async function ajustarDescanso(seg: number) {
  await db.transaction('rw', db.estado, async () => {
    const e = await db.estado.get('descanso')
    if (e?.chave !== 'descanso' || !e.valor) return
    const fim = Math.max(Date.now(), e.valor.fim) + seg * 1000
    await db.estado.put({ chave: 'descanso', valor: fim <= Date.now() ? null : { fim, duracao: Math.max(e.valor.duracao, (fim - Date.now()) / 1000), avisado: false } })
  })
}
export const pularDescanso = () => db.estado.put({ chave: 'descanso', valor: null })

/** Marca o aviso como dado e diz se cabia a esta chamada avisar (evita tocar duas vezes). */
export const marcarAvisado = () => db.transaction('rw', db.estado, async () => {
  const e = await db.estado.get('descanso')
  if (e?.chave !== 'descanso' || !e.valor || e.valor.avisado || e.valor.fim > Date.now()) return false
  await db.estado.put({ chave: 'descanso', valor: { ...e.valor, avisado: true } })
  return true
})

// ---------- Resumo e rotinas ----------

export interface Resumo {
  sessao: Sessao
  itens: { ex: Exercicio; series: Serie[]; recordes: Recorde[] }[]
  series: number
  volume: number
  /** O treino anterior da mesma rotina, para comparar o volume. */
  anterior: { data: string; volume: number } | null
}

async function treinoAnterior(sessao: Sessao): Promise<Resumo['anterior']> {
  const igual = (s: Sessao) => (sessao.rotinaId ? s.rotinaId === sessao.rotinaId : s.nome === sessao.nome)
  const a = (await sessoesRecentes()).find(s => s.id !== sessao.id && !s.leve && !s.curto && igual(s) && chaveTempo(s) < chaveTempo(sessao))
  if (!a) return null
  const exs = new Map((await db.exercicios.toArray()).map(e => [e.id, e]))
  const volume = (await seriesDe(a.id)).reduce((n, s) => n + (exs.has(s.exercicioId) ? volumeSerie(s, exs.get(s.exercicioId)!) : 0), 0)
  return volume > 0 ? { data: a.data, volume } : null
}

export async function resumo(sessaoId: string): Promise<Resumo | null> {
  const sessao = await db.sessoes.get(sessaoId)
  if (!sessao) return null
  const feitas = (await seriesDe(sessaoId)).filter(s => s.concluida)
  const itens: Resumo['itens'] = []
  for (const id of sessao.exercicios) {
    const ex = await db.exercicios.get(id), series = feitas.filter(s => s.exercicioId === id)
    if (!ex || !series.length) continue
    const outras = (await db.series.where({ exercicioId: id }).toArray()).filter(s => s.sessaoId !== sessaoId)
    const antes = await sessoesAntes(outras, sessao)
    itens.push({ ex, series, recordes: sessao.leve ? [] : recordes(outras.filter(s => antes.has(s.sessaoId)), series) })
  }
  return {
    sessao, itens,
    series: itens.reduce((n, i) => n + i.series.filter(valida).length, 0),
    volume: itens.reduce((n, i) => n + i.series.reduce((v, s) => v + volumeSerie(s, i.ex), 0), 0),
    anterior: sessao.leve || sessao.curto ? null : await treinoAnterior(sessao),
  }
}

export async function salvarComoRotina(sessaoId: string, nome: string): Promise<string> {
  const r: Rotina = { id: novoId(), nome, itens: await itensDaSessao(sessaoId) }
  await db.transaction('rw', db.rotinas, db.sessoes, async () => {
    await db.rotinas.add(r)
    await db.sessoes.update(sessaoId, { rotinaId: r.id, nome })
  })
  return r.id
}

/** Leva a lista e o número de séries do treino para a rotina, mantendo as faixas de repetições já definidas. */
export async function atualizarRotina(rotinaId: string, sessaoId: string) {
  const r = await db.rotinas.get(rotinaId)
  if (!r) return
  const itens = (await itensDaSessao(sessaoId)).map(i => {
    const a = r.itens.find(x => x.exercicioId === i.exercicioId)
    return a ? { ...i, repsMin: a.repsMin, repsMax: a.repsMax } : i
  })
  await db.rotinas.update(rotinaId, { itens })
}

export interface RotinaComData { rotina: Rotina; ultima: string | null }
export async function rotinasComData(): Promise<RotinaComData[]> {
  const ultima = new Map<string, string>()
  for (const s of await db.sessoes.where({ status: 'concluida' }).toArray())
    if (s.rotinaId && s.data > (ultima.get(s.rotinaId) ?? '')) ultima.set(s.rotinaId, s.data)
  // A que está há mais tempo sem fazer vem por último na lista, perto do polegar.
  return (await db.rotinas.toArray()).map(rotina => ({ rotina, ultima: ultima.get(rotina.id) ?? null }))
    .sort((a, b) => (b.ultima ?? '').localeCompare(a.ultima ?? '') || a.rotina.nome.localeCompare(b.rotina.nome, 'pt-BR'))
}

export const sessoesRecentes = async () =>
  (await db.sessoes.where({ status: 'concluida' }).toArray()).sort((a, b) => (chaveTempo(a) < chaveTempo(b) ? 1 : -1))

/** A rotina que costuma vir depois da última que fiz. */
export async function rotinaDoDia(): Promise<string | null> {
  const feitas = (await sessoesRecentes()).reverse().flatMap(s => (s.rotinaId ? [s.rotinaId] : []))
  return proximaRotina(feitas, (await db.rotinas.toArray()).filter(r => r.itens.length).map(r => r.id))
}
