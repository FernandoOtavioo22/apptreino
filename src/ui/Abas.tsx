import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, novoId, lerConfig, salvarConfig } from '../dados/db.ts'
import { situacaoBackup } from '../dados/copia.ts'
import * as t from '../dados/treino.ts'
import { dataCurta, dataLocal, dataLonga, haQuanto, paraDate } from '../dominio/datas.ts'
import { juntar, num, plural, resumoSeries } from '../dominio/formato.ts'
import { regioes, segundaFeira, somarDias } from '../dominio/evolucao.ts'
import { cor } from './Historico.tsx'
import { encurtar, itemTempo, minutosDe } from '../dominio/plano.ts'
import { CartaoBackup } from './Copia.tsx'
import { TEMPOS } from './Treino.tsx'
import type { Sessao } from '../dominio/tipos.ts'
import { Botao, CAIXA, Campo, Chave, Folha, Icone, Opcoes, Tela, useAviso } from './base.tsx'
import type { Atualizacao } from './atualizacao.ts'
import { ehIOS, instalado } from './dispositivo.ts'

export function ComoInstalar() {
  return <ol className="list-decimal space-y-1 pl-5"><li>No Safari, toque em Compartilhar (se não aparecer, toque antes em ⋯).</li><li>Escolha “Adicionar à Tela de Início”.</li><li>Abra pelo ícone novo e registre só por lá.</li></ol>
}

export const LinhaSessao = ({ s, tocar }: { s: Sessao; tocar: () => void }) => (
  <button type="button" onClick={tocar} className="flex min-h-16 w-full items-center gap-3 border-b border-linha py-2 text-left">
    <span className="n w-14 shrink-0 text-center"><span className="block text-xl font-bold leading-tight">{s.data.slice(8)}</span><span className="block text-sm text-suave">{paraDate(s.data).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</span></span>
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.nome}</span><span className="block truncate text-sm text-suave">{plural(s.exercicios.length, 'exercício', 'exercícios')}{s.grupos.length > 0 && ` · ${juntar(s.grupos)}`}</span></span>
    <Icone n="seta" t={18} />
  </button>
)

/** Ver a rotina não começa nada: o treino só nasce no botão. */
function VerRotina({ id, data, aberta, fechar, comecar, editar }: { id: string; data?: string; aberta: boolean; fechar: () => void; comecar: (leve: boolean, minutos: number | null) => void; editar: () => void }) {
  const [leve, setLeve] = useState<boolean>(), [tempo, setTempo] = useState<number | null>(null), ritmo = useLiveQuery(() => t.meuRitmo())
  const p = useLiveQuery(() => t.previaRotina(id, data, leve), [id, data, leve])
  if (!p || ritmo === undefined) return null
  const itens = p.itens.map(i => itemTempo(i.ex, i.series)), cortado = tempo === null ? itens : encurtar(itens, tempo, ritmo)
  const total = minutosDe(itens, ritmo), tempos = TEMPOS.filter(x => x <= total * 0.9)
  return (
    <Folha titulo={p.rotina.nome} fechar={fechar} rodape={<div className="flex gap-2"><Botao className="min-h-16 px-5" onClick={editar}>Editar</Botao><Botao estilo="marca" className="min-h-16 flex-1 text-lg" disabled={aberta || !p.itens.length} onClick={() => comecar(p.leve, tempo)}>{p.leve ? 'Começar treino leve' : 'Começar treino'}</Botao></div>}>
      {aberta && <p className="pb-2 text-suave">Há um treino aberto. Termine-o ou descarte-o para começar este.</p>}
      {!p.itens.length ? <p className="py-4 text-suave">Esta rotina ainda não tem exercícios.</p> : <div className="mb-1 rounded-xl bg-alto px-4"><Chave rotulo="Dia leve" detalhe="Cargas menores, sem contar como piora." ligada={p.leve} aoMudar={setLeve} /></div>}
      {tempos.length > 0 && <div role="radiogroup" aria-label="Quanto tempo você tem" className="my-3">
        <p className="n mb-2 text-suave">Cerca de {Math.round(minutosDe(cortado, ritmo))} min. Tem menos tempo?</p>
        <div className="flex gap-2">{[null, ...tempos].map(x => <button key={x ?? 0} type="button" role="radio" aria-checked={x === tempo} onClick={() => setTempo(x)} className={`n min-h-12 flex-1 rounded-xl font-semibold ${x === tempo ? 'bg-marca text-sobre' : 'bg-alto'}`}>{x ?? 'Todo'}</button>)}</div>
      </div>}
      <ul className="divide-y divide-linha">{p.itens.map(({ ex, series, ultima, sugestao }, k) => cortado[k].series === 0 && itens[k].series > 0 ? <li key={ex.id} className="flex justify-between gap-3 py-2.5 text-suave"><span className="line-through">{ex.nome}</span><span className="shrink-0 text-sm">fora hoje</span></li> : <li key={ex.id} className="py-2.5"><span className="flex justify-between gap-3"><span className="font-semibold">{ex.nome}</span><span className="n shrink-0 text-sm text-suave">{ultima ? dataCurta(ultima) : 'nunca feito'}</span></span><span className="n block text-suave">{ultima ? resumoSeries(series.filter(s => s.tipo !== 'aquecimento').slice(0, cortado[k].series)) : plural(cortado[k].series, 'série', 'séries')}</span>{sugestao && <span className="n block font-semibold text-tinta">Dá para subir para {num(sugestao.para)} kg</span>}</li>)}</ul>
    </Folha>
  )
}

/** Os sete dias da semana; os treinados mostram as regiões trabalhadas, como no calendário. */
function Semana({ hoje }: { hoje: string }) {
  const ini = segundaFeira(hoje), dias = Array.from({ length: 7 }, (_, i) => somarDias(ini, i))
  const feitos = useLiveQuery(async () => {
    const l = (await db.sessoes.where('data').between(dias[0], dias[6], true, true).toArray()).filter(s => s.status === 'concluida')
    const series = await db.series.where('sessaoId').anyOf(l.map(s => s.id)).toArray(), exs = new Map((await db.exercicios.toArray()).map(e => [e.id, e]))
    return new Map(dias.map(d => { const ids = l.filter(s => s.data === d).map(s => s.id); return [d, ids.length ? regioes(series.filter(s => ids.includes(s.sessaoId)), exs) : null] as const }))
  }, [ini])
  const n = [...(feitos?.values() ?? [])].filter(Boolean).length
  return (
    <section aria-label={`Esta semana: ${plural(n, 'dia treinado', 'dias treinados')}`}>
      <ol className="grid grid-cols-7 gap-1">{dias.map(d => { const r = feitos?.get(d); return (
        <li key={d} className={`n flex h-17 flex-col items-center justify-between rounded-lg px-1 pt-1.5 pb-1 ${r ? 'bg-painel' : ''} ${d === hoje ? 'outline-2 -outline-offset-2 outline-tinta' : ''}`}>
          <span className="text-xs text-suave">{paraDate(d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</span>
          <span className={r ? 'placa text-lg' : 'text-lg text-suave'}>{Number(d.slice(8))}</span>
          <span className="flex h-2 w-full gap-0.5">{r?.map(([x, q]) => <span key={x} className="min-w-0.5 rounded-xs" style={{ flex: q, background: cor(x) }} />)}</span>
        </li>) })}</ol>
    </section>
  )
}

const FAIXA = 'flex items-center gap-3 rounded-xl bg-painel p-4'
export function AbaTreino({ abrirTreino, abrirRotina, abrirCopia, novaVersao, atualizar }: { abrirCopia: () => void; abrirTreino: (id: string) => void; abrirRotina: (id: string) => void; novaVersao: boolean; atualizar: () => void }) {
  const avisar = useAviso(), hoje = dataLocal()
  const d = useLiveQuery(async () => {
    const aberta = await t.sessaoAberta(), series = aberta ? await t.seriesDe(aberta.id) : [], config = await lerConfig()
    return { aberta, feitas: series.filter(s => s.concluida).length, total: series.length, rotinas: await t.rotinasComData(), recentes: (await t.sessoesRecentes()).slice(0, 30), copia: await situacaoBackup(), proxima: await t.rotinaDoDia(), semanaLeve: t.naSemanaLeve(config, hoje) ? config.semanaLeve!.ate : null }
  }, [hoje])
  const [data, setData] = useState<string | null>(null), [folha, setFolha] = useState<null | 'repetir' | 'data'>(null), [vendo, setVendo] = useState<string | null>(null)
  if (!d) return null
  const { aberta, rotinas, recentes } = d
  const passada = data && data !== hoje ? data : undefined, prox = rotinas.find(r => r.rotina.id === d.proxima), treinouHoje = recentes[0]?.data === hoje
  const comecar = async (f: () => Promise<string>) => { try { abrirTreino(await f()) } catch { avisar('Termine o treino aberto antes de começar outro.') } }
  const novaRotina = async () => { const id = novoId(); await db.rotinas.add({ id, nome: 'Nova rotina', itens: [] }); abrirRotina(id) }
  const vazio = () => comecar(() => t.iniciarVazio(passada))
  return (
    <Tela titulo={dataLonga(hoje).replace('-feira', '')} rodape={aberta ? <>
      <h2 className="placa truncate text-2xl">{aberta.nome}</h2>
      <p className="n mb-3 text-suave">{d.feitas ? `Em andamento, ${d.feitas} de ${plural(d.total, 'série', 'séries')}` : 'Aberto, sem nenhuma série feita'}{aberta.data !== hoje && `, de ${dataCurta(aberta.data)}`}</p>
      <div className="flex gap-2">{d.feitas === 0 && <Botao className="min-h-16 px-5" onClick={async () => { const u = await t.excluirSessao(aberta.id); avisar('Treino descartado', u) }}>Descartar</Botao>}<Botao estilo="marca" className="min-h-16 flex-1 text-xl" onClick={() => abrirTreino(aberta.id)}>Continuar treino</Botao></div>
    </> : prox ? <>
      <h2 className="placa truncate text-2xl">{prox.rotina.nome}</h2>
      <p className="n mb-3 text-suave">{treinouHoje && !passada ? 'Você já treinou hoje. Esta é a próxima.' : `Próxima da sua sequência${prox.ultima ? `, feita ${haQuanto(prox.ultima)}` : ''}`}</p>
      <div className="flex gap-2"><Botao className="min-h-16 px-6" onClick={() => setVendo(prox.rotina.id)}>Ver</Botao><Botao estilo="marca" className="min-h-16 flex-1 text-xl" onClick={() => comecar(() => t.iniciarRotina(prox.rotina.id, passada))}>{d.semanaLeve ? 'Começar leve' : 'Começar treino'}</Botao></div>
    </> : <Botao estilo="marca" className="min-h-16 w-full text-xl" onClick={vazio}>Começar treino vazio</Botao>}>
      <Semana hoje={hoje} />
      <div className="mt-4 space-y-2 empty:hidden">
        {!instalado() && ehIOS() && <div className="rounded-xl bg-painel p-4"><p className="mb-2 font-bold">Instale antes de registrar</p><ComoInstalar /><p className="mt-2 text-sm text-suave">O Safari e o app instalado guardam dados separados. Importe seu histórico só depois de instalar.</p></div>}
        {novaVersao && <div className={FAIXA}><span className="flex-1">Há uma versão nova.{aberta && ' Atualizar não perde nada do treino aberto.'}</span><Botao estilo="marca" onClick={atualizar}>Atualizar</Botao></div>}
        {!recentes.length && !rotinas.length && !aberta && (instalado() || !ehIOS()) && <div className="rounded-xl bg-painel p-4"><p className="font-bold">Traga seus treinos prontos</p><p className="mt-1 text-suave">O arquivo do histórico traz suas rotinas, com as últimas cargas e repetições já preenchidas.</p><Botao estilo="marca" className="mt-3 w-full" onClick={abrirCopia}>Importar meus treinos</Botao></div>}
        {d.semanaLeve && <div className={FAIXA}><span className="n flex-1"><strong>Semana leve</strong> até {dataCurta(d.semanaLeve)}</span><Botao onClick={() => salvarConfig({ semanaLeve: undefined })}>Encerrar</Botao></div>}
        {d.copia.lembrar && !aberta && <CartaoBackup sit={d.copia} />}
        {passada && !aberta && <div className={FAIXA}><span className="flex-1">Registrando em <strong>{dataLonga(passada).toLowerCase()}</strong>.</span><Botao onClick={() => setData(null)}>Cancelar</Botao></div>}
      </div>
      <section className="mt-6">
        <div className="flex items-center justify-between"><h2 className="placa text-lg">Rotinas</h2><button type="button" onClick={novaRotina} className="-mr-2 min-h-12 px-2 font-semibold text-tinta">Nova rotina</button></div>
        {!rotinas.length && <p className="pb-2 text-suave">Nenhuma ainda. Importe seu histórico ou salve um treino como rotina ao terminar.</p>}
        <div className="divide-y divide-linha overflow-hidden rounded-xl bg-painel empty:hidden">{[...rotinas].reverse().map(({ rotina: r, ultima }) => (
          <button key={r.id} type="button" onClick={() => setVendo(r.id)} className="flex min-h-17 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-alto">
            <span className="min-w-0 flex-1"><span className="block truncate text-lg font-bold">{r.nome}</span><span className="n block truncate text-sm text-suave">{plural(r.itens.length, 'exercício', 'exercícios')}, {ultima ? haQuanto(ultima) : 'nunca feita'}</span></span><Icone n="seta" t={18} />
          </button>))}</div>
      </section>
      {!aberta && <section className="mt-6">
        <h2 className="placa mb-2 text-lg">Outro jeito de começar</h2>
        <div className="grid grid-cols-2 gap-2"><Botao disabled={!recentes.length} onClick={() => setFolha('repetir')}>Repetir um treino</Botao><Botao onClick={() => setFolha('data')}>Data passada</Botao>{prox && <Botao className="col-span-2" onClick={vazio}>Treino vazio</Botao>}</div>
      </section>}
      {vendo && <VerRotina id={vendo} data={passada} aberta={!!aberta} fechar={() => setVendo(null)} editar={() => abrirRotina(vendo)} comecar={(leve, minutos) => comecar(async () => { const id = await t.iniciarRotina(vendo, passada, leve); if (minutos !== null) await t.encurtarTreino(id, minutos); return id })} />}
      {folha === 'repetir' && <Folha titulo="Repetir qual treino?" fechar={() => setFolha(null)}>{recentes.map(s => <LinhaSessao key={s.id} s={s} tocar={() => comecar(() => t.repetirSessao(s.id, passada))} />)}</Folha>}
      {folha === 'data' && <Folha titulo="Registrar em data passada" fechar={() => setFolha(null)}>
        <Campo rotulo="Dia do treino"><input type="date" max={hoje} value={data ?? hoje} onChange={e => setData(e.target.value && e.target.value <= hoje ? e.target.value : null)} className={CAIXA} /></Campo>
        <Botao estilo="marca" className="mt-4 min-h-16 w-full text-lg" onClick={() => setFolha(null)}>Escolher o treino</Botao>
      </Folha>}
    </Tela>
  )
}

export function AbaAjustes({ abrirExercicios, abrirCopia, atualizacao }: { atualizacao: Atualizacao; abrirExercicios: () => void; abrirCopia: () => void }) {
  const c = useLiveQuery(lerConfig), copia = useLiveQuery(() => situacaoBackup())
  const [busca, setBusca] = useState<'' | 'procurando' | 'em-dia' | 'sem-rede' | 'nova'>('')
  const [guardado, setGuardado] = useState<boolean | null>(null)
  useEffect(() => { void (async () => setGuardado((await navigator.storage?.persisted?.()) ?? false))() }, [])
  if (!c) return null
  const hoje = dataLocal(), leve = t.naSemanaLeve(c, hoje)
  return (
    <Tela titulo="Ajustes">
      <div className="divide-y divide-linha">
        <button type="button" onClick={abrirCopia} className="flex min-h-16 w-full items-center text-left"><span className="flex-1"><span className="font-semibold">Backup e importação</span><span className="block text-sm text-suave">{copia?.ultimo ? `Último backup ${haQuanto(dataLocal(new Date(copia.ultimo)))}` : 'Nenhum backup ainda'}</span></span><Icone n="seta" t={18} /></button>
        <button type="button" onClick={abrirExercicios} className="flex min-h-16 w-full items-center text-left"><span className="flex-1"><span className="font-semibold">Exercícios</span><span className="block text-sm text-suave">Apelidos, séries, descanso, incremento</span></span><Icone n="seta" t={18} /></button>
        <Chave rotulo="Manter a tela ligada no treino" detalhe={'wakeLock' in navigator ? undefined : 'Este navegador não oferece esse recurso.'} ligada={c.manterTela} aoMudar={manterTela => salvarConfig({ manterTela })} />
        <Chave rotulo="Som no fim do descanso" detalhe="Só toca com o app aberto e a tela ligada. O modo silencioso pode calar o som." ligada={c.som} aoMudar={som => salvarConfig({ som })} />
        <div className="py-2">
          <Chave rotulo="Semana leve" detalhe={leve ? `Até ${dataCurta(c.semanaLeve!.ate)}. Os treinos já começam com carga menor.` : 'Sete dias com carga menor, a partir de hoje, sem contar como piora.'} ligada={leve} aoMudar={v => salvarConfig({ semanaLeve: v ? { de: hoje, ate: somarDias(hoje, 6) } : undefined })} />
          <div role="radiogroup" aria-label="Carga no treino leve" className="mt-1 flex items-center gap-2 pb-2"><span className="flex-1 text-suave">Carga no treino leve</span>{[0.6, 0.7, 0.8].map(x => <button key={x} type="button" role="radio" aria-checked={x === (c.fatorLeve ?? t.FATOR_LEVE)} onClick={() => salvarConfig({ fatorLeve: x })} className={`n min-h-12 rounded-xl px-4 font-semibold ${x === (c.fatorLeve ?? t.FATOR_LEVE) ? 'bg-marca text-sobre' : 'bg-alto'}`}>{x * 100}%</button>)}</div>
        </div>
        <div className="py-4"><Opcoes rotulo="Tema" valor={c.tema} opcoes={[['escuro', 'Escuro'], ['claro', 'Claro']] as const} aoMudar={tema => salvarConfig({ tema })} /></div>
        <div className="py-4">
          <p className="font-semibold">Armazenamento protegido: {guardado === null ? 'verificando' : guardado ? 'sim' : 'não'}</p>
          <p className="text-sm text-suave">{guardado ? 'O sistema não apaga os dados sozinho para liberar espaço.' : 'O sistema pode apagar os dados se faltar espaço. Instalar na Tela de Início ajuda.'} Remover o app apaga tudo.</p>
          {!guardado && guardado !== null && <Botao className="mt-3" onClick={async () => setGuardado((await navigator.storage?.persist?.()) ?? false)}>Pedir proteção</Botao>}
        </div>
        <div className="flex items-center gap-3 py-4"><span className="flex-1" role="status"><span className="font-semibold">Versão {__VERSAO__}</span><span className="block text-sm text-suave">{atualizacao.nova ? 'Há uma versão nova pronta.' : busca === 'procurando' ? 'Procurando…' : busca === 'em-dia' ? 'Você já tem a mais nova.' : busca === 'sem-rede' ? 'Não consegui verificar. Confira a internet.' : 'O app procura versões novas ao abrir.'}</span></span>{atualizacao.nova ? <Botao estilo="marca" onClick={atualizacao.aplicar}>Atualizar</Botao> : <Botao disabled={busca === 'procurando'} onClick={async () => { setBusca('procurando'); setBusca(await atualizacao.procurar()) }}>Procurar</Botao>}</div>
        <div className="py-4"><p className="mb-2 font-semibold">{instalado() ? 'App instalado' : 'Instalar no iPhone'}</p>{!instalado() && <ComoInstalar />}<p className="mt-2 text-sm text-suave">Os dados ficam só neste aparelho.</p></div>
      </div>
    </Tela>
  )
}
