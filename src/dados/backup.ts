import { GRUPOS, type Config, type Exercicio, type Rotina, type Serie, type Sessao } from '../dominio/tipos.ts'
import { normalizar } from '../dominio/busca.ts'

export const FORMATO = 'caderno-de-treino'
export const VERSAO_BACKUP = 1

export interface Backup {
  formato: typeof FORMATO
  versao: number
  exportadoEm: string
  exercicios: Exercicio[]
  rotinas: Rotina[]
  sessoes: Sessao[]
  series: Serie[]
  config?: Config
}

type Regra = (v: unknown) => boolean
const texto: Regra = v => typeof v === 'string', id: Regra = v => typeof v === 'string' && v.length > 0, bool: Regra = v => typeof v === 'boolean'
const numero: Regra = v => typeof v === 'number' && Number.isFinite(v) && v >= 0
const ouNulo = (r: Regra): Regra => v => v === null || r(v)
const opcional = (r: Regra): Regra => v => v === undefined || r(v)
const faixa: Regra = v => Array.isArray(v) && v.length === 2 && v.every(numero) && v[0] < v[1]
const fracao: Regra = v => typeof v === 'number' && v > 0 && v < 1
const metas: Regra = v => typeof v === 'object' && v !== null && Object.entries(v).every(([g, n]) => um(...GRUPOS)(g) && numero(n))
const lista = (r: Regra): Regra => v => Array.isArray(v) && v.every(r)
const um = (...o: readonly string[]): Regra => v => typeof v === 'string' && o.includes(v)
const dataValida: Regra = v => {
  const m = typeof v === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(v)
  if (!m) return false
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12)
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]
}
const objeto = (campos: Record<string, Regra>): Regra => v => typeof v === 'object' && v !== null && Object.entries(campos).every(([k, r]) => r((v as Record<string, unknown>)[k]))

const REGRAS: Record<'exercicios' | 'rotinas' | 'sessoes' | 'series', [string, Regra]> = {
  exercicios: ['exercício', objeto({ id, nome: id, apelidos: lista(texto), grupo: um(...GRUPOS), secundarios: lista(um(...GRUPOS)), tipoCarga: um('barra', 'halter', 'maquina', 'corporal', 'cardio'), modoCarga: um('total', 'porLado', 'porHalter'), incremento: numero, descansoSeg: numero, seriesPadrao: numero, observacao: texto, arquivado: bool })],
  rotinas: ['rotina', objeto({ id, nome: texto, itens: lista(objeto({ exercicioId: id, series: numero, repsMin: ouNulo(numero), repsMax: ouNulo(numero) })) })],
  sessoes: ['treino', objeto({ id, data: dataValida, inicio: ouNulo(numero), fim: ouNulo(numero), criadaEm: ouNulo(numero), nome: texto, grupos: lista(um(...GRUPOS)), rotinaId: ouNulo(texto), exercicios: lista(id), observacao: texto, status: um('andamento', 'concluida'), origem: um('app', 'importacao'), leve: opcional(fracao), curto: opcional(bool) })],
  series: ['série', objeto({ id, sessaoId: id, exercicioId: id, ordem: numero, carga: ouNulo(numero), reps: ouNulo(numero), repsMax: ouNulo(numero), faixa: opcional(faixa), minutos: ouNulo(numero), tipo: um('normal', 'aquecimento', 'falha', 'drop'), concluida: bool, concluidaEm: ouNulo(numero), observacao: texto })],
}
const CONFIG = objeto({ tema: um('escuro', 'claro'), manterTela: bool, som: bool, metas: opcional(metas), semanaLeve: opcional(objeto({ de: dataValida, ate: dataValida })), fatorLeve: opcional(fracao) })

/** Confere o arquivo inteiro antes de qualquer gravação. Lança erro com texto pronto para a tela. */
export function lerBackup(conteudo: string): Backup {
  let b: Backup
  try { b = JSON.parse(conteudo.replace(/^\uFEFF/, '')) } catch { throw new Error('Este arquivo não é um backup do app: o conteúdo não é JSON.') }
  if (!b || b.formato !== FORMATO) throw new Error('Este arquivo não é um backup do Caderno de treino.')
  if (typeof b.versao !== 'number' || b.versao > VERSAO_BACKUP) throw new Error('Este backup é de uma versão mais nova do app. Atualize o app e tente de novo.')
  for (const [chave, [nome, regra]] of Object.entries(REGRAS)) {
    const l = b[chave as keyof typeof REGRAS] as { id: string }[]
    if (!Array.isArray(l)) throw new Error(`Backup incompleto: falta a lista “${chave}”.`)
    const ruim = l.findIndex(x => !regra(x))
    if (ruim >= 0) throw new Error(`Backup com problema: ${nome} nº ${ruim + 1} tem um valor inválido. Nada foi gravado.`)
    if (new Set(l.map(x => x.id)).size !== l.length) throw new Error(`Backup com problema: há ${nome} repetido. Nada foi gravado.`)
  }
  const exs = new Set(b.exercicios.map(e => e.id)), ses = new Set(b.sessoes.map(s => s.id))
  if (b.series.some(s => !exs.has(s.exercicioId) || !ses.has(s.sessaoId)) || b.sessoes.some(s => s.exercicios.some(e => !exs.has(e))) || b.rotinas.some(r => r.itens.some(i => !exs.has(i.exercicioId))))
    throw new Error('Backup com problema: há registros soltos, sem treino ou exercício. Nada foi gravado.')
  if (typeof b.exportadoEm !== 'string') throw new Error('Backup incompleto: falta a data de exportação.')
  if (b.sessoes.filter(s => s.status === 'andamento').length > 1) throw new Error('Backup com problema: há mais de um treino aberto. Nada foi gravado.')
  if (b.config !== undefined && !CONFIG(b.config)) throw new Error('Backup com problema: os ajustes estão inválidos. Nada foi gravado.')
  return b
}

export interface Conteudo { exercicios: Exercicio[]; rotinas: Rotina[]; sessoes: Sessao[]; series: Serie[] }

/**
 * O que falta neste aparelho. Itens com o mesmo id ficam como estão aqui, então importar de novo não duplica nem
 * desfaz correções. Exercício de mesmo nome e id diferente é ligado ao que já existe.
 */
export function calcularMescla(aqui: Conteudo, b: Conteudo): Conteudo {
  const ids = (l: { id: string }[]) => new Set(l.map(x => x.id))
  const exAqui = ids(aqui.exercicios), rotAqui = ids(aqui.rotinas), sesAqui = ids(aqui.sessoes)
  const porNome = new Map(aqui.exercicios.map(e => [normalizar(e.nome), e.id]))
  const troca = new Map<string, string>()
  for (const e of b.exercicios) { const igual = porNome.get(normalizar(e.nome)); if (!exAqui.has(e.id) && igual) troca.set(e.id, igual) }
  const ex = (i: string) => troca.get(i) ?? i
  const temAberto = aqui.sessoes.some(s => s.status === 'andamento')
  const sessoes = b.sessoes.filter(s => !sesAqui.has(s.id))
  const novas = ids(sessoes)
  return {
    exercicios: b.exercicios.filter(e => !exAqui.has(e.id) && !troca.has(e.id)),
    rotinas: b.rotinas.filter(r => !rotAqui.has(r.id)).map(r => ({ ...r, itens: r.itens.map(i => ({ ...i, exercicioId: ex(i.exercicioId) })) })),
    // Só pode haver um treino aberto: se já houver um aqui, o do arquivo entra como terminado.
    sessoes: sessoes.map(s => ({ ...s, exercicios: [...new Set(s.exercicios.map(ex))], status: temAberto ? 'concluida' as const : s.status })),
    series: b.series.filter(s => novas.has(s.sessaoId)).map(s => ({ ...s, exercicioId: ex(s.exercicioId) })),
  }
}

/** Uma linha por série, com ; e vírgula decimal: abre direto no Excel e no Numbers em português. */
export function gerarCSV(c: Conteudo): string {
  const exs = new Map(c.exercicios.map(e => [e.id, e])), n = (v: number | null) => (v === null ? '' : String(v).replace('.', ','))
  const cel = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const linhas = [['data', 'treino', 'exercicio', 'grupo', 'serie', 'carga_kg', 'peso_anotado', 'repeticoes', 'repeticoes_max', 'minutos', 'tipo', 'concluida', 'observacao', 'treino_leve']]
  for (const s of [...c.sessoes].sort((a, b) => a.data.localeCompare(b.data) || (a.inicio ?? 0) - (b.inicio ?? 0))) {
    const daSessao = c.series.filter(x => x.sessaoId === s.id)
    for (const id of s.exercicios) {
      const e = exs.get(id)
      daSessao.filter(x => x.exercicioId === id).sort((a, b) => a.ordem - b.ordem).forEach((x, i) => linhas.push([
        s.data, s.nome, e?.nome ?? id, e?.grupo ?? '', String(i + 1), n(x.carga), e?.modoCarga === 'porLado' ? 'cada lado' : e?.modoCarga === 'porHalter' ? 'cada halter' : 'total',
        n(x.reps), n(x.repsMax), n(x.minutos), x.tipo, x.concluida ? 'sim' : 'não', x.observacao, s.leve ? 'sim' : '',
      ]))
    }
  }
  return `\uFEFF${linhas.map(l => l.map(cel).join(';')).join('\r\n')}\r\n`
}
