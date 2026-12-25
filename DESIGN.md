# Visual

**Ideia:** azul-esmalte só no que está em ação. A faixa azul embaixo é a área do polegar: a próxima ação fica sempre ali, com o botão principal em branco. O resto da tela fica quieto.

- **Cores:** tokens em `src/estilo.css` (escuro e claro). Verde só para feito, subiu ou meta batida. Vermelho só para apagar.
- **`.campo`:** dentro do azul, os mesmos tokens trocam de papel; os componentes não precisam saber onde estão.
- **Letra:** Archivo variável, embutida para funcionar sem rede. `.placa` (larga e pesada) em títulos e nos números de carga e repetições; o resto em largura normal. `.n` alinha números.
- **Regiões do corpo:** `--r1` a `--r7`, em ordem fixa e testadas para daltonismo nas duas superfícies. Sempre com nome ao lado.
- **Toque:** alvo mínimo de 44 px; ação principal com 64 px ou mais.
- **Movimento:** 150 a 220 ms, só para mudança de estado; desligado com movimento reduzido.
- **Evitar:** barra colorida na lateral de cartão, brilho, gradiente, cartão dentro de cartão, texto em maiúsculas acima de título.
