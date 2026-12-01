---
name: ateky-auditar-revisao
description: Faça uma segunda passagem sobre uma revisão de código do Ateky. Confirme ou descarte achados anteriores e identifique lacunas de cobertura no diff original.
---

# Auditar a revisão do Ateky

Use o diff que gerou a revisão anterior, os requisitos e os achados. Se o diff mudou, identifique a alteração e reavalie os achados afetados na versão atual. Se faltar a revisão, faça a primeira passagem com `ateky-revisar-codigo`.

1. Leia os requisitos e o diff antes de adotar as conclusões anteriores. Verifique a versão dos arquivos e as referências.
2. Para cada achado, refaça o caminho com evidência própria. Classifique como confirmado, descartado, resolvido ou inconclusivo e explique o motivo.
3. Explore trechos alterados, chamadas, perfis e comportamentos antigos que ficaram fora da primeira passagem. No DETRAF, verifique se o teste percorreu a tela relevante ou apenas chamou a API. Em persistência, diferencie uma gravação na mesma sessão de uma leitura após reabrir o banco.

Entregue a situação dos achados anteriores, os novos achados e as lacunas que ainda afetam a decisão de entrega. Trate novas alterações no código como motivo para rever somente as evidências afetadas.
