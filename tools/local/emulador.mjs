/**
 * Emulador local dos serviços do Google Apps Script usados pelo Ateky.
 * Dados e arquivos ficam no PostgreSQL do backend.
 * NÃO é o Google real: serve para testar telas e regras localmente.
 */
import vm from 'node:vm';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { abrirBanco } from '../../backend/postgres.mjs';
import { hashArquivo, idArquivo, salvarLinha } from '../../backend/linhas.mjs';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(RAIZ, 'src');
const banco = abrirBanco();
const { sql, transacao } = banco;
const urlBanco = 'ateky-postgres://operacional';
let emChamada = false;
export const fecharBanco = banco.fechar;

/* ───── PropertiesService ───── */
const scriptProps = {
  getProperty: chave => sql('SELECT valor FROM propriedades WHERE chave = ?').get(chave)?.valor ?? null,
  setProperty(chave, valor) {
    sql('INSERT INTO propriedades VALUES (?, ?) ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor')
      .run(chave, String(valor));
    return this;
  },
  setProperties(propriedades) {
    const salvar = () => {
      for (const [chave, valor] of Object.entries(propriedades)) this.setProperty(chave, valor);
    };
    if (emChamada) salvar();
    else transacao(salvar);
    return this;
  },
  deleteProperty(chave) { sql('DELETE FROM propriedades WHERE chave = ?').run(chave); return this; },
  getProperties: () => Object.fromEntries(sql('SELECT chave, valor FROM propriedades').all().map(p => [p.chave, p.valor]))
};

/* ───── SpreadsheetApp ───── */
const valorCelula = v => typeof v?.toISOString === 'function' ? v.toISOString() : v;
function wrapSheet(sh) {
  const lastRow = () => sql('SELECT coalesce(max(numero), 0) AS n FROM linhas WHERE aba_id = ?').get(sh.id).n;
  const lastCol = () => sql('SELECT coalesce(max(jsonb_array_length(valores)), 0) AS n FROM linhas WHERE aba_id = ?').get(sh.id).n;
  const range = (r, c, nr = 1, nc = 1) => ({
    getValues() {
      const registros = sql('SELECT numero, valores FROM linhas WHERE aba_id = ? AND numero BETWEEN ? AND ?')
        .all(sh.id, r, r + nr - 1);
      const linhas = new Map(registros.map(linha => [linha.numero, linha.valores]));
      return Array.from({ length: nr }, (_, i) => {
        const valores = linhas.get(r + i) || [];
        return Array.from({ length: nc }, (_, j) => valores[c - 1 + j] ?? '');
      });
    },
    setValues(m) {
      m.forEach((linha, i) => {
        const numero = r + i;
        const atual = sql('SELECT valores FROM linhas WHERE aba_id = ? AND numero = ?').get(sh.id, numero);
        const valores = atual?.valores ?? [];
        linha.forEach((v, j) => { valores[c - 1 + j] = valorCelula(v); });
        salvarLinha(sql, sh.id, numero, valores);
      });
      return this;
    },
    setValue(v) { return this.setValues([[v]]); }
  });
  return {
    id: sh.id,
    getName: () => sh.nome,
    getLastRow: lastRow,
    getLastColumn: lastCol,
    getRange: range,
    getDataRange: () => range(1, 1, Math.max(1, lastRow()), Math.max(1, lastCol())),
    appendRow(vals) { salvarLinha(sql, sh.id, lastRow() + 1, vals.map(valorCelula)); },
    setFrozenRows(n) { sql('UPDATE abas SET linhas_fixas = ? WHERE id = ?').run(n, sh.id); }
  };
}
function wrapSs(p) {
  return {
    getId: () => p.id,
    getName: () => p.nome,
    getUrl: () => urlBanco + '#' + p.id,
    getSheets: () => sql('SELECT id, nome FROM abas WHERE planilha_id = ? ORDER BY id').all(p.id).map(wrapSheet),
    getSheetByName(n) {
      const s = sql('SELECT id, nome FROM abas WHERE planilha_id = ? AND nome = ?').get(p.id, n);
      return s ? wrapSheet(s) : null;
    },
    insertSheet(n) {
      const { id } = sql('INSERT INTO abas (planilha_id, nome) VALUES (?, ?) RETURNING id').get(p.id, n);
      return wrapSheet({ id, nome: n });
    },
    deleteSheet(w) { sql('DELETE FROM abas WHERE planilha_id = ? AND id = ?').run(p.id, w.id); }
  };
}
const SpreadsheetApp = {
  create(nome) {
    const id = 'ss_' + crypto.randomUUID().replace(/-/g, '');
    sql('INSERT INTO planilhas VALUES (?, ?)').run(id, nome);
    const p = wrapSs({ id, nome });
    p.insertSheet('Sheet1');
    return p;
  },
  openById(id) {
    const p = sql('SELECT id, nome FROM planilhas WHERE id = ?').get(id);
    if (!p) throw new Error('Planilha não encontrada: ' + id);
    return wrapSs(p);
  }
};

/* ───── Arquivos no PostgreSQL ───── */
function gravarArquivo(pasta, nome, mime, bytes) {
  const id = idArquivo();
  sql('INSERT INTO arquivos VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, pasta, nome, mime, hashArquivo(bytes), bytes);
  return id;
}
const AtekyArquivos = {
  guardar(nome, mime, bytes) { return gravarArquivo('', nome, mime, Buffer.from(bytes)); },
  hashes(ids) {
    if (!ids.length) return new Map();
    const arquivos = sql('SELECT id, sha256 FROM arquivos WHERE id = ANY(?::text[])').all(ids);
    return new Map(arquivos.map(a => [a.id, a.sha256]));
  }
};

/* ───── DriveApp (compatibilidade com instaladores do Apps Script) ───── */
const caminhoPasta = (pai, nome) => [pai, String(nome).replaceAll('\\', '/')].filter(Boolean).join('/');
function criarPasta(caminho) {
  sql('INSERT INTO pastas VALUES (?) ON CONFLICT DO NOTHING').run(caminho);
  return wrapFolder(caminho);
}
function wrapFolder(caminho) {
  return {
    getId: () => 'fld:' + caminho,
    getUrl: () => urlBanco + '#drive/' + caminho,
    getFoldersByName(nome) {
      const alvo = caminhoPasta(caminho, nome);
      let existe = Boolean(sql('SELECT 1 FROM pastas WHERE caminho = ?').get(alvo));
      return { hasNext: () => existe, next() { existe = false; return wrapFolder(alvo); } };
    },
    createFolder(nome) { return criarPasta(caminhoPasta(caminho, nome)); },
    createFile(blob) {
      const id = gravarArquivo(caminho, blob.getName(), blob.getContentType() || 'application/octet-stream', blob._buf);
      return {
        getId: () => id,
        getUrl: () => urlBanco + '#arquivo/' + id,
        setTrashed(trashed) { if (trashed) sql('DELETE FROM arquivos WHERE id = ?').run(id); }
      };
    }
  };
}
const DriveApp = {
  createFolder(nome) { return criarPasta(caminhoPasta('', nome)); },
  getFolderById(id) {
    const caminho = String(id).replace(/^fld:/, '').replaceAll('\\', '/');
    if (!sql('SELECT 1 FROM pastas WHERE caminho = ?').get(caminho)) throw new Error('Pasta não encontrada: ' + id);
    return wrapFolder(caminho);
  }
};

/* ───── Utilities ───── */
const assinado = buf => Array.from(buf, b => (b > 127 ? b - 256 : b));
const Utilities = {
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  getUuid: () => crypto.randomUUID(),
  computeDigest: (alg, valor) => assinado(crypto.createHash(alg).update(typeof valor === 'string' ? Buffer.from(valor, 'utf8') : Buffer.from(Array.from(valor, b => b & 255))).digest()),
  base64Decode: s => assinado(Buffer.from(s, 'base64')),
  newBlob: (bytes, mime, nome) => ({ _buf: Buffer.from(Array.from(bytes, b => b & 255)), getName: () => nome, getContentType: () => mime })
};

/* ───── HtmlService ───── */
let ctx;
// Nome no Apps Script inclui a pasta: 'html/Org_Index' → src/html/Org_Index.html
// 'css/Org_Base' → src/css/Org_Base.css, entregue dentro de <style> (igual ao que o build gera).
const lerHtml = n => {
  if (n.startsWith('css/')) {
    const css = join(SRC, n + '.css');
    if (!existsSync(css)) throw new Error('No HTML file named ' + n);
    return '<style data-css="' + n.slice(4) + '">\n' + readFileSync(css, 'utf8') + '</style>\n';
  }
  const f = join(SRC, n + '.html'); if (!existsSync(f)) throw new Error('No HTML file named ' + n); return readFileSync(f, 'utf8');
};
const saida = conteudo => ({ getContent: () => conteudo, setTitle() { return this; }, setXFrameOptionsMode() { return this; }, addMetaTag() { return this; } });
const HtmlService = {
  createHtmlOutputFromFile: n => saida(lerHtml(n)),
  createTemplateFromFile: n => ({
    evaluate: () => saida(lerHtml(n)
      .replace(/<\?!=([\s\S]*?)\?>/g, (_, expr) => String(vm.runInContext(expr.trim().replace(/;\s*$/, ''), ctx)))
      .replace(/<\?=([\s\S]*?)\?>/g, (_, expr) => String(vm.runInContext(expr.trim().replace(/;\s*$/, ''), ctx)).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))))
  }),
  XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' }
};

/* ───── Contexto com o código de src/ ───── */
ctx = vm.createContext({
  console, PropertiesService: { getScriptProperties: () => scriptProps },
  SpreadsheetApp, DriveApp, AtekyArquivos, Utilities, HtmlService,
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
  Logger: { log: (...a) => console.log('[Logger]', ...a) }
});
const SRC_JS = join(SRC, 'js');
for (const f of readdirSync(SRC_JS).filter(f => f.endsWith('.js')).sort()) {
  vm.runInContext(readFileSync(join(SRC_JS, f), 'utf8'), ctx, { filename: 'js/' + f });
}

/** Executa uma função global do projeto, como o google.script.run faria. */
export function chamar(nome, args = [], { permitirPrivada = false } = {}) {
  if (!permitirPrivada && nome.endsWith('_')) throw new Error('Função privada não pode ser chamada pelo navegador: ' + nome);
  const fn = ctx[nome];
  if (typeof fn !== 'function') throw new Error('Script function not found: ' + nome);
  return transacao(() => {
    emChamada = true;
    try { return JSON.parse(JSON.stringify(fn(...args) ?? null)); }
    finally { emChamada = false; }
  });
}
/** HTML da página inicial, como o doGet() entregaria. */
export function paginaInicial() {
  return ctx.doGet().getContent();
}

export function baixarDocumentoLocal(token, id) {
  return transacao(() => {
    ctx.dxAcesso_(token, 'ler');
    const doc = ctx.dxLinhas_('Documentos').find(r => r.id === id);
    if (!doc || !/^arquivo_local_[a-f0-9]{32}$/.test(doc.drive_id)) {
      throw new Error('Documento local não encontrado.');
    }
    const arquivo = sql('SELECT conteudo FROM arquivos WHERE id = ? AND sha256 = ?').get(doc.drive_id, doc.hash_sha256);
    if (!arquivo) throw new Error('Arquivo não encontrado no PostgreSQL.');
    return { nome: doc.nome_original, base64: Buffer.from(arquivo.conteudo).toString('base64') };
  });
}

export { scriptProps };
