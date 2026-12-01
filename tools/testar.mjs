#!/usr/bin/env node
/**
 * Testes automáticos do Ateky Organizacional.
 * Roda o código real de src/js no emulador, num banco PostgreSQL descartável (sem usar a base da aplicação).
 * Uso: node tools/testar.mjs   (ou npm test)   — código de saída 1 se algum teste falhar.
 */
import * as await_fs from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import pg from 'pg';
import { abrirBanco } from '../backend/postgres.mjs';
import { lerDocumentoAutomatico } from '../backend/importar-documentos.mjs';

if (!process.env.TEST_DATABASE_URL) throw Error('Defina TEST_DATABASE_URL para uma instância de testes PostgreSQL.');
const raiz = fileURLToPath(new URL('../', import.meta.url));
const nomeBanco = 'ateky_teste_' + randomUUID().replaceAll('-', '');
const urlTeste = new URL(process.env.TEST_DATABASE_URL);
urlTeste.pathname = '/' + nomeBanco;
const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL, connectionTimeoutMillis: 5000 });
await admin.connect();
let criado = false;
let fecharBanco;
const prepararTeste = async () => {
  await admin.query('CREATE DATABASE ' + nomeBanco);
  criado = true;
  process.env.DATABASE_URL = urlTeste.toString();
  execFileSync(process.execPath, [join(raiz, 'backend', 'admin.mjs'), 'preparar'], { stdio: 'pipe' });
  const emulador = await import('./local/emulador.mjs');
  fecharBanco = emulador.fecharBanco;
  return emulador;
};
let ok = 0, falhas = [];
const grupo = t => console.log('\n■ ' + t);
function teste(nome, fn) {
  try { fn(); ok++; console.log('  ✔ ' + nome); }
  catch (e) { falhas.push({ nome, erro: e.message }); console.log('  ✖ ' + nome + '\n      → ' + e.message); }
}
const verdade = (cond, m) => { if (!cond) throw new Error(m || 'condição falsa'); };
const igual = (a, b, m) => { if (a !== b) throw new Error((m ? m + ': ' : '') + `esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
function falha(fn, trecho) {
  try { fn(); } catch (e) { if (trecho && !String(e.message).includes(trecho)) throw new Error(`erro diferente do esperado: "${e.message}" (esperava conter "${trecho}")`); return; }
  throw new Error('deveria ter falhado' + (trecho ? ` com "${trecho}"` : ''));
}
const SENHA_ADMIN = 'Admin-Teste-1234';

try {
  const { baixarDocumentoLocal, chamar, scriptProps, paginaInicial, RAIZ } = await prepararTeste();
  const api = (nome, ...args) => chamar(nome, args);
  grupo('Estrutura e instalação');
  teste('PostgreSQL preserva dados confirmados e desfaz alterações após erro', () => {
    const inicial = abrirBanco();
    try {
      inicial.transacao(() => inicial.sql('INSERT INTO pastas VALUES (?)').run('teste-persistencia'));
      falha(() => inicial.transacao(() => {
        inicial.sql('DELETE FROM pastas WHERE caminho = ?').run('teste-persistencia');
        throw Error('Interrompido');
      }), 'Interrompido');
    } finally { inicial.fechar(); }
    const reaberto = abrirBanco();
    try {
      igual(reaberto.sql('SELECT caminho FROM pastas WHERE caminho = ?').get('teste-persistencia').caminho, 'teste-persistencia');
      verdade(reaberto.sql('SELECT codigo FROM ateky_analise.licoes WHERE codigo = ?').get('EK-016'));
    } finally { reaberto.fechar(); }
  });
  teste('verificador estático sem erros', () => {
    try { execFileSync(process.execPath, [join(RAIZ, 'tools', 'verificar.mjs')], { stdio: 'pipe' }); }
    catch (e) { throw new Error(String(e.stdout).split('\n').filter(l => l.startsWith('ERRO')).join(' | ')); }
  });
  teste('build gera dist/ só com .js/.html aceitos pelo Apps Script', () => {
    execFileSync(process.execPath, [join(RAIZ, 'tools', 'build.mjs')], { stdio: 'pipe' });
    const { readdirSync, readFileSync: rf } = await_fs;
    const todos = ['js', 'html', 'css'].flatMap(p => readdirSync(join(RAIZ, 'dist', p)).map(f => p + '/' + f));
    const invalidos = todos.filter(f => !/\.(js|html)$/.test(f));
    verdade(!invalidos.length, 'extensões não aceitas: ' + invalidos.join(', '));
    verdade(rf(join(RAIZ, 'dist', 'css', 'Org_Tema_Global.html'), 'utf8').startsWith('<style data-css="Org_Tema_Global">'), 'CSS não embrulhado');
  });
  teste('orgaInstalarAuth', () => verdade(api('orgaInstalarAuth').url));
  teste('orgaInstalarAuth é idempotente', () => verdade(api('orgaInstalarAuth').url));
  teste('bootstrap recusa segredo errado', () => {
    scriptProps.setProperty('ORGA_BOOTSTRAP_SECRET', 'x'.repeat(40));
    falha(() => api('orgaCriarPrimeiroAdmin', 'admin', 'Admin', '', SENHA_ADMIN, 'errado'), 'Segredo');
  });
  teste('bootstrap cria primeiro admin e apaga propriedades', () => {
    scriptProps.setProperties({ ORGA_BOOT_LOGIN: 'admin', ORGA_BOOT_NOME: 'Admin Teste', ORGA_BOOT_EMAIL: 'a@b.co', ORGA_BOOT_SENHA: SENHA_ADMIN });
    igual(api('orgaBootstrapPeloEditor').login, 'admin');
    igual(scriptProps.getProperty('ORGA_BOOT_SENHA'), null, 'senha de bootstrap');
    igual(scriptProps.getProperty('ORGA_BOOTSTRAP_SECRET'), null, 'segredo');
  });
  teste('dt2Instalar → dtGestaoInstalar → dxInstalarComplementos', () => {
    verdade(api('dt2Instalar').sheetUrl); api('dtGestaoInstalar'); igual(api('dxInstalarComplementos').ok, true);
  });
  teste('página inicial monta com tema e DETRAF', () => {
    const h = paginaInicial();
    for (const c of ['Org_Base', 'Org_Tema_Global', 'Org_Detraf']) verdade(h.includes('data-css="' + c + '"'), 'CSS ausente: ' + c);
    verdade(h.includes('--org-pink'), 'conteúdo do tema não carregou');
    verdade(h.includes('window.dtInicializar'), 'DETRAF ausente');
    verdade(!h.includes('<?'), 'template não processado');
  });
  teste('o relógio da interface mantém o dia da ação no fuso de Brasília', () => {
    const script = paginaInicial().match(/<script id="atekyRelogioBrasilia">([\s\S]*?)<\/script>/)[1];
    const formatar = runInNewContext(script + '\natekyBrasilia');
    igual(formatar('2026-12-01T02:59:59.999Z', 'diaISO'), '2026-11-30');
    igual(formatar('2026-12-01T02:59:59.999Z', 'data'), '30/11/2026');
    igual(formatar('2026-12-01T02:59:59.999Z', 'hora'), '23:59');
    igual(formatar('2026-12-01T03:00:00.000Z', 'diaISO'), '2026-12-01');
    igual(formatar('2026-12-01T03:00:00.000Z', 'hora'), '00:00');
    igual(formatar('2026-12-01', 'data'), '01/12/2026');
  });

  grupo('Login e sessão');
  let T;
  teste('login do admin', () => { const r = api('orgaLogin', 'admin', SENHA_ADMIN); T = r.token; igual(r.usuario.perfil, 'administrador'); verdade(/^[a-f0-9]{64}$/.test(T), 'formato do token'); });
  teste('login aceita maiúsculas/espaços no usuário', () => verdade(api('orgaLogin', '  ADMIN ', SENHA_ADMIN).token));
  teste('senha errada é recusada', () => falha(() => api('orgaLogin', 'admin', 'errada-errada'), 'invalidos'));
  teste('usuário inexistente dá a mesma mensagem', () => falha(() => api('orgaLogin', 'fantasma', SENHA_ADMIN), 'invalidos'));
  teste('token forjado é recusado', () => falha(() => api('orgaMeuPerfil', 'f'.repeat(64)), 'expirada'));
  teste('token mal formado é recusado', () => falha(() => api('orgaMeuPerfil', 'abc'), 'invalida'));
  teste('perfil retorna permissões', () => verdade(api('orgaMeuPerfil', T).permissoes.includes('usuarios.gerir')));
  teste('funções privadas (_) bloqueadas', () => falha(() => api('orgaRows_', 'Org_Usuarios'), 'privada'));

  grupo('Usuários e permissões');
  let maria, TM;
  teste('admin cadastra colaboradora', () => { maria = api('orgCadastrarUsuario', T, { usuario: 'maria.silva', nome: 'Maria Silva', senha: 'Senha-Maria-123', perfil: 'colaborador' }); igual(maria.login, 'maria.silva'); });
  teste('login duplicado recusado', () => falha(() => api('orgCadastrarUsuario', T, { usuario: 'maria.silva', nome: 'X', senha: 'Senha-Maria-123', perfil: 'colaborador' }), 'ja cadastrado'));
  teste('senha curta recusada', () => falha(() => api('orgCadastrarUsuario', T, { usuario: 'joao', nome: 'João', senha: 'curta', perfil: 'colaborador' }), '12'));
  teste('perfil "coordenacao" vira "coordenador"', () => {
    api('orgCadastrarUsuario', T, { usuario: 'carla', nome: 'Carla', senha: 'Senha-Carla-123', perfil: 'coordenacao' });
    igual(api('orgListarUsuarios', T).find(u => u.usuario === 'carla').perfil, 'coordenador');
  });
  teste('colaboradora entra', () => { TM = api('orgaLogin', 'maria.silva', 'Senha-Maria-123').token; verdade(TM); });
  teste('colaboradora NÃO lista usuários', () => falha(() => api('orgListarUsuarios', TM), 'Permissao'));
  teste('colaboradora NÃO cria operadora', () => falha(() => api('dxSalvarOperadora', TM, { nome: 'X', sigla: 'X' }), 'Permissao'));
  teste('admin não redefine a própria senha', () => falha(() => api('orgAdminRedefinirSenha', T, api('orgaMeuPerfil', T).id, 'Nova-Senha-12345'), 'outro administrador'));
  teste('admin não remove o próprio acesso', () => falha(() => api('orgaAtualizarUsuario', T, api('orgaMeuPerfil', T).id, { perfil: 'colaborador' }), 'proprio'));
  teste('redefinir senha revoga sessões da usuária', () => {
    api('orgAdminRedefinirSenha', T, maria.id, 'Nova-Senha-Maria1');
    falha(() => api('orgaMeuPerfil', TM), 'expirada');
    TM = api('orgaLogin', 'maria.silva', 'Nova-Senha-Maria1').token;
  });
  teste('desativar bloqueia login', () => {
    api('orgDefinirAtivo', T, maria.id, false);
    falha(() => api('orgaLogin', 'maria.silva', 'Nova-Senha-Maria1'), 'invalidos');
    api('orgDefinirAtivo', T, maria.id, true);
    TM = api('orgaLogin', 'maria.silva', 'Nova-Senha-Maria1').token;
  });
  teste('trocar perfil para supervisor', () => { api('orgaAtualizarUsuario', T, maria.id, { perfil: 'supervisor' }); igual(api('orgListarUsuarios', T).find(u => u.id === maria.id).perfil, 'supervisor'); TM = api('orgaLogin', 'maria.silva', 'Nova-Senha-Maria1').token; });
  teste('permissão individual informa que não é suportada', () => falha(() => api('orgConcederPermissao', T, maria.id, 'agenda', {}), 'Permissões individuais'));

  grupo('DETRAF — operadoras e registros');
  let OP;
  teste('admin cria operadora', () => { OP = api('dxSalvarOperadora', T, { nome: 'Operadora Alfa', sigla: 'alf', tipo: 'Parceira', encontro_regra: 'Obrigatorio', codigos: 'a1 ; b2', motivo: 'teste' }).id; verdade(OP); });
  teste('sigla normalizada e códigos formatados', () => { const o = api('dxCarregar', T).operadoras.find(x => x.id === OP); igual(o.sigla, 'ALF'); igual(o.codigos, 'A1, B2'); });
  teste('operadora/sigla duplicada recusada', () => falha(() => api('dxSalvarOperadora', T, { nome: 'Outra', sigla: 'ALF' }), 'já cadastrada'));
  teste('injeção de fórmula na planilha é neutralizada', () => {
    const id = api('dxSalvarOperadora', T, { nome: '=HYPERLINK("x")', sigla: 'INJ' }).id;
    verdade(String(api('dxCarregar', T).operadoras.find(x => x.id === id).nome).startsWith("'="));
  });
  let FIN;
  teste('financeiro aceita "1.234,56"', () => { FIN = api('dxSalvarRegistro', TM, 'financeiro', { operadora_id: OP, competencia: '2026-10', natureza: 'PAGAR', valor: '1.234,56', status: 'PENDENTE' }).id; igual(api('dxCarregar', T).financeiro.find(f => f.id === FIN).valor, 1234.56); });
  teste('competência inválida recusada', () => falha(() => api('dxSalvarRegistro', TM, 'financeiro', { operadora_id: OP, competencia: '2026-13', natureza: 'PAGAR', valor: 1 }), 'AAAA-MM'));
  teste('valor negativo recusado', () => falha(() => api('dxSalvarRegistro', TM, 'financeiro', { operadora_id: OP, competencia: '2026-10', natureza: 'PAGAR', valor: -5 }), 'inválido'));
  teste('baixa exige data', () => falha(() => api('dxSalvarRegistro', TM, 'financeiro', { id: FIN, operadora_id: OP, competencia: '2026-10', natureza: 'PAGAR', valor: 1, status: 'BAIXADO' }), 'data da baixa'));
  teste('edição registra histórico campo a campo', () => {
    api('dxSalvarRegistro', TM, 'financeiro', { id: FIN, operadora_id: OP, competencia: '2026-10', natureza: 'PAGAR', valor: '2000', status: 'PENDENTE', motivo_alteracao: 'reajuste' });
    const h = api('dxCarregar', T).historico.find(x => x.registro_id === FIN && x.campo === 'valor' && x.acao === 'EDITAR');
    verdade(h, 'histórico ausente'); igual(String(h.antes), '1234.56'); igual(String(h.depois), '2000'); igual(h.motivo, 'reajuste');
  });
  teste('conciliação calcula diferença', () => { const id = api('dxSalvarRegistro', TM, 'conciliacoes', { operadora_id: OP, competencia: '2026-10', valor_enviado: '100', valor_recebido: '80,50', valor_acordado: '90' }).id; igual(api('dxCarregar', T).conciliacoes.find(c => c.id === id).diferenca, 19.5); });
  teste('competência duplicada por operadora recusada', () => {
    api('dxSalvarRegistro', TM, 'competencias', { operadora_id: OP, competencia: '2026-09' });
    falha(() => api('dxSalvarRegistro', TM, 'competencias', { operadora_id: OP, competencia: '2026-09' }), 'já cadastrada');
  });
  teste('pendência resolvida exige resolução', () => falha(() => api('dxSalvarRegistro', TM, 'pendencias', { operadora_id: OP, competencia: '2026-10', descricao: 'x', status: 'RESOLVIDA' }), 'resolvida'));
  teste('contestação exige motivo', () => falha(() => api('dxSalvarRegistro', TM, 'contestacoes', { operadora_id: OP, competencia: '2026-10', valor_contestado: 1 }), 'motivo'));
  teste('dashboard de gestão soma corretamente', () => { const d = api('dtGestaoDashboard', T, { operadoraId: OP }); igual(d.totalPagar, 2000); igual(typeof d.totalConciliacoes, 'number'); });

  grupo('DETRAF — documentos');
  const b64 = s => Buffer.from(s).toString('base64');
  teste('referências externas e arquivos ausentes ficam fora da plataforma', () => {
    const digest = 'a'.repeat(64);
    for (const [id, drive_id] of [['doc-externo', 'drive_externo_exemplo'], ['doc-ausente', 'arquivo_local_' + 'b'.repeat(32)]]) {
      chamar('dxAnexar_', ['Documentos', { id, drive_id, hash_sha256: digest, operadora: OP,
        competencia: '2026-10', tipo: 'NF_RECEBIDA', nome_original: 'externo.csv' }], { permitirPrivada: true });
      falha(() => baixarDocumentoLocal(T, id), 'não encontrado');
      falha(() => api('dxRegistrarConferencia', TM, id, true), 'não encontrado');
      verdade(!api('dxCarregar', T).documentos.some(doc => doc.id === id));
    }
    const checagem = api('dxConferenciaDocumental', T, OP, '2026-10');
    igual(checagem.find(doc => doc.tipo === 'NF_RECEBIDA').status, 'PENDENTE');
    verdade(!paginaInicial().includes('drive.google.com'));
    const banco = abrirBanco();
    try {
      const externos = banco.sql(`SELECT 1 FROM ateky_analise.documentos_por_competencia
        WHERE operadora_id = ? AND competencia = ? AND tipo = ?`).get(OP, '2026-10', 'NF_RECEBIDA');
      igual(externos, undefined);
    } finally { banco.fechar(); }
  });
  teste('upload de CSV', () => igual(api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10', tipo: 'DETRAF_RECEBIDO', nome: 'det.csv', base64: b64('a;b\n1;2') }).status, 'AGUARDANDO_LEITURA'));
  teste('dashboard atualiza o total documental após importação e conferência', () => {
    const resumo = () => api('dxCarregar', T).resumoDocumentos.find(r => r.operadora === OP && r.competencia === '2026-10');
    const { id } = api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10',
      tipo: 'COMPROVANTE', nome: 'dashboard.csv', base64: b64('valor\n10') });
    igual(resumo().total, 2);
    igual(resumo().aguardando, 2);
    api('dxRegistrarConferencia', TM, id, true);
    igual(resumo().total, 2);
    igual(resumo().aguardando, 1);
  });
  teste('cobranças recebidas e emitidas guardam suas referências e comprovantes', () => {
    const doc = api('dxCarregar', T).documentos.find(r => r.nome_original === 'det.csv');
    const dados = { operadora_id: OP, competencia: '2026-10', valor: '123,45', data_emissao: '2026-11-02' };
    const recebida = api('dxSalvarRegistro', TM, 'financeiro', {
      ...dados, natureza: 'PAGAR', documento_id: doc.id, referencia_cobranca: 'NF-101',
      protocolo: 'OP-20', contato_cobranca: 'Contas a receber'
    }).id;
    const emitida = api('dxSalvarRegistro', TM, 'financeiro', {
      ...dados, natureza: 'RECEBER', referencia_cobranca: 'NF-202'
    }).id;
    const lista = api('dxCarregar', T).financeiro;
    const pagar = lista.find(r => r.id === recebida), receber = lista.find(r => r.id === emitida);
    igual(pagar.natureza, 'PAGAR');
    igual(pagar.documento_id, doc.id);
    igual(pagar.protocolo, 'OP-20');
    igual(pagar.contato_cobranca, 'Contas a receber');
    igual(receber.natureza, 'RECEBER');
    igual(receber.referencia_cobranca, 'NF-202');
    igual(receber.data_emissao, '2026-11-02');
    falha(() => api('dxSalvarRegistro', TM, 'financeiro', {
      ...dados, natureza: 'PAGAR', competencia: '2026-09', documento_id: doc.id
    }), 'mesma operadora e competência');
    api('dxSalvarRegistro', TM, 'financeiro', {
      ...dados, id: recebida, natureza: 'PAGAR', status: 'BAIXADO', data_baixa: '2026-11-09'
    });
    const baixada = api('dxCarregar', T).financeiro.find(r => r.id === recebida);
    igual(baixada.documento_id, doc.id);
    igual(baixada.referencia_cobranca, 'NF-101');
    igual(baixada.status, 'BAIXADO');
  });
  teste('mesmo arquivo duplicado recusado', () => falha(() => api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10', tipo: 'DETRAF_RECEBIDO', nome: 'det2.csv', base64: b64('a;b\n1;2') }), 'já cadastrado'));
  teste('extensão proibida recusada (.exe)', () => falha(() => api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10', tipo: 'OUTRO', nome: 'virus.exe', base64: b64('x') }), 'Formato'));
  teste('base64 inválido recusado', () => falha(() => api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10', tipo: 'OUTRO', nome: 'a.csv', base64: '<<script>>' }), 'inválido'));
  teste('arquivo vazio recusado', () => falha(() => api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-10', tipo: 'OUTRO', nome: 'a.csv', base64: '' }), 'vazio'));
  teste('operadora inativa não recebe upload', () => {
    api('dxAtivarOperadora', T, OP, false, 'teste');
    falha(() => api('dxEnviarDocumento', TM, { operadora_id: OP, competencia: '2026-11', tipo: 'OUTRO', nome: 'z.csv', base64: b64('z') }), 'inativa');
    api('dxAtivarOperadora', T, OP, true, 'teste');
  });
  teste('conferência marca DETRAF_RECEBIDO como ARQUIVADO', () => {
    const checagem = api('dxConferenciaDocumental', T, OP, '2026-10');
    igual(checagem.find(x => x.tipo === 'DETRAF_RECEBIDO').status, 'ARQUIVADO');
    igual(checagem.find(x => x.tipo === 'NF_RECEBIDA').status, 'PENDENTE');
    falha(() => api('dxConferenciaDocumental', T, OP, '2026-13'), 'Competência');
  });
  teste('download local devolve o original e exige sessão', () => {
    const doc = api('dxCarregar', T).documentos.find(x => x.nome_original === 'det.csv');
    const arquivo = baixarDocumentoLocal(T, doc.id);
    igual(arquivo.nome, 'det.csv');
    igual(arquivo.base64, b64('a;b\n1;2'));
    falha(() => baixarDocumentoLocal('', doc.id), 'Sessao invalida');
  });
  teste('conferência manual registra a alteração e pode ser reaberta', () => {
    const doc = api('dxCarregar', T).documentos.find(x => x.nome_original === 'det.csv');
    igual(api('dxRegistrarConferencia', TM, doc.id, true).status, 'CONFERIDO');
    igual(api('dxCarregar', T).documentos.find(x => x.id === doc.id).status, 'CONFERIDO');
    const alteracao = api('dxCarregar', T).historico.find(x => x.registro_id === doc.id && x.depois === 'CONFERIDO');
    igual(alteracao.operadora_id, OP);
    igual(alteracao.competencia, '2026-10');
    igual(api('dxRegistrarConferencia', TM, doc.id, false).status, 'AGUARDANDO_LEITURA');
  });
  teste('análise SQL separa os dois sentidos e acompanha conferência e histórico', () => {
    const banco = abrirBanco();
    try {
      const cobrancas = banco.sql(`SELECT natureza, status, valor_total
        FROM ateky_analise.cobrancas_por_competencia WHERE operadora_id = ? AND competencia = ?`)
        .all(OP, '2026-10');
      igual(cobrancas.find(r => r.natureza === 'PAGAR' && r.status === 'PENDENTE')?.valor_total, '2000');
      igual(cobrancas.find(r => r.natureza === 'RECEBER' && r.status === 'PENDENTE')?.valor_total, '123.45');
      const documentos = banco.sql(`SELECT documentos FROM ateky_analise.documentos_por_competencia
        WHERE operadora_id = ? AND competencia = ? AND status = ?`).get(OP, '2026-10', 'AGUARDANDO_LEITURA');
      igual(documentos?.documentos, '1');
      verdade(banco.sql(`SELECT 1 FROM ateky_analise.alteracoes_por_entidade
        WHERE entidade = ? AND competencia = ? AND acao = ?`).get('Documentos', '2026-10', 'EDITAR'));
    } finally { banco.fechar(); }
  });

  grupo('DETRAF — leitura automática');
  const nf = txt => ({ nome: 'dados.csv', base64: b64(txt) });
  const nota = nf('Operadora;Competência;Tipo documento;Referência;Valor;Vencimento\nALF;11/2026;NF_ENVIADA;TESTE-AUTO;50,90;08/12/2026');
  const linhasNota = await lerDocumentoAutomatico(nota);
  teste('importação identifica operadora, mês, direção e preenche a cobrança no dashboard', () => {
    const doc = api('dxImportarDocumento', T, nota, linhasNota);
    igual(doc.status, 'PROCESSADO');
    igual(doc.operadora_id, OP);
    igual(doc.competencia, '2026-11');
    const pag = api('dxCarregar', T);
    const c = pag.financeiro.find(r => r.documento_id === doc.id);
    igual(c.natureza, 'RECEBER');
    igual(c.valor, 50.90);
    igual(c.vencimento, '2026-12-08');
    igual(pag.resumoDocumentos.find(r => r.operadora === OP && r.competencia === '2026-11').aguardando, 0);
    falha(() => api('dxImportarDocumento', T, nota, linhasNota), 'já cadastrada');
  });
  const invalido = nf('operadora;competencia;tipo_documento;referencia_cobranca;valor;status;data_baixa\n' +
    'ALF;2026-11;NF_ENVIADA;ANTES-DO-ERRO;25;PENDENTE;\n' +
    'ALF;2026-11;NF_ENVIADA;ERRO;35;BAIXADO;');
  const linhasInvalidas = await lerDocumentoAutomatico(invalido);
  teste('uma linha inválida desfaz os lançamentos e o original da importação', () => {
    const antes = api('dxCarregar', T).documentos.length;
    falha(() => api('dxImportarDocumento', T, invalido, linhasInvalidas), 'data da baixa');
    const depois = api('dxCarregar', T);
    igual(depois.documentos.length, antes);
    verdade(!depois.financeiro.some(r => r.referencia_cobranca === 'ANTES-DO-ERRO'));
  });
  const trafego = nf('CREDORA;DEVEDORA;CICLO REFERÊNCIA;PERÍODO DE TRÁFEGO;POI;TIPO RELATÓRIO;DESCRITOR;GH;' +
    'CHAMADAS;DURAÇÃO;TARIFA;VALOR LÍQUIDO;PIS/COFINS;VALOR ICMS;TOTAL(R$);ÁREA LOCAL\n' +
    'A1;PRP;202612;202611;POI1;00;LENV;N;2;250;0,005;9;0,25;0,75;10;48\n' +
    'A1;PRP;202612;202611;POI2;00;LENV;N;4;500;0,005;18;0,50;1,50;20;48');
  const linhasTrafego = await lerDocumentoAutomatico(trafego);
  teste('layout DETRAF preserva detalhes e consolida a cobrança a pagar', () => {
    falha(() => api('dxImportarDocumento', T, trafego, linhasTrafego), 'tipo Própria');
    const legado = api('dxEnviarDocumento', T, { ...trafego, operadora_id: OP, competencia: '2026-12', tipo: 'DETRAF_RECEBIDO' });
    api('dxRegistrarConferencia', T, legado.id, true);
    const pendente = api('dxReprocessarDocumento', T, legado.id, trafego, linhasTrafego);
    igual(pendente.status, 'PENDENTE_CLASSIFICACAO');
    igual(pendente.valor_identificado, 30);
    igual(api('dxTrafegoDocumento', T, legado.id).length, 2);
    igual(api('dxCarregar', T).resumoDocumentos.find(r => r.operadora === OP && r.competencia === '2026-12').centavosSemClassificacao, 3000);
    verdade(!api('dxCarregar', T).financeiro.some(r => r.documento_id === legado.id));
    api('dxSalvarOperadora', T, { nome: 'Operadora própria teste', sigla: 'PRP', tipo: 'Propria', codigos: 'PRP' });
    const doc = api('dxReprocessarDocumento', T, legado.id, trafego, linhasTrafego);
    igual(doc.id, legado.id);
    igual(doc.totais.trafego, 2);
    igual(doc.totais.financeiro, 1);
    const c = api('dxCarregar', T).financeiro.find(r => r.documento_id === doc.id);
    igual(c.natureza, 'PAGAR'); igual(c.valor, 30);
    const linhas = api('dxTrafegoDocumento', T, doc.id);
    igual(linhas[0].periodo_de_trafego, '2026-11'); igual(linhas[1].poi, 'POI2');
    igual(String(linhas[0].tarifa), '0,005');
    igual(api('dxReprocessarDocumento', T, legado.id, trafego, linhasTrafego).jaProcessado, true);
    igual(api('dxCarregar', T).financeiro.filter(r => r.documento_id === doc.id).length, 1);
    igual(api('dxCarregar', T).resumoDocumentos.find(r => r.operadora === OP && r.competencia === '2026-12').centavosSemClassificacao, 0);
  });
  teste('relatório SQL separa as alterações pela meia-noite de Brasília', () => {
    for (const instante of ['2026-12-01T02:59:59.000Z', '2026-12-01T03:00:00.000Z']) {
      chamar('dxAnexar_', ['DT2_HistoricoAlteracoes', {
        id: randomUUID(), entidade: 'TesteBrasilia', acao: 'EDITAR', data_hora: instante
      }], { permitirPrivada: true });
    }
    const banco = abrirBanco();
    try {
      const dias = banco.sql(`SELECT dia_brasilia::text AS dia FROM ateky_analise.alteracoes_por_dia_brasilia
        WHERE entidade = ? ORDER BY dia_brasilia`).all('TesteBrasilia');
      igual(dias.map(r => r.dia).join(','), '2026-11-30,2026-12-01');
    } finally { banco.fechar(); }
  });
  teste('baixa rápida registra pagamento e recebimento e impede repetição', () => {
    for (const natureza of ['PAGAR','RECEBER']) {
      const { id } = api('dxSalvarRegistro', TM, 'financeiro', { operadora_id: OP,
        competencia: '2026-12', natureza, valor: 42, descricao: 'Teste de baixa' });
      falha(() => api('dxRegistrarBaixa', TM, id, '2026-11-31'), 'Data inválida');
      igual(api('dxRegistrarBaixa', TM, id, '2026-11-30', 'Confirmado').data_baixa, '2026-11-30');
      falha(() => api('dxRegistrarBaixa', TM, id, '2026-12-01'), 'em aberto');
      const painel = api('dxCarregar', T);
      const financeiro = painel.financeiro.find(r => r.id === id);
      igual(financeiro.status, 'BAIXADO'); igual(financeiro.valor, 42); igual(financeiro.natureza, natureza);
      const log = painel.historico.find(r => r.registro_id === id && r.campo === 'data_baixa' && r.acao === 'EDITAR');
      igual(log.depois, '2026-11-30'); igual(log.motivo, 'Confirmado');
      igual(log.operadora_id, OP);
    }
  });
  grupo('Encerramento');
  teste('sair invalida a sessão', () => { api('orgaSair', T); falha(() => api('orgaMeuPerfil', T), 'expirada'); });
} finally {
  fecharBanco?.();
  try { if (criado) await admin.query('DROP DATABASE ' + nomeBanco + ' WITH (FORCE)'); }
  finally { await admin.end(); }
}

console.log(`\n${falhas.length ? '✖' : '✔'} ${ok} passaram, ${falhas.length} falharam.`);
if (falhas.length) { console.log('\nFalhas:'); falhas.forEach(f => console.log(' - ' + f.nome + ': ' + f.erro)); }
process.exit(falhas.length ? 1 : 0);
