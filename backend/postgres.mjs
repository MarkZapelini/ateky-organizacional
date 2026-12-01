import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';

export function abrirBanco(url = process.env.DATABASE_URL) {
  if (!url) throw Error('Defina DATABASE_URL para o PostgreSQL do Ateky.');
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL('./postgres-worker.mjs', import.meta.url), {
    execArgv: [], workerData: { url, porta: port2 }, transferList: [port2]
  });
  let fechado = false;
  const fechar = () => {
    if (fechado) return;
    fechado = true;
    port1.close();
    void worker.terminate();
  };
  const consultar = (texto, valores = []) => {
    if (fechado) throw Error('Conexão PostgreSQL encerrada.');
    const sinal = new Int32Array(new SharedArrayBuffer(4));
    port1.postMessage({ texto, valores, sinal });
    if (Atomics.wait(sinal, 0, 0, 45000) === 'timed-out') {
      fechar();
      throw Error('Tempo limite na comunicação com o PostgreSQL.');
    }
    const { linhas, erro } = receiveMessageOnPort(port1).message;
    if (erro) throw Object.assign(new Error(erro.mensagem), { code: erro.codigo, postgres: true });
    return linhas;
  };
  try { consultar('SELECT 1 FROM ateky.planilhas LIMIT 1'); }
  catch (erro) { fechar(); throw erro; }

  const sql = texto => {
    let indice = 0;
    const consulta = texto.replace(/\?/g, () => '$' + ++indice);
    return {
      get: (...valores) => consultar(consulta, valores)[0],
      all: (...valores) => consultar(consulta, valores),
      run: (...valores) => consultar(consulta, valores)
    };
  };
  const transacao = executar => {
    consultar('BEGIN');
    try {
      // A camada compatível com planilhas calcula a próxima linha antes de inseri-la.
      consultar('SELECT pg_advisory_xact_lock(784211, 1)');
      const resultado = executar();
      consultar('COMMIT');
      return resultado;
    } catch (erro) {
      try { consultar('ROLLBACK'); } catch { fechar(); }
      throw erro;
    }
  };
  return { sql, transacao, fechar };
}
