import { EXERCICIOS_INICIAIS } from '../src/dados/semente.ts'
import { FORMATO, VERSAO_BACKUP, type Backup } from '../src/dados/backup.ts'
import { normalizar } from '../src/dominio/busca.ts'
import { paraDate } from '../src/dominio/datas.ts'
import { resumoSeries } from '../src/dominio/formato.ts'
import type { Exercicio, Grupo, Rotina, Serie, Sessao, TipoSerie } from '../src/dominio/tipos.ts'

/** Transforma as notas (tabelas Markdown) no formato do backup. Função pura: não lê nem grava arquivos. */

export interface Correcoes {
  seriesPorExercicio: number
  /** Linha do cabeçalho → [data original dd/mm, data certa, motivo]. */
  datas: Record<string, [string, string, string]>
  /** Exercícios "por lado" em que o número sem "cada lado" era a soma dos dois lados. */
  totalSemLado: string[]
}
export type Destino = 'importada' | 'nao-feita' | 'adiada' | 'tabela-nao-feita' | 'so-observacao' | 'nao-entendida'
export interface Linha { linha: number; texto: string; destino: Destino; data: string; exercicios: string[]; aviso?: string }
interface Tabela { linha: number; titulo: string; quando: string; data: string; linhas: { linha: number; nome: string; valor: string; texto: string }[] }
export interface Conversao { backup: Backup; linhas: Linha[]; tabelas: Tabela[]; nomes: Map<string, Map<string, number>>; suspeitos: string[]; datas: string[] }

const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']
const semParenteses = (t: string) => t.replace(/\([^()]*(\([^()]*\)[^()]*)*\)?/g, ' ').replace(/\*[^*]*\*/g, ' ').replace(/\s+/g, ' ').trim()
/** Conteúdo dos parênteses de primeiro nível, inclusive quando falta fechar ou há um dentro do outro. */
export function parenteses(t: string): string[] {
  const r: string[] = []
  let n = 0, a = ''
  for (const c of t) {
    if (c === '(') { if (n++ === 0) { a = ''; continue } }
    if (c === ')') { if (--n === 0) { r.push(a.trim()); a = ''; continue } if (n < 0) { n = 0; continue } }
    if (n > 0) a += c
  }
  if (n > 0 && a.trim()) r.push(a.trim())
  return r
}
const dec = (t: string) => Number(t.replace(',', '.'))

interface Valor { carga: number | null; cargaMax: number | null; lado: boolean; reps: number | null; repsMax: number | null; tipo: TipoSerie; semUnidade: boolean }
/** "45kg cada lado/8-10 rep" → números. null quando o texto não segue esse formato por completo. */
export function lerValor(t: string): Valor | null {
  const m = /^(\d+(?:[.,]\d+)?)\s*(kg)?(?:\s*-\s*(\d+(?:[.,]\d+)?)\s*kg)?\s*(cada lado)?\s*(?:\/\s*(\d+)(?:\s*-\s*(\d+))?\s*(-?\s*at[eé] a falha)?\s*(?:reps?)?)?$/i.exec(t.trim())
  if (!m || (!m[2] && !m[5])) return null
  const reps = m[5] ? Number(m[5]) : null
  return { carga: dec(m[1]), cargaMax: m[3] ? dec(m[3]) : null, lado: !!m[4], reps, repsMax: m[6] ? Number(m[6]) : null, tipo: m[7] ? 'falha' : 'normal', semUnidade: !m[2] }
}

function lerTabelas(texto: string, c: Correcoes, ano: number, avisos: string[]): Tabela[] {
  const tabelas: Tabela[] = []
  let atual: Tabela | null = null
  texto.split(/\r?\n/).forEach((l, i) => {
    if (!l.startsWith('|')) { atual = null; if (l.trim() && !/^[\s_—-]+$/.test(l)) avisos.push(`linha ${i + 1}: texto fora de tabela, ignorado: "${l.trim()}"`); return }
    const [nome = '', valor = ''] = l.split('|').slice(1, -1).map(x => x.trim())
    if (atual) { if (nome && !/^-+$/.test(nome)) atual.linhas.push({ linha: i + 1, nome, valor, texto: `${nome} | ${valor}` }); else if (!nome && valor) avisos.push(`linha ${i + 1}: valor sem exercício: "${valor}"`); return }
    const m = /(\d\d)\/(\d\d)/.exec(valor), corr = c.datas[i + 1]
    if (!m) throw new Error(`linha ${i + 1}: tabela sem data: ${l}`)
    let data = `${ano}-${m[2]}-${m[1]}`
    if (corr) {
      if (corr[0] !== m[0]) throw new Error(`linha ${i + 1}: a correção esperava ${corr[0]}, mas a nota diz ${m[0]}`)
      avisos.push(`linha ${i + 1}: "${nome} | ${valor}" → ${corr[1].split('-').reverse().join('/')} (${corr[2]})`)
      data = corr[1]
    } else if (!normalizar(valor).startsWith(DIAS[paraDate(data).getDay()])) avisos.push(`linha ${i + 1}: "${valor}" não bate com o dia da semana e não tem correção`)
    tabelas.push(atual = { linha: i + 1, titulo: nome, quando: valor, data, linhas: [] })
  })
  return tabelas
}

const nomeSessao = (t: string) => {
  const n = normalizar(t)
  if (n.startsWith('costas')) return 'Costas e bíceps'
  if (n.startsWith('peito')) return 'Peito, ombro e tríceps'
  if (n.includes('enfase em posterior')) return 'Pernas, ênfase em posterior'
  return n.startsWith('perna') ? 'Pernas' : semParenteses(t)
}

export function converter(texto: string, c: Correcoes, ano = 2026, geradoEm = new Date().toISOString()): Conversao {
  const datas: string[] = [], tabelas = lerTabelas(texto, c, ano, datas)
  const porId = new Map(EXERCICIOS_INICIAIS.map(e => [e.id, e])), porNome = new Map<string, Exercicio>()
  for (const e of EXERCICIOS_INICIAIS) for (const n of [e.nome, ...e.apelidos]) porNome.set(normalizar(n), e)
  const linhas: Linha[] = [], nomes = new Map<string, Map<string, number>>(), sessoes = new Map<string, Sessao>(), series: Serie[] = []

  for (const t of tabelas) {
    const tabelaNaoFeita = /n[aã]o fiz/i.test(t.titulo)
    for (const l of t.linhas) {
      const reg: Linha = { linha: l.linha, texto: l.texto, destino: 'importada', data: t.data, exercicios: [] }
      linhas.push(reg)
      const notas = parenteses(l.nome).map(x => x.toLowerCase()), nome = semParenteses(l.nome), chave = normalizar(nome)
      const antebraco = /^antebraco/.test(chave), base = antebraco ? porId.get('antebraco-polia')! : porNome.get(chave)
      if (base) { const m = nomes.get(base.nome) ?? new Map<string, number>(); nomes.set(base.nome, m.set(nome, (m.get(nome) ?? 0) + 1)) }
      if (tabelaNaoFeita) { reg.destino = 'tabela-nao-feita'; continue }
      if (notas.some(n => /^n[aã]o fiz/.test(n))) { reg.destino = 'nao-feita'; continue }
      if (notas.some(n => /^fazer/.test(n))) { reg.destino = 'adiada'; continue }
      if (!base) { reg.destino = 'nao-entendida'; reg.aviso = 'exercício desconhecido'; continue }

      const idSessao = `notas-${t.data}`
      let s = sessoes.get(idSessao)
      if (!s) sessoes.set(idSessao, s = { id: idSessao, data: t.data, inicio: null, fim: null, criadaEm: null, nome: nomeSessao(t.titulo), grupos: [], rotinaId: null, exercicios: [], observacao: '', status: 'concluida', origem: 'importacao' })
      const sessao = s
      const por = (ex: Exercicio, valores: (Partial<Serie> | null)[], obs: string) => {
        if (sessao.exercicios.includes(ex.id)) { reg.aviso = `${ex.nome} já estava neste treino`; reg.destino = 'nao-entendida'; return }
        sessao.exercicios.push(ex.id); reg.exercicios.push(ex.id)
        valores.forEach((v, i) => series.push({ id: `${idSessao}-${ex.id}-${i + 1}`, sessaoId: idSessao, exercicioId: ex.id, ordem: i, carga: null, reps: null, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: i ? '' : obs, ...v }))
      }
      const n = c.seriesPorExercicio, dentro = parenteses(l.valor)
      // Comentário solto no fim ("... aumentou carga"), sem parênteses.
      const solto = /\s(aument\w+ .+)$/i.exec(semParenteses(l.valor)), fora = semParenteses(l.valor).replace(/\s(aument\w+ .+)$/i, '')
      if (solto) dentro.push(solto[1])

      if (base.tipoCarga === 'cardio') {
        const m = /^(\d+)\s*min(utos)?$/i.exec(fora)
        if (m) por(base, [{ minutos: Number(m[1]) }], dentro.join('; ')); else { reg.destino = 'nao-entendida'; reg.aviso = 'duração não reconhecida' }
        continue
      }
      if (antebraco) {
        if (/^at[eé] a falha$/i.test(fora)) {
          sessao.observacao = [sessao.observacao, `${nome}: ${l.valor}`].filter(Boolean).join('\n')
          reg.destino = 'so-observacao'; reg.aviso = 'sem carga e sem repetições; guardado na observação do treino'; continue
        }
        // "5kg e 15kg/8-15 rep": o primeiro peso é na polia, o segundo é da rosca inversa.
        const partes = fora.split(/\s+e\s+(?=\d)/), v = partes.map(lerValor)
        if (partes.length > 2 || v.some(x => !x)) { reg.destino = 'nao-entendida'; reg.aviso = 'formato não reconhecido'; continue }
        const [a, b] = v as Valor[]
        if (b && a.reps === null) Object.assign(a, { reps: b.reps, repsMax: b.repsMax, tipo: b.tipo })
        for (const [x, ex] of [[a, base], [b, porId.get('rosca-inversa')!]] as const) if (x) por(ex, Array.from({ length: n }, () => ({ carga: x.carga, reps: x.reps, repsMax: x.repsMax, tipo: x.tipo })), [x.cargaMax !== null ? `Nota original: ${partes[0]}` : '', ...dentro].filter(Boolean).join('; '))
        if (a.cargaMax !== null) reg.aviso = `carga em faixa (${partes[0]}); usei a menor`
        if (a.reps === null) reg.aviso = 'sem repetições na nota'
        continue
      }

      // "supino (fiz declinado) | 25kg (35kg)": vale o exercício e a carga entre parênteses.
      const troca = notas.find(x => /^fiz/.test(x))
      let ex = base, alvo = fora, obs = dentro
      if (troca) {
        const id = /declinado/.test(troca) ? 'supino-declinado-maquina' : /stiff/.test(troca) ? 'stiff' : /m[aá]quina/.test(troca) ? 'desenvolvimento-articulado' : null
        const i = dentro.findIndex(x => lerValor(semParenteses(x)))
        if (!id || i < 0) { reg.destino = 'nao-entendida'; reg.aviso = 'não achei o que foi feito no lugar'; continue }
        ex = porId.get(id)!; alvo = semParenteses(dentro[i]); obs = [...dentro.filter((_, j) => j !== i), ...parenteses(dentro[i])]
      }
      if (!alvo) { por(ex, Array.from({ length: n }, () => null), obs.join('; ')); reg.aviso = 'sem carga e sem repetições na nota; ficou vazio'; continue }
      const v = lerValor(alvo)
      if (!v) { reg.destino = 'nao-entendida'; reg.aviso = 'formato não reconhecido'; continue }
      const metade = ex.modoCarga === 'porLado' && !v.lado && c.totalSemLado.includes(ex.id)
      const carga = v.carga !== null && metade ? v.carga / 2 : v.carga
      const lista: Partial<Serie>[] = Array.from({ length: n }, () => ({ carga, reps: v.reps, repsMax: v.repsMax, tipo: v.tipo }))
      const avisos: string[] = []
      if (metade) { avisos.push(`${v.carga} kg era a soma dos dois lados; virou ${carga} kg cada lado`); obs = [...obs, `Nota original: ${alvo}`] }
      if (v.semUnidade) avisos.push('faltou "kg" na nota')
      if (v.reps === null) avisos.push('sem repetições na nota')
      if (ex.modoCarga === 'porLado' && !v.lado && !metade) avisos.push('sem "cada lado" na nota; tratado como por lado')
      if (v.lado && ex.modoCarga !== 'porLado') avisos.push('a nota diz "cada lado", mas o exercício não é por lado')
      // "fiz 2 séries com 12.5kg/6 rep" e "fiz a última c 45kg/6rep": trocam as últimas séries, sem somar outras.
      for (const o of obs) {
        const m = /^fiz (?:(\d+) s[eé]ries|a [uú]ltima) c(?:om)? (.+)$/i.exec(o), w = m && lerValor(m[2])
        if (m && w) { const q = Math.min(n, Number(m[1] ?? 1)); for (let k = n - q; k < n; k++) lista[k] = { carga: w.carga, reps: w.reps, repsMax: w.repsMax, tipo: w.tipo }; avisos.push(`"${o}": considerei ${q} das ${n} séries`) }
      }
      por(ex, lista, obs.join('; '))
      if (avisos.length && !reg.aviso) reg.aviso = avisos.join('; ')
    }
  }

  const lista = [...sessoes.values()].filter(s => s.exercicios.length || s.observacao).sort((a, b) => a.data.localeCompare(b.data))
  for (const s of lista) s.grupos = [...new Set(s.exercicios.map(e => porId.get(e)!.grupo))] as Grupo[]
  const rotinas = sugerirRotinas(lista, series)
  for (const s of lista) s.rotinaId = rotinas.find(r => r.nome === s.nome)?.id ?? null
  return {
    backup: { formato: FORMATO, versao: VERSAO_BACKUP, exportadoEm: geradoEm, exercicios: EXERCICIOS_INICIAIS, rotinas, sessoes: lista, series },
    linhas, tabelas, nomes, datas, suspeitos: acharSuspeitos(lista, series, porId),
  }
}

/** Treinos feitos 5 vezes ou mais. Entram os exercícios presentes em metade das últimas 6 vezes. */
function sugerirRotinas(sessoes: Sessao[], series: Serie[]): Rotina[] {
  const nomes = [...new Set(sessoes.map(s => s.nome))], r: Rotina[] = []
  for (const nome of nomes) {
    const todas = sessoes.filter(s => s.nome === nome), ult = todas.slice(-6)
    if (todas.length < 5) continue
    const conta = new Map<string, number>()
    for (const s of ult) for (const e of s.exercicios) conta.set(e, (conta.get(e) ?? 0) + 1)
    const ordem: string[] = []
    for (const s of [...ult].reverse()) for (const e of s.exercicios) if (!ordem.includes(e) && conta.get(e)! * 2 >= ult.length) ordem.push(e)
    r.push({ id: `rotina-${normalizar(nome).replace(/ /g, '-')}`, nome, itens: ordem.map(e => {
      const s = [...ult].reverse().find(x => x.exercicios.includes(e))!, l = series.filter(x => x.sessaoId === s.id && x.exercicioId === e)
      return { exercicioId: e, series: l.length, repsMin: l[0].reps, repsMax: l[0].repsMax ?? l[0].reps }
    }) })
  }
  return r
}

function acharSuspeitos(sessoes: Sessao[], series: Serie[], porId: Map<string, Exercicio>): string[] {
  const r: string[] = [], d = (s: string) => s.split('-').reverse().slice(0, 2).join('/')
  const data = new Map(sessoes.map(s => [s.id, s.data]))
  for (const [id, ex] of porId) {
    const pontos = series.filter(s => s.exercicioId === id && s.ordem === 0 && s.carga !== null).map(s => ({ data: data.get(s.sessaoId)!, carga: s.carga! })).sort((a, b) => a.data.localeCompare(b.data))
    const ord = pontos.map(p => p.carga).sort((a, b) => a - b), med = ord[Math.floor(ord.length / 2)]
    for (const [i, p] of pontos.entries()) {
      if (p.carga > med * 2 || p.carga < med / 2.5) r.push(`${ex.nome}, ${d(p.data)}: ${p.carga} kg, longe do habitual (${med} kg)`)
      const a = pontos[i - 1]
      if (a && a.carga > 0 && Math.max(p.carga / a.carga, a.carga / p.carga) >= 1.4) r.push(`${ex.nome}: ${a.carga} kg em ${d(a.data)} e ${p.carga} kg em ${d(p.data)}, mudança de ${Math.round((p.carga / a.carga - 1) * 100)}%`)
    }
    for (const s of series.filter(x => x.exercicioId === id && x.reps !== null && (x.reps > 30 || x.reps < 3) && x.ordem === 0)) r.push(`${ex.nome}, ${d(data.get(s.sessaoId)!)}: ${s.reps} repetições`)
  }
  return r
}

export function relatorio({ backup: b, linhas, tabelas, nomes, suspeitos, datas }: Conversao): string {
  const exs = new Map(b.exercicios.map(e => [e.id, e.nome])), br = (d: string) => d.split('-').reverse().join('/')
  const conta = (d: Destino) => linhas.filter(l => l.destino === d).length
  const mes = new Map<string, number>()
  for (const s of b.sessoes) mes.set(s.data.slice(0, 7), (mes.get(s.data.slice(0, 7)) ?? 0) + 1)
  const lista = (l: Linha[]) => l.map(x => `- linha ${x.linha} (${br(x.data)}): \`${x.texto}\`${x.aviso ? ` → ${x.aviso}` : ''}`).join('\n') || 'Nenhuma.'
  const feitoEm = (l: Linha) => {
    const alvo = /bike/i.test(l.texto) ? ['bike'] : /antebra/i.test(l.texto) ? ['antebraco-polia', 'rosca-inversa'] : /abdom/i.test(l.texto) ? ['abdominal-polia'] : ['elevacao-pelvica']
    const prox = b.sessoes.find(s => s.data > l.data)
    const fez = prox && (prox.exercicios.some(e => alvo.includes(e)) || (alvo.length === 2 && /antebra/i.test(prox.observacao)))
    return `- linha ${l.linha} (${br(l.data)}): ${semParenteses(l.texto.split('|')[0])} → ${fez ? `feito em ${br(prox.data)}` : '**não consta no treino seguinte**'}`
  }
  // Amostra espalhada pelo período, sempre a mesma para as mesmas notas.
  const amostra = Array.from({ length: Math.min(10, b.sessoes.length) }, (_, i) => b.sessoes[Math.floor(((i + 0.5) * b.sessoes.length) / 10)] ?? b.sessoes[i])
  const usados = new Set(b.series.map(s => s.exercicioId))
  return `# Relatório da importação

## Totais

| | |
|---|---|
| Treinos | ${b.sessoes.length} |
| Exercícios com registro | ${usados.size} |
| Séries | ${b.series.length} |
| Período | ${br(b.sessoes[0].data)} a ${br(b.sessoes.at(-1)!.data)} |

| Mês | Treinos |
|---|---|
${[...mes].map(([m, n]) => `| ${m.slice(5)}/${m.slice(0, 4)} | ${n} |`).join('\n')}

## Destino de cada linha das notas

| Destino | Linhas |
|---|---|
| Importadas | ${conta('importada')} |
| Marcadas "não fiz" | ${conta('nao-feita')} |
| Marcadas "fazer amanhã" ou "no próximo" | ${conta('adiada')} |
| Em tabelas inteiras "não fiz" | ${conta('tabela-nao-feita')} |
| Guardadas só como observação | ${conta('so-observacao')} |
| Não entendidas | ${conta('nao-entendida')} |
| **Total** | **${linhas.length}** (em ${tabelas.length} tabelas) |

O número de séries não está nas notas: usei 3 em todos os exercícios, como combinado, e 1 na bike. Em faixas como 6-8, os cálculos usam o menor número.

## Linhas não entendidas

${lista(linhas.filter(l => l.destino === 'nao-entendida'))}

## Guardadas só como observação

${lista(linhas.filter(l => l.destino === 'so-observacao'))}

## Linhas importadas com alguma interpretação

${lista(linhas.filter(l => l.destino === 'importada' && l.aviso))}

## Valores suspeitos, sem correção

${suspeitos.map(s => `- ${s}`).join('\n') || 'Nenhum.'}

## Datas

${datas.map(s => `- ${s}`).join('\n') || 'Nenhuma alteração.'}

## Deixados para depois

"Fazer amanhã" não vira registro no dia em que foi adiado. Quando foi feito, a linha do treino seguinte já conta, então nada entra em dobro.

${linhas.filter(l => l.destino === 'adiada').map(feitoEm).join('\n') || 'Nenhum.'}

## Nomes unificados

| No app | Como estava nas notas |
|---|---|
${[...nomes].sort(([a], [c]) => a.localeCompare(c, 'pt-BR')).map(([n, m]) => `| ${n} | ${[...m].map(([x, q]) => `${x} (${q})`).join(', ')} |`).join('\n')}

Antebraço vira dois exercícios: "Antebraço na polia" e "Rosca inversa". O que está marcado "fiz declinado", "fiz stiff" ou "fiz na máquina" entra no exercício realmente feito.

## Rotinas sugeridas

${b.rotinas.map(r => `**${r.nome}** (${b.sessoes.filter(s => s.nome === r.nome).length} treinos): ${r.itens.map(i => exs.get(i.exercicioId)).join(', ')}`).join('\n\n')}

## Conferência por amostragem

${amostra.map(s => {
    const ts = tabelas.filter(t => t.data === s.data)
    return `### ${br(s.data)}: ${s.nome}\n\n| Nota original | No app |\n|---|---|\n${linhas.filter(l => ts.some(t => t.linhas.some(x => x.linha === l.linha))).map(l => `| ${l.texto.replace('|', '→')} | ${l.exercicios.length ? l.exercicios.map(e => `${exs.get(e)}: ${resumoSeries(b.series.filter(x => x.sessaoId === s.id && x.exercicioId === e))}`).join('<br>') : { 'nao-feita': 'não feito', adiada: 'adiado', 'so-observacao': 'observação do treino' }[l.destino as string] ?? l.destino} |`).join('\n')}`
  }).join('\n\n')}
`
}
