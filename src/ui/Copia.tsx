import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { lerBackup, type Backup } from '../dados/backup.ts'
import * as c from '../dados/copia.ts'
import { dataLocal, haQuanto } from '../dominio/datas.ts'
import { num, plural } from '../dominio/formato.ts'
import { Botao, Chave, Folha, Tela, useAviso } from './base.tsx'
import { ComoInstalar } from './Abas.tsx'
import { ehIOS, instalado } from './dispositivo.ts'

/** Menu de compartilhar no iPhone; nos outros, download. Devolve false se a pessoa cancelar. */
async function entregar(nome: string, conteudo: string, tipo: string): Promise<boolean> {
  const arquivo = new File([conteudo], nome, { type: tipo })
  if (ehIOS() && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return true } catch (e) { if ((e as Error).name === 'AbortError') return false }
  }
  const url = URL.createObjectURL(arquivo), a = document.createElement('a')
  a.href = url; a.download = nome; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
const br = (d: string) => d.split('-').reverse().join('/')

/** Backup em um toque, sem sair da tela. Só aparece montado quando há o que lembrar, porque prepara o arquivo antes. */
export function CartaoBackup({ sit }: { sit: c.SituacaoBackup }) {
  const avisar = useAviso(), json = useLiveQuery(async () => JSON.stringify(await c.criarBackup()))
  return (
    <div className="flex items-center gap-3 rounded-xl bg-painel p-4">
      <span className="n min-w-0 flex-1"><strong className="block">{plural(sit.novos, 'treino sem cópia', 'treinos sem cópia')}</strong><span className="text-sm text-suave">{sit.ultimo ? `Último backup ${haQuanto(dataLocal(new Date(sit.ultimo)))}.` : 'Você ainda não fez backup.'} Tudo está só neste aparelho.</span></span>
      <Botao disabled={!json} onClick={async () => { if (json && await entregar(`backup-treino-${dataLocal()}.json`, json, 'application/json')) { await c.marcarBackup(); avisar('Backup exportado') } }}>Fazer backup</Botao>
    </div>
  )
}

export function TelaCopia({ voltar }: { voltar: () => void }) {
  const avisar = useAviso()
  const sit = useLiveQuery(() => c.situacaoBackup())
  // Os arquivos ficam prontos antes do toque: o iPhone só abre o menu de compartilhar em resposta direta a ele.
  const prontos = useLiveQuery(async () => ({ json: JSON.stringify(await c.criarBackup()), csv: await c.criarCSV() }))
  const [lido, setLido] = useState<{ b: Backup; p: c.Previa } | null>(null), [erro, setErro] = useState(''), [rotinas, setRotinas] = useState(true)
  const [confirmar, setConfirmar] = useState<null | 'substituir' | 'apagar'>(null), [ocupado, setOcupado] = useState(false)
  useEffect(() => { setErro('') }, [lido])

  const exportar = async () => {
    if (!prontos || !(await entregar(`backup-treino-${dataLocal()}.json`, prontos.json, 'application/json'))) return false
    await c.marcarBackup(); avisar('Backup exportado'); return true
  }
  const abrir = async (f: File | undefined) => {
    if (!f) return
    try { const b = lerBackup(await f.text()); setRotinas(true); setLido({ b, p: await c.preverImportacao(b) }) } catch (e) { setLido(null); setErro((e as Error).message) }
  }
  const fazer = async (f: () => Promise<unknown>, ok: string) => {
    if (ocupado) return
    setOcupado(true)
    try { await f(); setLido(null); setConfirmar(null); avisar(ok) } catch { avisar('Não deu certo. Seus dados continuam como estavam.') } finally { setOcupado(false) }
  }
  const p = lido?.p
  return (
    <Tela titulo="Backup e importação" voltar={voltar}>
      <p className="text-suave">{!sit ? '' : sit.ultimo ? `Último backup: ${br(dataLocal(new Date(sit.ultimo)))} (${haQuanto(dataLocal(new Date(sit.ultimo)))}).` : 'Nenhum backup feito neste aparelho.'}{sit && sit.novos > 0 && ` ${plural(sit.novos, 'treino novo', 'treinos novos')} desde então.`}</p>
      <div className="mt-4 space-y-2">
        <Botao estilo="marca" className="min-h-16 w-full text-lg" disabled={!prontos} onClick={exportar}>Exportar backup</Botao>
        <p className="text-sm text-suave">Guarda tudo e pode ser restaurado. No iPhone, escolha “Salvar em Arquivos” e a pasta do iCloud Drive.</p>
        <Botao className="w-full" disabled={!prontos} onClick={() => prontos && entregar(`treinos-${dataLocal()}.csv`, prontos.csv, 'text/csv')}>Exportar planilha (CSV)</Botao>
        <p className="text-sm text-suave">Uma linha por série, para abrir no Numbers ou no Excel. Não serve para restaurar.</p>
      </div>
      <section className="mt-6 border-t border-linha pt-4">
        <h2 className="text-lg font-bold">Importar ou restaurar</h2>
        {ehIOS() && !instalado() && <div className="my-3 rounded-xl border border-tinta p-4"><p className="mb-2 font-semibold">Instale antes de importar. O que entrar aqui no Safari não aparece no app instalado.</p><ComoInstalar /></div>}
        <p className="mb-3 text-suave">Serve para o histórico das notas e para um backup. Você vê o que há no arquivo antes de gravar.</p>
        <label className="flex min-h-14 w-full cursor-pointer items-center justify-center rounded-xl bg-alto font-semibold focus-within:outline-3 focus-within:outline-tinta">Escolher arquivo<input type="file" className="sr-only" onChange={e => { void abrir(e.target.files?.[0]); e.target.value = '' }} /></label>
        {erro && <p role="alert" className="mt-3 text-perigo">{erro}</p>}
      </section>
      <section className="mt-6 border-t border-linha pt-4"><Botao estilo="perigo" className="w-full" onClick={() => setConfirmar('apagar')}>Apagar todos os dados</Botao></section>

      {lido && p && !confirmar && (
        <Folha titulo="O que há no arquivo" fechar={() => setLido(null)}>
          <dl className="n divide-y divide-linha">
            {([['Período', p.de && p.ate ? `${br(p.de)} a ${br(p.ate)}` : 'sem treinos'], ['No arquivo', `${plural(p.totalTreinos, 'treino', 'treinos')}, ${num(p.totalSeries)} séries`], ['Novos aqui', `${plural(p.treinos, 'treino', 'treinos')}, ${num(p.series)} séries`],
              ['Já estão aqui', plural(p.jaTem, 'treino', 'treinos')], ...(p.exercicios ? [['Exercícios novos', String(p.exercicios)]] : [])] as [string, string][]).map(([a, b]) => <div key={a} className="flex justify-between gap-4 py-2.5"><dt className="text-suave">{a}</dt><dd className="text-right font-semibold">{b}</dd></div>)}
          </dl>
          {p.rotinas > 0 && <Chave rotulo={`Incluir ${plural(p.rotinas, 'rotina', 'rotinas')}`} detalhe={lido.b.rotinas.map(r => r.nome).join('; ')} ligada={rotinas} aoMudar={setRotinas} />}
          <div className="mt-3 space-y-2">
            <Botao estilo="marca" className="min-h-16 w-full text-lg" disabled={ocupado || !(p.treinos || p.exercicios || (rotinas && p.rotinas))} onClick={() => fazer(async () => { await c.mesclar(lido.b, rotinas); voltar() }, p.treinos ? `${plural(p.treinos, 'treino importado', 'treinos importados')}` : 'Importação concluída')}>{p.treinos || p.exercicios || (rotinas && p.rotinas) ? 'Mesclar com o que está aqui' : 'Nada novo para importar'}</Botao>
            <p className="text-sm text-suave">Só acrescenta o que falta. O que já está aqui não muda.</p>
            <Botao estilo="perigo" className="w-full" disabled={ocupado} onClick={() => setConfirmar('substituir')}>Substituir tudo pelo arquivo</Botao>
          </div>
        </Folha>
      )}
      {confirmar && (
        <Folha titulo={confirmar === 'apagar' ? 'Apagar todos os dados?' : 'Substituir todos os dados?'} fechar={() => setConfirmar(null)}>
          <p className="pb-4">Treinos, rotinas e exercícios deste aparelho serão apagados{confirmar === 'substituir' && ' e trocados pelos do arquivo'}. Não dá para desfazer sem um backup.</p>
          <div className="space-y-2">
            <Botao estilo="marca" className="min-h-16 w-full text-lg" onClick={exportar}>Exportar os dados atuais antes</Botao>
            <Botao estilo="perigo" className="w-full" disabled={ocupado} onClick={() => (confirmar === 'apagar' ? fazer(c.apagarTudo, 'Dados apagados') : lido && fazer(() => c.substituir(lido.b), 'Dados restaurados'))}>{confirmar === 'apagar' ? 'Apagar tudo' : 'Substituir'}</Botao>
          </div>
        </Folha>
      )}
    </Tela>
  )
}
