# MyKeys

App para navegar pelas ferramentas salvas em reels do Instagram, achar a certa para cada tarefa e lembrar de usá-las. Irmão do InstaFood: site estático, sem build no deploy, instalável e com uso offline.

## Publicar

Settings → Pages → Deploy from a branch → `claude/busy-lamport-7fbvl7`, pasta `/ (root)`.

O app descobre sozinho a branch publicada (Pages ou branch padrão) e recusa uma que não tenha o app. Se trocar a branch do Pages, reconecte em Ajustes.

## Salvar online

Em Ajustes, cole um token *fine-grained* com acesso **só a este repositório** e a permissão **Contents: Read and write**. O token fica no `localStorage` do aparelho. Favoritas, notas, diário e itens criados vão para `data/user.json`, e as imagens trocadas para `images/user/`. Enquanto o repositório for público, esses arquivos também são.

## Dados

| Arquivo | O que é |
| --- | --- |
| `tools/curadoria/*.mjs` | Classificação feita item a item. É aqui que se corrige um item da base. |
| `tools/curadoria/0-notas.mjs` | Avaliação do Claude, de 0 a 10, com o motivo. É opinião. |
| `data/items.json` | Gerado: itens, objetivos e tarefas prontas. |
| `data/reels.json` | Gerado: resumo de cada ficha original, sem dados pessoais nem notas de conferência. |
| `data/user.json` | O que é seu, gravado pelo app. |

```bash
node tools/build-items.mjs                                  # junta a curadoria e confere a cobertura
node tools/build-reels.mjs fichas.md ocultar.json           # só se o arquivo de fichas mudar
```

`build-items` falha se algum reel ficar sem item, se um item apontar para algo que não existe ou se um objetivo for desconhecido. O arquivo original de fichas não fica no repositório.

## Convivência no mesmo domínio

Outros apps em `github.io` dividem o armazenamento do navegador. Tudo aqui usa o prefixo `mykeys` (localStorage, sessionStorage, IndexedDB e caches), e o service worker só apaga caches que começam com `mykeys-`. Ao mudar arquivos do app, aumente `VERSION` em `sw.js`.

Marcas e logotipos pertencem aos seus donos e aparecem só para identificar cada ferramenta.
