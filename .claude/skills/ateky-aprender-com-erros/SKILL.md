---
name: ateky-aprender-com-erros
description: Registre erros relatados ou confirmados no Ateky e aplique as lições existentes para evitar regressões. Use quando o usuário corrigir um problema, pedir para lembrar de um erro ou quando a tarefa tocar uma área com falhas conhecidas.
---

# Aprender com os erros do Ateky

Use `docs/ERROS_CONHECIDOS.md` como memória compartilhada do projeto. Antes de alterar ou revisar um fluxo com histórico de falhas, procure a mensagem, o módulo ou o comportamento no documento. Confira se a lição vale para o ambiente e o código atual e aplique a verificação pertinente.

Quando um erro for citado:

1. Separe o sintoma relatado da causa. Use o relato, o código, os testes ou os logs disponíveis como evidência. Se ainda faltar confirmação, registre o caso como pendente e indique o que precisa ser checado.
2. Procure uma entrada com a mesma causa. Atualize-a quando houver uma ocorrência distinta ou evidência nova. Mantenha uma única entrada para a mesma falha.
3. Para uma lição nova, use o próximo ID `EK-<número>` e o formato do documento. Registre data, sintoma, causa ou hipótese sinalizada, solução ou estado pendente e uma verificação concreta para prevenir a repetição. Remova credenciais, tokens e dados reais de clientes dos exemplos.
4. Se a falha puder voltar sem ser percebida pela suíte, acrescente um teste de regressão focado quando isso fizer parte da correção. Se a prevenção exigir uma checagem manual, indique o comando ou o fluxo e o resultado esperado.

Ao terminar, informe o ID da lição, o que foi confirmado e qual verificação foi aplicada. Atualize lições antigas quando mudanças na implementação alterarem a causa, a solução ou a checagem.
