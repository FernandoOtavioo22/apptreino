import type { Exercicio } from './tipos.ts'

export const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Cada termo digitado precisa começar alguma palavra do nome ou de um mesmo apelido. */
export function buscar(exercicios: Exercicio[], texto: string): Exercicio[] {
  const termos = normalizar(texto).split(' ').filter(Boolean)
  return exercicios
    .filter(e => !e.arquivado && [e.nome, ...e.apelidos].some(n => {
      const palavras = normalizar(n).split(' ')
      return termos.every(t => palavras.some(p => p.startsWith(t)))
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

export const mesmoNome = (e: Exercicio, nome: string) => [e.nome, ...e.apelidos].some(n => normalizar(n) === normalizar(nome))
