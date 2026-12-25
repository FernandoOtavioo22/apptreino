// Uso: npm run converter. Lê notas/ e grava dados/, ambas fora do git.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { lerBackup } from '../src/dados/backup.ts'
import { converter, relatorio } from './converter.ts'

const arquivos = readdirSync('notas').filter(f => /\.(md|txt)$/i.test(f)).sort()
if (arquivos.length !== 1) throw new Error(`Esperava uma nota em notas/, achei ${arquivos.length}.`)
const c = converter(readFileSync(`notas/${arquivos[0]}`, 'utf8'), JSON.parse(readFileSync('notas/correcoes.json', 'utf8')))
const json = JSON.stringify(c.backup, null, 1)
lerBackup(json) // o mesmo exame que o app faz ao importar
mkdirSync('dados', { recursive: true })
writeFileSync('dados/historico-2026.json', json)
writeFileSync('dados/relatorio-importacao.md', relatorio(c))
console.log(`${c.backup.sessoes.length} treinos, ${c.backup.series.length} séries, ${c.linhas.filter(l => l.destino === 'nao-entendida').length} linhas não entendidas. Veja dados/relatorio-importacao.md`)
