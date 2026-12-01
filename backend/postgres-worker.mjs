import pg from 'pg';
import { workerData } from 'node:worker_threads';

const { url, porta } = workerData;
const cliente = new pg.Client({
  connectionString: url,
  options: '-c search_path=ateky,pg_catalog',
  connectionTimeoutMillis: 5000,
  statement_timeout: 15000,
  idle_in_transaction_session_timeout: 60000,
  application_name: 'ateky-backend'
});
const conexao = cliente.connect().then(() => null, erro => erro);
let desconectado;
cliente.on('error', erro => { desconectado = erro; });

porta.on('message', async ({ texto, valores, sinal }) => {
  try {
    const erroConexao = await conexao || desconectado;
    if (erroConexao) throw erroConexao;
    const parametros = valores.map(v => v instanceof Uint8Array ? Buffer.from(v) : v);
    const { rows } = await cliente.query(texto, parametros);
    porta.postMessage({ linhas: rows });
  } catch (erro) {
    porta.postMessage({ erro: { mensagem: erro.message, codigo: erro.code } });
  } finally {
    Atomics.store(sinal, 0, 1);
    Atomics.notify(sinal, 0);
  }
});
