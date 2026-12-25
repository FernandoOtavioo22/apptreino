# Caderno de treino

App pessoal para registrar musculação no iPhone. Funciona sem internet e guarda tudo no próprio aparelho.

## Rodar

```sh
npm install
npm run dev      # desenvolvimento
npm test         # testes
npm run build    # gera dist/
npm run preview  # abre o build, com o modo sem internet
```

## Publicar

Site estático na Vercel: build `npm run build`, pasta `dist`. `notas/`, `dados/` e os backups estão no `.gitignore` e no `.vercelignore`; confira antes de publicar que continuam lá.

O endereço não pode mudar depois: os dados ficam presos ao domínio em que o app foi instalado.

## Instalar no iPhone

1. Abra o endereço no Safari e toque em Compartilhar (se não aparecer, toque antes em ⋯).
2. Escolha "Adicionar à Tela de Início".
3. Abra pelo ícone e registre só por lá. O Safari e o app instalado guardam dados separados.

Remover o app da Tela de Início pode apagar os registros.

## Importar o histórico

1. Coloque a nota exportada (Markdown) em `notas/`. As datas corrigidas ficam em `notas/correcoes.json`.
2. Rode `npm run converter`. Ele grava `dados/historico-2026.json` e `dados/relatorio-importacao.md`.
3. Leve o JSON ao iPhone (AirDrop, iCloud Drive ou um e-mail para você mesmo).
4. No app já instalado: Ajustes → Backup e importação → Escolher arquivo → Mesclar.

Importar de novo não duplica nada.

## Backup

Ajustes → Backup e importação → Exportar backup → Salvar em Arquivos → iCloud Drive. O app lembra se passarem 7 dias com treinos novos sem cópia.

Para restaurar, escolha o arquivo na mesma tela. **Mesclar** só acrescenta o que falta; **Substituir** troca tudo. O CSV serve para planilhas e não restaura.

## Mudar o banco

Para alterar o formato, crie uma nova versão em `src/dados/db.ts` com `upgrade`. Nunca edite uma versão já publicada.
