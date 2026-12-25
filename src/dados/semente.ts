import type { Exercicio, Grupo, ModoCarga, TipoCarga } from '../dominio/tipos.ts'

export const novoExercicio = (p: Pick<Exercicio, 'id' | 'nome' | 'grupo'> & Partial<Exercicio>): Exercicio => ({
  apelidos: [], secundarios: [], tipoCarga: 'maquina', modoCarga: 'total', incremento: 5, descansoSeg: 90,
  seriesPadrao: p.tipoCarga === 'cardio' ? 1 : 3, observacao: '', arquivado: false, ...p,
})

const e = (id: string, nome: string, grupo: Grupo, apelidos: string[] = [], incremento = 5, tipoCarga: TipoCarga = 'maquina',
  modoCarga: ModoCarga = 'total', resto: Partial<Exercicio> = {}) => novoExercicio({ id, nome, grupo, apelidos, incremento, tipoCarga, modoCarga, ...resto })

/** Lista inicial: só nomes de exercícios, sem nenhuma carga ou data. Os ids são fixos para a importação encontrá-los. */
export const EXERCICIOS_INICIAIS: Exercicio[] = [
  e('supino-inclinado-maquina', 'Supino inclinado máquina', 'Peito', ['Supino maq inclinado'], 2.5, 'maquina', 'porLado', { secundarios: ['Tríceps', 'Ombro'], descansoSeg: 120 }),
  e('supino-reto-maquina', 'Supino reto máquina', 'Peito', ['Supino máquina', 'Supino reto'], 5, 'maquina', 'porLado', { secundarios: ['Tríceps', 'Ombro'], descansoSeg: 120 }),
  e('supino-declinado-maquina', 'Supino declinado máquina', 'Peito', ['Supino maq declinado', 'Supino declinado'], 5, 'maquina', 'porLado', { secundarios: ['Tríceps'], descansoSeg: 120 }),
  e('crucifixo-maquina', 'Crucifixo máquina', 'Peito'),
  e('puxada-alta', 'Puxada alta', 'Costas', [], 5, 'maquina', 'total', { secundarios: ['Bíceps'] }),
  e('remada-maquina', 'Remada máquina', 'Costas', [], 2.5, 'maquina', 'total', { secundarios: ['Bíceps'] }),
  e('low-row', 'Low row', 'Costas', [], 2.5, 'maquina', 'total', { secundarios: ['Bíceps'] }),
  e('serrote', 'Serrote', 'Costas', [], 2.5, 'halter', 'porHalter', { secundarios: ['Bíceps'] }),
  e('pulldown-maquina', 'Pulldown máquina', 'Costas'),
  e('elevacao-lateral', 'Elevação lateral', 'Ombro', [], 2.5, 'halter', 'porHalter'),
  e('elevacao-frontal-polia', 'Elevação frontal polia', 'Ombro', [], 2.5),
  e('desenvolvimento-maquina', 'Desenvolvimento máquina', 'Ombro', ['Desenvolvimento'], 2.5, 'maquina', 'total', { secundarios: ['Tríceps'] }),
  e('desenvolvimento-articulado', 'Desenvolvimento máquina articulada', 'Ombro', ['Desenvolvimento articulado'], 5, 'maquina', 'total', { secundarios: ['Tríceps'] }),
  e('crucifixo-invertido-maquina', 'Crucifixo invertido máquina', 'Ombro', ['Crucifixo maq invertido', 'Crucifixo invertido', 'Crucifixo inverso', 'Crucifico inverso'], 5, 'maquina', 'total', { secundarios: ['Costas'] }),
  e('scott-maquina', 'Scott máquina', 'Bíceps'),
  e('rosca-martelo-polia', 'Rosca martelo polia', 'Bíceps', [], 2.5, 'maquina', 'total', { secundarios: ['Antebraço'] }),
  e('rosca-alternada-inclinado', 'Rosca alternada banco inclinado', 'Bíceps', [], 1, 'halter', 'porHalter'),
  e('triceps-triangulo', 'Tríceps triângulo', 'Tríceps', ['Tríceps barra triângulo', 'Tríceps c/triangulo'], 2.5),
  e('triceps-frances-polia', 'Tríceps francês polia', 'Tríceps', [], 2.5),
  e('rosca-inversa', 'Rosca inversa', 'Antebraço', [], 2.5, 'maquina', 'total', { descansoSeg: 60 }),
  e('antebraco-polia', 'Antebraço na polia', 'Antebraço', ['Antebraço'], 2.5, 'maquina', 'total', { descansoSeg: 60 }),
  e('agachamento-guiado', 'Agachamento barra guiada', 'Quadríceps', ['Agachamento smith'], 2.5, 'barra', 'porLado', { secundarios: ['Glúteos'], descansoSeg: 150 }),
  e('leg-press', 'Leg press', 'Quadríceps', [], 5, 'maquina', 'porLado', { secundarios: ['Glúteos'], descansoSeg: 150 }),
  e('cadeira-extensora', 'Cadeira extensora', 'Quadríceps'),
  e('cadeira-flexora', 'Cadeira flexora', 'Posterior'),
  e('flexora-em-pe', 'Flexora em pé', 'Posterior', ['Flexão unilateral máquina'], 2.5),
  e('stiff', 'Stiff', 'Posterior', [], 5, 'barra', 'total', { secundarios: ['Glúteos'], descansoSeg: 120 }),
  e('adutora', 'Adutora', 'Adutores', ['Cadeira adutora'], 4),
  e('elevacao-pelvica', 'Elevação pélvica', 'Glúteos', [], 5, 'barra', 'porLado', { secundarios: ['Posterior'], descansoSeg: 120 }),
  e('panturrilha-em-pe', 'Panturrilha em pé', 'Panturrilha', ['Panturrilha em pé máquina'], 5, 'maquina', 'porLado', { descansoSeg: 60 }),
  e('abdominal-polia', 'Abdominal polia', 'Abdômen', ['Abdominal'], 2.5, 'maquina', 'total', { descansoSeg: 60 }),
  e('bike', 'Bike', 'Cardio', ['Cardio bike', 'Bicicleta'], 1, 'cardio'),
]
