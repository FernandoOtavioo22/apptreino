import { describe, expect, it } from 'vitest'
import { marcas, recordes, umRM, volumeSerie } from '../src/dominio/calculos.ts'
import { kg, lerNumero, resumoSeries } from '../src/dominio/formato.ts'
import { buscar } from '../src/dominio/busca.ts'
import { EXERCICIOS_INICIAIS } from '../src/dados/semente.ts'
import type { Serie } from '../src/dominio/tipos.ts'

const s = (p: Partial<Serie>): Serie => ({ id: 'x', sessaoId: 'a', exercicioId: 'e', ordem: 0, carga: 60, reps: 10, repsMax: null, minutos: null, tipo: 'normal', concluida: true, concluidaEm: null, observacao: '', ...p })
const maq = { tipoCarga: 'maquina', modoCarga: 'total' } as const

describe('1RM', () => {
  it('usa Epley de 2 a 12 e a própria carga com 1', () => {
    expect(umRM(60, 10)).toBeCloseTo(80)
    expect(umRM(100, 1)).toBe(100)
    expect(umRM(60, 2)).toBeCloseTo(64)
    expect(umRM(60, 12)).toBeCloseTo(84)
  })
  it('não calcula acima de 12, sem carga ou sem repetições', () => {
    for (const v of [umRM(60, 13), umRM(null, 8), umRM(0, 8), umRM(60, null), umRM(60, 0)]) expect(v).toBeNull()
  })
})

describe('volume', () => {
  it('dobra por lado e por halter', () => {
    expect(volumeSerie(s({}), maq)).toBe(600)
    expect(volumeSerie(s({}), { ...maq, modoCarga: 'porLado' })).toBe(1200)
    expect(volumeSerie(s({ carga: 12.5 }), { tipoCarga: 'halter', modoCarga: 'porHalter' })).toBe(250)
  })
  it('ignora aquecimento, pendente, peso corporal e carga vazia', () => {
    for (const x of [s({ tipo: 'aquecimento' }), s({ concluida: false }), s({ carga: null })]) expect(volumeSerie(x, maq)).toBe(0)
    expect(volumeSerie(s({}), { tipoCarga: 'corporal', modoCarga: 'total' })).toBe(0)
  })
  it('usa o menor número da faixa', () => expect(volumeSerie(s({ reps: 6, repsMax: 8 }), maq)).toBe(360))
})

describe('recordes', () => {
  it('acha carga, 1RM e repetições na mesma carga', () => {
    expect(recordes([s({})], [s({ carga: 65, reps: 10 })]).map(r => r.tipo)).toEqual(['carga', 'rm'])
    expect(recordes([s({})], [s({ reps: 11 })]).map(r => r.tipo)).toEqual(['rm', 'reps'])
  })
  it('não há recorde na primeira vez, ao igualar ou no aquecimento', () => {
    expect(recordes([], [s({})])).toEqual([])
    expect(recordes([s({})], [s({})])).toEqual([])
    expect(recordes([s({})], [s({ carga: 100, tipo: 'aquecimento' })])).toEqual([])
  })
  it('carga já feita sem repetições anotadas não vira recorde de novo', () => {
    expect(recordes([s({ carga: 27.5, reps: 8 }), s({ carga: 30, reps: null })], [s({ carga: 30, reps: 8 })]).map(r => r.tipo)).toEqual(['rm'])
  })
  it('peso corporal não quebra', () => expect(marcas([s({ carga: null })])).toEqual({ carga: null, rm: null, repsPorCarga: new Map() }))
})

describe('formato brasileiro', () => {
  it('lê vírgula e ponto, e separa vazio de zero', () => {
    expect(lerNumero('22,5')).toBe(22.5)
    expect(lerNumero('22.5')).toBe(22.5)
    expect(lerNumero('0')).toBe(0)
    expect(lerNumero('')).toBeNull()
    expect(lerNumero('abc')).toBeNull()
    expect(kg(22.5)).toBe('22,5 kg')
  })
  it('resume a última vez', () => {
    expect(resumoSeries([s({}), s({ reps: 9 }), s({ reps: 8 })])).toBe('60 kg × 10, 9, 8')
    expect(resumoSeries([s({ reps: 6, repsMax: 8 }), s({ carga: 55 })])).toBe('60 kg × 6–8 · 55 kg × 10')
    expect(resumoSeries([s({ minutos: 20, carga: null, reps: null })])).toBe('20 min')
    expect(resumoSeries([s({ reps: null }), s({ reps: null })])).toBe('60 kg, 2 séries sem repetições anotadas')
  })
})

describe('busca', () => {
  const nomes = (t: string) => buscar(EXERCICIOS_INICIAIS, t).map(e => e.nome)
  it('ignora acentos e aceita abreviação e apelido', () => {
    expect(nomes('triceps frances')).toEqual(['Tríceps francês polia'])
    expect(nomes('supino r')).toEqual(['Supino reto máquina'])
    expect(nomes('crucifico inverso')).toEqual(['Crucifixo invertido máquina'])
    expect(nomes('cadeira adutora')).toEqual(['Adutora'])
  })
  it('a lista inicial tem ids únicos', () => expect(new Set(EXERCICIOS_INICIAIS.map(e => e.id)).size).toBe(EXERCICIOS_INICIAIS.length))
})
