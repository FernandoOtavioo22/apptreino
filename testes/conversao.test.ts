import { describe, expect, it } from 'vitest'
import { converter, lerValor, parenteses, relatorio, type Correcoes } from '../scripts/converter.ts'
import { lerBackup } from '../src/dados/backup.ts'

// Notas inventadas, só com os mesmos formatos das reais.
const NOTAS = `
| Pernas/Posterior | Segunda feira 05/01 |
| --- | --- |
| Agachamento barra guiada | 11kg/8 rep |
| Cadeira Adutora |  |

| Perna/Inferior | Segunda feira 05/01 |
| --- | --- |
| Cadeira Flexora | 33kg/8 rep |
| flexora em pé (fiz stiff) | 11kg/6-8 rep (22kg/6-8 rep(aumentar carga)) |
| abdominal (fazer amanhã) | 9kg/8 rep |
______________________________________

| Peito/ombro/triceps | Terça feira 06/01 |
| --- | --- |
| Supino maq inclinado | 40kg/ 8 rep |
| supino maquina (fiz declinado) | 12.5kg cada lado/6 rep (aumentar carga) (17,5kg cada lado/6-8 rep) |
| tríceps c/triangulo | 13.5/8 rep |
| tríceps francês polia | 6kg/8 rep (fiz 2 séries com 7.5kg/6 rep) |
| Puxada alta | 21kg (horrível)/8 rep |
| crucifixo máquina (não fiz) | 30kg/8 rep |
| antebraço polia e rosca inversa | 3kg e 9kg/8-15-ate a falha |
| abdominal | 9kg |
| bike | 22 minutos |
| exercício misterioso | 10kg/8 rep |
| adutora | 9kg/8 rep (nota) aumentou carga |
| low row | muito bom |

| Pernas *não fiz* | Sexta feira 08/01 |
| --- | --- |
| Stiff | 99kg/8 rep |
`
const C: Correcoes = { seriesPorExercicio: 3, datas: { '34': ['08/01', '2026-01-09', 'teste'] }, totalSemLado: ['supino-inclinado-maquina'] }
const c = converter(NOTAS, C, 2026, '2026-01-10T00:00:00.000Z')
const de = (data: string, ex: string) => c.backup.series.filter(s => s.sessaoId === `notas-${data}` && s.exercicioId === ex).map(s => [s.carga, s.reps, s.repsMax])
const linha = (t: string) => c.linhas.find(l => l.texto.startsWith(t))!

describe('leitura de valores', () => {
  it('entende os formatos usados', () => {
    expect(lerValor('45kg cada lado/8-10 rep')).toMatchObject({ carga: 45, lado: true, reps: 8, repsMax: 10 })
    expect(lerValor('17.5kg cada lado/6rep')).toMatchObject({ carga: 17.5, reps: 6, repsMax: null })
    expect(lerValor('5kg')).toMatchObject({ carga: 5, reps: null })
    expect(lerValor('5kg-7.5kg/8-15rep')).toMatchObject({ carga: 5, cargaMax: 7.5, reps: 8, repsMax: 15 })
  })
  it('recusa o que não entende em vez de adivinhar', () => { for (const t of ['', 'muito bom', '12', '40kg/8 rep e algo', 'kg/8']) expect(lerValor(t)).toBeNull() })
  it('separa parênteses aninhados e sem fechar', () => {
    expect(parenteses('a (b(c)) d (e)')).toEqual(['b(c)', 'e'])
    expect(parenteses('x (aberto')).toEqual(['aberto'])
  })
})

describe('conversão', () => {
  it('junta tabelas do mesmo dia e ignora a tabela não feita', () => {
    expect(c.backup.sessoes.map(s => [s.data, s.nome])).toEqual([['2026-01-05', 'Pernas'], ['2026-01-06', 'Peito, ombro e tríceps']])
    expect(linha('Stiff').destino).toBe('tabela-nao-feita')
  })
  it('usa o que está entre parênteses quando trocou o exercício', () => {
    expect(de('2026-01-05', 'stiff')).toEqual([[22, 6, 8], [22, 6, 8], [22, 6, 8]])
    expect(de('2026-01-05', 'flexora-em-pe')).toEqual([])
    expect(de('2026-01-06', 'supino-declinado-maquina')[0]).toEqual([17.5, 6, 8])
    expect(de('2026-01-06', 'supino-reto-maquina')).toEqual([])
  })
  it('divide a soma antiga, troca as últimas séries e separa os dois de antebraço', () => {
    expect(de('2026-01-06', 'supino-inclinado-maquina')[0]).toEqual([20, 8, null])
    expect(de('2026-01-06', 'triceps-frances-polia')).toEqual([[6, 8, null], [7.5, 6, null], [7.5, 6, null]])
    expect(de('2026-01-06', 'antebraco-polia')[0]).toEqual([3, 8, 15])
    expect(de('2026-01-06', 'rosca-inversa')[0]).toEqual([9, 8, 15])
  })
  it('deixa vazio o que falta e nunca inventa', () => {
    expect(de('2026-01-05', 'adutora')).toEqual([[null, null, null], [null, null, null], [null, null, null]])
    expect(de('2026-01-06', 'abdominal-polia')[0]).toEqual([9, null, null])
  })
  it('não importa "não fiz" nem "fazer amanhã"', () => {
    expect(de('2026-01-06', 'crucifixo-maquina')).toEqual([])
    expect(de('2026-01-05', 'abdominal-polia')).toEqual([])
  })
  it('toda linha tem destino, e o que não entendeu vai ao relatório com o texto original', () => {
    expect(c.linhas.length).toBe(18)
    expect(c.linhas.filter(l => l.destino === 'nao-entendida').map(l => l.texto)).toEqual(['exercício misterioso | 10kg/8 rep', 'low row | muito bom'])
    expect(relatorio(c)).toContain('`low row | muito bom`')
    expect(linha('adutora | 9kg').destino).toBe('importada')
  })
  it('para se a correção de data não casar com a nota', () => expect(() => converter(NOTAS, { ...C, datas: { '2': ['01/01', '2026-01-01', ''] } })).toThrow('esperava'))
  it('gera um backup válido e sempre igual', () => {
    expect(() => lerBackup(JSON.stringify(c.backup))).not.toThrow()
    expect(converter(NOTAS, C, 2026, '2026-01-10T00:00:00.000Z').backup).toEqual(c.backup)
  })
})
