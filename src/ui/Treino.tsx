import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, lerConfig } from '../dados/db.ts'
import * as t from '../dados/treino.ts'
import { dataCurta, dataLocal } from '../dominio/datas.ts'
import { kg, plural, relogio, resumoSeries, sufixoCarga, textoRecorde, textoReps, textoSugestao } from '../dominio/formato.ts'
import type { Exercicio, Faixa, Serie, Sessao, TipoSerie } from '../dominio/tipos.ts'
import { Botao, BotaoIcone, CAIXA, Campo, CampoNumero, CampoTexto, Chave, Folha, Icone, Opcoes, Passo, useAviso } from './base.tsx'
import { parados } from '../dominio/evolucao.ts'
import { planoParado } from '../dominio/plano.ts'
import { ListaSubstitutos } from './Evolucao.tsx'
import { BuscaExercicio, EditorExercicio } from './Exercicios.tsx'
import { useAgora, useTelaLigada } from './dispositivo.ts'

export const TEMPOS = [20, 30, 45, 60]
const NOME_TIPO: Record<TipoSerie, string> = { normal: 'Normal', aquecimento: 'Aquecimento', falha: 'Até a falha', drop: 'Drop set' }

export function BarraDescanso() {
  const d = useLiveQuery(async () => { const e = await db.estado.get('descanso'); return e?.chave === 'descanso' ? e.valor : null })
  const agora = useAgora(!!d)
  if (!d) return null
  const r = t.restante(d, agora), acabou = r <= 0
  if (r < -600) return null
  return (
    <div role="timer" aria-label="Descanso" className={`relative flex items-center gap-1 overflow-hidden px-4 py-1 ${acabou ? 'bg-feito text-[#06281a]' : 'campo bg-alto!'}`}>
      {!acabou && <div className="absolute inset-y-0 left-0 bg-campo" style={{ width: `${Math.min(100, (r / d.duracao) * 100)}%` }} />}
      <div className="relative flex min-w-0 flex-1 items-baseline gap-2">
        {acabou ? <><strong className="text-xl">Descanso acabou</strong><span className="n text-sm">há {relogio(-r)}</span></> : <><strong className="n placa text-3xl">{relogio(Math.ceil(r))}</strong><span className="text-sm">descanso</span></>}
      </div>
      {!acabou && <button type="button" className="n relative min-h-12 min-w-12 font-semibold" onClick={() => t.ajustarDescanso(-15)}>−15s</button>}
      <button type="button" className="n relative min-h-12 min-w-12 font-semibold" onClick={() => t.ajustarDescanso(15)}>+15s</button>
      <button type="button" className="relative -mr-2 min-h-12 px-2 font-semibold" onClick={() => t.pularDescanso()}>{acabou ? 'Fechar' : 'Pular'}</button>
    </div>
  )
}

function Ajuste({ rotulo, valor, faixa, inteiro, aoMudar, passo }: { rotulo: string; valor: number | null; faixa?: string; inteiro?: boolean; aoMudar: (n: number | null) => void; passo: (s: 1 | -1) => void }) {
  return (
    <div className="min-w-0 flex-1" role="group" aria-label={rotulo}>
      <div className="mb-0.5 text-center text-sm text-suave">{rotulo}</div>
      <div className="relative">
        <CampoNumero key={faixa ?? 'exato'} rotulo={rotulo} valor={valor} aoMudar={aoMudar} inteiro={inteiro} className={`numero placa h-14 ${faixa ? 'text-transparent focus:text-texto' : ''} peer`} />
        {faixa && <span aria-hidden className="n placa pointer-events-none absolute inset-0 flex items-center justify-center text-[46px] peer-focus:hidden">{faixa}</span>}
      </div>
      <div className="flex gap-2">
        <button type="button" aria-label={`Diminuir ${rotulo}`} onClick={() => passo(-1)} className="flex h-14 flex-1 items-center justify-center rounded-xl bg-alto active:brightness-125"><Icone n="menos" t={28} /></button>
        <button type="button" aria-label={`Aumentar ${rotulo}`} onClick={() => passo(1)} className="flex h-14 flex-1 items-center justify-center rounded-xl bg-alto active:brightness-125"><Icone n="mais" t={28} /></button>
      </div>
    </div>
  )
}

const textoSerie = (s: Serie) => (s.minutos !== null ? `${s.minutos} min` : `${s.carga === null ? '' : `${kg(s.carga)} × `}${textoReps(s)}`)

function UltimaVez({ sessao, id }: { sessao: Sessao; id: string }) {
  const u = useLiveQuery(() => t.ultimaVez(id, sessao), [id, sessao.id, sessao.data])
  if (u === undefined) return <p className="min-h-6" />
  // O que anotei da última vez ("aumentar carga") aparece justamente quando serve.
  const notas = u?.series.map(s => s.observacao).filter(Boolean).join('; ')
  return <p className="n min-h-6 text-suave">{u ? `Última vez: ${resumoSeries(u.series.filter(s => s.tipo !== 'aquecimento'))} (${dataCurta(u.data)})` : 'Sem registro anterior'}{notas && <span className="block text-texto">{notas}</span>}</p>
}

/** Só aparece antes da primeira série e some sozinha se a carga já mudou. */
function SubirCarga({ sessao, ex, series }: { sessao: Sessao; ex: Exercicio; series: Serie[] }) {
  const alvo = series.find(s => s.tipo !== 'aquecimento'), faixa = alvo?.faixa
  const g = useLiveQuery(() => t.sugestaoCarga(ex, sessao, faixa), [ex, sessao.id, sessao.data, faixa?.join()])
  if (!g || !alvo || series.some(s => s.concluida && s.tipo !== 'aquecimento') || alvo.carga !== g.de) return null
  return (
    <div className="my-2 flex items-center gap-3 rounded-xl bg-alto py-2 pr-2 pl-3">
      <p className="min-w-0 flex-1"><strong className="block">Hora de subir a carga</strong><span className="n text-sm text-suave">{textoSugestao(g)}</span></p>
      <Botao estilo="marca" onClick={() => t.mudarCarga(alvo.id, g.para)}><span className="n">Usar {kg(g.para)}</span></Botao>
    </div>
  )
}

/** Exercício parado há semanas: o menor passo para sair do lugar, na hora em que dá para fazer. */
function DicaParado({ ex, series }: { ex: Exercicio; series: Serie[] }) {
  const faixa = series.find(s => s.faixa)?.faixa
  const plano = useLiveQuery(async () => {
    const l = await db.series.where({ exercicioId: ex.id }).toArray(), ses = (await db.sessoes.bulkGet([...new Set(l.map(s => s.sessaoId))])).filter(s => !!s)
    const p = parados([ex], ses, l, dataLocal())[0]
    return p ? planoParado(p.ultimos, ex, faixa) : null
  }, [ex, faixa?.join()])
  // "Suba para" já tem o próprio botão, em SubirCarga.
  return plano && plano.tipo !== 'subir' ? <p className="n mt-1 font-semibold text-tinta">{plano.titulo}</p> : null
}

function Ocupado({ sessao, ex, pode, depois, trocar, buscar, fechar }: { sessao: Sessao; ex: Exercicio; pode: boolean; depois: () => void; trocar: (e: Exercicio) => void; buscar: () => void; fechar: () => void }) {
  const l = useLiveQuery(() => t.substitutos(ex.id, sessao.exercicios, sessao), [ex.id, sessao])?.filter(x => x.ultima)
  if (!l) return null
  return (
    <Folha titulo="Aparelho ocupado" fechar={fechar}>
      {pode && <Botao estilo="marca" className="min-h-16 w-full text-lg" onClick={depois}>Fazer depois do próximo</Botao>}
      {l.length > 0 && <><h3 className="mt-5 font-bold">Trocar por um que você já fez</h3><ListaSubstitutos opcoes={l} escolher={trocar} /></>}
      <Botao className="mt-4 w-full" onClick={buscar}>Buscar outro exercício</Botao>
    </Folha>
  )
}

function PoucoTempo({ id, escolher, fechar }: { id: string; escolher: (min: number) => void; fechar: () => void }) {
  const total = useLiveQuery(() => t.minutosQueFaltam(id), [id])
  if (total === undefined) return null
  const l = TEMPOS.filter(x => x <= total * 0.9)
  return (
    <Folha titulo="Quanto tempo resta?" fechar={fechar}>
      <p className="n pb-4 text-suave">Faltam cerca de {Math.round(total)} min. {l.length ? 'O corte começa pelo cardio e pelas séries extras. O que você já fez fica.' : 'Já está curto.'}</p>
      <div className="grid grid-cols-2 gap-2">{l.map(x => <Botao key={x} className="n min-h-16 text-lg" onClick={() => escolher(x)}>{x} min</Botao>)}</div>
    </Folha>
  )
}

function MetaReps({ atual, mudar }: { atual?: Faixa; mudar: (f: Faixa | undefined) => void }) {
  const [v, setV] = useState<[number | null, number | null]>(atual ?? [null, null])
  const trocar = (n: [number | null, number | null]) => { setV(n); const f = t.faixaDe(...n); if (f || (n[0] === null && n[1] === null)) mudar(f) }
  const incompleta = (v[0] !== null || v[1] !== null) && !t.faixaDe(...v)
  return (
    <div className="pb-2">
      <div className="flex items-center justify-between"><span>Meta de repetições</span>
        <div className="flex items-center gap-2 text-suave">
          <div className="w-14 rounded-xl border border-linha text-texto"><CampoNumero inteiro rotulo="Meta, mínimo" valor={v[0]} aoMudar={n => trocar([n, v[1]])} className="min-h-12" /></div>a
          <div className="w-14 rounded-xl border border-linha text-texto"><CampoNumero inteiro rotulo="Meta, máximo" valor={v[1]} aoMudar={n => trocar([v[0], n])} className="min-h-12" /></div>
        </div></div>
      <p className="mt-1 text-sm text-suave">{incompleta ? 'Preencha os dois, do menor para o maior.' : 'Com meta, você conclui a série tocando no número que fez. Vazio, sem meta.'}</p>
    </div>
  )
}

type Aberto = null | { q: 'buscar' } | { q: 'trocar' | 'menu' | 'editar' | 'ocupado'; ex: string } | { q: 'serie'; id: string } | { q: 'terminar' | 'treino' | 'tempo' }

export function TelaTreino({ id, sair, terminou }: { id: string; sair: () => void; terminou: (id: string) => void }) {
  const avisar = useAviso()
  const dados = useLiveQuery(async () => {
    const sessao = await db.sessoes.get(id)
    if (!sessao) return null
    const series = await t.seriesDe(id), a = await db.estado.get('ativa')
    const exs = new Map((await db.exercicios.bulkGet(sessao.exercicios)).filter((e): e is Exercicio => !!e).map(e => [e.id, e]))
    return { sessao, series, exs, ativaId: a?.chave === 'ativa' ? a.valor : null, config: await lerConfig() }
  }, [id])
  const [aberto, setAberto] = useState<Aberto>(null)
  const travado = useRef(0), alvo = useRef<HTMLElement>(null)
  const aoVivo = !!dados && dados.sessao.status === 'andamento'
  useTelaLigada(aoVivo && dados.sessao.inicio !== null && dados.config.manterTela)

  const s = dados?.series, recente = s?.filter(x => x.concluida).sort((a, b) => (b.concluidaEm ?? 0) - (a.concluidaEm ?? 0))[0]
  const ativa = dados && s ? s.find(x => x.id === dados.ativaId) ?? t.proximaPendente(dados.sessao, s, recente) ?? s[0] : undefined
  useEffect(() => { alvo.current?.scrollIntoView({ block: 'nearest' }) }, [ativa?.exercicioId])
  if (!dados || !s) return null

  const { sessao, exs } = dados
  const pendentes = s.filter(x => !x.concluida), exAtivo = ativa && exs.get(ativa.exercicioId)
  const doAtivo = ativa ? s.filter(x => x.exercicioId === ativa.exercicioId) : []
  const cardio = exAtivo?.tipoCarga === 'cardio'
  const falta = ativa && (cardio ? ativa.minutos === null : ativa.reps === null)
  const fechar = () => setAberto(null)

  // Com meta em aberto ("6–8"), o próprio botão de concluir pergunta quantas saíram.
  const opcoes = ativa && !cardio && ativa.reps !== null && ativa.repsMax !== null && ativa.repsMax > ativa.reps && ativa.repsMax - ativa.reps < 10
    ? Array.from({ length: ativa.repsMax - ativa.reps + 1 }, (_, i) => ativa.reps! + i) : null

  const concluir = (reps?: number) => {
    // O botão fica no mesmo lugar para a série seguinte: um toque duplo sem querer não pode concluir duas.
    if (!ativa || Date.now() - travado.current < 700) return
    travado.current = Date.now()
    const nome = exAtivo?.nome
    void t.concluirSerie(ativa.id, reps).then(r => { if (r[0]) avisar(`Recorde em ${nome}. ${textoRecorde(r[0])}`) })
  }
  const encerrar = async () => {
    if (!s.some(x => x.concluida)) { const d = await t.excluirSessao(id); avisar('Treino vazio descartado', d); sair(); return }
    if (sessao.status === 'concluida') { await t.concluirEdicao(id); sair(); return }
    await t.terminar(id); terminou(id)
  }
  const pedirFim = () => (pendentes.length ? setAberto({ q: 'terminar' }) : void encerrar())

  if (aberto?.q === 'buscar') return <BuscaExercicio titulo="Adicionar exercício" usados={sessao.exercicios} voltar={fechar} escolher={async e => { await t.adicionarExercicio(id, e); fechar() }} />
  if (aberto?.q === 'trocar') return <BuscaExercicio titulo="Trocar por" usados={sessao.exercicios} voltar={fechar} escolher={async e => { await t.trocarExercicio(id, aberto.ex, e); fechar() }} />
  if (aberto?.q === 'editar') return <EditorExercicio id={aberto.ex} voltar={fechar} />

  const editada = aberto?.q === 'serie' ? s.find(x => x.id === aberto.id) : undefined
  const noMenu = aberto?.q === 'menu' ? exs.get(aberto.ex) : undefined
  return (
    <div className="flex h-full flex-col">
      <header className="topo lados flex shrink-0 items-center gap-1 pb-1">
        <BotaoIcone icone="voltar" rotulo="Voltar sem terminar" onClick={() => (aoVivo ? sair() : pedirFim())} className="-ml-3" />
        <button type="button" onClick={() => setAberto({ q: 'treino' })} className="min-h-12 min-w-0 flex-1 text-left">
          <span className="placa block truncate text-lg">{sessao.nome}</span>
          <span className="n block text-sm text-suave">{sessao.leve ? 'Leve · ' : ''}{sessao.data === dataLocal() ? 'Hoje' : dataCurta(sessao.data)} · {s.length - pendentes.length} de {plural(s.length, 'série', 'séries')}</span>
        </button>
        <Botao estilo="linha" onClick={pedirFim}>{aoVivo ? 'Terminar' : 'Salvar'}</Botao>
      </header>

      <div className="lados flex shrink-0 gap-1 pt-1 pb-2" aria-hidden>{sessao.exercicios.map(e => { const l = s.filter(x => x.exercicioId === e), p = l.length ? l.filter(x => x.concluida).length / l.length : 0; return <span key={e} className="h-1.5 flex-1 overflow-hidden rounded-full bg-alto"><span className="block h-full bg-feito transition-[width] duration-200" style={{ width: `${p * 100}%` }} /></span> })}</div>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {sessao.exercicios.map(eid => {
          const ex = exs.get(eid), l = s.filter(x => x.exercicioId === eid), feitas = l.filter(x => x.concluida).length
          if (!ex) return null
          if (eid !== ativa?.exercicioId) return (
            <button key={eid} type="button" onClick={() => l.length ? t.ativar((l.find(x => !x.concluida) ?? l[0]).id) : t.adicionarSerie(id, eid)} className="lados flex min-h-14 w-full items-center gap-3 border-b border-linha py-2 text-left">
              <span className={`min-w-0 flex-1 truncate ${feitas === l.length && l.length ? 'text-suave' : ''}`}>{ex.nome}</span>
              {feitas === l.length && l.length > 0 ? <span className="text-feito"><Icone n="ok" /></span> : <span className="n text-suave">{feitas}/{l.length}</span>}
            </button>
          )
          return (
            <section key={eid} ref={alvo} className="lados scroll-mt-2 bg-painel py-3">
              <div className="flex items-center gap-1">
                <h2 className="min-w-0 placa flex-1 text-[22px]">{ex.nome}</h2>
                <BotaoIcone icone="menu" rotulo={`Opções de ${ex.nome}`} onClick={() => setAberto({ q: 'menu', ex: eid })} className="-mr-3" />
              </div>
              <UltimaVez sessao={sessao} id={eid} />
              {aoVivo && <SubirCarga sessao={sessao} ex={ex} series={l} />}
              {aoVivo && !sessao.leve && feitas < l.length && <DicaParado ex={ex} series={l} />}
              {ex.observacao && <p>{ex.observacao}</p>}
              <ol className="mt-3 space-y-0.5 overflow-hidden rounded-xl">
                {l.map((x, i) => (
                  <li key={x.id} className={`flex items-center rounded-md ${x.id === ativa.id ? 'campo' : 'bg-alto/60'}`}>
                    <button type="button" aria-current={x.id === ativa.id} onClick={() => t.ativar(x.id)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 pl-3 text-left">
                      <span className={`n flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${x.id === ativa.id ? 'bg-marca text-sobre' : 'text-suave'}`}>{i + 1}</span>
                      <span className={`n min-w-0 flex-1 text-lg ${x.concluida ? '' : 'text-suave'} ${x.id === ativa.id ? 'placa text-texto' : 'font-semibold'}`}>{textoSerie(x)}{x.tipo !== 'normal' && <span className="ml-2 text-sm font-normal text-suave">{NOME_TIPO[x.tipo]}</span>}{x.observacao && <span className="block truncate text-sm font-normal text-suave">{x.observacao}</span>}</span>
                      {x.concluida && <span className="text-feito"><Icone n="ok" /></span>}
                    </button>
                    <BotaoIcone icone="menu" rotulo={`Opções da série ${i + 1}`} onClick={() => setAberto({ q: 'serie', id: x.id })} className="text-suave" />
                  </li>
                ))}
              </ol>
              <div className="mt-2 flex items-center justify-between"><span className="text-suave">Número de séries</span>
                <Passo rotulo="séries" texto={l.length} menos={l.length > 1 && l.some(x => !x.concluida) ? async () => { const d = await t.tirarSerie(id, eid); if (d) avisar('Série removida', d) } : undefined} mais={() => t.adicionarSerie(id, eid)} />
              </div>
              {aoVivo && feitas < l.length && <button type="button" onClick={() => setAberto({ q: 'ocupado', ex: eid })} className="mt-1 -mb-1 min-h-12 font-semibold text-tinta">Aparelho ocupado</button>}
            </section>
          )
        })}
        <div className="lados pt-4"><Botao estilo="linha" className="w-full" onClick={() => setAberto({ q: 'buscar' })}><Icone n="mais" t={20} /> Adicionar exercício</Botao></div>
      </main>

      {aoVivo && <BarraDescanso />}
      {ativa && exAtivo && (
        <footer className="campo base lados shrink-0 pt-2">
          <div className="flex gap-4">
            {cardio
              ? <Ajuste rotulo="minutos" valor={ativa.minutos} aoMudar={n => t.mudarMinutos(ativa.id, n)} passo={x => t.mudarMinutos(ativa.id, ativa.minutos === null ? 20 : Math.max(1, ativa.minutos + x * exAtivo.incremento))} />
              : <>
                <Ajuste rotulo={exAtivo.tipoCarga === 'corporal' ? 'kg extra' : sufixoCarga(exAtivo.modoCarga)} valor={ativa.carga} aoMudar={n => t.mudarCarga(ativa.id, n)} passo={x => t.mudarCarga(ativa.id, t.passoCarga(ativa.carga, exAtivo.incremento, x))} />
                <Ajuste rotulo="repetições" inteiro valor={ativa.reps} faixa={ativa.repsMax !== null && ativa.repsMax !== ativa.reps ? textoReps(ativa) : undefined} aoMudar={n => t.mudarReps(ativa.id, n)} passo={x => t.mudarReps(ativa.id, t.passoReps(ativa, x))} />
              </>}
          </div>
          {!ativa.concluida && opcoes && <p className="mt-2 text-center text-sm text-suave">Série {doAtivo.indexOf(ativa) + 1} de {doAtivo.length}: toque em quantas você fez para concluir</p>}
          <div className={`flex gap-2 ${!ativa.concluida && opcoes ? 'mt-1 flex-wrap' : 'mt-3'}`}>
            {!ativa.concluida && opcoes
              ? opcoes.map(n => <Botao key={n} estilo="marca" aria-label={`Concluir com ${n} repetições`} className={`n placa text-[28px] ${opcoes.length > 5 ? 'min-h-14 min-w-[17%]' : 'min-h-18'} flex-1`} onClick={() => concluir(n)}>{n}</Botao>)
              : !ativa.concluida
              ? <Botao estilo="marca" disabled={falta} className="min-h-18 w-full text-xl" onClick={() => concluir()}>{falta ? (cardio ? 'Informe os minutos' : 'Informe as repetições') : <><Icone n="ok" t={28} /> Concluir série {doAtivo.indexOf(ativa) + 1} de {doAtivo.length}</>}</Botao>
              : <>
                <Botao estilo="alto" className="min-h-18" onClick={() => t.reabrirSerie(ativa.id)}>Reabrir</Botao>
                {pendentes.length ? <Botao estilo="marca" className="min-h-18 flex-1 text-lg" onClick={() => { const p = t.proximaPendente(sessao, s, ativa); if (p) void t.ativar(p.id) }}>Ir para a próxima</Botao>
                  : <Botao estilo="marca" className="min-h-18 flex-1 text-xl" onClick={() => { if (Date.now() - travado.current >= 700) void encerrar() }}>{aoVivo ? 'Terminar treino' : 'Salvar treino'}</Botao>}
              </>}
          </div>
        </footer>
      )}
      {!ativa && <footer className="campo base lados shrink-0 pt-3"><Botao estilo="marca" className="min-h-18 w-full text-xl" onClick={() => setAberto({ q: 'buscar' })}>Adicionar exercício</Botao></footer>}

      {noMenu && aberto?.q === 'menu' && (
        <Folha titulo={noMenu.nome} fechar={fechar}>
          <div className="space-y-2">
            {noMenu.tipoCarga !== 'cardio' && <div className="flex items-center justify-between pb-2"><span>Descanso deste exercício</span><Passo rotulo="descanso" texto={relogio(noMenu.descansoSeg)} menos={noMenu.descansoSeg >= 15 ? () => db.exercicios.update(noMenu.id, { descansoSeg: noMenu.descansoSeg - 15 }) : undefined} mais={() => db.exercicios.update(noMenu.id, { descansoSeg: noMenu.descansoSeg + 15 })} /></div>}
            {noMenu.tipoCarga !== 'cardio' && <MetaReps key={noMenu.id} atual={s.find(x => x.exercicioId === noMenu.id && x.faixa)?.faixa} mudar={f => void t.mudarFaixa(id, noMenu.id, f)} />}
            <div className="flex gap-2">
              <Botao className="flex-1" disabled={sessao.exercicios[0] === noMenu.id} onClick={() => t.moverExercicio(id, noMenu.id, -1)}><Icone n="subir" t={20} /> Subir</Botao>
              <Botao className="flex-1" disabled={sessao.exercicios.at(-1) === noMenu.id} onClick={() => t.moverExercicio(id, noMenu.id, 1)}><Icone n="descer" t={20} /> Descer</Botao>
            </div>
            <p className="n text-center text-sm text-suave">Posição {sessao.exercicios.indexOf(noMenu.id) + 1} de {sessao.exercicios.length}</p>
            <Botao className="w-full" onClick={() => setAberto({ q: 'trocar', ex: noMenu.id })}>Trocar exercício</Botao>
            <Botao className="w-full" onClick={() => setAberto({ q: 'editar', ex: noMenu.id })}>Editar exercício</Botao>
            <Botao estilo="perigo" className="w-full" onClick={async () => { const d = await t.removerExercicio(id, noMenu.id); fechar(); avisar(`${noMenu.nome} removido`, d) }}>Remover do treino</Botao>
          </div>
        </Folha>
      )}
      {aberto?.q === 'ocupado' && exs.get(aberto.ex) && <Ocupado sessao={sessao} ex={exs.get(aberto.ex)!} fechar={fechar} pode={pendentes.some(x => x.exercicioId !== aberto.ex)} buscar={() => setAberto({ q: 'trocar', ex: aberto.ex })}
        depois={async () => { const d = await t.deixarParaDepois(id, aberto.ex); fechar(); if (d) avisar(`${exs.get(aberto.ex)!.nome} ficou para depois`, d) }}
        trocar={async e => { await t.trocarExercicio(id, aberto.ex, e.id); fechar() }} />}
      {aberto?.q === 'tempo' && <PoucoTempo id={id} fechar={fechar} escolher={async m => { const x = await t.encurtarTreino(id, m); fechar(); if (x) avisar(`Treino cortado para cerca de ${Math.round(x.minutos)} min`, x.desfazer) }} />}
      {editada && (
        <Folha titulo="Série" fechar={fechar}>
          <div className="space-y-4">
            <Opcoes rotulo="Tipo" valor={editada.tipo} opcoes={Object.entries(NOME_TIPO) as [TipoSerie, string][]} aoMudar={x => t.mudarTipo(editada.id, x)} />
            <CampoTexto rotulo="Observação" valor={editada.observacao} aoMudar={x => t.anotarSerie(editada.id, x)} />
            <Botao estilo="perigo" className="w-full" onClick={async () => { const d = await t.excluirSerie(editada.id); fechar(); avisar('Série excluída', d) }}>Excluir série</Botao>
          </div>
        </Folha>
      )}
      {aberto?.q === 'terminar' && (
        <Folha titulo={aoVivo ? 'Terminar o treino?' : 'Salvar o treino?'} fechar={fechar}>
          <p className="pb-4 text-suave">{plural(pendentes.length, 'série não foi concluída e ficará', 'séries não foram concluídas e ficarão')} de fora do registro.</p>
          <div className="space-y-2"><Botao estilo="marca" className="min-h-16 w-full text-lg" onClick={encerrar}>{aoVivo ? 'Terminar' : 'Salvar'}</Botao><Botao className="w-full" onClick={fechar}>Continuar treinando</Botao></div>
        </Folha>
      )}
      {aberto?.q === 'treino' && (
        <Folha titulo="Este treino" fechar={fechar}>
          <div className="space-y-4">
            <CampoTexto rotulo="Nome" valor={sessao.nome} aoMudar={nome => nome && t.editarSessao(id, { nome })} />
            <Campo rotulo="Data"><input type="date" max={dataLocal()} value={sessao.data} className={CAIXA} onChange={e => { const d = e.target.value; if (d && d <= dataLocal()) void t.editarSessao(id, { data: d }) }} /></Campo>
            <CampoTexto rotulo="Observação" linhas={3} valor={sessao.observacao} aoMudar={observacao => t.editarSessao(id, { observacao })} />
            {aoVivo && pendentes.length > 0 && <Botao className="w-full" onClick={() => setAberto({ q: 'tempo' })}>Tenho pouco tempo</Botao>}
            {aoVivo && <Chave rotulo="Dia leve" detalhe="Reduz a carga das séries que faltam. Fica fora de recordes e comparações." ligada={!!sessao.leve} aoMudar={v => void t.mudarLeve(id, v)} />}
            {aoVivo && <Botao estilo="perigo" className="w-full" onClick={async () => { const d = await t.excluirSessao(id); avisar('Treino descartado', d); sair() }}>Descartar treino</Botao>}
          </div>
        </Folha>
      )}
    </div>
  )
}
