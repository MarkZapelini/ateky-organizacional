# Ateky Organizacional — mapa do sistema

Web App em **Google Apps Script**. Login único (ORGA) + módulo DETRAF 2.0. Ambiente de TESTES.

## Linguagens
| Extensão | Linguagem | Onde roda |
|---|---|---|
| `.js` (em `src/`) | JavaScript (Apps Script, runtime V8). No editor do Google aparece como `.gs`; o `clasp` converte sozinho. | Servidor Google |
| `.css` (em `src/css/`) | CSS puro. O build embrulha em `.html` para o Apps Script | Navegador |
| `.html` | HTML + JavaScript de navegador (templates do `HtmlService`, `<?!= ?>`) | Navegador |
| `appsscript.json` | JSON, o manifesto do projeto | Configuração |
| `tools/*.mjs` | JavaScript Node.js (módulo ES) | Seu computador |
| `.md` | Markdown, a documentação e as skills | — |

## Estrutura
```
src/
  appsscript.json     manifesto
  js/   *.js          servidor (Apps Script)
  html/ *.html        telas (estrutura e scripts de navegador)
  css/  *.css         estilos (CSS puro)
dist/                 gerado por npm run build: versão para o Apps Script (css vira .html)
tools/                verificador, testes, emulador local, túnel
```
No Apps Script a pasta faz parte do nome: telas são `'html/Org_Index'`, estilos são `'css/Org_Tema_Global'` (no Google vira `css/Org_Tema_Global.html`, gerado pelo build).

## Arquivos
**Entrada:** `js/Org_Main.js` (`doGet`) → `html/Org_Index.html` (inclui no <head> `css/Org_Base`, `css/Org_Tema_Global`, `css/Org_Detraf` e no corpo `html/Org_Detraf_Interface`).

| Arquivo | Função |
|---|---|
| `Orga_Core.js` | Configuração `ORGA`, base, hash, validações e permissões por perfil |
| `Orga_Auth.js` | Login, sessão, perfil, sair e revogar sessões |
| `Orga_Usuarios.js` | Cadastro, edição e senha de usuários |
| `Orga_Instalacao.js` | `orgaInstalarAuth`, primeiro administrador |
| `Org_Permissoes.js` | Ponte da tela de administração para o ORGA; setores ainda bloqueados |
| `Org_Ponte.js` | `orgLogin` / `orgMe` / `orgSair` (nomes antigos) |
| `Dt2_Base.js` | Configuração `DT2`, acesso à planilha DETRAF e auditoria |
| `Dt2_Instalacao.js` | `dt2Instalar` e diagnósticos |
| `Dt2_Autorizacao.js` | `dt2Autorizar_`, que usa a sessão ORGA |
| `Dt2_Operadoras.js` / `Dt2_Documentos.js` / `Dt2_Conferencia.js` / `Dt2_Compatibilidade.js` | API dt2 (versão anterior; a tela atual usa `dx*`) |
| `Dt_Gestao.js` | Abas de conciliações, financeiro, contestações e pendências; `dtGestaoInstalar` |
| `Dx_Nucleo.js` | **Backend da tela DETRAF**: `dxCarregar`, `dxSalvar*`, `dxEnviarDocumento` e histórico por campo |
| `Org_Detraf_Integracao.js` / `Org_Dt_Api.js` | APIs complementares (sem uso na tela atual) |
| `Org_Index.html` | Login, menu, administração |
| `Org_Detraf_Interface.html` | Tela DETRAF completa (`window.dtInicializar`) |
| `css/Org_Base.css` | CSS base (layout) |
| `css/Org_Tema_Global.css` | Tema escuro, animações, login, ícone |
| `css/Org_Detraf.css` | Estilos do painel DETRAF |
| `css/Org_Tema_Academy.css` | Tema alternativo (não incluído) |

`_legado/`: base antiga (`ORG_TABS`), sem uso. `_exemplos/`: trechos de referência, fora do projeto.

## Instalação (no editor do Apps Script, nesta ordem)
1. `orgaInstalarAuth()`
2. Propriedades de script: `ORGA_BOOTSTRAP_SECRET` (32+ caracteres), `ORGA_BOOT_LOGIN`, `ORGA_BOOT_NOME`, `ORGA_BOOT_EMAIL`, `ORGA_BOOT_SENHA` (12+) → `orgaBootstrapPeloEditor()`
3. `dt2Instalar()` → `dtGestaoInstalar()` → `dxInstalarComplementos()`
4. Implantar como App da Web.

## Comandos
| Comando | Faz |
|---|---|
| `npm run verificar` | Checagem estática (sintaxe, duplicadas, funções ausentes, includes) |
| `npm test` | Testes automáticos num banco PostgreSQL descartável |
| `npm run build` | Gera `dist/` para enviar ao Apps Script (clasp rootDir = dist) |
| `npm run local:instalar` / `npm run local` | Base e servidor locais em http://localhost:8080 |
| `tools/tunel-cloudflare.bat` | Publica o servidor local via Cloudflare (o usuário executa) |

O servidor usa PostgreSQL para usuários, sessões, registros, histórico e arquivos originais.
O schema SQL, a análise e os comandos de atualização e migração ficam em [backend/](backend/README.md).

## Regras
- Antes de entregar ou fazer commit: `npm run verificar` com 0 erros **e** `npm test` com 0 falhas.
- Skills: `ateky-analisar` (encaixar código novo), `ateky-testar` (rodar e interpretar testes), `ateky-prevencao` (checklist para não repetir erros — usar antes de qualquer mudança), `ateky-erros` (diagnosticar e registrar a lição em `docs/ERROS_CONHECIDOS.md`), `auditor-projetos-tecnicos` (auditoria de projetos FTTH/telecom).
- Funções com `_` no final são privadas e não podem ser chamadas pelo `google.script.run`.
