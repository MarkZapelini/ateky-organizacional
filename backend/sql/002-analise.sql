CREATE SCHEMA IF NOT EXISTS ateky_analise;
REVOKE ALL ON SCHEMA ateky_analise FROM PUBLIC;
SET LOCAL search_path TO pg_catalog;

-- As abas compatíveis com o Apps Script usam o cabeçalho para identificar os campos.
CREATE OR REPLACE VIEW ateky_analise.registros_operacionais AS
SELECT aba.nome AS entidade, linha.numero,
       dados.campos
FROM ateky.abas AS aba
JOIN ateky.linhas AS cab ON cab.aba_id = aba.id AND cab.numero = 1
JOIN ateky.linhas AS linha ON linha.aba_id = aba.id AND linha.numero > 1
CROSS JOIN LATERAL (
    SELECT jsonb_object_agg(coluna, linha.valores -> (posicao::integer - 1)) AS campos
    FROM jsonb_array_elements_text(cab.valores) WITH ORDINALITY AS c(coluna, posicao)
    WHERE coluna <> ''
) AS dados
WHERE aba.nome IN ('Financeiro', 'Documentos', 'Operadoras', 'DT2_Competencias',
                   'Conciliacoes', 'Contestacoes', 'Pendencias', 'DT2_HistoricoAlteracoes');

CREATE OR REPLACE VIEW ateky_analise.cobrancas_por_competencia AS
SELECT campos ->> 'operadora_id' AS operadora_id,
       campos ->> 'competencia' AS competencia,
       campos ->> 'natureza' AS natureza,
       campos ->> 'status' AS status,
       count(*) AS cobrancas,
       sum(CASE WHEN jsonb_typeof(campos -> 'valor') = 'number'
                THEN (campos ->> 'valor')::numeric END) AS valor_total
FROM ateky_analise.registros_operacionais
WHERE entidade = 'Financeiro'
GROUP BY 1, 2, 3, 4;

CREATE OR REPLACE VIEW ateky_analise.documentos_por_competencia AS
SELECT campos ->> 'operadora' AS operadora_id,
       campos ->> 'competencia' AS competencia,
       campos ->> 'tipo' AS tipo,
       campos ->> 'status' AS status, count(*) AS documentos
FROM ateky_analise.registros_operacionais
WHERE entidade = 'Documentos'
  AND EXISTS (
      SELECT 1 FROM ateky.arquivos
      WHERE id = campos ->> 'drive_id' AND sha256 = campos ->> 'hash_sha256'
  )
GROUP BY 1, 2, 3, 4;

CREATE OR REPLACE VIEW ateky_analise.acompanhamento AS
SELECT entidade, campos ->> 'operadora_id' AS operadora_id,
       campos ->> 'competencia' AS competencia,
       campos ->> 'status' AS status, count(*) AS registros
FROM ateky_analise.registros_operacionais
WHERE entidade IN ('DT2_Competencias', 'Conciliacoes', 'Contestacoes', 'Pendencias')
GROUP BY 1, 2, 3, 4;

CREATE OR REPLACE VIEW ateky_analise.alteracoes_por_entidade AS
SELECT campos ->> 'entidade' AS entidade,
       campos ->> 'competencia' AS competencia,
       campos ->> 'acao' AS acao, count(*) AS campos_alterados
FROM ateky_analise.registros_operacionais
WHERE entidade = 'DT2_HistoricoAlteracoes'
GROUP BY 1, 2, 3;

CREATE OR REPLACE VIEW ateky_analise.alteracoes_por_dia_brasilia AS
SELECT ((campos ->> 'data_hora')::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date AS dia_brasilia,
       campos ->> 'entidade' AS entidade, campos ->> 'acao' AS acao, count(*) AS campos_alterados
FROM ateky_analise.registros_operacionais
WHERE entidade = 'DT2_HistoricoAlteracoes'
  AND campos ->> 'data_hora' ~ '^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$'
GROUP BY 1, 2, 3;

CREATE TABLE IF NOT EXISTS ateky_analise.licoes (
    codigo text PRIMARY KEY CHECK (codigo ~ '^EK-[0-9]+$'),
    titulo text NOT NULL,
    sintoma text NOT NULL,
    causa text,
    solucao text,
    verificacao text NOT NULL,
    situacao text NOT NULL CHECK (situacao IN ('pendente', 'confirmada')),
    atualizada_em timestamptz NOT NULL DEFAULT now()
);
