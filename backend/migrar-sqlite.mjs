import { DatabaseSync } from 'node:sqlite';
import { hashArquivo } from './linhas.mjs';

const ORIGEM = 'sqlite-ateky-v1';
const tabelas = [
  ['propriedades', ['chave', 'valor']],
  ['planilhas', ['id', 'nome']],
  ['abas', ['id', 'planilha_id', 'nome', 'linhas_fixas']],
  ['linhas', ['aba_id', 'numero', 'valores']],
  ['pastas', ['caminho']],
  ['arquivos', ['id', 'pasta', 'nome', 'mime', 'sha256', 'conteudo']]
];

// Executado dentro da transação PostgreSQL da ferramenta administrativa.
export async function importarSQLite(cliente, caminho) {
  await cliente.query('SELECT pg_advisory_xact_lock(784211, 1)');
  const anterior = await cliente.query('SELECT contagens FROM ateky.importacoes WHERE origem = $1', [ORIGEM]);
  if (anterior.rowCount) return { jaImportado: true, contagens: anterior.rows[0].contagens };
  const { rows: [destino] } = await cliente.query(`SELECT
    EXISTS (SELECT 1 FROM ateky.planilhas UNION ALL SELECT 1 FROM ateky.propriedades
            UNION ALL SELECT 1 FROM ateky.arquivos
            UNION ALL SELECT 1 FROM ateky.pastas WHERE caminho <> '') AS ocupado`);
  if (destino.ocupado) throw Error('Use um banco PostgreSQL vazio para importar a base anterior.');

  const origem = new DatabaseSync(caminho, { readOnly: true });
  try {
    origem.exec('BEGIN');
    if (origem.prepare('PRAGMA user_version').get().user_version !== 1) {
      throw Error('Versão inesperada da base SQLite de origem.');
    }
    if (origem.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('Base SQLite de origem inconsistente.');
    const contagens = {};
    const arquivos = new Map();
    for (const [tabela, colunas] of tabelas) {
      const campos = colunas.join(', ');
      const parametros = colunas.map((_, i) => '$' + (i + 1)).join(', ');
      const excecao = tabela === 'pastas' ? ' ON CONFLICT DO NOTHING' : '';
      const inserir = `INSERT INTO ateky.${tabela} (${campos}) VALUES (${parametros})${excecao}`;
      let total = 0;
      for (const linha of origem.prepare(`SELECT ${campos} FROM ${tabela}`).iterate()) {
        if (tabela === 'arquivos') {
          linha.conteudo = Buffer.from(linha.conteudo);
          if (hashArquivo(linha.conteudo) !== linha.sha256) throw Error('Arquivo de origem com hash divergente: ' + linha.id);
          arquivos.set(linha.id, linha.sha256);
        }
        await cliente.query(inserir, colunas.map(c => linha[c]));
        total++;
      }
      contagens[tabela] = total;
    }
    const docs = await cliente.query(`SELECT campos ->> 'drive_id' AS id, campos ->> 'hash_sha256' AS hash
      FROM ateky_analise.registros_operacionais
      WHERE entidade = 'Documentos' AND campos ->> 'drive_id' LIKE 'arquivo\\_local\\_%'`);
    for (const doc of docs.rows) {
      if (!arquivos.has(doc.id) || arquivos.get(doc.id) !== doc.hash) {
        throw Error('Documento local sem original íntegro na base de origem: ' + doc.id);
      }
    }
    await cliente.query(`SELECT setval(pg_get_serial_sequence('ateky.abas', 'id'),
      coalesce(max(id), 1), max(id) IS NOT NULL) FROM ateky.abas`);
    await cliente.query('INSERT INTO ateky.importacoes (origem, contagens) VALUES ($1, $2)', [ORIGEM, contagens]);
    return { jaImportado: false, contagens };
  } finally {
    origem.close();
  }
}
