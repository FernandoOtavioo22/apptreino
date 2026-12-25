import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../dados/db.ts'
import { sessoesRecentes } from '../dados/treino.ts'
import { dataLocal, dataLonga, mesAno } from '../dominio/datas.ts'
import { grade, REGIOES, regioes, resumoMes, somarMeses, type Regiao, type ResumoMes } from '../dominio/evolucao.ts'
import { kg, num, plural } from '../dominio/formato.ts'
import { BotaoIcone, Folha, Tela } from './base.tsx'
import { LinhaSessao } from './Abas.tsx'

export const cor = (r: Regiao) => `var(--r${REGIOES.indexOf(r) + 1})`

export function AbaHistorico({ abrir, mes, setMes }: { abrir: (id: string) => void; mes: string; setMes: (m: string) => void }) {
  const hoje = dataLocal(), [dia, setDia] = useState<string | null>(null)
  const todas = useLiveQuery(() => sessoesRecentes())
  const cores = useLiveQuery(async () => {
    const ids = (await db.sessoes.where('data').between(`${mes}-01`, `${mes}-31`, true, true).toArray()).filter(s => s.status === 'concluida').map(s => s.id)
    const series = await db.series.where('sessaoId').anyOf(ids).toArray(), exs = new Map((await db.exercicios.toArray()).map(e => [e.id, e]))
    return new Map(ids.map(id => [id, regioes(series.filter(s => s.sessaoId === id), exs)]))
  }, [mes])
  const res = useLiveQuery(async () => resumoMes(mes, hoje, await db.exercicios.toArray(), await db.sessoes.toArray(), await db.series.toArray()), [mes, hoje])
  if (!todas) return null
  const doMes = todas.filter(s => s.data.startsWith(mes)), doDia = (d: string) => doMes.filter(s => s.data === d)
  const partes = (d: string) => doDia(d).flatMap(s => cores?.get(s.id) ?? []), vistas = REGIOES.filter(r => doMes.some(s => cores?.get(s.id)?.some(([x]) => x === r)))
  return (
    <Tela titulo="Histórico">
      <div className="flex items-center">
        <BotaoIcone icone="voltar" rotulo="Mês anterior" className="-ml-3" onClick={() => setMes(somarMeses(mes, -1))} />
        <div className="flex-1 text-center"><h2 className="placa text-lg">{mesAno(`${mes}-01`)}</h2><p className="n text-sm text-suave">{plural(doMes.length, 'treino', 'treinos')}</p></div>
        <BotaoIcone icone="seta" rotulo="Próximo mês" className="-mr-3" disabled={mes >= hoje.slice(0, 7)} onClick={() => setMes(somarMeses(mes, 1))} />
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 text-center text-sm text-suave" aria-hidden>{['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map(x => <span key={x}>{x}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {grade(mes).map((d, i) => {
          if (!d) return <span key={i} />
          const l = doDia(d), p = partes(d)
          const numero = <span className={d === hoje ? 'font-bold underline underline-offset-2' : ''}>{Number(d.slice(8))}</span>
          return l.length
            ? <button key={d} type="button" aria-label={`${dataLonga(d)}: ${l.map(s => s.nome).join(' e ')} (${p.map(([r]) => r).join(', ')})`} onClick={() => (l.length === 1 ? abrir(l[0].id) : setDia(d))} className="n flex h-13 flex-col items-center justify-between rounded-lg bg-painel p-1 font-semibold active:bg-alto">{numero}<span className="flex h-3.5 w-full gap-0.5">{p.map(([r, n], k) => <span key={k} className="min-w-0.5 rounded-xs" style={{ flex: n, background: cor(r) }} />)}</span></button>
            : <span key={d} className="n flex h-13 flex-col items-center p-1 text-suave">{numero}</span>
        })}
      </div>
      {vistas.length > 0 && <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Cores">{vistas.map(r => <li key={r} className="flex items-center gap-1.5"><span className="size-3 rounded-xs" style={{ background: cor(r) }} />{r}</li>)}</ul>}
      {res && res.treinos > 0 && <Resumo r={res} mes={mes} />}
      <div className="mt-6">{doMes.length > 0 && <h2 className="placa mb-1 text-lg">Treinos</h2>}{doMes.map(s => <LinhaSessao key={s.id} s={s} tocar={() => abrir(s.id)} />)}</div>
      {!doMes.length && <p className="pt-4 text-suave">{todas.length ? 'Nenhum treino neste mês.' : 'Os treinos terminados aparecem aqui.'}</p>}
      {dia && <Folha titulo={dataLonga(dia)} fechar={() => setDia(null)}>{doDia(dia).map(s => <LinhaSessao key={s.id} s={s} tocar={() => { setDia(null); abrir(s.id) }} />)}</Folha>}
    </Tela>
  )
}

function Resumo({ r, mes }: { r: ResumoMes; mes: string }) {
  const [todos, setTodos] = useState(false)
  const nome = (m: string) => mesAno(`${m}-01`).split(' ')[0].toLowerCase(), a = r.antes, volume = (n: number) => `${num(Math.round(n))} kg`
  const linhas: [string, string, string | null, number][] = [['Treinos', num(r.treinos), a && num(a.treinos), a ? r.treinos - a.treinos : 0], ['Séries', num(r.series), a && num(a.series), a ? r.series - a.series : 0], ['Volume', volume(r.volume), a && volume(a.volume), a ? r.volume - a.volume : 0]]
  return (
    <section className="mt-7">
      <h2 className="placa text-lg">Resumo de {nome(mes)}</h2>
      <table className="n mt-1 w-full">
        <thead><tr className="text-sm text-suave"><th className="py-1 text-left font-normal"><span className="sr-only">Medida</span></th><th className="text-right font-normal">{nome(mes)}</th><th className="w-[38%] text-right font-normal">{a ? `${nome(somarMeses(mes, -1))}${r.ateDia ? ` até dia ${r.ateDia}` : ''}` : ''}</th></tr></thead>
        <tbody>{linhas.map(([t, v, antes, dif]) => <tr key={t} className="border-t border-linha"><th className="py-2.5 text-left font-normal">{t}</th><td className={`whitespace-nowrap text-right font-bold ${dif > 0 ? 'text-feito' : ''}`}>{v}</td><td className="whitespace-nowrap text-right text-suave">{antes}</td></tr>)}</tbody>
      </table>
      <p className="n border-t border-linha py-2.5">{r.recordes ? <><strong>{plural(r.recordes, 'exercício', 'exercícios')}</strong> com recorde</> : <span className="text-suave">Nenhum recorde neste mês.</span>}</p>
      {r.subiu.length > 0 && <>
        <h3 className="mt-4 font-bold">Subiu a carga</h3>
        <ul className="n">{(todos ? r.subiu : r.subiu.slice(0, 5)).map(x => <li key={x.ex.id} className="flex justify-between gap-3 border-b border-linha py-2.5"><span className="min-w-0 truncate">{x.ex.nome}</span><span className="shrink-0 text-suave">{num(x.de)} para <strong className="text-feito">{kg(x.para)}</strong></span></li>)}</ul>
        {r.subiu.length > 5 && <button type="button" className="min-h-12 w-full font-semibold text-tinta" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar menos' : `Ver todos os ${r.subiu.length}`}</button>}
      </>}
    </section>
  )
}
