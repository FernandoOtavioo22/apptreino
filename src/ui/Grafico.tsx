import { useState } from 'react'
import { dataCurta, paraDate } from '../dominio/datas.ts'
import { num } from '../dominio/formato.ts'

const L = 358, A = 210, M = { e: 48, d: 12, c: 12, b: 26 }

/** Marcas "redondas" que cobrem o intervalo dos valores. */
export function escala(min: number, max: number): number[] {
  if (min === max) { const f = min === 0 ? 1 : Math.abs(min) * 0.1; min = Math.max(0, min - f); max += f }
  const bruto = (max - min) / 3, p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= bruto)!
  const r: number[] = []
  for (let v = Math.floor(min / passo) * passo; ; v += passo) { r.push(Math.round(v * 1000) / 1000); if (v >= max - 1e-9) return r }
}

/** Linha única no tempo. Tocar ou arrastar mostra o treino mais próximo; sem toque, mostra o último. */
export function Grafico({ dados, unidade, rotulo }: { dados: { data: string; valor: number }[]; unidade: string; rotulo: string }) {
  const [foco, setFoco] = useState<number | null>(null)
  if (!dados.length) return <p className="py-10 text-center text-suave">Sem dados neste período.</p>
  const t = dados.map(d => paraDate(d.data).getTime()), t0 = t[0], t1 = t.at(-1)!, ys = escala(Math.min(...dados.map(d => d.valor)), Math.max(...dados.map(d => d.valor)))
  const x = (v: number) => (t0 === t1 ? (M.e + L - M.d) / 2 : M.e + ((v - t0) / (t1 - t0)) * (L - M.e - M.d))
  const y = (v: number) => A - M.b - ((v - ys[0]) / (ys.at(-1)! - ys[0])) * (A - M.c - M.b)
  const i = Math.min(foco ?? dados.length - 1, dados.length - 1), d = dados[i]
  const mover = (e: React.PointerEvent<SVGSVGElement>) => {
    const c = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - c.left) / c.width) * L
    setFoco(t.reduce((m, v, j) => (Math.abs(x(v) - px) < Math.abs(x(t[m]) - px) ? j : m), 0))
  }
  return (
    <figure>
      <figcaption className="n min-h-9" aria-live="polite"><strong className="placa text-[28px]">{num(Math.round(d.valor * 10) / 10)} {unidade}</strong> <span className="text-suave">em {dataCurta(d.data)}</span></figcaption>
      <svg viewBox={`0 0 ${L} ${A}`} className="w-full touch-pan-y select-none outline-none" role="img" tabIndex={0} aria-label={`${rotulo}: ${dados.length} treinos, de ${num(dados[0].valor)} a ${num(dados.at(-1)!.valor)} ${unidade}`}
        onPointerDown={mover} onPointerMove={mover} onKeyDown={e => { if (e.key === 'ArrowLeft') setFoco(Math.max(0, i - 1)); if (e.key === 'ArrowRight') setFoco(Math.min(dados.length - 1, i + 1)) }}>
        {ys.map(v => <g key={v}><line x1={M.e} x2={L - M.d} y1={y(v)} y2={y(v)} stroke="var(--linha)" strokeWidth={1} /><text x={M.e - 6} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--suave)" className="n">{v >= 1000 ? `${num(v / 1000)} mil` : num(v)}</text></g>)}
        <text x={t0 === t1 ? x(t0) : M.e} y={A - 6} fontSize={12} fill="var(--suave)" textAnchor={t0 === t1 ? 'middle' : 'start'}>{dataCurta(dados[0].data)}</text>
        {t0 !== t1 && <text x={L - M.d} y={A - 6} fontSize={12} fill="var(--suave)" textAnchor="end">{dataCurta(dados.at(-1)!.data)}</text>}
        <line x1={x(t[i])} x2={x(t[i])} y1={M.c} y2={A - M.b} stroke="var(--suave)" strokeWidth={1} />
        <polyline points={dados.map((p, j) => `${x(t[j])},${y(p.valor)}`).join(' ')} fill="none" stroke="var(--tinta-marca)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(t[i])} cy={y(d.valor)} r={5} fill="var(--tinta-marca)" stroke="var(--fundo)" strokeWidth={2} />
      </svg>
    </figure>
  )
}
