---
name: ateky-validar-codigo
description: Execute verificações de sintaxe, integração estática e empacotamento do Ateky. Use para validar JS, HTML, CSS, o servidor Node ou o artefato destinado ao Apps Script.
---

# Validar código do Ateky

- Na raiz do projeto, rode `git diff --check` e `npm run verificar`. No PowerShell use `npm.cmd` se a política impedir `npm`.
- Para módulos locais novos ou alterados em `tools/`, confira cada `.mjs` com `node --check CAMINHO`. O verificador do projeto analisa principalmente `src/`.
- Se a entrega incluir o Apps Script, rode `npm run build` e confira que `dist/` contém as funções, templates, CSS convertido e manifesto esperados. O diretório é gerado e ignorado pelo Git.
- Corrija erros dentro do escopo quando a solicitação incluir correções. Informe avisos novos ou relevantes e registre o comando, código de saída e resultado. Use `ateky-testar` para verificar o comportamento em execução.
