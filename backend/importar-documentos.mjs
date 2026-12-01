import { parse } from 'csv-parse/sync';
import lerPlanilhas from 'read-excel-file/node';
import { zipSync } from 'fflate';
import { Open } from 'unzipper-esm';

const limiteArquivo = 8 * 1024 * 1024;
const limiteLinhas = 500;
const aliases = {
  sigla: 'operadora', codigo_detraf: 'operadora', mes_referencia: 'competencia',
  tipo_arquivo: 'tipo_documento', tipo_registro: 'registro',
  referencia: 'referencia_cobranca', valor_total: 'valor'
};
const chave = valor => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const vazio = valor => valor == null || (typeof valor === 'string' && !valor.trim());
const colunasDetraf = [
  'credora', 'devedora', 'ciclo_referencia', 'periodo_de_trafego', 'poi', 'tipo_relatorio', 'descritor',
  'gh', 'chamadas', 'duracao', 'tarifa', 'valor_liquido', 'pis_cofins', 'valor_icms', 'total_r', 'area_local'
];

function completarEnderecos(xml) {
  let linha = 0, coluna = 0;
  return xml.replace(/<(?:[\w.-]+:)?(row|c)(?=\s|\/?>)[^>]*>/g, (tag, tipo) => {
    const endereco = /\sr=(?:"([^"]+)"|'([^']+)')/.exec(tag);
    const atual = endereco?.[1] ?? endereco?.[2];
    if (tipo === 'row') {
      linha = atual ? Number(atual) : linha + 1;
      if (!Number.isInteger(linha) || linha < 1 || linha > 1000) throw Error('Posição de linha fora do limite.');
      coluna = 0;
      return tag;
    }
    if (atual) {
      if (!/^[A-Z]{1,2}[1-9]\d{0,3}$/.test(atual) || Number(atual.replace(/^[A-Z]+/, '')) > 1000) {
        throw Error('Endereço de célula fora do limite.');
      }
      coluna = [...atual.replace(/\d/g, '')].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0);
    } else coluna++;
    if (coluna > 48) throw Error('A planilha excede o limite de 48 colunas.');
    if (atual) return tag;
    let letras = '';
    for (let n = coluna; n > 0; n = Math.floor((n - 1) / 26)) letras = String.fromCharCode(65 + ((n - 1) % 26)) + letras;
    return tag.replace(/\s*(\/?>)$/, ' r="' + letras + linha + '"$1');
  });
}

export async function lerXlsxAteky(bytes) {
  const { files } = await Open.buffer(bytes);
  const entradas = Object.create(null);
  let total = 0;
  if (files.length > 128) throw Error('O XLSX contém arquivos internos demais.');
  for (const parte of files) {
    if (parte.type === 'Directory') continue;
    if (!/^[\w./[\]-]+$/.test(parte.path) || parte.path.split('/').includes('..') || Object.hasOwn(entradas, parte.path)) {
      throw Error('Estrutura interna do XLSX inválida.');
    }
    const blocos = [];
    for await (const bloco of parte.stream()) {
      total += bloco.length;
      if (total > 32 * 1024 * 1024) throw Error('O XLSX descompactado excede 32 MB.');
      blocos.push(bloco);
    }
    const buffer = Buffer.concat(blocos);
    entradas[parte.path] = /^xl\/worksheets\/[^/]+\.xml$/i.test(parte.path)
      ? Buffer.from(completarEnderecos(buffer.toString('utf8'))) : buffer;
  }
  return lerPlanilhas(Buffer.from(zipSync(entradas, { level: 0 })));
}

function lerTexto(bytes) {
  let texto;
  try { texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { texto = new TextDecoder('windows-1252').decode(bytes); }
  const primeira = texto.trimStart().split(/\r?\n/, 1)[0];
  const delimiter = primeira.includes(';') ? ';' : primeira.includes('\t') ? '\t' : ',';
  return parse(texto, { bom: true, delimiter, skip_empty_lines: true, trim: true,
    max_record_size: 32768, to: limiteLinhas + 2 });
}

function linhasDaTabela(tabela, aba) {
  const cabecalho = tabela.findIndex(linha => linha.some(valor => !vazio(valor)));
  if (cabecalho === -1) return [];
  const nomes = tabela[cabecalho].map(valor => {
    const nome = chave(valor);
    return Object.hasOwn(aliases, nome) ? aliases[nome] : nome;
  });
  if (nomes.length > 48 || new Set(nomes.filter(Boolean)).size !== nomes.filter(Boolean).length) {
    throw Error('O cabeçalho tem colunas repetidas ou excede 48 colunas.');
  }
  const detraf = colunasDetraf.every(nome => nomes.includes(nome));
  if (!detraf && !['operadora', 'competencia', 'tipo_documento'].every(nome => nomes.includes(nome))) {
    throw Error('O cabeçalho precisa ter operadora, competência e tipo_documento.');
  }
  const linhas = [];
  for (let i = cabecalho + 1; i < tabela.length; i++) {
    const linha = tabela[i];
    if (linha.every(vazio)) continue;
    const campos = {};
    for (let j = 0; j < linha.length; j++) {
      const v = linha[j];
      if (vazio(v)) continue;
      if (!nomes[j]) throw Error((aba ? aba + ', ' : '') + 'linha ' + (i + 1) + ' tem valor sem cabeçalho.');
      if (typeof v === 'string' && v.length > 2000) throw Error('Uma célula ultrapassa 2.000 caracteres.');
      const valor = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === 'string' ? v.trim() : v;
      Object.defineProperty(campos, nomes[j], {value: valor, enumerable: true});
    }
    linhas.push({ campos, detraf, origem: (aba ? aba + ', linha ' : 'Linha ') + (i + 1) });
  }
  return linhas;
}

export async function lerDocumentoAutomatico(dados) {
  if (!dados || typeof dados.nome !== 'string' || typeof dados.base64 !== 'string' ||
      dados.base64.length > Math.ceil(limiteArquivo / 3) * 4 ||
      dados.base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(dados.base64)) {
    throw Error('Arquivo inválido ou maior que 8 MB.');
  }
  const bytes = Buffer.from(dados.base64, 'base64');
  if (!bytes.length || bytes.length > limiteArquivo) throw Error('Arquivo vazio ou maior que 8 MB.');
  const ext = /\.([a-z0-9]+)$/i.exec(dados.nome)?.[1].toLowerCase();
  if (!['csv','txt','xlsx'].includes(ext)) throw Error('A leitura automática aceita CSV, TXT tabular e XLSX no modelo Ateky.');
  let tabelas;
  try {
    tabelas = ext === 'xlsx' ? await lerXlsxAteky(bytes) : [{ data: lerTexto(bytes) }];
  } catch {
    throw Error('Não foi possível ler o arquivo. Confira o formato e o modelo de importação.');
  }
  const assinaturas = new Set();
  const linhas = tabelas.flatMap(t => {
    const registros = linhasDaTabela(t.data, t.sheet);
    if (!registros[0]?.detraf) return registros;
    const assinatura = JSON.stringify(t.data);
    if (assinaturas.has(assinatura)) return [];
    assinaturas.add(assinatura);
    return registros;
  });
  if (!linhas.length) throw Error('O arquivo não contém linhas de dados.');
  if (linhas.length > limiteLinhas) throw Error('Limite de 500 registros por arquivo.');
  return linhas;
}
