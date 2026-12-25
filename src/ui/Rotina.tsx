import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../dados/db.ts'
import type { ItemRotina } from '../dominio/tipos.ts'
import { Botao, BotaoIcone, CampoNumero, CampoTexto, Icone, Passo, Tela, useAviso } from './base.tsx'
import { BuscaExercicio } from './Exercicios.tsx'

export function EditorRotina({ id, voltar, comecar }: { id: string; voltar: () => void; comecar?: () => void }) {
  const avisar = useAviso(), [buscando, setBuscando] = useState(false)
  const d = useLiveQuery(async () => { const r = await db.rotinas.get(id); return r && { r, exs: new Map((await db.exercicios.toArray()).map(e => [e.id, e])) } }, [id])
  if (!d) return null
  const { r, exs } = d
  const gravar = (itens: ItemRotina[]) => db.rotinas.update(id, { itens })
  const muda = (i: number, p: Partial<ItemRotina>) => gravar(r.itens.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const move = (i: number, j: number) => { const l = [...r.itens]; [l[i], l[j]] = [l[j], l[i]]; void gravar(l) }
  if (buscando) return <BuscaExercicio titulo="Adicionar à rotina" usados={r.itens.map(i => i.exercicioId)} voltar={() => setBuscando(false)} escolher={async e => { await gravar([...r.itens, { exercicioId: e, series: (await db.exercicios.get(e))?.seriesPadrao ?? 3, repsMin: null, repsMax: null }]); setBuscando(false) }} />
  return (
    <Tela titulo="Editar rotina" voltar={voltar} rodape={<div className="flex gap-2"><Botao className="min-h-16 flex-1" onClick={() => setBuscando(true)}><Icone n="mais" t={20} /> Exercício</Botao>{comecar && r.itens.length > 0 && <Botao estilo="marca" className="min-h-16 flex-1 text-lg" onClick={comecar}>Começar</Botao>}</div>}>
      <CampoTexto rotulo="Nome" valor={r.nome} aoMudar={nome => nome && db.rotinas.update(id, { nome })} />
      {r.itens.length === 0 && <p className="py-6 text-suave">Adicione os exercícios na ordem em que você faz.</p>}
      {r.itens.map((i, n) => (
        <section key={i.exercicioId} className="border-b border-linha py-3">
          <div className="flex items-center">
            <h2 className="min-w-0 flex-1 font-semibold">{exs.get(i.exercicioId)?.nome}</h2>
            <BotaoIcone icone="subir" rotulo="Subir" disabled={n === 0} onClick={() => move(n, n - 1)} />
            <BotaoIcone icone="descer" rotulo="Descer" disabled={n === r.itens.length - 1} onClick={() => move(n, n + 1)} />
            <BotaoIcone icone="fechar" rotulo="Remover" className="-mr-3 text-perigo" onClick={() => { const antes = r.itens; void gravar(antes.filter((_, j) => j !== n)); avisar('Exercício removido da rotina', async () => { await gravar(antes) }) }} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2"><Passo rotulo="séries" texto={i.series} menos={i.series > 1 ? () => muda(n, { series: i.series - 1 }) : undefined} mais={() => muda(n, { series: i.series + 1 })} /><span className="text-sm text-suave">séries</span></div>
            {exs.get(i.exercicioId)?.tipoCarga !== 'cardio' && <div className="flex items-center gap-1 text-sm text-suave">
              <div className="w-12 rounded-xl border border-linha text-texto"><CampoNumero inteiro rotulo="Repetições, mínimo" valor={i.repsMin} aoMudar={repsMin => muda(n, { repsMin })} className="min-h-12" /></div>a
              <div className="w-12 rounded-xl border border-linha text-texto"><CampoNumero inteiro rotulo="Repetições, máximo" valor={i.repsMax} aoMudar={repsMax => muda(n, { repsMax })} className="min-h-12" /></div>reps
            </div>}
          </div>
        </section>
      ))}
      <Botao estilo="perigo" className="mt-6 w-full" onClick={async () => { await db.rotinas.delete(id); avisar('Rotina excluída', async () => { await db.rotinas.put(r) }); voltar() }}>Excluir rotina</Botao>
    </Tela>
  )
}
