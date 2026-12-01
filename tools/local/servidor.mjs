/** Servidor local: serve o doGet() e atende google.script.run via /api/<função>. */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { baixarDocumentoLocal, chamar, fecharBanco, paginaInicial } from './emulador.mjs';
import { lerDocumentoAutomatico } from '../../backend/importar-documentos.mjs';

const PORTA = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';
const rotasApi = new Set([
  'orgaLogin', 'orgaMeuPerfil', 'orgaSair', 'orgCadastrarUsuario', 'orgListarUsuarios',
  'orgAdminRedefinirSenha', 'orgDefinirAtivo', 'orgaAtualizarUsuario', 'dxCarregar',
  'dxAtivarOperadora', 'dxRegistrarConferencia', 'dxConferenciaDocumental', 'dxSalvarOperadora',
  'dxSalvarRegistro', 'dxRegistrarBaixa', 'dxEnviarDocumento', 'dxImportarDocumento', 'dxReprocessarDocumento', 'dxBaixarDocumentoLocal', 'dxTrafegoDocumento'
]);

// Substitui google.script.run por chamadas HTTP ao servidor local.
const SHIM = `<script>
(function(){
  function mk(h){return new Proxy({}, {get:function(_,p){
    if(p==='withSuccessHandler')return function(f){return mk(Object.assign({},h,{ok:f}));};
    if(p==='withFailureHandler')return function(f){return mk(Object.assign({},h,{fail:f}));};
    if(p==='withUserObject')return function(){return mk(h);};
    return function(){var args=[].slice.call(arguments);
      fetch('/api/'+encodeURIComponent(p),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(args)})
      .then(function(r){return r.json();})
      .then(function(j){if(j.ok){h.ok&&h.ok(j.result);}else{var e=new Error(j.error);console.error('[Apps Script local]',p,j.error);h.fail&&h.fail(e);}})
      .catch(function(e){h.fail&&h.fail(e);});};
  }});}
  window.google={script:{run:mk({})}};
})();
</script>`;

const servidor = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/modelos/financeiro.xlsx') {
      const planilha = await readFile(new URL('../../docs/Financeiro-DETRAF.xlsx', import.meta.url));
      res.writeHead(200, {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': 'attachment; filename="Financeiro-DETRAF.xlsx"'
      });
      return res.end(planilha);
    }
    if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
      const html = paginaInicial().replace(/<head>/i, '<head>' + SHIM);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(html);
    }
    const m = req.url.match(/^\/api\/([A-Za-z_$][\w$]*)$/);
    if (req.method === 'POST' && m && rotasApi.has(m[1])) {
      req.setEncoding('utf8');
      let corpo = '';
      let tamanho = 0;
      for await (const pedaco of req) {
        tamanho += Buffer.byteLength(pedaco);
        if (tamanho > 20e6) throw new Error('Requisição muito grande.');
        corpo += pedaco;
      }
      const args = corpo ? JSON.parse(corpo) : [];
      if (!Array.isArray(args)) throw new Error('Argumentos inválidos.');
      let resposta;
      try {
        let result;
        if (m[1] === 'dxImportarDocumento' || m[1] === 'dxReprocessarDocumento') {
          const [token, entrada] = args;
          chamar('dxAcesso_', [token, 'importar'], { permitirPrivada: true });
          const reprocessar = m[1] === 'dxReprocessarDocumento';
          const origem = reprocessar ? baixarDocumentoLocal(token, entrada) : entrada;
          const arquivo = { nome: origem?.nome, base64: origem?.base64 };
          const linhas = await lerDocumentoAutomatico(arquivo);
          result = chamar(m[1], reprocessar ? [token, entrada, arquivo, linhas] : [token, arquivo, linhas]);
        } else {
          result = m[1] === 'dxBaixarDocumentoLocal' ? baixarDocumentoLocal(...args) : chamar(m[1], args);
        }
        resposta = { ok: true, result };
      }
      catch (e) {
        if (e.postgres) console.error('Falha PostgreSQL na rota', m[1], e.code);
        resposta = { ok: false, error: e.postgres ? 'Falha ao consultar o banco.' : e.message || String(e) };
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify(resposta));
    }
    res.writeHead(404); res.end('Não encontrado');
  } catch (e) {
    console.error('Falha no servidor:', e.code || e.name);
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Falha ao processar a requisição.');
  }
});
servidor.on('close', fecharBanco);
for (const sinal of ['SIGINT', 'SIGTERM']) process.once(sinal, () => servidor.close());
servidor.listen(PORTA, HOST, () => console.log(`Ateky rodando em http://${HOST}:${PORTA}`));
