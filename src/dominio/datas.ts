/** Data do calendário no fuso do aparelho. Não usar toISOString: ela converte para UTC. */
export function dataLocal(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Meio-dia local, longe das viradas de dia e de horário de verão. */
export function paraDate(data: string): Date {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(a, m - 1, d, 12)
}

export const diasEntre = (de: string, ate: string) => Math.round((paraDate(ate).getTime() - paraDate(de).getTime()) / 86_400_000)

export function dataCurta(data: string, hoje = dataLocal()): string {
  const [a, m, d] = data.split('-')
  return a === hoje.slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${a.slice(2)}`
}

export const dataLonga = (data: string) => {
  const t = paraDate(data).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return t[0].toUpperCase() + t.slice(1)
}

export const mesAno = (data: string) => {
  const t = paraDate(data).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return t[0].toUpperCase() + t.slice(1)
}

export function haQuanto(data: string, hoje = dataLocal()): string {
  const n = diasEntre(data, hoje)
  return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`
}
