# Erros conhecidos — Ateky Organizacional

Base de lições aprendidas. Consultada pelas skills `ateky-analisar`, `ateky-erros` e `ateky-aprender-com-erros`.

### EK-001 — Funções declaradas duas vezes
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: comportamento muda conforme a ordem dos arquivos; sem mensagem de erro.
- Causa: a ponte (`orgListarUsuarios`, `orgCadastrarUsuario`, `orgAdminRedefinirSenha`…) veio em dois blocos diferentes.
- Solução: mantida apenas em `Org_Permissoes.js`; `Org_Ponte.js` ficou só com `orgLogin/orgMe/orgSair`.
- Regra para o futuro: o verificador acusa `DUPLICADA`. Nunca deixar duas declarações.

### EK-002 — Permissão inexistente bloqueia função
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: `Permissao insuficiente.` até para administrador.
- Causa: `dt2CadastrarOperadora` pede `detraf.admin`, que não existe em `ORGA.PERMS`.
- Solução: pendente. A tela usa `dxSalvarOperadora` (exige `usuarios.gerir` + perfil administrador), então não afeta o uso atual.
- Regra para o futuro: toda string passada a `orgaSession_`/`dt2Autorizar_` precisa estar em `ORGA.PERMS`.

### EK-003 — Chave duplicada em objeto de retorno
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: `dtGestaoDashboard().conciliacoes` vinha como lista, nunca como contagem.
- Causa: o objeto tinha `conciliacoes` duas vezes (número e array); a segunda sobrescreve.
- Solução: contagem renomeada para `totalConciliacoes`.
- Regra para o futuro: não reutilizar o mesmo nome de chave num literal de objeto.

### EK-004 — Arquivo do Drive ia para a lixeira mesmo com sucesso
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: risco de documento registrado na planilha com arquivo na lixeira.
- Causa: em `dxEnviarDocumento`, um erro após o registro (ex.: liberar o lock) cairia no `catch` que apaga o arquivo.
- Solução: `arquivo = null` logo após registrar com sucesso.
- Regra para o futuro: limpeza de compensação só deve valer antes do ponto de confirmação.

### EK-005 — Placeholder do DETRAF sem dtInicializar
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: `dtInicializar is not defined` ao clicar em DETRAF.
- Causa: `Org_Index.html` chama `dtInicializar(token)`, mas a primeira versão da interface não tinha essa função.
- Solução: a interface completa define `window.dtInicializar`; o placeholder foi para `_exemplos/`.
- Regra para o futuro: todo HTML incluído em `#detrafPainel` precisa expor `window.dtInicializar` retornando uma Promise.

### EK-006 — Extensão dupla para contornar a plataforma (.css.html)
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: arquivos `Org_Base.css.html` na pasta `css/`; o usuário apontou como errado.
- Causa: a limitação do Apps Script (só aceita .gs/.html) foi resolvida renomeando o código-fonte.
- Solução: CSS puro em `src/css/*.css`; `npm run build` gera `dist/css/*.html` com `<style>`.
- Regra para o futuro: **cada linguagem com sua extensão real no `src/`**. Adaptações exigidas pela plataforma ficam no build (`tools/build.mjs`), nunca nos nomes do código-fonte.

### EK-007 — Marcador perdido ao converter arquivo
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: teste "página inicial monta com tema" falhou (`tema ausente`).
- Causa: o teste procurava `id="org-tema-global-v2"`, que estava na tag `<style>` removida na conversão para `.css`.
- Solução: build/emulador marcam `<style data-css="Nome">`; teste confere cada CSS e o conteúdo.
- Regra para o futuro: antes de transformar/renomear um arquivo, `Grep` por ids, classes, nomes e marcadores dele em `src/` **e em `tools/`** (testes também dependem deles).

### EK-008 — sed com aspas/barras falhou em silêncio
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: comando `sed` "rodou", mas o arquivo não mudou.
- Causa: escapes de `'`, `"`, `/` e `\n` dentro de código JS não bateram com o texto.
- Solução: usar a ferramenta Edit com o trecho exato.
- Regra para o futuro: **edição de código = Edit**, não sed. Se usar sed, conferir em seguida com Grep/diff que a mudança aconteceu.

### EK-009 — git mv em arquivo não rastreado
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: `fatal: not under version control` e os passos seguintes do laço falharam.
- Causa: arquivos criados depois do último commit ainda não estavam no Git.
- Solução: `mv` comum para os não rastreados.
- Regra para o futuro: em laços de renomeação, checar `git ls-files --error-unmatch` ou usar `mv` + `git add -A`; nunca encadear passos que dependem de um `git mv` sem `&&`/verificação.

### EK-010 — Servidor local com código antigo
- Data: 2026-11-12 · Ocorrências: 2
- Sintoma: página servida sem as mudanças de caminho/pasta.
- Causa: o emulador carrega `src/js` uma única vez na inicialização.
- Solução: parar o processo da porta 8080 e rodar `npm run local` de novo.
- Regra para o futuro: depois de mudar `src/js`, caminhos ou a estrutura de pastas, **reiniciar o servidor** antes de testar pela HTTP. (HTML/CSS são relidos a cada pedido.)

### EK-011 — Mover arquivos muda o nome no Apps Script
- Data: 2026-11-12 · Ocorrências: 2
- Sintoma: risco de "No HTML file named X" ao abrir o Web App.
- Causa: no Apps Script a pasta faz parte do nome (`html/Org_Index`, `css/Org_Base`).
- Solução: atualizar todos os `createHtmlOutputFromFile`/`createTemplateFromFile` e o `html:` do `orgDetrafModuloDisponivel`.
- Regra para o futuro: após mover/renomear, rodar `npm run verificar` (acusa `ARQUIVO_AUSENTE`) e `npm test`.

### EK-012 — Commit sem identidade do Git
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: `Author identity unknown`; o primeiro commit saiu com nome/e-mail improvisados.
- Causa: Git sem `user.name`/`user.email` neste computador.
- Solução: identidade local do repositório pela conta do GitHub com e-mail `noreply`.
- Regra para o futuro: antes do primeiro commit, `git config user.name`/`user.email`; se vazio, usar `gh api user` e o e-mail `ID+login@users.noreply.github.com`. Nunca inventar autor.

### EK-013 — Teste esperando texto que o código não produz
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: teste falhou com "erro diferente do esperado".
- Causa: a mensagem esperada foi tirada de uma versão duplicada (removida) da função.
- Solução: teste ajustado para a mensagem real de `Org_Permissoes.js`.
- Regra para o futuro: ao escrever teste de mensagem, copiar o texto do `throw` da função que **realmente** está em `src/js`.

### EK-014 — Ação externa bloqueada pelo modo automático
- Data: 2026-11-12 · Ocorrências: 2
- Sintoma: túnel Cloudflare negado ("External Ingress Tunnel").
- Causa: expor a máquina à internet exige permissão explícita do usuário nas configurações.
- Solução: criado `tools/tunel-cloudflare.bat` para o usuário executar.
- Regra para o futuro: não repetir a mesma ação bloqueada nem contorná-la; preparar o comando/script e explicar como o usuário libera.

### EK-015 — JavaScript dentro do HTML sem checagem
- Data: 2026-11-12 · Ocorrências: 1
- Sintoma: erro de sintaxe no `<script>` da tela só apareceria no navegador.
- Causa: o verificador só checava arquivos `.js`.
- Solução: verificador extrai os `<script>` de `src/html` e roda `node --check` (`SINTAXE_HTML`).
- Regra para o futuro: toda nova linguagem/pasta em `src/` precisa entrar no verificador e no build no mesmo commit.

### EK-016 — Arquivo local apontava para o Google Drive
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: um documento registrado no servidor local aparecia com um link externo que não abria seu arquivo original.
- Causa: a interface tratava IDs gerados pelo emulador como IDs do Google Drive.
- Solução: o envio grava diretamente no PostgreSQL e o download usa a rota autenticada da plataforma. A listagem, a conferência e a análise consideram o registro quando o arquivo correspondente está no banco.
- Regra para o futuro: ao alterar o fluxo de documentos, verifique o envio, a igualdade dos bytes no download e a recusa sem sessão. Confira também que referências externas e registros sem arquivo ficam fora da listagem e da conferência.

### EK-017 — PowerShell removeu o parâmetro da consulta PostgreSQL
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: o PostgreSQL retornou `42601` ao executar uma consulta administrativa que terminava com `= $1`.
- Causa: o comando JavaScript estava dentro de aspas duplas no PowerShell, que expandiu `$1` antes de chamar o Node.
- Solução: executar o JavaScript de um arquivo ou enviá-lo ao Node por um here-string literal do PowerShell.
- Regra para o futuro: preserve os marcadores `$1`, `$2` e demais parâmetros em comandos PostgreSQL e execute uma consulta curta no banco de testes para confirmar a passagem dos valores.

### EK-018 — Dashboard não mostrava o arquivo logo após o envio
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: o documento estava no banco, mas o dashboard ainda podia apresentar zero depois do envio.
- Causa: o envio conservava os filtros anteriores e podia ignorar a recarga quando uma consulta já estava em andamento.
- Solução: após gravar, buscar um estado novo, abrir o dashboard na operadora e competência do envio e contar documentos antes do limite da listagem.
- Regra para o futuro: teste o envio com filtro anterior e consulta em andamento. Confirme o nome do arquivo e os indicadores de documentos e de leitura no dashboard.

### EK-019 — Planilha DETRAF trazia células sem endereço e abas repetidas
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: o leitor padrão não abria o XLSX enviado no teste. O arquivo continha duas abas com os mesmos registros.
- Causa: o relatório exportava células em sequência sem o atributo de endereço no XML e incluía uma segunda cópia dos dados.
- Solução: completar os endereços na cópia usada para leitura e identificar abas DETRAF idênticas antes de totalizar.
- Regra para o futuro: ao mudar o leitor, teste o layout XLSX com células sequenciais e abas repetidas. Compare o total gerado com a soma das linhas únicas por aba e preserve o arquivo recebido.

### EK-020 — Data UTC aparecia como o dia seguinte em Brasília
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: o histórico e a data de importação podiam mostrar o dia seguinte para ações realizadas à noite em Brasília.
- Causa: os horários de auditoria eram exibidos diretamente em UTC e a data de envio era obtida cortando a string ISO.
- Solução: converter os instantes para `America/Sao_Paulo` na apresentação e nos agrupamentos por dia do relatório SQL. Datas de competência e vencimento preservam o valor informado.
- Regra para o futuro: teste o segundo anterior e o primeiro segundo depois da meia-noite de Brasília. Confirme o mesmo dia na tela e no agrupamento SQL.

### EK-021 — Conferir um DETRAF antigo não gerava lançamento financeiro
- Data: 2026-11-30 · Ocorrências: 1
- Sintoma: um arquivo DETRAF aparecia como conferido enquanto os valores a pagar e a receber continuavam zerados.
- Causa: a conferência antiga alterava apenas a situação do documento, sem ler o arquivo original nem registrar uma cobrança.
- Solução: processar o arquivo armazenado, preservar suas linhas e mostrar o valor identificado. Se os códigos próprios e parceiros estiverem confirmados, criar o lançamento e atualizar o mesmo documento.
- Regra para o futuro: teste um documento legado conferido, a classificação pendente, a criação do lançamento após configurar os códigos e uma nova tentativa sem duplicar registros.
