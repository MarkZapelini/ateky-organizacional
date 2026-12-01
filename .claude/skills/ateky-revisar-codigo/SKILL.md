---
name: ateky-revisar-codigo
description: Revise um diff do Ateky Organizacional em busca de bugs, regressões e riscos de integridade. Use em pedidos de revisão de código ou PR, antes da auditoria da própria revisão.
---

# Revisar código do Ateky

1. Identifique a alteração solicitada e a base da comparação. Inspecione mudanças preparadas e locais, incluindo arquivos novos no escopo. Para PR ou commit, use o diff da revisão indicada.
2. Leia as chamadas afetadas e percorra o fluxo real da tela até o backend. Quando mudar `google.script.run`, confira a existência da função pública no Apps Script e a paridade com o emulador local.
3. No DETRAF, siga operadora, competência e direção da cobrança até a gravação e a consulta. Confira preservação de registros antigos, autorização e vínculo dos documentos. Em mudanças no PostgreSQL, verifique importação repetida, rollback quando um passo falha e persistência após reiniciar.
4. Procure falhas concretas. Use testes focados ou leitura do código para sustentar conclusões. Em um pedido apenas de revisão, entregue os achados para discussão.

Liste achados por gravidade, com arquivo e linha, cenário, consequência e evidência. Registre a base comparada e os fluxos sem cobertura. Se nenhum defeito aparecer, indique o escopo revisado e as verificações executadas.
