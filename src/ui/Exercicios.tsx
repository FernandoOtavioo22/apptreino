import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, novoId } from '../dados/db.ts'
import { novoExercicio } from '../dados/semente.ts'
import { buscar, mesmoNome } from '../dominio/busca.ts'
import { kg, relogio } from '../dominio/formato.ts'
import { GRUPOS, type Exercicio, type Grupo, type ModoCarga, type TipoCarga } from '../dominio/tipos.ts'
import { Botao, CAIXA, Campo, CampoNumero, CampoTexto, Chave, Icone, Opcoes, Passo, Tela } from './base.tsx'

export const TIPOS: readonly (readonly [TipoCarga, string])[] = [['maquina', 'Máquina ou polia'], ['halter', 'Halter'], ['barra', 'Barra'], ['corporal', 'Peso corporal'], ['cardio', 'Cardio']]
const MODOS: readonly (readonly [ModoCarga, string])[] = [['total', 'Total'], ['porLado', 'Cada lado'], ['porHalter', 'Cada halter']]
const seletor = (valor: Grupo, aoMudar: (g: Grupo) => void) => (
  <Campo rotulo="Grupo muscular"><select value={valor} onChange={e => aoMudar(e.target.value as Grupo)} className={CAIXA}>{GRUPOS.map(g => <option key={g}>{g}</option>)}</select></Campo>
)

/** Busca para adicionar ou trocar. Um toque escolhe; se não existir, cria ali mesmo. */
export function BuscaExercicio({ titulo, usados, escolher, voltar }: { titulo: string; usados: string[]; escolher: (id: string) => void; voltar: () => void }) {
  const todos = useLiveQuery(() => db.exercicios.toArray()) ?? []
  const [texto, setTexto] = useState(''), [criando, setCriando] = useState(false)
  const [grupo, setGrupo] = useState<Grupo>('Peito'), [tipo, setTipo] = useState<TipoCarga>('maquina')
  const achados = buscar(todos, texto), nome = texto.trim()
  const grupos = GRUPOS.map(g => [g, achados.filter(e => e.grupo === g)] as const).filter(([, l]) => l.length)

  if (criando) {
    const criar = async () => {
      const id = novoId()
      await db.exercicios.add(novoExercicio({ id, nome, grupo, tipoCarga: tipo, modoCarga: tipo === 'halter' ? 'porHalter' : 'total', incremento: tipo === 'cardio' ? 1 : tipo === 'halter' ? 2 : 5 }))
      escolher(id)
    }
    return (
      <Tela titulo={nome} voltar={() => setCriando(false)} rodape={<Botao estilo="marca" className="min-h-16 w-full text-lg" onClick={criar}>Criar e adicionar</Botao>}>
        <div className="space-y-4 pt-2">{seletor(grupo, setGrupo)}<Opcoes rotulo="Tipo de carga" valor={tipo} opcoes={TIPOS} aoMudar={t => { setTipo(t); if (t === 'cardio') setGrupo('Cardio') }} /></div>
      </Tela>
    )
  }
  return (
    <Tela titulo={titulo} voltar={voltar}>
      <input type="search" autoFocus aria-label="Buscar exercício" placeholder="Buscar exercício" value={texto} onChange={e => setTexto(e.target.value)} className={`${CAIXA} sticky top-0 z-10`} autoCorrect="off" />
      {grupos.map(([g, l]) => (
        <section key={g} className="mt-4">
          <h2 className="text-sm font-semibold text-suave">{g}</h2>
          {l.map(e => {
            const usado = usados.includes(e.id)
            return <button key={e.id} type="button" disabled={usado} onClick={() => escolher(e.id)} className="flex min-h-13 w-full items-center gap-2 border-b border-linha py-2 text-left disabled:text-suave"><span className="flex-1">{e.nome}</span>{usado ? <span className="text-sm">já está na lista</span> : <Icone n="mais" t={20} />}</button>
          })}
        </section>
      ))}
      {nome && !todos.some(e => mesmoNome(e, nome)) && <Botao estilo="linha" className="mt-4 w-full" onClick={() => setCriando(true)}><Icone n="mais" t={20} /> Criar “{nome}”</Botao>}
      {!achados.length && !nome && <p className="pt-6 text-suave">Digite o nome para criar o primeiro exercício.</p>}
    </Tela>
  )
}

export function EditorExercicio({ id, voltar }: { id: string; voltar: () => void }) {
  const e = useLiveQuery(() => db.exercicios.get(id), [id])
  if (!e) return null
  const m = (p: Partial<Exercicio>) => void db.exercicios.update(id, p)
  const cardio = e.tipoCarga === 'cardio'
  return (
    <Tela titulo={e.nome} voltar={voltar}>
      <div className="space-y-5 pt-2">
        <CampoTexto rotulo="Nome" valor={e.nome} aoMudar={nome => nome && m({ nome })} />
        <CampoTexto rotulo="Apelidos, separados por vírgula" valor={e.apelidos.join(', ')} aoMudar={t => m({ apelidos: t.split(',').map(x => x.trim()).filter(Boolean) })} />
        <CampoTexto rotulo="Observação fixa" dica="Ex.: banco no furo 4" valor={e.observacao} aoMudar={observacao => m({ observacao })} />
        {seletor(e.grupo, grupo => m({ grupo }))}
        <div className="flex items-center justify-between"><span>Séries ao adicionar</span><Passo rotulo="séries" texto={e.seriesPadrao} menos={e.seriesPadrao > 1 ? () => m({ seriesPadrao: e.seriesPadrao - 1 }) : undefined} mais={() => m({ seriesPadrao: e.seriesPadrao + 1 })} /></div>
        {!cardio && <div className="flex items-center justify-between"><span>Descanso</span><Passo rotulo="descanso" texto={relogio(e.descansoSeg)} menos={e.descansoSeg >= 15 ? () => m({ descansoSeg: e.descansoSeg - 15 }) : undefined} mais={() => m({ descansoSeg: e.descansoSeg + 15 })} /></div>}
        <Opcoes rotulo="Tipo de carga" valor={e.tipoCarga} opcoes={TIPOS} aoMudar={tipoCarga => m({ tipoCarga })} />
        {!cardio && <Opcoes rotulo="O peso anotado é" valor={e.modoCarga} opcoes={MODOS} aoMudar={modoCarga => m({ modoCarga })} />}
        <div className="flex items-center justify-between gap-4"><span>{cardio ? 'Botões − e + mudam (min)' : 'Botões − e + mudam (kg)'}</span><div className="w-24 rounded-xl border border-linha"><CampoNumero rotulo="Incremento" valor={e.incremento} aoMudar={n => n && m({ incremento: n })} className="min-h-12" /></div></div>
        <div><span className="mb-1 block text-sm text-suave">Grupos secundários</span><div className="flex flex-wrap gap-2">{GRUPOS.filter(g => g !== e.grupo && g !== 'Cardio').map(g => { const tem = e.secundarios.includes(g); return <button key={g} type="button" aria-pressed={tem} onClick={() => m({ secundarios: tem ? e.secundarios.filter(x => x !== g) : [...e.secundarios, g] })} className={`min-h-11 rounded-full border px-4 ${tem ? 'border-tinta font-semibold text-tinta' : 'border-linha text-suave'}`}>{g}</button> })}</div></div>
        <Chave rotulo="Arquivado" detalhe="Some da busca; o histórico continua guardado." ligada={e.arquivado} aoMudar={arquivado => m({ arquivado })} />
      </div>
    </Tela>
  )
}

export function ListaExercicios({ abrir, voltar }: { abrir: (id: string) => void; voltar: () => void }) {
  const l = useLiveQuery(() => db.exercicios.toArray()) ?? []
  return (
    <Tela titulo="Exercícios" voltar={voltar}>
      {GRUPOS.map(g => { const x = l.filter(e => e.grupo === g).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')); return x.length > 0 && (
        <section key={g} className="mt-4"><h2 className="text-sm font-semibold text-suave">{g}</h2>
          {x.map(e => <button key={e.id} type="button" onClick={() => abrir(e.id)} className={`flex min-h-14 w-full items-center gap-2 border-b border-linha py-2 text-left ${e.arquivado ? 'text-suave' : ''}`}><span className="flex-1">{e.nome}{e.arquivado && ' (arquivado)'}<span className="block text-sm text-suave">{e.tipoCarga === 'cardio' ? 'minutos' : `± ${kg(e.incremento)} · descanso ${relogio(e.descansoSeg)}`}</span></span><Icone n="seta" t={18} /></button>)}
        </section>) })}
    </Tela>
  )
}
