import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../dados/db.ts'
import * as t from '../dados/treino.ts'
import { dataLonga } from '../dominio/datas.ts'
import { duracao, juntar, num, plural, resumoSeries, textoRecorde } from '../dominio/formato.ts'
import { Botao, CAIXA, Campo, Folha, Tela, useAviso } from './base.tsx'


/** Fim do treino e detalhe de um treino antigo são a mesma tela. */
export function TelaResumo({ id, recem, voltar, editar, repetir }: { id: string; recem: boolean; voltar: () => void; editar: () => void; repetir: () => void }) {
  const avisar = useAviso()
  const r = useLiveQuery(() => t.resumo(id), [id])
  const rotina = useLiveQuery(async () => (r?.sessao.rotinaId ? await db.rotinas.get(r.sessao.rotinaId) : undefined), [r?.sessao.rotinaId])
  const mudou = useLiveQuery(async () => !!rotina && JSON.stringify((await t.itensDaSessao(id)).map(i => [i.exercicioId, i.series])) !== JSON.stringify(rotina.itens.map(i => [i.exercicioId, i.series])), [rotina, id])
  const [nome, setNome] = useState<string | null>(null)
  // Treino excluído aqui ou esvaziado na edição: volta em vez de ficar numa tela vazia.
  const sumiu = r === null
  useEffect(() => { if (sumiu) voltar() }, [sumiu]) // eslint-disable-line
  if (!r) return null
  const { sessao } = r, recs = r.itens.flatMap(i => i.recordes.map(x => ({ ex: i.ex.nome, x })))
  const dados: [string, string][] = [...(sessao.inicio && sessao.fim ? [['Duração', duracao(sessao.fim - sessao.inicio)] as [string, string]] : []), ['Séries', String(r.series)], ['Volume', `${num(Math.round(r.volume))} kg`]]
  return (
    <Tela titulo={recem ? 'Treino salvo' : sessao.nome} voltar={recem ? undefined : voltar}
      rodape={recem ? <Botao estilo="marca" className="min-h-16 w-full text-lg" onClick={voltar}>Pronto</Botao>
        : <div className="flex gap-2"><Botao className="min-h-16" onClick={editar}>Editar</Botao><Botao estilo="marca" className="min-h-16 flex-1 text-lg" onClick={repetir}>Repetir este treino</Botao></div>}>
      <p className="text-suave">{dataLonga(sessao.data)}{sessao.grupos.length > 0 && ` · ${juntar(sessao.grupos)}`}</p>
      <dl className="my-4 flex justify-between gap-4">{dados.map(([a, b]) => <div key={a}><dt className="text-sm text-suave">{a}</dt><dd className="n text-2xl font-bold">{b}</dd></div>)}</dl>
      {recs.length > 0 && <section className="mb-4 rounded-xl bg-painel p-4"><h2 className="font-bold text-tinta">{plural(recs.length, 'recorde', 'recordes')}</h2>{recs.map((x, i) => <p key={i} className="n mt-1"><span className="font-semibold">{x.ex}.</span> {textoRecorde(x.x)}</p>)}</section>}
      {sessao.observacao && <p className="mb-4 whitespace-pre-line">{sessao.observacao}</p>}
      {r.itens.map(i => (
        <div key={i.ex.id} className="border-t border-linha py-3"><h3 className="font-semibold">{i.ex.nome}</h3><p className="n text-suave">{resumoSeries(i.series)}</p>{i.series.filter(s => s.observacao).map(s => <p key={s.id} className="text-sm text-suave">{s.observacao}</p>)}</div>
      ))}
      <div className="mt-4 space-y-2">
        {recem && rotina && mudou && <Botao estilo="linha" className="w-full" onClick={async () => { const antes = rotina.itens; await t.atualizarRotina(rotina.id, id); avisar('Rotina atualizada', async () => { await db.rotinas.update(rotina.id, { itens: antes }) }) }}>Atualizar rotina “{rotina.nome}” com este treino</Botao>}
        {!rotina && <Botao estilo="linha" className="w-full" onClick={() => setNome(sessao.nome === 'Treino' ? juntar(sessao.grupos) : sessao.nome)}>Salvar como rotina</Botao>}
        {recem ? <Botao estilo="linha" className="w-full" onClick={editar}>Corrigir algo</Botao>
          : <Botao estilo="perigo" className="w-full" onClick={async () => { const d = await t.excluirSessao(id); avisar('Treino excluído', d) }}>Excluir treino</Botao>}
      </div>
      {nome !== null && (
        <Folha titulo="Salvar como rotina" fechar={() => setNome(null)}>
          <Campo rotulo="Nome da rotina"><input value={nome} onChange={e => setNome(e.target.value)} className={CAIXA} /></Campo>
          <Botao estilo="marca" className="mt-4 min-h-16 w-full text-lg" disabled={!nome.trim()} onClick={async () => { await t.salvarComoRotina(id, nome.trim()); setNome(null); avisar('Rotina salva') }}>Salvar rotina</Botao>
        </Folha>
      )}
    </Tela>
  )
}
