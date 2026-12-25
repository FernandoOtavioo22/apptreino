import { describe, expect, it } from 'vitest'
import { dataLocal, diasEntre, haQuanto } from '../src/dominio/datas.ts'

describe('datas perto da meia-noite (America/Sao_Paulo)', () => {
  it('roda no fuso do Brasil', () => expect(new Date(2026, 11, 20).getTimezoneOffset()).toBe(180))
  it('treino das 22h30 fica no mesmo dia, embora em UTC já seja o seguinte', () => {
    const d = new Date(2026, 11, 20, 22, 30)
    expect(d.toISOString().slice(0, 10)).toBe('2026-12-21')
    expect(dataLocal(d)).toBe('2026-12-20')
  })
  it('vira exatamente à meia-noite local', () => {
    expect(dataLocal(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31')
    expect(dataLocal(new Date(2027, 0, 1, 0, 0, 0))).toBe('2027-01-01')
  })
  it('conta dias de calendário', () => {
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1)
    expect(haQuanto('2026-12-19', '2026-12-20')).toBe('ontem')
    expect(haQuanto('2026-12-08', '2026-12-20')).toBe('há 12 dias')
  })
})
