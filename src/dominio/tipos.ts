export const GRUPOS = ['Peito', 'Costas', 'Ombro', 'Bíceps', 'Tríceps', 'Antebraço', 'Quadríceps', 'Posterior', 'Adutores', 'Glúteos', 'Panturrilha', 'Abdômen', 'Cardio'] as const
export type Grupo = (typeof GRUPOS)[number]

export type TipoCarga = 'barra' | 'halter' | 'maquina' | 'corporal' | 'cardio'
/** O que o número anotado representa. Só muda o volume: por lado e por halter contam em dobro. */
export type ModoCarga = 'total' | 'porLado' | 'porHalter'
export type TipoSerie = 'normal' | 'aquecimento' | 'falha' | 'drop'

export interface Exercicio {
  id: string
  nome: string
  apelidos: string[]
  grupo: Grupo
  secundarios: Grupo[]
  tipoCarga: TipoCarga
  modoCarga: ModoCarga
  incremento: number
  descansoSeg: number
  seriesPadrao: number
  observacao: string
  arquivado: boolean
}

export interface ItemRotina { exercicioId: string; series: number; repsMin: number | null; repsMax: number | null }
export interface Rotina { id: string; nome: string; itens: ItemRotina[] }

export interface Sessao {
  id: string
  /** Data local AAAA-MM-DD, nunca derivada de UTC. */
  data: string
  /** Vazio quando o treino foi registrado depois (data passada ou importação). */
  inicio: number | null
  fim: number | null
  /** Quando foi criada neste app; vazio na importação das notas. Serve ao lembrete de backup. */
  criadaEm: number | null
  nome: string
  grupos: Grupo[]
  rotinaId: string | null
  /** Ordem dos exercícios no treino. */
  exercicios: string[]
  observacao: string
  status: 'andamento' | 'concluida'
  origem: 'app' | 'importacao'
  /** Treino leve: parte da carga normal usada (0,7 = 70%). Fica fora de recordes, sugestões e comparações. */
  leve?: number
  /** Treino cortado para caber no tempo. Fica fora da comparação de volume com o anterior. */
  curto?: boolean
}

export type Faixa = [min: number, max: number]
export interface Serie {
  id: string
  sessaoId: string
  exercicioId: string
  ordem: number
  /** null = sem carga informada, diferente de zero. */
  carga: number | null
  reps: number | null
  /** Topo da faixa ("6-8"). null quando o número é exato. */
  repsMax: number | null
  /** Meta de repetições ("6 a 8"). Continua guardada depois de anotar o número exato. */
  faixa?: Faixa
  minutos: number | null
  tipo: TipoSerie
  concluida: boolean
  concluidaEm: number | null
  observacao: string
}

export interface Descanso { fim: number; duracao: number; avisado: boolean }
export interface Config { tema: 'escuro' | 'claro'; manterTela: boolean; som: boolean
  /** Séries por semana que quero em cada grupo. Sem o grupo, sem meta. */
  metas?: Partial<Record<Grupo, number>>
  semanaLeve?: { de: string; ate: string }
  /** Quanto da carga fica no treino leve. */
  fatorLeve?: number
}
