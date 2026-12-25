import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../dados/db.ts'
import { dataCurta, dataLocal, haQuanto } from '../dominio/datas.ts'
import * as ev from '../dominio/evolucao.ts'
import { kg, num, plural, resumoSeries, sufixoCarga } from '../dominio/formato.ts'
import { GRUPOS } from '../dominio/tipos.ts'
import { normalizar } from '../dominio/busca.ts'
import { BotaoIcone, CAIXA, Icone, Tela } from './base.tsx'
import { Grafico } from './Grafico.tsx'

export function AbaEvolucao({ abrir }: { abrir: (id: string) => void }) {
  const hoje = dataLocal(), atual = ev.segundaFeira(hoje)
  const [ini, setIni] = useState(atual), [texto, setTexto] = useState(''), [todos, setTodos] = useState(false)
  const d = useLiveQuery(async () => ({ exs: await db.exercicios.toArray(), sessoes: await db.sessoes.where({ status: 'concluida' }).toArray(), series: await db.series.toArray() }))
  if (!d) return null
  const linhas = ev.semana(ini, d.exs, d.sessoes, d.series), max = Math.max(1, ...linhas.map(l => l.series)), total = linhas.reduce((n, l) => n + l.series, 0)
  const datas = new Map(d.sessoes.map(s => [s.id, s.data])), ultima = new Map<string, string>()
  for (const s of d.series) { const x = datas.get(s.sessaoId); if (x && s.concluida && x > (ultima.get(s.exercicioId) ?? '')) ultima.set(s.exercicioId, x) }
  const parados = ev.parados(d.exs, d.sessoes, d.series, hoje)
  const lista = d.exs.filter(e => ultima.has(e.id) && [e.nome, ...e.apelidos].some(n => normalizar(n).includes(normalizar(texto))))
  return (
    <Tela titulo="Evolução">
      {!d.sessoes.length && <p className="pt-4 text-suave">Termine um treino ou importe seu histórico em Ajustes para ver sua evolução.</p>}
      {d.sessoes.length > 0 && <>
        <section>
          <div className="flex items-center">
            <BotaoIcone icone="voltar" rotulo="Semana anterior" className="-ml-3" onClick={() => setIni(ev.somarDias(ini, -7))} />
            <div className="flex-1 text-center"><h2 className="font-bold">{ini === atual ? 'Esta semana' : `${dataCurta(ini)} a ${dataCurta(ev.somarDias(ini, 6))}`}</h2><p className="n text-sm text-suave">{plural(total, 'série', 'séries')}</p></div>
            <BotaoIcone icone="seta" rotulo="Próxima semana" className="-mr-3" disabled={ini >= atual} onClick={() => setIni(ev.somarDias(ini, 7))} />
          </div>
          <div className="n mt-1 flex text-sm text-suave"><span className="w-24">Grupo</span><span className="flex-1">Séries</span><span>Último treino</span></div>
          <ul>{GRUPOS.map(g => linhas.find(l => l.grupo === g)).filter(l => !!l).map(l => (
            <li key={l.grupo} className="n flex min-h-9 items-center">
              <span className="w-24 shrink-0">{l.grupo}</span>
              <span className="flex min-w-0 flex-1 items-center gap-2 pr-2">{l.grupo === 'Cardio' ? <span className="text-sm text-suave">fora da contagem</span> : <>{l.series > 0 && <span className="h-4 rounded-r bg-tinta" style={{ width: `${(l.series / max) * 75}%` }} />}<span className="font-semibold">{l.series}</span></>}</span>
              <span className="shrink-0 text-sm text-suave">{haQuanto(l.ultima!, hoje)}</span>
            </li>))}
          </ul>
        </section>
        {parados.length > 0 && <section className="mt-6">
          <h2 className="n flex items-baseline justify-between text-lg font-bold">Parados <span className="text-sm font-normal text-suave">{plural(parados.length, 'exercício', 'exercícios')}</span></h2>
          <p className="text-sm text-suave">Sem subir carga nem repetições há 6 semanas ou mais.</p>
          {(todos ? parados : parados.slice(0, 4)).map(p => <button key={p.ex.id} type="button" onClick={() => abrir(p.ex.id)} className="flex min-h-16 w-full items-center gap-2 border-b border-linha py-2 text-left"><span className="min-w-0 flex-1"><span className="block truncate">{p.ex.nome}</span><span className="n block text-sm text-suave">desde {dataCurta(p.desde)}, {plural(p.treinos, 'treino', 'treinos')}</span></span><span className="n font-semibold">{kg(p.carga)}</span><Icone n="seta" t={18} /></button>)}
          {parados.length > 4 && <button type="button" onClick={() => setTodos(!todos)} className="min-h-12 w-full font-semibold text-tinta">{todos ? 'Mostrar menos' : `Ver todos os ${parados.length}`}</button>}
        </section>}
        <section className="mt-6">
          <h2 className="mb-2 text-lg font-bold">Por exercício</h2>
          <input type="search" aria-label="Filtrar exercícios" placeholder="Filtrar" value={texto} onChange={e => setTexto(e.target.value)} className={CAIXA} />
          {GRUPOS.map(g => { const l = lista.filter(e => e.grupo === g).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); return l.length > 0 && (
            <div key={g} className="mt-3"><h3 className="text-sm font-semibold text-suave">{g}</h3>{l.map(e => <button key={e.id} type="button" onClick={() => abrir(e.id)} className="flex min-h-13 w-full items-center gap-2 border-b border-linha text-left"><span className="min-w-0 flex-1 truncate">{e.nome}</span><span className="n text-sm text-suave">{dataCurta(ultima.get(e.id)!)}</span><Icone n="seta" t={18} /></button>)}</div>) })}
        </section>
      </>}
    </Tela>
  )
}

type Medida = 'carga' | 'rm' | 'volume' | 'reps' | 'minutos'
const MEDIDAS: Record<Medida, [string, string]> = { carga: ['Maior carga', 'kg'], rm: ['1RM estimado', 'kg'], volume: ['Volume', 'kg'], reps: ['Mais repetições', 'reps'], minutos: ['Minutos', 'min'] }
const PERIODOS: [string, number][] = [['3 meses', 3], ['6 meses', 6], ['1 ano', 12], ['Tudo', 0]]

function Faixa<T extends string | number>({ rotulo, itens, valor, mudar }: { rotulo: string; itens: [string, T][]; valor: T; mudar: (v: T) => void }) {
  return <div role="radiogroup" aria-label={rotulo} className="flex gap-1 rounded-xl bg-painel p-1">{itens.map(([t, v]) => <button key={v} type="button" role="radio" aria-checked={v === valor} onClick={() => mudar(v)} className={`min-h-11 flex-1 rounded-lg px-1 text-sm ${v === valor ? 'bg-alto font-bold' : 'text-suave'}`}>{t}</button>)}</div>
}

export function TelaExercicio({ id, voltar, abrirSessao }: { id: string; voltar: () => void; abrirSessao: (id: string) => void }) {
  const [medida, setMedida] = useState<Medida | null>(null), [meses, setMeses] = useState(6)
  const d = useLiveQuery(async () => {
    const ex = await db.exercicios.get(id), series = await db.series.where({ exercicioId: id }).toArray()
    if (!ex) return null
    const sessoes = (await db.sessoes.bulkGet([...new Set(series.map(s => s.sessaoId))])).filter(s => !!s).filter(s => s.status === 'concluida')
    return { ex, ps: ev.pontos(ex, series, sessoes) }
  }, [id])
  if (!d) return null
  const { ex, ps } = d
  const opcoes: Medida[] = ex.tipoCarga === 'cardio' ? ['minutos'] : ex.tipoCarga === 'corporal' ? (ps.some(p => p.carga !== null) ? ['reps', 'carga'] : ['reps']) : ['carga', 'rm', 'volume']
  const m = medida && opcoes.includes(medida) ? medida : opcoes[0], desde = meses ? ev.mesesAtras(dataLocal(), meses) : ''
  const noPeriodo = ps.filter(p => p.data >= desde), r = ev.recordesDe(ps)
  const dados = noPeriodo.flatMap(p => { const v = p[m]; return v === null || (m === 'volume' && !v) ? [] : [{ data: p.data, valor: v }] })
  return (
    <Tela titulo={ex.nome} voltar={voltar}>
      <div className="space-y-2">
        {opcoes.length > 1 && <Faixa rotulo="Medida" itens={opcoes.map(o => [MEDIDAS[o][0], o])} valor={m} mudar={setMedida} />}
        <Faixa rotulo="Período" itens={PERIODOS} valor={meses} mudar={setMeses} />
      </div>
      <div className="mt-4"><Grafico key={`${m}-${meses}`} dados={dados} unidade={MEDIDAS[m][1]} rotulo={MEDIDAS[m][0]} /></div>
      {ex.modoCarga !== 'total' && m !== 'reps' && <p className="text-sm text-suave">{m === 'volume' ? 'O volume soma os dois lados.' : `Valores em ${sufixoCarga(ex.modoCarga)}.`}</p>}
      {(r.carga || r.rm) && <section className="mt-6">
        <h2 className="text-lg font-bold">Recordes</h2>
        <dl className="n divide-y divide-linha">
          {r.carga && <div className="flex justify-between py-2.5"><dt>Maior carga</dt><dd><strong>{kg(r.carga.valor)}</strong> <span className="text-sm text-suave">{dataCurta(r.carga.data)}</span></dd></div>}
          {r.rm && <div className="flex justify-between py-2.5"><dt>Melhor 1RM estimado</dt><dd><strong>{kg(Math.round(r.rm.valor * 10) / 10)}</strong> <span className="text-sm text-suave">{dataCurta(r.rm.data)}</span></dd></div>}
        </dl>
        <h3 className="mt-3 text-sm font-semibold text-suave">Mais repetições em cada carga</h3>
        <ul className="n divide-y divide-linha">{r.reps.map(x => <li key={x.carga} className="flex justify-between py-2.5"><span>{kg(x.carga)}</span><span><strong>{plural(x.reps, 'repetição', 'repetições')}</strong> <span className="text-sm text-suave">{dataCurta(x.data)}</span></span></li>)}</ul>
      </section>}
      <section className="mt-6">
        <h2 className="n flex items-baseline justify-between text-lg font-bold">Treinos <span className="text-sm font-normal text-suave">{num(noPeriodo.length)} no período</span></h2>
        {[...noPeriodo].reverse().map(p => <button key={p.sessaoId} type="button" onClick={() => abrirSessao(p.sessaoId)} className="n flex min-h-13 w-full items-center gap-3 border-b border-linha py-2 text-left"><span className="w-12 shrink-0 text-suave">{dataCurta(p.data)}</span><span className="min-w-0 flex-1">{resumoSeries(p.series)}</span><Icone n="seta" t={18} /></button>)}
      </section>
    </Tela>
  )
}
