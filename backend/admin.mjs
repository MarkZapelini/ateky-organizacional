import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const comandos = ['preparar', 'migrar', 'licoes'];
const operacao = process.argv[2];
if (!comandos.includes(operacao)) throw Error('Operação esperada: preparar, migrar ou licoes.');
const url = process.env.DATABASE_URL;
if (!url) throw Error('Defina DATABASE_URL para o PostgreSQL do Ateky.');

async function sincronizarLicoes(cliente) {
  const markdown = await readFile(join(raiz, 'docs', 'ERROS_CONHECIDOS.md'), 'utf8');
  const entradas = [...markdown.matchAll(/^### (EK-\d+) — ([^\r\n]+)\r?\n([\s\S]*?)(?=^### |(?![\s\S]))/gm)];
  for (const [, codigo, titulo, bloco] of entradas) {
    const campo = nome => bloco.match(new RegExp('^- ' + nome + ': (.+)$', 'm'))?.[1]?.trim() ?? null;
    const solucao = campo('Solução');
    const situacao = !solucao || /^pendente\b/i.test(solucao) ? 'pendente' : 'confirmada';
    await cliente.query(`
      INSERT INTO ateky_analise.licoes AS l (codigo, titulo, sintoma, causa, solucao, verificacao, situacao)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (codigo) DO UPDATE SET titulo = excluded.titulo, sintoma = excluded.sintoma,
        causa = excluded.causa, solucao = excluded.solucao, verificacao = excluded.verificacao,
        situacao = excluded.situacao, atualizada_em = now()
      WHERE (l.titulo, l.sintoma, l.causa, l.solucao, l.verificacao, l.situacao) IS DISTINCT FROM
        (excluded.titulo, excluded.sintoma, excluded.causa, excluded.solucao, excluded.verificacao, excluded.situacao)
    `, [codigo, titulo, campo('Sintoma'), campo('Causa'), solucao, campo('Regra para o futuro'), situacao]);
  }
  return entradas.length;
}

const cliente = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
await cliente.connect();
try {
  await cliente.query('BEGIN');
  let resultado;
  if (operacao === 'preparar') {
    await cliente.query('SELECT pg_advisory_xact_lock(784211, 1)');
    for (const arquivo of ['001-operacional.sql', '002-analise.sql']) {
      await cliente.query(await readFile(join(raiz, 'backend', 'sql', arquivo), 'utf8'));
    }
    resultado = { licoes: await sincronizarLicoes(cliente) };
  } else if (operacao === 'licoes') {
    resultado = { licoes: await sincronizarLicoes(cliente) };
  } else {
    const { importarSQLite } = await import('./migrar-sqlite.mjs');
    const caminho = process.argv[3] ? resolve(process.argv[3]) : join(raiz, '.local', 'ateky.sqlite');
    resultado = await importarSQLite(cliente, caminho);
  }
  await cliente.query('COMMIT');
  console.log(JSON.stringify(resultado));
} catch (erro) {
  await cliente.query('ROLLBACK');
  throw erro;
} finally {
  await cliente.end();
}
