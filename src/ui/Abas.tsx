import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, novoId, lerConfig, salvarConfig } from '../dados/db.ts'
import { situacaoBackup } from '../dados/copia.ts'
import * as t from '../dados/treino.ts'
import { dataCurta, dataLocal, dataLonga, haQuanto, paraDate } from '../dominio/datas.ts'
import { juntar, num, plural, resumoSeries } from '../dominio/formato.ts'
import type { Sessao } from '../dominio/tipos.ts'
import { Botao, BotaoIcone, CAIXA, Campo, Chave, Folha, Icone, Opcoes, Tela, useAviso } from './base.tsx'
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
function VerRotina({ id, data, aberta, fechar, comecar, editar }: { id: string; data?: string; aberta: boolean; fechar: () => void; comecar: () => void; editar: () => void }) {
  const p = useLiveQuery(() => t.previaRotina(id, data), [id, data])
  if (!p) return null
  return (
    <Folha titulo={p.rotina.nome} fechar={fechar} rodape={<div className="flex gap-2"><Botao className="min-h-16 px-5" onClick={editar}>Editar</Botao><Botao estilo="marca" className="min-h-16 flex-1 text-lg" disabled={aberta || !p.itens.length} onClick={comecar}>Começar treino</Botao></div>}>
      {aberta && <p className="pb-2 text-suave">Há um treino aberto. Termine-o ou descarte-o para começar este.</p>}
      {!p.itens.length && <p className="py-4 text-suave">Esta rotina ainda não tem exercícios.</p>}
      <ul className="divide-y divide-linha">{p.itens.map(({ ex, series, ultima, sugestao }) => <li key={ex.id} className="py-2.5"><span className="flex justify-between gap-3"><span className="font-semibold">{ex.nome}</span><span className="n shrink-0 text-sm text-suave">{ultima ? dataCurta(ultima) : 'nunca feito'}</span></span><span className="n block text-suave">{ultima ? resumoSeries(series.filter(s => s.tipo !== 'aquecimento')) : plural(series.length, 'série', 'séries')}{sugestao && <span className="font-semibold text-tinta"> · subir para {num(sugestao.para)} kg</span>}</span></li>)}</ul>
    </Folha>
  )
}

export function AbaTreino({ abrirTreino, abrirRotina, abrirCopia, novaVersao, atualizar }: { abrirCopia: () => void; abrirTreino: (id: string) => void; abrirRotina: (id: string) => void; novaVersao: boolean; atualizar: () => void }) {
  const avisar = useAviso()
  const d = useLiveQuery(async () => ({ ...(await (async () => { const aberta = await t.sessaoAberta(); return { aberta, feitas: aberta ? (await t.seriesDe(aberta.id)).filter(s => s.concluida).length : 0 } })()), rotinas: await t.rotinasComData(), recentes: (await t.sessoesRecentes()).slice(0, 30), copia: await situacaoBackup() }))
  const [data, setData] = useState<string | null>(null), [folha, setFolha] = useState<null | 'repetir' | 'data'>(null), [vendo, setVendo] = useState<string | null>(null)
  if (!d) return null
  const { aberta, rotinas, recentes } = d
  const passada = data && data !== dataLocal() ? data : undefined
  const comecar = async (f: () => Promise<string>) => { try { abrirTreino(await f()) } catch { avisar('Termine o treino aberto antes de começar outro.') } }
  const novaRotina = async () => { const id = novoId(); await db.rotinas.add({ id, nome: 'Nova rotina', itens: [] }); abrirRotina(id) }
  return (
    <Tela titulo="Treino" rodape={aberta
      ? <div className="flex gap-2">{d.feitas === 0 && <Botao className="min-h-18 px-5" onClick={async () => { const u = await t.excluirSessao(aberta.id); avisar('Treino descartado', u) }}>Descartar</Botao>}<Botao estilo="marca" className="min-h-18 flex-1 text-xl" onClick={() => abrirTreino(aberta.id)}>Continuar treino</Botao></div>
      : <div className="space-y-2">
        <div className="flex gap-2"><Botao className="flex-1" disabled={!recentes.length} onClick={() => setFolha('repetir')}>Repetir um treino</Botao><Botao className="flex-1" onClick={() => setFolha('data')}>Data passada</Botao></div>
        <Botao estilo="marca" className="min-h-18 w-full text-xl" onClick={() => comecar(() => t.iniciarVazio(passada))}>Começar treino vazio</Botao>
      </div>}>
      <div className="flex min-h-full flex-col">
        <div className="space-y-3">
          {!instalado() && ehIOS() && <div className="rounded-xl bg-painel p-4"><p className="mb-2 font-bold">Instale antes de registrar</p><ComoInstalar /><p className="mt-2 text-sm text-suave">O Safari e o app instalado guardam dados separados. Importe seu histórico só depois de instalar.</p></div>}
          {novaVersao && <div className="flex items-center gap-3 rounded-xl bg-painel p-4"><span className="flex-1">Há uma versão nova.{aberta && ' Atualizar não perde nada do treino aberto.'}</span><Botao onClick={atualizar}>Atualizar</Botao></div>}
          {!recentes.length && !rotinas.length && !aberta && (instalado() || !ehIOS()) && <div className="rounded-xl bg-painel p-4"><p className="font-bold">Traga seus treinos prontos</p><p className="mt-1 text-suave">O arquivo do histórico traz suas rotinas, com as últimas cargas e repetições já preenchidas.</p><Botao estilo="marca" className="mt-3 w-full" onClick={abrirCopia}>Importar meus treinos</Botao></div>}
          {d.copia.lembrar && !aberta && <div className="flex items-center gap-3 rounded-xl bg-painel p-4"><span className="flex-1">{d.copia.ultimo ? `Último backup ${haQuanto(dataLocal(new Date(d.copia.ultimo)))}.` : 'Você ainda não fez backup.'} {plural(d.copia.novos, 'treino novo', 'treinos novos')} sem cópia.</span><Botao onClick={abrirCopia}>Backup</Botao></div>}
          {passada && !aberta && <div className="flex items-center gap-3 rounded-xl border border-tinta p-3"><span className="flex-1">Registrando em <strong>{dataLonga(passada).toLowerCase()}</strong>. Escolha como começar.</span><Botao onClick={() => setData(null)}>Cancelar</Botao></div>}
          {aberta && <p className="text-suave">“{aberta.nome}”, de {dataCurta(aberta.data)}, está aberto{d.feitas ? `, com ${plural(d.feitas, 'série feita', 'séries feitas')}. Termine-o para começar outro.` : ', sem nenhuma série feita. Continue ou descarte.'}</p>}
        </div>
        <section className="mt-auto pt-4">
          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-suave">Minhas rotinas</h2><button type="button" onClick={novaRotina} className="min-h-12 px-2 font-semibold text-tinta">Nova rotina</button></div>
          {!rotinas.length && <p className="pb-2 text-suave">Nenhuma ainda. Importe seu histórico ou salve um treino como rotina ao terminar.</p>}
          {rotinas.map(({ rotina: r, ultima }) => (
            <div key={r.id} className="mb-2 flex items-center rounded-xl bg-painel">
              <button type="button" onClick={() => setVendo(r.id)} className="min-h-18 min-w-0 flex-1 py-3 pl-4 text-left">
                <span className="block truncate text-lg font-bold">{r.nome}</span>
                <span className="n block truncate text-sm text-suave">{plural(r.itens.length, 'exercício', 'exercícios')} · {ultima ? `${dataCurta(ultima)}, ${haQuanto(ultima)}` : 'nunca feita'}</span>
              </button>
              <BotaoIcone icone="lapis" rotulo={`Editar ${r.nome}`} onClick={() => abrirRotina(r.id)} className="h-18 w-14 text-suave" />
            </div>
          ))}
        </section>
      </div>
      {vendo && <VerRotina id={vendo} data={passada} aberta={!!aberta} fechar={() => setVendo(null)} editar={() => abrirRotina(vendo)} comecar={() => comecar(() => t.iniciarRotina(vendo, passada))} />}
      {folha === 'repetir' && <Folha titulo="Repetir qual treino?" fechar={() => setFolha(null)}>{recentes.map(s => <LinhaSessao key={s.id} s={s} tocar={() => comecar(() => t.repetirSessao(s.id, passada))} />)}</Folha>}
      {folha === 'data' && <Folha titulo="Registrar em data passada" fechar={() => setFolha(null)}>
        <Campo rotulo="Dia do treino"><input type="date" max={dataLocal()} value={data ?? dataLocal()} onChange={e => setData(e.target.value && e.target.value <= dataLocal() ? e.target.value : null)} className={CAIXA} /></Campo>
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
  return (
    <Tela titulo="Ajustes">
      <div className="divide-y divide-linha">
        <button type="button" onClick={abrirCopia} className="flex min-h-16 w-full items-center text-left"><span className="flex-1"><span className="font-semibold">Backup e importação</span><span className="block text-sm text-suave">{copia?.ultimo ? `Último backup ${haQuanto(dataLocal(new Date(copia.ultimo)))}` : 'Nenhum backup ainda'}</span></span><Icone n="seta" t={18} /></button>
        <button type="button" onClick={abrirExercicios} className="flex min-h-16 w-full items-center text-left"><span className="flex-1"><span className="font-semibold">Exercícios</span><span className="block text-sm text-suave">Apelidos, séries, descanso, incremento</span></span><Icone n="seta" t={18} /></button>
        <Chave rotulo="Manter a tela ligada no treino" detalhe={'wakeLock' in navigator ? undefined : 'Este navegador não oferece esse recurso.'} ligada={c.manterTela} aoMudar={manterTela => salvarConfig({ manterTela })} />
        <Chave rotulo="Som no fim do descanso" detalhe="Só toca com o app aberto e a tela ligada. O modo silencioso pode calar o som." ligada={c.som} aoMudar={som => salvarConfig({ som })} />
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
