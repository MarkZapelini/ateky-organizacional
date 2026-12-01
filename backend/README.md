# Backend PostgreSQL do Ateky

`sql/001-operacional.sql` define o armazenamento de cadastros, cobranças, usuários, sessões, histórico e documentos. Os arquivos originais ficam em `ateky.arquivos.conteudo` como `bytea`. As tabelas de planilhas, abas e linhas preservam o formato lido pelo código compartilhado com o Apps Script.

Envie e baixe os documentos pelo servidor da plataforma. A aba Documentos e a conferência mostram os registros cujo arquivo original e hash correspondem ao conteúdo armazenado no PostgreSQL.

`sql/002-analise.sql` cria o esquema separado `ateky_analise` com visões atualizadas a cada consulta e a tabela de lições aprendidas.

## Preparar e migrar

Use Node.js 22.13 ou superior e um banco PostgreSQL dedicado ao Ateky. Forneça a conexão em `DATABASE_URL` pelo ambiente. Para uso local, os comandos também leem `.local/postgres.env`.

1. Instale as dependências com `npm ci`.
2. Execute `npm run db:preparar` com a conta que fará a administração do esquema.
3. Para migrar uma instalação, pare o servidor antigo e preserve uma cópia da base de origem. Execute `npm run db:migrar` com o destino vazio. O caminho padrão é `.local/ateky.sqlite`; outro caminho pode ser passado com `npm run db:migrar -- CAMINHO`.
4. Para uma instalação vazia, execute `npm run local:instalar` para criar o administrador inicial e as estruturas do sistema.
5. Inicie com `npm run local` no computador ou `npm start` no ambiente de hospedagem. O processo lê `HOST` e `PORT`, com padrão `127.0.0.1:8080`. Configure TLS no serviço de hospedagem e forneça a conexão com os requisitos de TLS do provedor.

A migração lê a origem em modo somente leitura, preserva IDs, valida os bytes por SHA-256 e grava os registros em uma única transação. Se o destino já tiver concluído a importação, o comando retorna as contagens originais. Para verificar a instalação, confirme login, cobranças dos dois sentidos, histórico e download de um documento migrado. Use backup e restauração do PostgreSQL nas próximas atualizações.

Para hospedagem, use uma conta de execução com acesso de leitura e escrita a `ateky.propriedades`, `planilhas`, `abas`, `linhas`, `pastas` e `arquivos`, além de uso da sequência de `ateky.abas` e do esquema. Reserve alterações de esquema e importações à conta administrativa. Para relatórios, conceda consulta às visões agregadas que o leitor precisar.

## Consultar e aprender

```sql
SELECT * FROM ateky_analise.cobrancas_por_competencia
ORDER BY competencia DESC, operadora_id, natureza, status;
SELECT * FROM ateky_analise.documentos_por_competencia;
SELECT * FROM ateky_analise.acompanhamento;
SELECT * FROM ateky_analise.alteracoes_por_entidade;
SELECT * FROM ateky_analise.alteracoes_por_dia_brasilia;
SELECT codigo, titulo, verificacao FROM ateky_analise.licoes
WHERE situacao = 'confirmada' ORDER BY codigo;
```

As lições são mantidas em `docs/ERROS_CONHECIDOS.md`, consultadas pela skill de aprendizado. A preparação importa esse histórico. Execute `npm run db:licoes` depois de atualizar o registro para sincronizar a análise.

## Importação automática do DETRAF

Na aba **Documentos**, selecione os arquivos e envie. A plataforma identifica a operadora e a competência, grava o original e os registros em uma transação e abre o dashboard atualizado.

- **Layout DETRAF** com credora, devedora, ciclo, período de tráfego, POI, chamadas, duração, tarifa, tributos e total em reais. Cadastre uma operadora do tipo **Própria** com os códigos DETRAF da Ateky e cadastre os códigos nas operadoras **Parceiras** correspondentes. Se a Ateky for credora, o consolidado entra em **A receber**. Se for devedora, entra em **A pagar**. A competência é o ciclo de referência. As linhas originais ficam em **Ver tráfego**, incluindo o período de tráfego. Abas idênticas contam uma vez.
- **Modelo tabular** CSV, TXT ou XLSX com `operadora`, `competencia`, `tipo_documento` e os campos do destino. Use `registro` com `FINANCEIRO`, `CONCILIACAO`, `COMPETENCIA`, `CONTESTACAO`, `PENDENCIA` ou `DOCUMENTO`. Notas com `NF_RECEBIDA` ou `NF_ENVIADA` identificam o destino financeiro e a direção por padrão. O botão **Baixar modelo CSV** oferece um exemplo.

Cada arquivo pode ter até 8 MB e 500 registros da mesma operadora, competência e tipo de documento. Para lançamentos financeiros no modelo tabular, inclua o número ou referência da cobrança e o valor. Se um código, campo ou layout for desconhecido, o importador informa onde encontrou o problema e desfaz a importação daquele arquivo.

## Testes

Defina `TEST_DATABASE_URL` para uma instância de testes PostgreSQL usando uma conta autorizada a criar bancos. `npm test` cria e remove um banco descartável a cada execução.
