---
name: ateky-testar
description: Teste o comportamento do Ateky Organizacional, incluindo fluxos DETRAF, permissões, documentos e persistência PostgreSQL. Use para confirmar que uma alteração funciona em execução.
---

# Testar o Ateky

1. Rode `npm test` na raiz. A suíte usa `TEST_DATABASE_URL` para criar um banco PostgreSQL descartável. Use `npm.cmd test` se o PowerShell bloquear `npm`.
2. Para fluxo alterado, exercite a entrada usada pelo usuário. Em mudanças na tela, use navegador se disponível. Se usar só HTTP, diferencie HTML servido, API executada e interação visual efetivamente testada.
3. Em testes manuais com escrita, aponte `DATABASE_URL` para um banco descartável e use uma porta livre em `PORT`. Quando o teste exigir instalação isolada, use credenciais de teste e verifique onde o instalador escreve antes de executá-lo.
4. Escolha cenários pertinentes. Para cobranças, confirme recebidas e emitidas, vínculo com documento da mesma operadora e competência, baixa e histórico. Para persistência, reabra o banco e compare os valores ou bytes. Para permissões, confira a recusa de acesso por sessão ou perfil.
5. Em caso de falha, preserve a mensagem, identifique se a causa é código, teste ou ambiente e repita a verificação após uma correção autorizada.

Relate quantos testes passaram, as falhas e a cobertura observada. Quando uma etapa depender de navegador, ambiente real ou credenciais indisponíveis, registre essa limitação.
