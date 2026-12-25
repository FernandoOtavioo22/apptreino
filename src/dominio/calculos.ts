import type { Exercicio, Faixa, Serie } from './tipos.ts'

/** Epley: só de 2 a 12 repetições; com 1, a própria carga. */
export function umRM(carga: number | null, reps: number | null): number | null {
  if (carga === null || carga <= 0 || reps === null) return null
  if (reps === 1) return carga
  return reps >= 2 && reps <= 12 ? carga * (1 + reps / 30) : null
}

/** Séries que valem para contagem, volume e recordes. */
export const valida = (s: Serie) => s.concluida && s.tipo !== 'aquecimento' && s.minutos === null

export function volumeSerie(s: Serie, ex: Pick<Exercicio, 'tipoCarga' | 'modoCarga'>): number {
  if (!valida(s) || ex.tipoCarga === 'corporal' || ex.tipoCarga === 'cardio' || s.carga === null || s.reps === null) return 0
  return s.carga * s.reps * (ex.modoCarga === 'total' ? 1 : 2)
}

export interface Marcas { carga: number | null; rm: number | null; repsPorCarga: Map<number, number> }

export function marcas(series: Serie[]): Marcas {
  const m: Marcas = { carga: null, rm: null, repsPorCarga: new Map() }
  for (const s of series) {
    if (!valida(s) || s.carga === null || s.reps === 0) continue
    m.carga = Math.max(m.carga ?? 0, s.carga)
    if (s.reps === null) continue // carga feita, só faltou anotar as repetições
    const rm = umRM(s.carga, s.reps)
    if (rm !== null) m.rm = Math.max(m.rm ?? 0, rm)
    m.repsPorCarga.set(s.carga, Math.max(m.repsPorCarga.get(s.carga) ?? 0, s.reps))
  }
  return m
}

export type Recorde = { tipo: 'carga'; valor: number } | { tipo: 'rm'; valor: number } | { tipo: 'reps'; valor: number; carga: number }

/** Recordes das séries novas frente às anteriores. A primeira vez num exercício não conta como recorde. */
export function recordes(anteriores: Serie[], novas: Serie[]): Recorde[] {
  const a = marcas(anteriores), n = marcas(novas), r: Recorde[] = []
  if (a.carga === null) return r
  if (n.carga !== null && n.carga > (a.carga ?? 0)) r.push({ tipo: 'carga', valor: n.carga })
  if (n.rm !== null && a.rm !== null && n.rm > a.rm + 1e-9) r.push({ tipo: 'rm', valor: n.rm })
  for (const [carga, reps] of n.repsPorCarga) {
    const antes = a.repsPorCarga.get(carga)
    if (antes !== undefined && reps > antes) r.push({ tipo: 'reps', valor: reps, carga })
  }
  return r
}

export interface Sugestao { de: number; para: number; motivo: 'topo' | 'repetiu' | 'anotou'; reps: number | null }

/**
 * Hora de subir a carga? Olha os treinos anteriores do exercício, do mais novo ao mais antigo:
 * - você anotou "aumentar carga" na última vez; ou
 * - havia meta ("6 a 8") e todas as séries chegaram ao topo; ou
 * - sem meta, as mesmas repetições saíram em todas as séries em dois treinos seguidos.
 * Faixa sem número exato ("6–8") não prova nada: sem anotação, não sugere.
 */
export function sugerirCarga(treinos: Serie[][], faixa: Faixa | undefined, incremento: number): Sugestao | null {
  const uteis = (l: Serie[] = []) => l.filter(s => valida(s) && s.tipo !== 'drop' && s.carga !== null)
  const l = uteis(treinos[0]), de = l[0]?.carga
  if (de === null || de === undefined || incremento <= 0 || l.some(s => s.carga !== de)) return null
  const r = (motivo: Sugestao['motivo'], reps: number | null): Sugestao => ({ de, para: Math.round((de + incremento) * 100) / 100, motivo, reps })
  if (treinos[0].some(s => /(aumentar|subir)\s+(a\s+|o\s+)?(carga|peso)/i.test(s.observacao) && !/n[ãa]o\s+(\S+\s+)?(aumentar|subir)/i.test(s.observacao))) return r('anotou', null)
  const fez = (x: Serie[], n: number) => x.length > 0 && x.every(s => s.reps !== null && s.reps >= n && (s.repsMax === null || s.repsMax === s.reps))
  if (faixa) return fez(l, faixa[1]) ? r('topo', faixa[1]) : null
  const n = l[0].reps, antes = uteis(treinos[1])
  return n !== null && fez(l, n) && fez(antes, n) && antes.every(s => s.carga === de) ? r('repetiu', n) : null
}

/** Carga do treino leve, descendo em passos inteiros do exercício para cair num peso que existe na máquina. */
export function cargaLeve(carga: number | null, fator: number, incremento: number): number | null {
  if (carga === null || carga <= 0) return carga
  if (incremento <= 0) return Math.round(carga * fator * 100) / 100
  const passos = Math.max(1, Math.round((carga * (1 - fator)) / incremento)), nova = Math.round((carga - passos * incremento) * 100) / 100
  return nova > 0 ? nova : carga
}

/**
 * Próxima rotina: a que mais vezes veio depois da última feita, nas 30 anteriores.
 * Sem repetição para se apoiar, a que está há mais tempo parada. Recebe as rotinas feitas, da mais antiga à mais nova.
 */
export function proximaRotina(feitas: string[], existentes: string[]): string | null {
  const l = feitas.filter(r => existentes.includes(r)).slice(-31), ultima = l.at(-1)
  if (!ultima) return existentes[0] ?? null
  const n = new Map<string, number>()
  l.forEach((r, i) => { if (i && l[i - 1] === ultima) n.set(r, (n.get(r) ?? 0) + 1) })
  const quando = (r: string) => feitas.lastIndexOf(r)
  return [...existentes].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || quando(a) - quando(b))[0]
}
