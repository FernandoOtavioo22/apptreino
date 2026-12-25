import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, lerConfig, salvarConfig } from '../dados/db.ts'
import { dataCurta, dataLocal, haQuanto } from '../dominio/datas.ts'
import * as ev from '../dominio/evolucao.ts'
import { kg, num, plural, resumoSeries, sufixoCarga } from '../dominio/formato.ts'
import { GRUPOS, type Exercicio, type Grupo } from '../dominio/tipos.ts'
import { normalizar } from '../dominio/busca.ts'
import { trocarNasRotinas, substitutos, type Substituto } from '../dados/treino.ts'
import { planoParado } from '../dominio/plano.ts'
import { Botao, BotaoIcone, CAIXA, Folha, Icone, Passo, Tela, useAviso } from './base.tsx'
import { Grafico } from './Grafico.tsx'

export function AbaEvolucao({ abrir }: { abrir: (id: string) => void }) {
  const hoje = dataLocal(), atual = ev.segundaFeira(hoje)
  const [ini, setIni] = useState(atual), [texto, setTexto] = useState(''), [todos, setTodos] = useState(false), [editando, setEditando] = useState(false)
  const d = useLiveQuery(async () => ({ exs: await db.exercicios.toArray(), sessoes: await db.sessoes.where({ status: 'concluida' }).toArray(), series: await db.series.toArray(), metas: (await lerConfig()).metas ?? {} }))
  if (!d) return null
  const metas = d.metas, feitas = ev.semana(ini, d.exs, d.sessoes, d.series), treinados = feitas.map(l => l.grupo).filter(g => g !== 'Cardio')
  // Grupo com meta aparece mesmo sem nenhum treino, senão a contagem de metas não bate com a lista.
  const linhas: ev.LinhaSemana[] = [...feitas, ...GRUPOS.filter(g => metas[g] && !feitas.some(l => l.grupo === g)).map(g => ({ grupo: g, series: 0, ultima: null }))], comMeta = GRUPOS.filter(g => metas[g]), max = Math.max(1, ...linhas.map(l => Math.max(l.series, metas[l.grupo] ?? 0))), total = linhas.reduce((n, l) => n + l.series, 0)
  const datas = new Map(d.sessoes.map(s => [s.id, s.data])), ultima = new Map<string, string>()
  for (const s of d.series) { const x = datas.get(s.sessaoId); if (x && s.concluida && x > (ultima.get(s.exercicioId) ?? '')) ultima.set(s.exercicioId, x) }
  const parados = ev.parados(d.exs, d.sessoes, d.series, hoje).map(p => ({ ...p, plano: planoParado(p.ultimos, p.ex) }))
  const lista = d.exs.filter(e => ultima.has(e.id) && [e.nome, ...e.apelidos].some(n => normalizar(n).includes(normalizar(texto))))
  return (
    <Tela titulo="Evolução">
      {!d.sessoes.length && <p className="pt-4 text-suave">Termine um treino ou importe seu histórico em Ajustes para ver sua evolução.</p>}
      {d.sessoes.length > 0 && <>
        <section>
          <div className="flex items-center">
            <BotaoIcone icone="voltar" rotulo="Semana anterior" className="-ml-3" onClick={() => setIni(ev.somarDias(ini, -7))} />
            <div className="flex-1 text-center"><h2 className="placa text-lg">{ini === atual ? 'Esta semana' : `${dataCurta(ini)} a ${dataCurta(ev.somarDias(ini, 6))}`}</h2><p className="n text-sm text-suave">{plural(total, 'série', 'séries')}{comMeta.length > 0 && `, ${comMeta.filter(g => (linhas.find(l => l.grupo === g)?.series ?? 0) >= metas[g]!).length} de ${comMeta.length} metas batidas`}</p></div>
            <BotaoIcone icone="seta" rotulo="Próxima semana" className="-mr-3" disabled={ini >= atual} onClick={() => setIni(ev.somarDias(ini, 7))} />
          </div>
          <div className="n mt-1 flex text-sm text-suave"><span className="w-24">Grupo</span><span className="flex-1">Séries</span><span>Último treino</span></div>
          <ul>{GRUPOS.map(g => linhas.find(l => l.grupo === g)).filter(l => !!l).map(l => (
            <li key={l.grupo} className="n flex min-h-9 items-center">
              <span className="w-24 shrink-0">{l.grupo}</span>
              {l.grupo === 'Cardio' ? <span className="flex-1 text-sm text-suave">fora da contagem</span> : <>
                <span className="relative h-5 min-w-0 flex-1 rounded-md bg-painel">
                  {l.series > 0 && <span className={`absolute inset-y-0 left-0 rounded-md ${metas[l.grupo] && l.series >= metas[l.grupo]! ? 'bg-feito' : 'bg-tinta'}`} style={{ width: `${(l.series / max) * 100}%` }} />}
                  {!!metas[l.grupo] && <span aria-hidden className="absolute -inset-y-1 w-0.5 -translate-x-full bg-texto" style={{ left: `${(metas[l.grupo]! / max) * 100}%` }} />}
                </span>
                <span className="w-18 shrink-0 whitespace-nowrap pl-2"><strong>{l.series}</strong>{!!metas[l.grupo] && <span className="text-sm text-suave"> de {metas[l.grupo]}</span>}</span></>}
              <span className="w-18 shrink-0 text-right text-sm text-suave">{l.ultima ? haQuanto(l.ultima, hoje) : 'nunca'}</span>
            </li>))}
          </ul>
          <Botao className="mt-3 w-full" onClick={() => setEditando(true)}>{comMeta.length ? 'Mudar metas da semana' : 'Definir metas da semana'}</Botao>
        </section>
        {parados.length > 0 && <section className="mt-6">
          <h2 className="n flex items-baseline justify-between placa text-lg">Parados <span className="text-sm font-normal text-suave">{plural(parados.length, 'exercício', 'exercícios')}</span></h2>
          <p className="text-sm text-suave">Sem subir carga nem repetições há 6 semanas ou mais. Toque para ver o plano.</p>
          {(todos ? parados : parados.slice(0, 4)).map(p => <button key={p.ex.id} type="button" onClick={() => abrir(p.ex.id)} className="flex min-h-16 w-full items-center gap-2 border-b border-linha py-2 text-left"><span className="min-w-0 flex-1"><span className="block truncate">{p.ex.nome}</span><span className="n block text-sm text-suave">desde {dataCurta(p.desde)}, {plural(p.treinos, 'treino', 'treinos')}</span>{p.plano && <span className="n block text-sm font-semibold text-tinta">{p.plano.titulo}</span>}</span><span className="n font-semibold">{kg(p.carga)}</span><Icone n="seta" t={18} /></button>)}
          {parados.length > 4 && <button type="button" onClick={() => setTodos(!todos)} className="min-h-12 w-full font-semibold text-tinta">{todos ? 'Mostrar menos' : `Ver todos os ${parados.length}`}</button>}
        </section>}
        <section className="mt-6">
          <h2 className="mb-2 placa text-lg">Por exercício</h2>
          <input type="search" aria-label="Filtrar exercícios" placeholder="Filtrar" value={texto} onChange={e => setTexto(e.target.value)} className={CAIXA} />
          {GRUPOS.map(g => { const l = lista.filter(e => e.grupo === g).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); return l.length > 0 && (
            <div key={g} className="mt-3"><h3 className="text-sm font-semibold text-suave">{g}</h3>{l.map(e => <button key={e.id} type="button" onClick={() => abrir(e.id)} className="flex min-h-13 w-full items-center gap-2 border-b border-linha text-left"><span className="min-w-0 flex-1 truncate">{e.nome}</span><span className="n text-sm text-suave">{dataCurta(ultima.get(e.id)!)}</span><Icone n="seta" t={18} /></button>)}</div>) })}
        </section>
      </>}
      {editando && <Metas metas={metas} treinados={treinados} fechar={() => setEditando(false)} />}
    </Tela>
  )
}

function Metas({ metas, treinados, fechar }: { metas: Partial<Record<Grupo, number>>; treinados: readonly Grupo[]; fechar: () => void }) {
  const grupos = GRUPOS.filter(g => g !== 'Cardio')
  const mudar = (gs: readonly Grupo[], n: number) => { const m = { ...metas }; for (const g of gs) { if (n > 0) m[g] = n; else delete m[g] } void salvarConfig({ metas: m }) }
  const iguais = new Set(treinados.map(g => metas[g] ?? 0)), geral = iguais.size === 1 ? [...iguais][0] : null
  const passo = (rotulo: string, gs: readonly Grupo[], v: number | null) => <Passo rotulo={rotulo} texto={v === null ? 'várias' : v || 'sem'} menos={v === 0 ? undefined : () => mudar(gs, (v ?? 11) - 1)} mais={() => mudar(gs, v ? v + 1 : 10)} />
  return (
    <Folha titulo="Séries por semana" fechar={fechar}>
      <p className="pb-3 text-suave">Aquecimento não conta. Em zero, o grupo fica sem meta.</p>
      <div className="flex min-h-16 items-center justify-between rounded-xl bg-alto pl-4"><strong>Todos que eu treino</strong>{passo('todos que eu treino', treinados, geral)}</div>
      <ul className="mt-2 divide-y divide-linha">{grupos.map(g => <li key={g} className="flex min-h-16 items-center justify-between"><span>{g}</span>{passo(g, [g], metas[g] ?? 0)}</li>)}</ul>
    </Folha>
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
    return { ex, ps: ev.pontos(ex, series, sessoes), parado: ev.parados([ex], sessoes, series, dataLocal())[0] }
  }, [id])
  if (!d) return null
  const { ex, ps } = d
  const opcoes: Medida[] = ex.tipoCarga === 'cardio' ? ['minutos'] : ex.tipoCarga === 'corporal' ? (ps.some(p => p.carga !== null) ? ['reps', 'carga'] : ['reps']) : ['carga', 'rm', 'volume']
  const m = medida && opcoes.includes(medida) ? medida : opcoes[0], desde = meses ? ev.mesesAtras(dataLocal(), meses) : ''
  const noPeriodo = ps.filter(p => p.data >= desde), r = ev.recordesDe(ps.filter(p => !p.leve))
  const dados = noPeriodo.filter(p => !p.leve).flatMap(p => { const v = p[m]; return v === null || (m === 'volume' && !v) ? [] : [{ data: p.data, valor: v }] })
  return (
    <Tela titulo={ex.nome} voltar={voltar}>
      {d.parado && <PlanoParado p={d.parado} />}
      <div className="space-y-2">
        {opcoes.length > 1 && <Faixa rotulo="Medida" itens={opcoes.map(o => [MEDIDAS[o][0], o])} valor={m} mudar={setMedida} />}
        <Faixa rotulo="Período" itens={PERIODOS} valor={meses} mudar={setMeses} />
      </div>
      <div className="mt-4"><Grafico key={`${m}-${meses}`} dados={dados} unidade={MEDIDAS[m][1]} rotulo={MEDIDAS[m][0]} /></div>
      {ex.modoCarga !== 'total' && m !== 'reps' && <p className="text-sm text-suave">{m === 'volume' ? 'O volume soma os dois lados.' : `Valores em ${sufixoCarga(ex.modoCarga)}.`}</p>}
      {(r.carga || r.rm) && <section className="mt-6">
        <h2 className="placa text-lg">Recordes</h2>
        <dl className="n divide-y divide-linha">
          {r.carga && <div className="flex justify-between py-2.5"><dt>Maior carga</dt><dd><strong className="placa text-lg">{kg(r.carga.valor)}</strong> <span className="text-sm text-suave">{dataCurta(r.carga.data)}</span></dd></div>}
          {r.rm && <div className="flex justify-between py-2.5"><dt>Melhor 1RM estimado</dt><dd><strong>{kg(Math.round(r.rm.valor * 10) / 10)}</strong> <span className="text-sm text-suave">{dataCurta(r.rm.data)}</span></dd></div>}
        </dl>
        <h3 className="mt-3 text-sm font-semibold text-suave">Mais repetições em cada carga</h3>
        <ul className="n divide-y divide-linha">{r.reps.map(x => <li key={x.carga} className="flex justify-between py-2.5"><span>{kg(x.carga)}</span><span><strong>{plural(x.reps, 'repetição', 'repetições')}</strong> <span className="text-sm text-suave">{dataCurta(x.data)}</span></span></li>)}</ul>
      </section>}
      <section className="mt-6">
        <h2 className="n flex items-baseline justify-between placa text-lg">Treinos <span className="text-sm font-normal text-suave">{num(noPeriodo.length)} no período</span></h2>
        {[...noPeriodo].reverse().map(p => <button key={p.sessaoId} type="button" onClick={() => abrirSessao(p.sessaoId)} className="n flex min-h-13 w-full items-center gap-3 border-b border-linha py-2 text-left"><span className="w-12 shrink-0 text-suave">{dataCurta(p.data)}</span><span className="min-w-0 flex-1">{resumoSeries(p.series)}{p.leve && <span className="text-sm text-suave"> (leve)</span>}</span><Icone n="seta" t={18} /></button>)}
      </section>
    </Tela>
  )
}

/** O que fazer com um exercício que não anda: um passo pequeno ou trocar. */
function PlanoParado({ p }: { p: ev.Parado }) {
  const avisar = useAviso(), [trocando, setTrocando] = useState(false), plano = planoParado(p.ultimos, p.ex)
  const d = useLiveQuery(async () => {
    const rotinas = (await db.rotinas.toArray()).filter(r => r.itens.some(i => i.exercicioId === p.ex.id))
    return { rotinas: rotinas.map(r => r.nome), opcoes: await substitutos(p.ex.id, rotinas.flatMap(r => r.itens.map(i => i.exercicioId))) }
  }, [p.ex.id])
  return (
    <section className="mb-5 rounded-xl bg-painel p-4">
      <p className="n text-sm text-suave">Parado desde {dataCurta(p.desde)}, {plural(p.treinos, 'treino', 'treinos')}</p>
      {plano && <><h2 className="n placa mt-1 text-xl">{plano.titulo}</h2><p className="n mt-1 text-suave">{plano.texto}</p></>}
      {d && d.rotinas.length > 0 && d.opcoes.length > 0 && <Botao className="mt-3 w-full" onClick={() => setTrocando(true)}>Trocar por outro exercício</Botao>}
      {trocando && d && <Folha titulo="Trocar por" fechar={() => setTrocando(false)}>
        <p className="pb-2 text-suave">Muda em {d.rotinas.join(' e ')}. O histórico de {p.ex.nome} continua guardado.</p>
        <ListaSubstitutos opcoes={d.opcoes} escolher={async e => { const x = await trocarNasRotinas(p.ex.id, e.id); setTrocando(false); avisar(`${e.nome} entrou no lugar`, x.desfazer) }} />
      </Folha>}
    </section>
  )
}

export function ListaSubstitutos({ opcoes, escolher }: { opcoes: Substituto[]; escolher: (e: Exercicio) => void }) {
  return <ul className="divide-y divide-linha">{opcoes.map(({ ex, ultima }) => <li key={ex.id}><button type="button" onClick={() => escolher(ex)} className="flex min-h-16 w-full items-center gap-3 py-2 text-left"><span className="min-w-0 flex-1"><span className="block font-semibold">{ex.nome}</span><span className="n block text-sm text-suave">{ultima ? `${resumoSeries(ultima.series.filter(s => s.tipo !== 'aquecimento'))} (${dataCurta(ultima.data)})` : 'Nunca feito'}</span></span><Icone n="seta" t={18} /></button></li>)}</ul>
}
