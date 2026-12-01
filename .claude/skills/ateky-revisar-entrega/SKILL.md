---
name: ateky-revisar-entrega
description: Faça a revisão final do Ateky antes de subir uma alteração, mesclar um PR ou publicar no Apps Script. Consolide escopo, achados, verificações, testes e preparo da base.
---

# Revisar a entrega do Ateky

1. Identifique o destino e o conjunto exato de arquivos. Compare com o pedido original, confirme que arquivos necessários foram incluídos e abra o diff preparado quando houver. Verifique se credenciais, `.local/`, banco SQLite, documentos reais e artefatos gerados ficaram fora da entrega.
2. Consulte os resultados de `ateky-revisar-codigo`, `ateky-auditar-revisao`, `ateky-validar-codigo` e `ateky-testar`. Reaproveite evidências da versão atual e execute as verificações que faltarem. Se houver novas mudanças, repita as etapas que elas invalidaram.
3. Para alteração de persistência, confira atualização de dados existentes e forma de recuperação. Se o destino for Apps Script, confira o build e as etapas de instalação aplicáveis. Se o destino for o servidor Node, confira requisitos do PostgreSQL e siga `backend/README.md`.
4. Declare a entrega pronta, pronta com ressalvas ou bloqueada. Cite evidências e pendências concretas, com arquivo ou comando quando ajudar. Faça push ou publicação somente quando essa ação estiver autorizada.
