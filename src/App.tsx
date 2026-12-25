import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { db, lerConfig } from './dados/db.ts'
import * as t from './dados/treino.ts'
import { dataLocal } from './dominio/datas.ts'
import { AbaAjustes, AbaTreino } from './ui/Abas.tsx'
import { TelaCopia } from './ui/Copia.tsx'
import { AbaEvolucao, TelaExercicio } from './ui/Evolucao.tsx'
import { AbaHistorico } from './ui/Historico.tsx'
import { Icone, ProvedorAviso, useAviso, type NomeIcone } from './ui/base.tsx'
import { prepararSom, tocarAviso } from './ui/dispositivo.ts'
import { EditorExercicio, ListaExercicios } from './ui/Exercicios.tsx'
import { TelaResumo } from './ui/Resumo.tsx'
import { EditorRotina } from './ui/Rotina.tsx'
import { TelaTreino } from './ui/Treino.tsx'

type Aba = 'treino' | 'historico' | 'evolucao' | 'ajustes'
type Tela = { t: 'treino' | 'rotina' | 'exercicio' | 'evolucao'; id: string } | { t: 'resumo'; id: string; recem: boolean } | { t: 'exercicios' | 'copia' }
const ABAS: [Aba, string, NomeIcone][] = [['treino', 'Treino', 'treino'], ['historico', 'Histórico', 'historico'], ['evolucao', 'Evolução', 'evolucao'], ['ajustes', 'Ajustes', 'ajustes']]
/** Lembra se saí do treino de propósito; senão, o app reabre direto nele. */
const FORA = 'fora-do-treino'

/** Avisa o fim do descanso em qualquer tela. O tempo vem sempre do horário de término gravado. */
function useAvisoDescanso() {
  const fim = useLiveQuery(async () => { const e = await db.estado.get('descanso'); return e?.chave === 'descanso' && e.valor && !e.valor.avisado ? e.valor.fim : null })
  useEffect(() => {
    if (!fim) return
    const ver = async () => {
      if (Date.now() < fim || document.visibilityState !== 'visible' || !(await t.marcarAvisado())) return
      // Voltou muito depois? Só o aviso visual.
      if (Date.now() - fim < 120_000 && (await lerConfig()).som) void tocarAviso()
    }
    void ver()
    const i = setInterval(ver, 250)
    document.addEventListener('visibilitychange', ver)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', ver) }
  }, [fim])
}

function Conteudo({ inicial }: { inicial: Tela[] }) {
  const avisar = useAviso()
  const [aba, setAba] = useState<Aba>('treino'), [pilha, setPilha] = useState<Tela[]>(inicial), [mes, setMes] = useState(() => dataLocal().slice(0, 7))
  const { needRefresh: [novaVersao], updateServiceWorker } = useRegisterSW()
  const config = useLiveQuery(lerConfig)
  useAvisoDescanso()

  useEffect(() => {
    if (!config) return
    document.documentElement.dataset.tema = config.tema
    localStorage.setItem('tema', config.tema)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', config.tema === 'claro' ? '#f3f4f5' : '#101214')
  }, [config?.tema])

  useEffect(() => {
    // Tocar fora de um campo (ou sair do app) grava o que estava sendo digitado antes de qualquer outra ação.
    const campo = () => (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement ? document.activeElement : null)
    const toque = (e: PointerEvent) => { prepararSom(); const c = campo(); if (c && c.type !== 'date' && c.type !== 'search' && !(e.target as Element).closest('input,textarea,label')) c.blur() }
    const some = () => { if (document.visibilityState === 'hidden') campo()?.blur() }
    addEventListener('pointerdown', toque, true); document.addEventListener('visibilitychange', some)
    return () => { removeEventListener('pointerdown', toque, true); document.removeEventListener('visibilitychange', some) }
  }, [])

  useEffect(() => {
    const falhou = (e: PromiseRejectionEvent) => { if (/Quota|Database|Abort|Transaction|Constraint|Unknown|InvalidState/.test(String(e.reason?.name))) avisar('Não consegui salvar a última mudança. Feche e abra o app.') }
    addEventListener('unhandledrejection', falhou)
    return () => removeEventListener('unhandledrejection', falhou)
  }, []) // eslint-disable-line

  const abrir = (x: Tela) => setPilha(p => [...p, x]), voltar = () => setPilha(p => p.slice(0, -1))
  const abrirTreino = (id: string) => { localStorage.removeItem(FORA); setPilha([{ t: 'treino', id }]) }
  const comecar = async (f: () => Promise<string>) => { try { abrirTreino(await f()) } catch { avisar('Termine o treino aberto antes de começar outro.') } }
  const topo = pilha.at(-1)
  if (topo) switch (topo.t) {
    case 'treino': return <TelaTreino key={topo.id} id={topo.id} sair={() => { localStorage.setItem(FORA, '1'); voltar() }} terminou={id => setPilha([{ t: 'resumo', id, recem: true }])} />
    case 'resumo': return <TelaResumo id={topo.id} recem={topo.recem} voltar={voltar} editar={() => abrir({ t: 'treino', id: topo.id })} repetir={() => comecar(() => t.repetirSessao(topo.id))} />
    case 'rotina': return <EditorRotina id={topo.id} voltar={voltar} comecar={() => comecar(() => t.iniciarRotina(topo.id))} />
    case 'exercicios': return <ListaExercicios abrir={id => abrir({ t: 'exercicio', id })} voltar={voltar} />
    case 'copia': return <TelaCopia voltar={voltar} />
    case 'evolucao': return <TelaExercicio id={topo.id} voltar={voltar} abrirSessao={id => abrir({ t: 'resumo', id, recem: false })} />
    case 'exercicio': return <EditorExercicio id={topo.id} voltar={voltar} />
  }
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 [&_footer]:pb-3">
        {aba === 'treino' && <AbaTreino abrirCopia={() => abrir({ t: 'copia' })} abrirTreino={abrirTreino} abrirRotina={id => abrir({ t: 'rotina', id })} novaVersao={novaVersao} atualizar={() => updateServiceWorker(true)} />}
        {aba === 'historico' && <AbaHistorico mes={mes} setMes={setMes} abrir={id => abrir({ t: 'resumo', id, recem: false })} />}
        {aba === 'evolucao' && <AbaEvolucao abrir={id => abrir({ t: 'evolucao', id })} />}
        {aba === 'ajustes' && <AbaAjustes abrirCopia={() => abrir({ t: 'copia' })} abrirExercicios={() => abrir({ t: 'exercicios' })} />}
      </div>
      <nav className="base flex shrink-0 border-t border-linha bg-painel pt-1">
        {ABAS.map(([a, n, i]) => <button key={a} type="button" aria-current={a === aba ? 'page' : undefined} onClick={() => setAba(a)} className={`flex min-h-13 flex-1 flex-col items-center justify-center text-xs ${a === aba ? 'font-bold text-tinta' : 'text-suave'}`}><Icone n={i} />{n}</button>)}
      </nav>
    </div>
  )
}

export function App() {
  const [inicial, setInicial] = useState<Tela[] | null>(null), [erro, setErro] = useState(false)
  useEffect(() => {
    void navigator.storage?.persist?.()
    t.sessaoAberta().then(s => setInicial(s && !localStorage.getItem(FORA) ? [{ t: 'treino', id: s.id }] : []), () => setErro(true))
  }, [])
  if (erro) return <p className="topo lados">Não consegui abrir os dados deste aparelho. Feche o app e abra de novo. Se continuar, não remova o ícone: isso apagaria seus registros.</p>
  return inicial && <ProvedorAviso><Conteudo inicial={inicial} /></ProvedorAviso>
}
