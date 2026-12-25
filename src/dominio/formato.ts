import type { Recorde, Sugestao } from './calculos.ts'
import type { ModoCarga, Serie } from './tipos.ts'

export const num = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
export const kg = (n: number | null) => (n === null ? 'sem carga' : `${num(n)} kg`)

/** Aceita "22,5" e "22.5". Vazio ou inválido vira null, nunca zero. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(',', '.')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null
  return Math.round(Number(t) * 100) / 100
}

export const sufixoCarga = (m: ModoCarga) => (m === 'porLado' ? 'kg cada lado' : m === 'porHalter' ? 'kg cada halter' : 'kg')
export const textoReps = (s: Pick<Serie, 'reps' | 'repsMax'>) =>
  s.reps === null ? '–' : s.repsMax !== null && s.repsMax !== s.reps ? `${s.reps}–${s.repsMax}` : String(s.reps)

/** "60 kg × 10, 9, 8" ou, com cargas diferentes, "60 kg × 10 · 55 kg × 8". */
export function resumoSeries(series: Serie[]): string {
  const partes: { rotulo: string; reps: string[] }[] = []
  for (const s of series) {
    if (s.minutos !== null) { partes.push({ rotulo: `${num(s.minutos)} min`, reps: [] }); continue }
    const rotulo = s.carga === null ? '' : kg(s.carga)
    const ultima = partes.at(-1)
    if (ultima && ultima.rotulo === rotulo && ultima.reps.length) ultima.reps.push(textoReps(s))
    else partes.push({ rotulo, reps: [textoReps(s)] })
  }
  return partes.map(p => {
    if (!p.reps.length) return p.rotulo
    if (p.reps.every(r => r === '–')) return `${p.rotulo || 'sem carga'}, ${plural(p.reps.length, 'série', 'séries')} sem repetições anotadas`
    return p.rotulo ? `${p.rotulo} × ${p.reps.join(', ')}` : `${p.reps.join(', ')} reps`
  }).join(' · ')
}

export function relogio(seg: number): string {
  const s = Math.max(0, Math.round(seg))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function duracao(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

export const juntar = (t: string[]) => (t.length < 2 ? (t[0] ?? '') : `${t.slice(0, -1).join(', ')} e ${t.at(-1)}`)
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export const textoRecorde = (r: Recorde) =>
  r.tipo === 'carga' ? `Maior carga: ${kg(r.valor)}` : r.tipo === 'rm' ? `Melhor 1RM estimado: ${kg(Math.round(r.valor * 10) / 10)}` : `Mais repetições com ${kg(r.carga)}: ${r.valor}`
export const textoSugestao = (s: Sugestao) =>
  s.motivo === 'anotou' ? 'Você anotou para aumentar a carga.' : s.motivo === 'topo' ? `Você chegou a ${s.reps} em todas as séries.` : `Dois treinos seguidos com ${s.reps} em todas as séries.`
