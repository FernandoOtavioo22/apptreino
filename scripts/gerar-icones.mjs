// Desenha os ícones (halter branco em azul-esmalte) sem dependências.
import { deflateSync, crc32 } from 'node:zlib'
import { writeFileSync } from 'node:fs'
const FUNDO = [47, 79, 224], COR = [255, 255, 255]
// x, y, largura, altura em fração do lado; dentro da área segura do "maskable".
const PECAS = [[.34, .465, .32, .07], [.27, .30, .09, .40], [.64, .30, .09, .40], [.19, .375, .06, .25], [.75, .375, .06, .25]]
const bloco = (tipo, d) => {
  const t = Buffer.concat([Buffer.from(tipo), d]), n = Buffer.alloc(4), c = Buffer.alloc(4)
  n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(t)); return Buffer.concat([n, t, c])
}
function png(lado) {
  const linhas = []
  for (let y = 0; y < lado; y++) {
    const l = Buffer.alloc(1 + lado * 3)
    for (let x = 0; x < lado; x++) {
      const dentro = PECAS.some(([a, b, w, h]) => x >= a * lado && x < (a + w) * lado && y >= b * lado && y < (b + h) * lado)
      ;(dentro ? COR : FUNDO).forEach((v, i) => (l[1 + x * 3 + i] = v))
    }
    linhas.push(l)
  }
  const cab = Buffer.alloc(13); cab.writeUInt32BE(lado, 0); cab.writeUInt32BE(lado, 4); cab[8] = 8; cab[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cab), bloco('IDAT', deflateSync(Buffer.concat(linhas), { level: 9 })), bloco('IEND', Buffer.alloc(0))])
}
for (const [nome, lado] of [['icone-192', 192], ['icone-512', 512], ['apple-touch-icon', 180], ['favicon', 48]]) writeFileSync(`public/${nome}.png`, png(lado))
