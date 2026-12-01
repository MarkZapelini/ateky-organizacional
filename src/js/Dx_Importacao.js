const DX_IMPORTACAO = {
  financeiro: {
    campos: ['natureza', 'descricao', 'valor', 'vencimento', 'status', 'data_baixa', 'observacao',
      'referencia_cobranca', 'data_emissao', 'protocolo', 'contato_cobranca'],
    obrigatorios: ['referencia_cobranca', 'valor']
  },
  conciliacoes: {
    campos: ['valor_enviado', 'valor_recebido', 'valor_acordado', 'status', 'observacao'],
    obrigatorios: ['valor_enviado', 'valor_recebido', 'valor_acordado']
  },
  competencias: {
    campos: ['status', 'proxima_acao', 'prazo', 'responsavel', 'observacao'], obrigatorios: []
  },
  contestacoes: {
    campos: ['motivo', 'valor_contestado', 'tipo_retencao', 'status', 'cdr_enviado', 'resposta_operadora',
      'retificacao_confirmada', 'vencimento', 'ultimo_contato', 'proximo_retorno', 'observacao'],
    obrigatorios: ['motivo', 'valor_contestado']
  },
  pendencias: {
    campos: ['origem', 'descricao', 'responsavel', 'prazo', 'status', 'resolucao'], obrigatorios: ['descricao']
  },
  documentos: { campos: [], obrigatorios: [] }
};
const DX_TRAF_COLUNAS = [
  'credora', 'devedora', 'ciclo_referencia', 'periodo_de_trafego', 'poi', 'tipo_relatorio', 'descritor',
  'gh', 'chamadas', 'duracao', 'tarifa', 'valor_liquido', 'pis_cofins', 'valor_icms', 'total_r', 'area_local'
];

function dxNormalizarImportacao_(valor) {
  return String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
}

function dxChaveImportacao_(valor) {
  return dxNormalizarImportacao_(valor).replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function dxDataImportacao_(valor, mes) {
  let texto = String(valor);
  if (mes) {
    texto = texto.replace(/^(\d{2})\/(\d{4})$/, '$2-$1');
    if (/^\d{4}-\d{2}-01$/.test(texto)) texto = texto.slice(0, 7);
    return dxComp_(texto);
  }
  texto = texto.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1');
  const data = new Date(texto + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || !Number.isFinite(data.getTime()) || data.toISOString().slice(0, 10) !== texto) {
    throw Error('Data inválida. Use AAAA-MM-DD ou DD/MM/AAAA.');
  }
  return texto;
}

function dxCampoImportacao_(campo, valor) {
  if (campo.startsWith('valor')) {
    const moeda = String(valor).replace(/\s|R\$/g, '');
    if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+,\d{1,2})$/.test(moeda)) {
      throw Error('Valor inválido em ' + campo + '.');
    }
    return dxValor_(moeda);
  }
  if (['prazo', 'vencimento', 'ultimo_contato', 'proximo_retorno'].includes(campo) || campo.startsWith('data_')) {
    return dxDataImportacao_(valor, false);
  }
  if (['cdr_enviado', 'retificacao_confirmada'].includes(campo)) {
    const chave = dxChaveImportacao_(valor);
    if (['SIM', 'TRUE', '1'].includes(chave)) return true;
    if (['NAO', 'FALSE', '0'].includes(chave)) return false;
    throw Error('Use sim ou não em ' + campo + '.');
  }
  if (['natureza', 'status', 'tipo_retencao'].includes(campo)) return dxChaveImportacao_(valor);
  return valor;
}

function dxLinhaImportada_(linha, operadoras) {
  const { campos } = linha;
  const identificador = dxNormalizarImportacao_(campos.operadora);
  const encontradas = operadoras.filter(op => identificador &&
    [op.id, op.nome, op.sigla, ...String(op.codigos || '').split(',')]
      .some(valor => dxNormalizarImportacao_(valor) === identificador));
  if (encontradas.length !== 1) throw Error('Operadora ausente, desconhecida ou ambígua.');
  const op = encontradas[0], competencia = dxDataImportacao_(campos.competencia, true);
  const tipo = dxChaveImportacao_(campos.tipo_documento);
  if (!DT2.tipos.includes(tipo)) throw Error('Tipo de documento inválido.');
  const direcaoNF = { NF_RECEBIDA: 'PAGAR', NF_ENVIADA: 'RECEBER' }[tipo];
  const destinos = {
    FINANCEIRO: 'financeiro', CONCILIACAO: 'conciliacoes', COMPETENCIA: 'competencias',
    CONTESTACAO: 'contestacoes', PENDENCIA: 'pendencias', DOCUMENTO: 'documentos'
  };
  const informado = dxChaveImportacao_(campos.registro);
  const destino = destinos[informado] || (!informado && direcaoNF ? 'financeiro' : '');
  if (!destino) throw Error('Identifique o destino na coluna registro.');
  const esquema = DX_IMPORTACAO[destino];
  const permitidos = ['operadora', 'competencia', 'tipo_documento', 'registro', ...esquema.campos];
  const desconhecidos = Object.keys(campos).filter(k => !permitidos.includes(k));
  if (desconhecidos.length) throw Error('Campos sem destino: ' + desconhecidos.join(', ') + '.');
  const faltam = esquema.obrigatorios.filter(k => campos[k] == null || campos[k] === '');
  if (faltam.length) throw Error('Campos obrigatórios: ' + faltam.join(', ') + '.');
  const registro = { operadora_id: op.id, competencia };
  for (const k of esquema.campos) {
    if (Object.prototype.hasOwnProperty.call(campos, k)) registro[k] = dxCampoImportacao_(k, campos[k]);
  }
  if (destino === 'financeiro') {
    if (direcaoNF && registro.natureza && registro.natureza !== direcaoNF) throw Error('Natureza incompatível com o tipo da nota fiscal.');
    registro.natureza = registro.natureza || direcaoNF;
    if (!['PAGAR', 'RECEBER'].includes(registro.natureza)) throw Error('Informe a natureza PAGAR ou RECEBER.');
  }
  return { destino, tipo, registro };
}

function dxDadosTrafego_(linha) {
  const { campos } = linha;
  const codigo = valor => dxNormalizarImportacao_(valor).replace(/^0+(?=\d+$)/, '');
  const credora = codigo(campos.credora), devedora = codigo(campos.devedora);
  if (!credora || !devedora || credora === devedora) throw Error('Credora e devedora precisam ter códigos DETRAF distintos.');
  const lerMes = valor => dxDataImportacao_(String(valor).replace(/^(\d{4})(\d{2})$/, '$1-$2'), true);
  const ciclo = lerMes(campos.ciclo_referencia), periodo = lerMes(campos.periodo_de_trafego);
  const naoMapeados = Object.keys(campos).filter(k => !DX_TRAF_COLUNAS.includes(k));
  if (naoMapeados.length) throw Error('Colunas DETRAF sem destino: ' + naoMapeados.join(', ') + '.');
  if (campos.total_r == null || campos.total_r === '') throw Error('Informe o total em reais.');
  const valor = dxCampoImportacao_('valor', campos.total_r);
  return { codigo, credora, devedora, ciclo, periodo, valor,
    detalhe: { ...campos, ciclo_referencia: ciclo, periodo_de_trafego: periodo, total_r: valor } };
}

function dxLinhaTrafego_(linha, operadoras) {
  const { codigo, credora, devedora, ciclo, periodo, valor, detalhe } = dxDadosTrafego_(linha);
  const corresponde = (op, c) => String(op.codigos || '').split(',').some(v => codigo(v) === c);
  const proprias = operadoras.filter(op => op.tipo === 'Propria' && dxFlag_(op.ativo));
  const ladoCredor = proprias.some(op => corresponde(op, credora)), ladoDevedor = proprias.some(op => corresponde(op, devedora));
  if (ladoCredor === ladoDevedor) {
    const erro = Error('Confirme qual código é da Ateky (' + detalhe.credora + ' ou ' + detalhe.devedora + ') e cadastre-o em Gestão de OPs com o tipo Própria.');
    erro.classificacaoDetraf = true;
    throw erro;
  }
  const parceiras = operadoras.filter(op => op.tipo !== 'Propria' && dxFlag_(op.ativo) &&
    corresponde(op, ladoCredor ? devedora : credora));
  if (parceiras.length !== 1) {
    const erro = Error('Cadastre o código DETRAF da parceira (' + (ladoCredor ? detalhe.devedora : detalhe.credora) + ') em uma única operadora ativa.');
    erro.classificacaoDetraf = true;
    throw erro;
  }
  const natureza = ladoCredor ? 'RECEBER' : 'PAGAR';
  const registro = {
    operadora_id: parceiras[0].id, competencia: ciclo, natureza, valor,
    referencia_cobranca: ['DETRAF', credora, devedora, ciclo, periodo].join('/'),
    descricao: 'Tráfego DETRAF de ' + periodo + ' · ' + detalhe.credora + ' × ' + detalhe.devedora
  };
  return { destino: 'trafego', tipo: 'DETRAF_RECEBIDO', registro, detalhe };
}

function dxPrepararColunasTrafego_() {
  dxNovaColuna_(dxAba_('Documentos'), ['linhas_trafego', 'valor_identificado', 'pendencia_importacao', 'processado_em']);
  dxNovaColuna_(dxAba_('Valores'), DX_TRAF_COLUNAS);
}

function dxDetalheImportado_(documentoId, anterior, detalhe, natureza) {
  const dados = { ...detalhe, documento_id: documentoId, data_referencia: detalhe.ciclo_referencia,
    natureza, valor: detalhe.total_r, status: natureza ? 'IMPORTADO' : 'PENDENTE_CLASSIFICACAO' };
  if (anterior) dxAtualizar_('Valores', anterior.row, dados);
  else dxAnexar_('Valores', { ...dados, id: Utilities.getUuid() });
}

function dxPendenteClassificacao_(u, doc, linhas, motivo, detalhesAnteriores) {
  const trafego = linhas.map(linha => dxDadosTrafego_(linha));
  const ciclo = trafego[0].ciclo;
  if (trafego.some(r => r.ciclo !== ciclo)) throw Error('Use arquivos separados por competência.');
  dxPrepararColunasTrafego_();
  const patch = { status: 'PENDENTE_CLASSIFICACAO', competencia: ciclo, linhas_trafego: trafego.length,
    valor_identificado: trafego.reduce((n,r) => n + Math.round(r.valor * 100), 0) / 100, pendencia_importacao: motivo };
  trafego.forEach(({ detalhe }, i) => dxDetalheImportado_(doc.id, detalhesAnteriores[i], detalhe, ''));
  dxAtualizar_('Documentos', doc.row, patch);
  dxLogMudanca_(u, 'Documentos', doc, doc, patch, 'EDITAR', 'Leitura automática do arquivo já cadastrado.');
  return { id: doc.id, operadora_id: doc.operadora, competencia: ciclo, ...patch, totais: {} };
}

function dxReprocessarDocumento(token, id, arquivo, linhas) {
  return dxImportarDocumento(token, arquivo, linhas, id);
}

function dxImportarDocumento(token, arquivo, linhas, documentoId) {
  const u = dxAcesso_(token, 'importar');
  if (!Array.isArray(linhas) || !linhas.length || linhas.length > 500) throw Error('Arquivo sem registros ou com mais de 500 linhas.');
  const operadoras = dxLinhas_('Operadoras');
  const anteriores = dxLinhas_('Financeiro');
  const existente = documentoId ? dxDocumentosPlataforma_().find(d => d.id === documentoId) : null;
  if (documentoId && !existente) throw Error('Documento não encontrado.');
  if (existente && (existente.status === 'PROCESSADO' || existente.processado_em)) {
    return { id: existente.id, operadora_id: existente.operadora, competencia: existente.competencia, status: 'PROCESSADO', totais: {}, jaProcessado: true };
  }
  if (existente && anteriores.some(r => r.documento_id === existente.id)) {
    throw Error('O documento já está vinculado ao Financeiro. Revise o lançamento existente.');
  }
  const detalhesAnteriores = existente ? dxLinhas_('Valores').filter(r =>
    r.documento_id === existente.id && r.status === 'PENDENTE_CLASSIFICACAO') : [];
  const chaveFinanceira = r => JSON.stringify([r.operadora_id, r.competencia, r.natureza,
    dxNormalizarImportacao_(dxTexto_(r.referencia_cobranca, 120))]);
  const referencias = new Set(anteriores.filter(r => r.referencia_cobranca).map(chaveFinanceira));
  const gruposTrafego = new Map();
  let pendencia;
  const itens = linhas.map(linha => {
    try {
      const item = linha.detraf ? dxLinhaTrafego_(linha, operadoras) : dxLinhaImportada_(linha, operadoras);
      if (item.destino === 'trafego') {
        const chave = chaveFinanceira(item.registro);
        const grupo = gruposTrafego.get(chave) || { ...item.registro, centavos: 0 };
        grupo.centavos += Math.round(item.registro.valor * 100);
        gruposTrafego.set(chave, grupo);
      }
      if (item.destino === 'financeiro') {
        const chave = chaveFinanceira(item.registro);
        if (referencias.has(chave)) throw Error('Cobrança com essa referência já cadastrada nesta operadora, competência e direção.');
        referencias.add(chave);
      }
      return item;
    } catch (err) {
      if (existente && err.classificacaoDetraf) { pendencia ||= err.message; return null; }
      throw Error(linha.origem + ': ' + err.message);
    }
  });
  if (pendencia) {
    if (linhas.some(r => !r.detraf)) throw Error('Separe os registros DETRAF dos registros tabulares.');
    return dxPendenteClassificacao_(u, existente, linhas, pendencia, detalhesAnteriores);
  }
  for (const chave of gruposTrafego.keys()) {
    if (referencias.has(chave)) throw Error('Já existe uma cobrança para o mesmo ciclo, período e direção do tráfego DETRAF.');
  }
  const primeiro = itens[0], { operadora_id, competencia } = primeiro.registro;
  if (itens.some(i => i.tipo !== primeiro.tipo || i.registro.operadora_id !== operadora_id || i.registro.competencia !== competencia)) {
    throw Error('Use arquivos separados por operadora, competência e tipo de documento.');
  }
  const linhasTrafego = itens.filter(i => i.destino === 'trafego').length;
  if (linhasTrafego || existente) dxPrepararColunasTrafego_();
  const valorIdentificado = linhasTrafego ? [...gruposTrafego.values()].reduce((n,r) => n+r.centavos,0)/100 : '';
  const novosCampos = { status: 'PROCESSADO', operadora: operadora_id, competencia, tipo: primeiro.tipo,
    linhas_trafego: linhasTrafego || '', valor_identificado: valorIdentificado, pendencia_importacao: '', processado_em: dxData_() };
  let doc;
  if (existente) {
    dxAtualizar_('Documentos', existente.row, novosCampos);
    dxLogMudanca_(u, 'Documentos', existente, existente, novosCampos, 'EDITAR', 'Processamento automático do arquivo já cadastrado.');
    doc = { id: existente.id, nome: existente.nome_drive, status: 'PROCESSADO' };
  } else {
    doc = dxGuardarDocumento_(u, { ...arquivo, operadora_id, competencia, tipo: primeiro.tipo }, 'PROCESSADO', linhasTrafego);
    if (linhasTrafego) {
      const linhaDoc = dxLinhas_('Documentos').find(d => d.id === doc.id);
      dxAtualizar_('Documentos', linhaDoc.row, novosCampos);
    }
  }
  const totais = {};
  let linhaTrafego = 0;
  itens.forEach(({ destino, registro }, i) => {
    if (destino === 'documentos') return;
    if (destino === 'trafego') {
      dxDetalheImportado_(doc.id, detalhesAnteriores[linhaTrafego++], itens[i].detalhe, registro.natureza);
      totais.trafego = (totais.trafego || 0) + 1;
      return;
    }
    if (destino === 'financeiro') registro.documento_id = doc.id;
    if (destino === 'pendencias') registro.referencia_id = doc.id;
    registro.motivo_alteracao = 'Importação automática do documento ' + doc.id;
    try { dxSalvarRegistro(token, destino, registro); }
    catch (err) {
      if (err.postgres) throw err;
      throw Error(linhas[i].origem + ': ' + err.message);
    }
    totais[destino] = (totais[destino] || 0) + 1;
  });
  for (const grupo of gruposTrafego.values()) {
    dxSalvarRegistro(token, 'financeiro', { ...grupo, valor: grupo.centavos / 100, documento_id: doc.id,
      motivo_alteracao: 'Tráfego importado do documento ' + doc.id });
    totais.financeiro = (totais.financeiro || 0) + 1;
  }
  return { ...doc, operadora_id, competencia, totais };
}

function dxTrafegoDocumento(token, id) {
  dxAcesso_(token, 'ler');
  if (!dxDocumentosPlataforma_().some(doc => doc.id === id)) throw Error('Documento não encontrado.');
  return dxLinhas_('Valores').filter(r => r.documento_id === id && ['IMPORTADO', 'PENDENTE_CLASSIFICACAO'].includes(r.status))
    .map(r => Object.fromEntries(DX_TRAF_COLUNAS.map(c => [c, r[c]])));
}
