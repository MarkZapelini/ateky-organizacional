import { createHash, randomUUID } from 'node:crypto';

export const idArquivo = () => 'arquivo_local_' + randomUUID().replace(/-/g, '');
export const hashArquivo = bytes => createHash('sha256').update(bytes).digest('hex');

export function salvarLinha(sql, aba, numero, valores) {
  let tamanho = valores.length;
  while (tamanho && [null, undefined, ''].includes(valores[tamanho - 1])) tamanho--;
  if (!tamanho) {
    sql('DELETE FROM linhas WHERE aba_id = ? AND numero = ?').run(aba, numero);
    return;
  }
  sql(`INSERT INTO linhas VALUES (?, ?, ?)
       ON CONFLICT (aba_id, numero) DO UPDATE SET valores = excluded.valores`)
    .run(aba, numero, JSON.stringify(valores.slice(0, tamanho)));
}
