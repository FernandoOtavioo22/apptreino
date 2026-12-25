import type { Exercicio, Serie } from './tipos.ts'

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
