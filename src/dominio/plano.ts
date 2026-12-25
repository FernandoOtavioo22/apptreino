import { sugerirCarga, valida } from './calculos.ts'
import { kg } from './formato.ts'
import type { Exercicio, Faixa, Grupo, Serie } from './tipos.ts'

// ---------- Exercício parado ----------

export interface Plano { tipo: 'subir' | 'anotar' | 'repetir' | 'igualar'; titulo: string; texto: string }
/** O menor próximo passo para sair do lugar. Treinos do mais novo ao mais antigo, sem os leves. */
export function planoParado(treinos: Serie[][], ex: Pick<Exercicio, 'incremento'>, meta?: Faixa): Plano | null {
  const l = (treinos[0] ?? []).filter(s => valida(s) && s.tipo !== 'drop' && s.carga !== null)
  if (!l.length) return null
  const emAberto = (s: Serie) => s.repsMax !== null && s.repsMax !== s.reps
  const faixa = meta ?? l.map(s => s.faixa ?? (emAberto(s) && s.reps !== null ? [s.reps, s.repsMax!] as Faixa : undefined)).find(Boolean)
  const carga = Math.max(...l.map(s => s.carga!)), prox = Math.round((carga + ex.incremento) * 100) / 100
  const pct = carga > 0 ? Math.round((ex.incremento / carga) * 100) : 0
  const salto = pct > 15 ? ` O salto é de ${pct}%: se não completar, faça só a primeira série com ele.` : ''
  const g = sugerirCarga(treinos, faixa, ex.incremento)
  if (g) return { tipo: 'subir', titulo: `Suba para ${kg(g.para)}`, texto: `As repetições podem cair no começo; recupere aos poucos.${salto}` }
  if (l.some(s => s.reps === null)) return { tipo: 'anotar', titulo: 'Anote as repetições', texto: 'O último treino ficou sem elas, então não dá para saber se você melhorou.' }
  if (l.some(emAberto)) return {
    tipo: 'anotar', titulo: 'Anote o número exato de repetições',
    texto: `O último treino ficou como ${faixa![0]}–${faixa![1]}, então você pode ter melhorado sem aparecer aqui. Ao chegar a ${faixa![1]} em todas as séries, suba para ${kg(prox)}.${salto}`,
  }
  if (l.some(s => s.carga !== carga)) return { tipo: 'igualar', titulo: `Use ${kg(carga)} em todas as séries`, texto: 'Mesmo com menos repetições. Quando igualar, volte a somar repetições.' }
  const i = l.reduce((m, s, j) => (s.reps! < l[m].reps! ? j : m), 0), n = l[i].reps! + 1
  return { tipo: 'repetir', titulo: `Faça ${n} repetições na ${i + 1}ª série`, texto: `Uma a mais que da última vez, com ${kg(carga)}. ${faixa ? `Ao chegar a ${faixa[1]} em todas, suba para ${kg(prox)}.` : `Quando todas saírem iguais em dois treinos, suba para ${kg(prox)}.`}${salto}` }
}

// ---------- Tempo ----------

const EXECUCAO = 45, TROCA = 60
export interface ItemTempo { id: string; grupo: Grupo; descansoSeg: number; feitas: number; aquecimento: number; series: number; minutos: number }

export const itemTempo = (ex: Exercicio, l: Serie[]): ItemTempo => {
  const p = l.filter(s => !s.concluida)
  return {
    id: ex.id, grupo: ex.grupo, descansoSeg: ex.descansoSeg, feitas: l.length - p.length, aquecimento: p.filter(s => s.tipo === 'aquecimento').length,
    series: p.filter(s => s.tipo !== 'aquecimento').length, minutos: ex.tipoCarga === 'cardio' ? p.reduce((n, s) => n + (s.minutos ?? 0), 0) : 0,
  }
}
const cardio = (i: ItemTempo) => i.grupo === 'Cardio'
/** Só o que falta fazer. O ritmo não mexe no cardio, que já vem em minutos. */
export const minutosDe = (l: ItemTempo[], ritmo = 1) => l.reduce((n, i) => n + (i.series <= 0 ? 0 : cardio(i) ? i.minutos + 1 : ((i.series + i.aquecimento) * (EXECUCAO + i.descansoSeg) + TROCA) * ritmo / 60), 0)

/** Quanto o seu tempo real entre séries foge da conta padrão. Sem 15 intervalos medidos, não dá para dizer: 1. */
export function ritmo(series: Serie[], descanso: Map<string, number>): number {
  const r: number[] = [], porSessao = new Map<string, Serie[]>()
  for (const s of series) if (s.concluida && s.concluidaEm !== null && s.minutos === null) porSessao.get(s.sessaoId)?.push(s) ?? porSessao.set(s.sessaoId, [s])
  for (const l of porSessao.values()) {
    l.sort((a, b) => a.concluidaEm! - b.concluidaEm!)
    for (let i = 1; i < l.length; i++) {
      const seg = (l[i].concluidaEm! - l[i - 1].concluidaEm!) / 1000, d = descanso.get(l[i].exercicioId)
      if (d !== undefined && l[i].exercicioId === l[i - 1].exercicioId && seg >= 30 && seg <= 900) r.push(seg / (EXECUCAO + d))
    }
  }
  return r.length < 15 ? 1 : Math.min(2, Math.max(0.5, r.sort((a, b) => a - b)[r.length >> 1]))
}

/**
 * Corta até caber, do menos ao mais importante: cardio; séries além de 2; exercícios que repetem um grupo; o resto, do fim
 * para o começo. O que sobra de tempo devolve séries aos primeiros. Sempre fica ao menos um exercício.
 */
export function encurtar(itens: ItemTempo[], minutos: number, r = 1): ItemTempo[] {
  const l = itens.map(i => ({ ...i })), cabe = () => minutosDe(l, r) <= minutos
  const vistos = new Set<Grupo>(), principais = l.filter(i => !cardio(i) && !vistos.has(i.grupo) && vistos.add(i.grupo)), extras = l.filter(i => !cardio(i) && !principais.includes(i))
  const doMenos = [...extras.toReversed(), ...principais.toReversed()]
  const tirar = (i: ItemTempo) => { i.series = 0; i.aquecimento = 0 }
  for (const i of l.filter(cardio)) if (!cabe() && l.some(x => x !== i && x.series > 0)) tirar(i)
  for (const i of doMenos) while (!cabe() && i.series > 0 && i.series + i.feitas > 2) i.series--
  for (const i of doMenos) if (!cabe() && l.filter(x => x.series > 0).length > 1) tirar(i)
  for (const i of doMenos) if (!cabe() && i.series > 1) i.series = 1
  for (const i of doMenos.toReversed()) {
    const total = itens.find(x => x.id === i.id)!.series
    while (i.series > 0 && i.series < total) { i.series++; if (!cabe()) { i.series--; break } }
  }
  return l
}
