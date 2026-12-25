import { marcas, umRM, valida, volumeSerie } from './calculos.ts'
import { dataLocal, paraDate } from './datas.ts'
import type { Exercicio, Grupo, Serie, Sessao } from './tipos.ts'

export const REGIOES = ['Peito', 'Costas', 'Ombro', 'Braços', 'Pernas', 'Abdômen', 'Cardio'] as const
export type Regiao = (typeof REGIOES)[number]
const REGIAO: Record<Grupo, Regiao> = {
  Peito: 'Peito', Costas: 'Costas', Ombro: 'Ombro', Bíceps: 'Braços', Tríceps: 'Braços', Antebraço: 'Braços', Quadríceps: 'Pernas', Posterior: 'Pernas',
  Adutores: 'Pernas', Glúteos: 'Pernas', Panturrilha: 'Pernas', Abdômen: 'Abdômen', Cardio: 'Cardio',
}

/** Quantas séries de cada região, na ordem fixa das cores. Cardio conta pela série de minutos. */
export function regioes(series: Serie[], exs: Map<string, Exercicio>): [Regiao, number][] {
  const n = new Map<Regiao, number>()
  for (const s of series) {
    const e = exs.get(s.exercicioId)
    if (e && s.concluida && s.tipo !== 'aquecimento') n.set(REGIAO[e.grupo], (n.get(REGIAO[e.grupo]) ?? 0) + 1)
  }
  return REGIOES.filter(r => n.has(r)).map(r => [r, n.get(r)!])
}

export interface Ponto { sessaoId: string; data: string; series: Serie[]; carga: number | null; rm: number | null; volume: number; reps: number | null; minutos: number | null; leve: boolean }

/** Um ponto por treino, do mais antigo ao mais novo. */
export function pontos(ex: Exercicio, series: Serie[], sessoes: Sessao[]): Ponto[] {
  const max = (l: (number | null)[]) => l.reduce<number | null>((a, b) => (b === null ? a : a === null ? b : Math.max(a, b)), null)
  return [...sessoes].sort((a, b) => a.data.localeCompare(b.data) || (a.inicio ?? 0) - (b.inicio ?? 0)).flatMap(s => {
    const l = series.filter(x => x.sessaoId === s.id && x.concluida).sort((a, b) => a.ordem - b.ordem)
    if (!l.length) return []
    const v = l.filter(valida)
    return [{
      sessaoId: s.id, data: s.data, leve: !!s.leve, series: l, carga: max(v.map(x => x.carga)), rm: max(v.map(x => umRM(x.carga, x.reps))), volume: v.reduce((n, x) => n + volumeSerie(x, ex), 0),
      reps: max(v.map(x => x.reps)), minutos: l.some(x => x.minutos !== null) ? l.reduce((n, x) => n + (x.minutos ?? 0), 0) : null,
    }]
  })
}

export interface RecordesExercicio { carga: { valor: number; data: string } | null; rm: { valor: number; data: string } | null; reps: { carga: number; reps: number; data: string }[] }
/** Cada marca com a data em que foi atingida pela primeira vez. */
export function recordesDe(ps: Ponto[]): RecordesExercicio {
  const r: RecordesExercicio = { carga: null, rm: null, reps: [] }, porCarga = new Map<number, { reps: number; data: string }>()
  for (const p of ps) {
    const m = marcas(p.series)
    if (m.carga !== null && m.carga > (r.carga?.valor ?? -1)) r.carga = { valor: m.carga, data: p.data }
    if (m.rm !== null && m.rm > (r.rm?.valor ?? 0) + 1e-9) r.rm = { valor: m.rm, data: p.data }
    for (const [c, n] of m.repsPorCarga) if (n > (porCarga.get(c)?.reps ?? 0)) porCarga.set(c, { reps: n, data: p.data })
  }
  r.reps = [...porCarga].map(([carga, x]) => ({ carga, ...x })).sort((a, b) => b.carga - a.carga)
  return r
}

export function somarDias(data: string, n: number): string { const d = paraDate(data); d.setDate(d.getDate() + n); return dataLocal(d) }
export function somarMeses(mes: string, n: number): string { const [a, m] = mes.split('-').map(Number); return dataLocal(new Date(a, m - 1 + n, 1, 12)).slice(0, 7) }
/** Mesmo dia, n meses antes; no fim do mês, recua para o último dia existente. */
export function mesesAtras(data: string, n: number): string {
  const [a, m, d] = data.split('-').map(Number), ultimo = new Date(a, m - n, 0, 12).getDate()
  return dataLocal(new Date(a, m - 1 - n, Math.min(d, ultimo), 12))
}
export const segundaFeira = (data: string) => somarDias(data, -((paraDate(data).getDay() + 6) % 7))

/** Dias do mês em semanas de segunda a domingo; null completa as pontas. */
export function grade(mes: string): (string | null)[] {
  const [a, m] = mes.split('-').map(Number), n = new Date(a, m, 0, 12).getDate(), antes = (new Date(a, m - 1, 1, 12).getDay() + 6) % 7
  const dias: (string | null)[] = [...Array<null>(antes).fill(null), ...Array.from({ length: n }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`)]
  while (dias.length % 7) dias.push(null)
  return dias
}

export interface LinhaSemana { grupo: Grupo; series: number; ultima: string | null }
export function semana(inicio: string, exs: Exercicio[], sessoes: Sessao[], series: Serie[]): LinhaSemana[] {
  const fim = somarDias(inicio, 6), data = new Map(sessoes.filter(s => s.status === 'concluida').map(s => [s.id, s.data])), grupo = new Map(exs.map(e => [e.id, e.grupo]))
  const r = new Map<Grupo, LinhaSemana>()
  for (const s of series) {
    const d = data.get(s.sessaoId), g = grupo.get(s.exercicioId)
    if (!d || !g || !s.concluida || s.tipo === 'aquecimento') continue
    const l = r.get(g) ?? { grupo: g, series: 0, ultima: null }
    if (d >= inicio && d <= fim && valida(s)) l.series++
    if (!l.ultima || d > l.ultima) l.ultima = d
    r.set(g, l)
  }
  return [...r.values()]
}

export interface Parado { ex: Exercicio; carga: number; desde: string; treinos: number; ultimos: Serie[][] }
/**
 * Exercícios ainda em uso que não melhoram: nem carga, nem 1RM estimado, nem repetições na maior carga,
 * há pelo menos 6 semanas e 6 treinos.
 */
export function parados(exs: Exercicio[], sessoes: Sessao[], series: Serie[], hoje: string): Parado[] {
  const ses = new Map(sessoes.filter(s => s.status === 'concluida').map(s => [s.id, s])), porEx = new Map<string, Serie[]>()
  for (const s of series) if (ses.has(s.sessaoId)) (porEx.get(s.exercicioId) ?? porEx.set(s.exercicioId, []).get(s.exercicioId)!).push(s)
  return exs.flatMap(ex => {
    const l = porEx.get(ex.id) ?? [], ps = pontos(ex, l, [...new Set(l.map(s => s.sessaoId))].map(i => ses.get(i)!)).filter(p => p.carga !== null && !p.leve)
    const u = ps.at(-1)
    if (!u || ex.arquivado || u.data < somarDias(hoje, -30)) return []
    let carga = -1, reps = 0, rm = 0, i = 0
    ps.forEach((p, n) => {
      const m = marcas(p.series), nasMaior = m.repsPorCarga.get(Math.max(carga, p.carga!)) ?? 0
      if (p.carga! > carga || nasMaior > reps || (m.rm ?? 0) > rm + 1e-9) i = n
      if (p.carga! > carga) { carga = p.carga!; reps = nasMaior } else reps = Math.max(reps, nasMaior)
      rm = Math.max(rm, m.rm ?? 0)
    })
    const treinos = ps.length - 1 - i
    return treinos >= 6 && ps[i].data <= somarDias(hoje, -42) ? [{ ex, carga: u.carga!, desde: ps[i].data, treinos, ultimos: ps.slice(-2).reverse().map(p => p.series) }] : []
  }).sort((a, b) => a.desde.localeCompare(b.desde) || b.treinos - a.treinos)
}

export interface TotalMes { treinos: number; series: number; volume: number }
export interface ResumoMes extends TotalMes { antes: TotalMes | null; ateDia: number | null; subiu: { ex: Exercicio; de: number; para: number }[]; recordes: number }
/** O mês em andamento é comparado com os mesmos dias do mês anterior, para a conta ser justa. */
export function resumoMes(mes: string, hoje: string, exs: Exercicio[], sessoes: Sessao[], series: Serie[]): ResumoMes {
  const ex = new Map(exs.map(e => [e.id, e])), ses = new Map(sessoes.filter(s => s.status === 'concluida').map(s => [s.id, s]))
  const ateDia = hoje.startsWith(mes) ? Number(hoje.slice(8)) : null, anterior = somarMeses(mes, -1)
  const total = (dentro: (d: string) => boolean): TotalMes => {
    const l = series.filter(s => { const x = ses.get(s.sessaoId); return x && dentro(x.data) && valida(s) })
    return { treinos: [...ses.values()].filter(s => dentro(s.data)).length, series: l.length, volume: l.reduce((n, s) => n + (ex.has(s.exercicioId) ? volumeSerie(s, ex.get(s.exercicioId)!) : 0), 0) }
  }
  const antes = total(d => d.startsWith(anterior) && (ateDia === null || Number(d.slice(8)) <= ateDia))
  const ate = new Map<string, Serie[]>(), no = new Map<string, Serie[]>()
  for (const s of series) {
    const x = ses.get(s.sessaoId)
    if (!x || x.leve || x.data.slice(0, 7) > mes) continue
    const m = x.data.startsWith(mes) ? no : ate
    m.get(s.exercicioId)?.push(s) ?? m.set(s.exercicioId, [s])
  }
  const subiu: ResumoMes['subiu'] = []
  let recordes = 0
  for (const [id, l] of no) {
    const a = marcas(ate.get(id) ?? []), n = marcas(l), e = ex.get(id)
    if (!e || a.carga === null || n.carga === null) continue
    if (n.carga > a.carga) subiu.push({ ex: e, de: a.carga, para: n.carga })
    if (n.carga > a.carga || (n.rm !== null && a.rm !== null && n.rm > a.rm + 1e-9)) recordes++
  }
  return { ...total(d => d.startsWith(mes)), antes: antes.treinos ? antes : null, ateDia, subiu: subiu.sort((a, b) => b.para / b.de - a.para / a.de), recordes }
}
