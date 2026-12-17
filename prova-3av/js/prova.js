// prova.js — página inicial (instruções/identificação do aluno ou do grupo) e aplicação da prova
// Tela cheia + registro de ocorrências (com alerta sonoro) + cronômetro + trava por computador e código de acesso.
import { $, h, esc, toast, confirmar, baixar, fmtDataHora, fmtHora, fmtDuracao, logoDataUrl, cabecalhoInstitucional } from './util.js';
import { api, apiBeacon, agoraServidor } from './api.js';
import { montarQuestao, progressoQuestao, gerarArquivoProva, nomesDupla, htmlCabecalhoProva } from './render.js';
import { criarMonitor, entrarTelaCheia, sairTelaCheia } from './monitor.js';
import { desbloquearAudio, iniciarAlarme, pararAlarme } from './alarme.js';
import { obterIdentidade } from './identidade.js';

// estado da calculadora flutuante (declarado no topo: a página inicial já chama destruirCalculadora)
const CALC = { el: null, visor: null, res: null, hist: null, ans: null, historico: [] };
const CHAVE_CALC = 'prova_alg3_calc_pos';

const esperarIdentidade = () => Promise.race([obterIdentidade(), new Promise(r => setTimeout(r, 2500))]);

const app = $('#app');
const CHAVE_SESSAO = 'prova_alg3_sessao';
const INTERVALO_SALVAR = 25000;
const INTERVALO_PING = 20000;

const lerSessaoLocal = () => { try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO) || 'null'); } catch (e) { return null; } };
const gravarSessaoLocal = s => { try { localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); } catch (e) { /* ignore */ } };
const chaveBackup = id => 'prova_alg3_backup_' + id;

/* ============================================================
 *  Página inicial
 * ============================================================ */

let statusServidor = null;
let relogioLanding = null;

async function paginaInicial(msgErro) {
  destruirCalculadora();
  obterIdentidade(); // IP público e computador: vão junto com o início da prova
  document.body.classList.remove('em-prova', 'modo-sae');
  app.innerHTML = '';
  app.append(h('div', { class: 'pagina' }, h('div', { class: 'cartao' }, 'Carregando…')));
  try {
    statusServidor = await api('status', {}, { tentativas: 3 });
  } catch (e) {
    app.innerHTML = '';
    app.append(cabecalhoInstitucional(null), h('div', { class: 'pagina' }, h('div', { class: 'faixa-estado erro' }, 'Não foi possível conectar ao servidor da prova: ' + e.message),
      h('button', { class: 'btn', onclick: () => paginaInicial() }, 'Tentar novamente')));
    return;
  }
  const cfg = statusServidor.config;
  document.title = (cfg.titulo || 'Prova') + ' — ' + cfg.disciplina;
  app.innerHTML = '';
  app.append(cabecalhoInstitucional(cfg));

  const faixa = h('div', { class: 'faixa-estado info' });
  const btnIniciar = h('button', { class: 'btn grande', type: 'submit', style: { width: '100%', marginTop: '6px' } }, '▶ Iniciar prova');
  const erro = h('div', { class: 'faixa-estado erro' + (msgErro ? '' : ' oculto') }, msgErro || '');
  const campo = attrs => h('input', Object.assign({ type: 'text', autocomplete: 'off', spellcheck: 'false' }, attrs));
  // integrantes: começa com 1; "+ Adicionar colega" até o máximo configurado
  const maxInt = cfg.maxIntegrantes || 3;
  const membros = [];
  const listaMembros = h('div');
  const btnAddMembro = h('button', { type: 'button', class: 'btn sec peq', onclick: () => { addMembro(); } }, '+ Adicionar colega');
  const dicaGrupo = h('p', { class: 'pequeno mudo', style: { margin: '-4px 0 12px' } });
  function addMembro(foco = true) {
    if (membros.length >= maxInt) return;
    const m = { nome: campo({ maxlength: '80' }), mat: campo({ inputmode: 'numeric', maxlength: '20' }) };
    membros.push(m);
    desenharMembros();
    if (foco && membros.length > 1) m.nome.focus();
  }
  function desenharMembros() {
    listaMembros.innerHTML = '';
    membros.forEach((m, i) => listaMembros.append(h('div', { class: 'integrante' },
      h('div', { class: 'linha-flex' }, h('div', { class: 'rotulo-integrante' }, membros.length === 1 ? 'Aluno(a)' : (i + 1) + 'º integrante'), h('span', { class: 'espaco' }),
        i > 0 ? h('button', { type: 'button', class: 'btn fantasma peq', title: 'Remover', onclick: () => { membros.splice(i, 1); desenharMembros(); } }, '✕ remover') : null),
      h('div', { class: 'grade-campos' }, h('label', { class: 'campo' }, 'Nome completo', m.nome), h('label', { class: 'campo' }, 'Matrícula', m.mat)))));
    btnAddMembro.style.display = membros.length >= maxInt ? 'none' : '';
    dicaGrupo.textContent = membros.length === 1
      ? 'Vai fazer sozinho(a)? Pode iniciar. Em grupo, adicione os colegas (até ' + maxInt + ' pessoas). Quem chegar atrasado pode ser adicionado depois, dentro da prova.'
      : membros.length + ' integrantes. Quem chegar atrasado pode ser adicionado depois, dentro da prova.';
  }
  addMembro(false);
  const exigeCodigo = cfg.exigeCodigoAcesso !== false;
  const codigo = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '30', placeholder: exigeCodigo ? 'código informado pelo professor' : 'opcional', style: { textTransform: 'uppercase', letterSpacing: '.08em' } });
  const avisoCodigo = h('div', { class: 'pequeno aviso-codigo oculto' }, (exigeCodigo ? '🔑 O código é conferido ao iniciar. ' : '🔓 O código é conferido ao iniciar. ') + 'Com o código do SAE, abre-se a prova adaptada (individual, com tempo livre). Com o código de segunda chamada, a prova é liberada sem limite de tempo (escolha o tipo normalmente).');
  let tipoEscolhido = '';
  const tipos = h('div', { class: 'tipos' });
  const rotuloTipos = h('span', { class: 'dica' }, '— indicado pelo professor');
  const desenharTipos = () => {
    tipos.innerHTML = '';
    (cfg.tipos || ['A', 'B', 'C']).forEach(t => {
      tipos.append(h('button', { type: 'button', class: 'tipo-btn' + (t === tipoEscolhido ? ' ativo' : ''), onclick: () => { tipoEscolhido = t; desenharTipos(); } }, h('small', {}, 'Tipo'), t));
    });
  };
  codigo.addEventListener('input', () => { avisoCodigo.classList.toggle('oculto', !codigo.value.trim()); atualizarFaixa(); });
  desenharTipos();
  const blocoTipo = h('div', { class: 'campo' }, h('div', { class: 'rotulo-campo' }, 'Tipo de prova ', rotuloTipos), tipos);
  const chkConc = h('input', { type: 'checkbox' });

  const sessaoLocal = lerSessaoLocal();
  const cartaoRetomar = sessaoLocal ? h('div', { class: 'cartao', style: { borderColor: 'var(--ambar)' } },
    h('h3', {}, sessaoLocal.entregue ? 'Prova já entregue neste navegador' : 'Há uma prova em andamento neste navegador'),
    h('p', { class: 'pequeno' }, (sessaoLocal.dupla || '') + (sessaoLocal.rotuloTipo ? ' — ' + sessaoLocal.rotuloTipo : '')),
    h('div', { class: 'linha-flex' },
      h('button', { class: 'btn ambar', onclick: () => retomar(sessaoLocal) }, sessaoLocal.entregue ? 'Ver comprovante / baixar prova' : '↻ Retomar a prova'),
      h('button', { class: 'btn fantasma peq', onclick: async () => {
        if (await confirmar({ titulo: 'Esquecer esta sessão?', mensagem: 'Use apenas se este computador será usado por outro aluno. A prova continua salva no servidor e pode ser retomada informando a mesma matrícula.', ok: 'Esquecer', perigo: true })) {
          localStorage.removeItem(CHAVE_SESSAO); paginaInicial();
        }
      } }, 'Não sou/somos deste grupo'))) : null;

  app.append(h('div', { class: 'pagina' },
    h('div', { class: 'grade-2' },
      h('div', {},
        h('div', { class: 'cartao' },
          h('h1', {}, cfg.titulo || 'Avaliação'),
          h('p', { class: 'mudo', style: { marginTop: '-4px' } }, [cfg.disciplina, 'Turma ' + cfg.turma, cfg.periodo].filter(Boolean).join(' · ')),
          faixa,
          h('p', { class: 'pequeno mudo' }, 'Abertura: ', h('b', {}, fmtDataHora(cfg.inicio)), ' · Horário máximo: ', h('b', {}, fmtDataHora(cfg.fim))),
          h('h3', { style: { marginTop: '18px' } }, 'Instruções'),
          h('ul', { class: 'regras' }, ...(cfg.instrucoes || []).map((r, i) => h('li', { 'data-i': String(i + 1), html: r })))),
        h('div', { class: 'linha-flex' }, h('a', { class: 'btn sec', href: 'resultado.html' }, '📝 Consultar resultado'))),
      h('div', {},
        cartaoRetomar,
        h('form', { class: 'cartao', onsubmit: e => { e.preventDefault(); iniciar(); } },
          h('h2', {}, 'Identificação'),
          listaMembros,
          maxInt > 1 ? h('div', { style: { marginBottom: '6px' } }, btnAddMembro) : null,
          maxInt > 1 ? dicaGrupo : null,
          exigeCodigo
            ? h('label', { class: 'campo' }, 'Código de acesso ', h('span', { class: 'dica' }, '— informado pelo professor na hora da prova (alunos do SAE: código da prova adaptada)'), codigo, avisoCodigo)
            : h('label', { class: 'campo' }, 'Código ', h('span', { class: 'dica' }, '— somente se o professor ou o SAE tiver informado um'), codigo, avisoCodigo),
          blocoTipo,
          h('label', { class: 'check', style: { marginBottom: '14px' } }, chkConc, h('span', {}, 'Li/lemos as instruções e estou/estamos ciente(s) das regras da prova.')),
          erro, btnIniciar)))),
    h('div', { class: 'rodape' }, 'CESUPA — Centro Universitário do Estado do Pará'));

  function atualizarFaixa() {
    const agora = agoraServidor();
    let est = statusServidor.estado;
    if (cfg.inicio && cfg.fim) est = agora < cfg.inicio ? 'antes' : agora > cfg.fim ? 'encerrada' : 'aberta';
    faixa.className = 'faixa-estado ' + ({ aberta: 'aberta', antes: 'antes', encerrada: 'encerrada' }[est] || 'info');
    if (est === 'nao_configurada') faixa.textContent = 'O professor ainda não definiu o horário desta prova.';
    else if (est === 'antes') { faixa.innerHTML = ''; faixa.append('⏳ A prova abre em ', h('span', { class: 'contagem' }, fmtDuracao(cfg.inicio - agora)), ' (às ' + fmtHora(cfg.inicio) + ').'); }
    else if (est === 'aberta') faixa.textContent = '✅ Prova aberta. Acesso permitido até ' + fmtDataHora(cfg.fim) + '.';
    else faixa.textContent = '⛔ O prazo da prova terminou. Somente provas com extensão autorizada podem retomar a prova.';
    const comCodigo = !!codigo.value.trim();
    btnIniciar.disabled = !comCodigo && (est === 'antes' || est === 'nao_configurada');
    btnIniciar.textContent = exigeCodigo ? (est === 'encerrada' && !comCodigo ? '↻ Retomar (somente com extensão autorizada)' : '▶ Iniciar prova')
      : comCodigo ? '▶ Iniciar prova (código sem prazo)' : est === 'encerrada' ? '↻ Retomar (somente com extensão autorizada)' : '▶ Iniciar prova em tela cheia';
  }
  clearInterval(relogioLanding);
  atualizarFaixa();
  relogioLanding = setInterval(atualizarFaixa, 1000);

  let iniciando = false;
  async function iniciar() {
    erro.classList.add('oculto');
    const cod = codigo.value.trim();
    if (!tipoEscolhido && !cod) return falha('Selecione o tipo de prova (A, B ou C) indicado pelo professor.');
    const integrantes = membros.map(m => ({ nome: m.nome.value.trim(), matricula: m.mat.value.trim() }));
    const dados = { integrantes, tipo: tipoEscolhido, codigo: cod };
    const falha = msg => { erro.textContent = msg; erro.classList.remove('oculto'); };
    const vazio = integrantes.findIndex(x => !x.nome || !x.matricula);
    if (vazio >= 0) return falha(integrantes.length === 1 ? 'Preencha nome completo e matrícula.' : 'Preencha nome completo e matrícula do ' + (vazio + 1) + 'º integrante (ou remova o campo).');
    if (integrantes.some(x => !/^\d{4,}$/.test(x.matricula.replace(/\D/g, '')))) return falha('Matrícula inválida: use apenas números.');
    if (!chkConc.checked) return falha('Confirme que leu as instruções.');
    if (iniciando) return; // evita um segundo pedido enquanto o primeiro está em andamento
    iniciando = true;
    desbloquearAudio(); // o alerta sonoro só funciona depois de um clique do usuário
    const pedidoTelaCheia = entrarTelaCheia(); // precisa ser chamado dentro do clique
    btnIniciar.disabled = true; btnIniciar.textContent = 'Preparando a prova…';
    const esconder = mostrarCarregando('Iniciando a prova…');
    try {
      await esperarIdentidade();
      const s = await api('iniciar', dados, { tentativas: 2 });
      await pedidoTelaCheia;
      if (s.sae) sairTelaCheia(); // prova adaptada: tela cheia não é obrigatória
      clearInterval(relogioLanding);
      abrirProva(s);
      esconder();
    } catch (e) {
      esconder();
      iniciando = false;
      sairTelaCheia();
      falha(e.message);
      btnIniciar.disabled = false; atualizarFaixa();
    }
  }
}

async function retomar(local) {
  if (document.querySelector('.carregando-prova')) return; // já está retomando
  desbloquearAudio();
  const pedido = local.entregue || local.sae ? Promise.resolve() : entrarTelaCheia();
  const esconder = mostrarCarregando(local.entregue ? 'Abrindo o comprovante…' : 'Retomando a prova…');
  try {
    await esperarIdentidade();
    const s = await api('retomar', { tentativaId: local.tentativaId, token: local.token }, { tentativas: 2 });
    await pedido;
    clearInterval(relogioLanding);
    esconder();
    if (s.status !== 'em_andamento') { sairTelaCheia(); telaFinal(s, { codigo: s.codigo, entregueEm: null }); return; }
    abrirProva(s);
  } catch (e) {
    esconder();
    sairTelaCheia();
    if (e.codigo === 'SESSAO_SUBSTITUIDA' || e.codigo === 'NAO_ENCONTRADA') localStorage.removeItem(CHAVE_SESSAO);
    paginaInicial(e.message);
  }
}

/**
 * Aviso de carregamento em tela inteira (roda girando): aparece logo após o clique em
 * "Iniciar prova"/"Retomar" e some quando a prova abre ou quando dá erro. Também impede um segundo clique.
 * Devolve a função que o remove.
 */
function mostrarCarregando(titulo) {
  if (!document.getElementById('carregando-estilo')) {
    const st = document.createElement('style');
    st.id = 'carregando-estilo';
    st.textContent = `
.carregando-prova { position: fixed; inset: 0; z-index: 9500; display: grid; place-items: center; background: rgba(20, 23, 52, .72); padding: 20px; }
.carregando-caixa { background: #fff; color: #1c2030; border-radius: 14px; padding: 26px 30px; max-width: 380px; text-align: center; box-shadow: 0 14px 40px rgba(0,0,0,.3); }
.carregando-roda { width: 46px; height: 46px; margin: 0 auto 14px; border-radius: 50%; border: 5px solid #e2e5ef; border-top-color: #1f2a6b; animation: carregando-gira .8s linear infinite; }
.carregando-caixa h3 { margin: 0 0 6px; font-size: 1.15rem; color: #1f2a6b; }
.carregando-caixa p { margin: 0; font-size: .95rem; line-height: 1.45; color: #3a4060; }
@keyframes carregando-gira { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .carregando-roda { animation-duration: 2.4s; } }
`;
    document.head.append(st);
  }
  const el = h('div', { class: 'carregando-prova', role: 'alertdialog', 'aria-live': 'assertive', 'aria-label': titulo },
    h('div', { class: 'carregando-caixa' },
      h('div', { class: 'carregando-roda', 'aria-hidden': 'true' }),
      h('h3', {}, titulo),
      h('p', {}, h('b', {}, 'Não clique de novo.'), ' Aguarde: a prova abre sozinha em alguns segundos.')));
  document.body.append(el);
  return () => el.remove();
}

/* ============================================================
 *  Prova
 * ============================================================ */

const P = {};

function abrirProva(s) {
  Object.assign(P, {
    sessao: s, questoes: s.questoes, respostas: s.respostas || {}, atual: 0, pendentes: new Map(), versao: 0,
    salvando: false, ultimoSalvo: Date.now(), nEventos: s.nEventos || 0, prazo: s.prazo, semPrazo: !!s.semPrazo, sae: !!s.sae, encerrada: false, filaEventos: [], avisos: {},
    somAlerta: !(s.config && s.config.somAlerta === false)
  });
  try {
    const bk = JSON.parse(localStorage.getItem(chaveBackup(s.tentativaId)) || 'null');
    if (bk && bk.pendentes) bk.pendentes.forEach(k => { if (bk.respostas[k] !== undefined) { P.respostas[k] = bk.respostas[k]; P.pendentes.set(k, ++P.versao); } });
  } catch (e) { /* ignore */ }

  // qualquer clique garante que o áudio do alerta esteja liberado (ex.: prova retomada após recarregar a página)
  document.addEventListener('pointerdown', desbloquearAudio, { passive: true });

  // prova SAE: quadro de instruções próprio (diretrizes SAE/NAC) e modo de leitura adaptado
  if (P.sae && s.instrucoesSAE) P.sessao.config = Object.assign({}, s.config, { instrucoes: s.instrucoesSAE });
  document.body.classList.add('em-prova');
  document.body.classList.toggle('modo-sae', P.sae);
  montarLayout();
  irPara(0);

  P.ausentes = new Set();
  P.monitor = criarMonitor({
    aoIniciarAusencia: tipo => {
      if (tipo === 'saiu_tela_cheia') mostrarBloqueioTelaCheia(true);
      // 🔊 alerta sonoro: toca na hora e repete enquanto a ocorrência durar
      if (SUSPEITOS.includes(tipo)) { P.ausentes.add(tipo); if (P.somAlerta && !P.encerrada) iniciarAlarme(); }
    },
    aoFinalizarAusencia: (tipo, dur) => { P.ausentes.delete(tipo); if (!P.ausentes.size) pararAlarme(); registrarEvento(tipo, dur); },
    aoMudarTelaCheia: em => mostrarBloqueioTelaCheia(!em),
    aoColarExterno: n => registrarEvento('colar_externo', 0, true, n ? n + ' caractere(s)' : ''),
    chaveClip: 'prova_alg3_clip_' + P.sessao.tentativaId,
    apenasBloqueio: P.sae // SAE: só bloqueia colar de fora, sem registrar nada
  });
  P.monitor.iniciar();
  if (!P.sae && document.fullscreenEnabled === false) registrarEvento('tela_cheia_indisponivel', 0, true);
  if (P.sae) mostrarInstrucoes();

  P.timer = setInterval(tique, 1000);
  P.timerSalvar = setInterval(() => { if (P.pendentes.size && Date.now() - P.ultimoSalvo >= INTERVALO_SALVAR) salvar(); }, 5000);
  P.timerPing = setInterval(ping, INTERVALO_PING);
  window.addEventListener('pagehide', aoSairDaPagina);
  tique();
  if (P.pendentes.size) salvar();
}

function montarLayout() {
  const s = P.sessao;
  app.innerHTML = '';
  P.el = {};
  P.el.relogio = h('div', { class: 'relogio', title: 'Tempo restante' }, '--:--');
  P.el.salvo = h('div', { class: 'status-salvo' }, 'Respostas salvas');
  P.el.ocorr = h('div', { class: 'ocorrencias', title: 'Saídas da tela cheia, trocas de aba e perdas de foco registradas' }, '');
  P.el.nav = h('nav', { class: 'navegacao' });
  P.el.area = h('main', { class: 'area-questao' });
  P.el.corpo = h('div', { class: 'corpo-prova' }, P.el.nav, P.el.area);
  app.append(
    h('div', { class: 'barra-prova' },
      h('img', { class: 'logo-branco', src: 'img/cesupa_logo.png', alt: 'CESUPA' }),
      P.el.grupo = h('div', { class: 'dupla' }),
      h('div', { class: 'espaco' }),
      P.el.salvo, P.sae ? null : P.el.ocorr, P.el.relogio,
      P.sae || ((s.config && s.config.maxIntegrantes) || 1) <= 1 ? null : h('button', { class: 'btn sec peq', onclick: modalIntegrantes }, '👥 Integrantes'),
      h('button', { class: 'btn sec peq', onclick: () => alternarCalculadora(), title: 'Abrir ou fechar a calculadora (janela flutuante dentro da prova)' }, '🧮 Calculadora'),
      h('button', { class: 'btn sec peq', onclick: mostrarInstrucoes }, '📋 Instruções'),
      h('button', { class: 'btn sucesso peq', onclick: () => entregar(false) }, '✔ Entregar prova')),
    P.el.corpo);
  P.el.bloqueio = h('div', { class: 'sobreposicao oculto' },
    h('div', {},
      h('h2', {}, '⚠ Você saiu da tela cheia'),
      h('p', {}, 'Esta ocorrência está sendo registrada (com o tempo que durar). Volte para a tela cheia para continuar a prova.'),
      h('button', { class: 'btn grande', onclick: () => entrarTelaCheia() }, 'Voltar para a tela cheia')));
  app.append(P.el.bloqueio);
  desenharGrupo();
  atualizarOcorrencias();
  atualizarNav();
}

function desenharGrupo() {
  const s = P.sessao;
  P.el.grupo.innerHTML = '';
  P.el.grupo.append(h('b', {}, (s.nomes || []).join(' · ')), h('br'), ((s.matriculas || []).length > 1 ? 'Matrículas ' : 'Matrícula ') + (s.matriculas || []).join(' / ') + ' · ', h('b', {}, s.rotuloTipo || s.tipo));
  gravarSessaoLocal({ tentativaId: s.tentativaId, token: s.token, dupla: nomesDupla(s), rotuloTipo: s.rotuloTipo, sae: !!s.sae });
}

/* ---------- Integrantes: adicionar colega atrasado (ou remover) durante a prova ---------- */
function modalIntegrantes() {
  const max = (P.sessao.config && P.sessao.config.maxIntegrantes) || 3;
  const fundo = h('div', { class: 'modal-fundo' });
  const lista = h('div');
  const nome = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', maxlength: '80', placeholder: 'Nome completo' });
  const mat = h('input', { type: 'text', autocomplete: 'off', inputmode: 'numeric', maxlength: '20', placeholder: 'Matrícula' });
  const erroEl = h('div', { class: 'faixa-estado erro oculto' });
  const form = h('form', { class: 'grade-campos', style: { alignItems: 'end' } }, h('label', { class: 'campo' }, 'Nome completo', nome), h('label', { class: 'campo' }, 'Matrícula', mat));
  const btnAdd = h('button', { class: 'btn', type: 'button' }, '+ Adicionar ao grupo');
  const blocoAdd = h('div', {}, h('h4', { style: { margin: '14px 0 6px' } }, 'Adicionar colega'), form, erroEl, btnAdd);
  const desenhar = () => {
    lista.innerHTML = '';
    const s = P.sessao;
    s.nomes.forEach((n, i) => lista.append(h('div', { class: 'linha-flex', style: { borderBottom: '1px dashed var(--borda)', padding: '6px 0' } },
      h('span', {}, h('b', {}, n), h('span', { class: 'pequeno mudo' }, '  matrícula ' + s.matriculas[i])), h('span', { class: 'espaco' }),
      s.nomes.length > 1 ? h('button', { class: 'btn fantasma peq', type: 'button', onclick: () => alterarGrupo({ remover: s.matriculas[i] }, 'Remover ' + n + ' do grupo?') }, '✕ remover') : null)));
    blocoAdd.style.display = s.nomes.length >= max ? 'none' : '';
  };
  const alterarGrupo = async (dados, pergunta) => {
    if (pergunta && !(await confirmar({ titulo: 'Confirmar', mensagem: pergunta, ok: 'Confirmar', perigo: true }))) return;
    erroEl.classList.add('oculto');
    try {
      const r = await api('integrantes', Object.assign(cred(), dados), { tentativas: 2 });
      P.sessao.nomes = r.nomes; P.sessao.matriculas = r.matriculas;
      desenharGrupo(); desenhar();
      nome.value = ''; mat.value = '';
      toast(dados.adicionar ? 'Integrante adicionado.' : 'Integrante removido.', 'ok');
    } catch (e) { if (!tratarErroFatal(e)) { erroEl.textContent = e.message; erroEl.classList.remove('oculto'); } }
  };
  btnAdd.addEventListener('click', () => {
    const n = nome.value.trim(), m = mat.value.trim();
    if (!n || !m) { erroEl.textContent = 'Preencha nome completo e matrícula.'; erroEl.classList.remove('oculto'); return; }
    if (!/^\d{4,}$/.test(m.replace(/\D/g, ''))) { erroEl.textContent = 'Matrícula inválida: use apenas números.'; erroEl.classList.remove('oculto'); return; }
    alterarGrupo({ adicionar: { nome: n, matricula: m } });
  });
  fundo.append(h('div', { class: 'modal', style: { maxWidth: '620px' } },
    h('h3', {}, '👥 Integrantes do grupo'),
    h('p', { class: 'pequeno mudo' }, 'Um colega chegou atrasado? Adicione-o aqui (máximo de ' + max + ' pessoas por prova). O tempo de prova não muda.'),
    lista, blocoAdd,
    h('div', { class: 'acoes' }, h('button', { class: 'btn sec', type: 'button', onclick: () => fundo.remove() }, 'Fechar'))));
  desenhar();
  document.body.append(fundo);
}

function mostrarInstrucoes() {
  confirmar({ titulo: 'Instruções para a prova', html: '<ul class="lista-instrucoes">' + (P.sessao.config.instrucoes || []).map(i => '<li>' + i + '</li>').join('') + '</ul>', ok: 'Entendi', cancelar: null });
}

function mostrarBloqueioTelaCheia(sim) {
  if (!P.el || P.encerrada) return;
  P.el.bloqueio.classList.toggle('oculto', !sim);
}

function atualizarOcorrencias() {
  P.el.ocorr.textContent = P.nEventos ? `⚠ ${P.nEventos} ocorrência(s) registrada(s)` : 'Nenhuma ocorrência';
  P.el.ocorr.classList.toggle('tem', P.nEventos > 0);
}

/** Sincroniza com o servidor: o professor pode desfazer ocorrências (e estender o prazo). */
async function ping() {
  if (P.encerrada || P.enviandoEventos || P.filaEventos.length) return;
  try {
    const r = await api('ping', cred(), { tentativas: 1, timeout: 20000 });
    if (P.encerrada) return;
    if (typeof r.nEventos === 'number' && r.nEventos !== P.nEventos) {
      if (r.nEventos < P.nEventos) toast(`O professor desfez ${P.nEventos - r.nEventos} ocorrência(s). Total atual: ${r.nEventos}.`, 'ok', 6000);
      P.nEventos = r.nEventos; atualizarOcorrencias();
    }
    if (r.prazo && r.prazo !== P.prazo) {
      if (r.prazo > P.prazo) toast('O prazo da prova foi estendido pelo professor.', 'ok', 6000);
      P.prazo = r.prazo;
    }
    if (r.status && r.status !== 'em_andamento') entregar(true);
  } catch (e) { tratarErroFatal(e); }
}

function atualizarNav() {
  const nav = P.el.nav;
  nav.innerHTML = '';
  const objs = P.questoes.filter(q => q.tipo === 'objetiva');
  const discs = P.questoes.filter(q => q.tipo !== 'objetiva');
  const grade = h('div', { class: 'grade-obj n' + objs.length });
  objs.forEach(q => {
    const i = P.questoes.indexOf(q);
    grade.append(h('button', { class: 'nav-item' + (P.respostas[q.id] ? ' respondida' : '') + (i === P.atual ? ' atual' : ''), title: q.titulo, onclick: () => irPara(i) }, String(q.numero)));
  });
  nav.append(h('h4', {}, 'Objetivas'), grade, h('h4', {}, 'Interativas e cálculos'));
  discs.forEach(q => {
    const i = P.questoes.indexOf(q);
    const pr = progressoQuestao(q, P.respostas);
    nav.append(h('button', { class: 'nav-item nav-disc' + (pr >= 1 ? ' respondida' : pr > 0 ? ' parcial' : '') + (i === P.atual ? ' atual' : ''), onclick: () => irPara(i) },
      h('b', {}, 'Q' + q.numero + ' '), q.titulo, h('div', { class: 'barra' }, h('i', { style: { width: Math.round(pr * 100) + '%' } }))));
  });
  nav.append(h('div', { class: 'legenda-nav' },
    h('span', { class: 'l-resp' }, 'respondida'), h('span', { class: 'l-parc' }, 'parcialmente respondida'),
    h('div', { style: { marginTop: '8px' } }, `Objetivas respondidas: ${objs.filter(q => P.respostas[q.id]).length}/${objs.length}`)));
}

let navPendente = null;
function agendarNav() { clearTimeout(navPendente); navPendente = setTimeout(atualizarNav, 400); }

function irPara(i) {
  if (i < 0 || i >= P.questoes.length) return;
  P.atual = i;
  renderizarAtual();
  atualizarNav();
  P.el.area.scrollTop = 0;
}

function renderizarAtual() {
  const q = P.questoes[P.atual];
  const cont = h('div');
  const qdiv = h('div');
  if (P.sae) {
    // diretrizes SAE: cabeçalho sempre à vista; o quadro de instruções aparece na 1ª questão (e no botão "Instruções")
    cont.append(h('div', { class: 'questao cab-sae', html: htmlCabecalhoProva({ config: P.sessao.config, sessao: P.sessao, logo: 'img/cesupa_logo.png', semInstrucoes: P.atual !== 0 }) }));
  }
  montarQuestao(qdiv, q, { respostas: P.respostas, aoMudar: (id, v) => alterar(id, v) });
  cont.append(qdiv);
  P.el.area.innerHTML = '';
  P.el.area.append(cont, h('div', { class: 'nav-rodape' },
    h('button', { class: 'btn sec', disabled: P.atual === 0, onclick: () => irPara(P.atual - 1) }, '← Anterior'),
    P.atual < P.questoes.length - 1
      ? h('button', { class: 'btn', onclick: () => irPara(P.atual + 1) }, 'Próxima →')
      : h('button', { class: 'btn sucesso', onclick: () => entregar(false) }, '✔ Entregar prova')));
}

function alterar(id, v) {
  if (P.encerrada) return;
  P.respostas[id] = v;
  P.pendentes.set(id, ++P.versao);
  P.el.salvo.textContent = '● Alterações não salvas';
  clearTimeout(P.tBackup); P.tBackup = setTimeout(backupLocal, 800);
  agendarNav();
}

function backupLocal() {
  try { localStorage.setItem(chaveBackup(P.sessao.tentativaId), JSON.stringify({ respostas: P.respostas, pendentes: Array.from(P.pendentes.keys()) })); } catch (e) { /* ignore */ }
}

const cred = () => ({ tentativaId: P.sessao.tentativaId, token: P.sessao.token });

function pacotePendentes() {
  const r = {}, vers = {};
  P.pendentes.forEach((ver, k) => { r[k] = P.respostas[k]; vers[k] = ver; });
  return { r, vers };
}
function confirmarEnviados(vers) {
  Object.entries(vers).forEach(([k, ver]) => { if (P.pendentes.get(k) === ver) P.pendentes.delete(k); });
  backupLocal();
}

async function salvar() {
  if (P.salvando || P.encerrada || !P.pendentes.size) return;
  P.salvando = true;
  const { r, vers } = pacotePendentes();
  P.el.salvo.textContent = '⟳ Salvando…';
  try {
    const res = await api('salvar', Object.assign(cred(), { respostas: r }), { tentativas: 2, timeout: 45000 });
    confirmarEnviados(vers);
    P.ultimoSalvo = Date.now();
    if (res.prazo !== undefined) P.prazo = res.prazo;
    P.el.salvo.textContent = (P.pendentes.size ? '● ' : '✓ Salvo às ') + fmtHora(Date.now());
  } catch (e) {
    P.ultimoSalvo = Date.now() - INTERVALO_SALVAR + 8000;
    if (tratarErroFatal(e)) return;
    P.el.salvo.textContent = '⚠ Sem conexão — respostas guardadas neste computador';
  } finally {
    P.salvando = false;
  }
}

function tratarErroFatal(e) {
  if (e.codigo === 'SESSAO_SUBSTITUIDA') {
    P.encerrada = true;
    encerrarTimers();
    P.monitor && P.monitor.parar();
    localStorage.removeItem(CHAVE_SESSAO);
    app.append(h('div', { class: 'sobreposicao' }, h('div', {}, h('h2', {}, 'Sessão encerrada'), h('p', {}, e.message),
      h('button', { class: 'btn', onclick: () => { sairTelaCheia(); location.reload(); } }, 'Voltar à página inicial'))));
    return true;
  }
  if (e.codigo === 'ENCERRADA' || e.codigo === 'PRAZO') { if (!P.encerrada) entregar(true); return true; }
  return false;
}

/* ---------- Ocorrências (somente modo regular) ---------- */

const SUSPEITOS = ['saiu_tela_cheia', 'aba_oculta', 'perdeu_foco'];

function registrarEvento(tipo, duracaoMs, semContar, detalhe) {
  if (P.encerrada) return;
  if (SUSPEITOS.includes(tipo) && !semContar) { P.nEventos++; atualizarOcorrencias(); }
  P.filaEventos.push(Object.assign(cred(), { tipo, duracaoMs, detalhe: detalhe || (duracaoMs ? 'duração ' + fmtDuracao(duracaoMs) : '') }));
  enviarFilaEventos();
  if (tipo === 'aba_oculta' || tipo === 'perdeu_foco') toast('Ocorrência registrada: ' + (tipo === 'aba_oculta' ? 'troca de aba/minimização' : 'janela fora de foco') + ' (' + fmtDuracao(duracaoMs) + ').', 'erro', 5000);
}

async function enviarFilaEventos() {
  if (P.enviandoEventos) return;
  P.enviandoEventos = true;
  try {
    while (P.filaEventos.length) {
      try {
        const r = await api('evento', P.filaEventos[0], { tentativas: 2, timeout: 30000 });
        P.filaEventos.shift();
        if (r.nEventos !== undefined && r.nEventos !== P.nEventos) { P.nEventos = r.nEventos; atualizarOcorrencias(); }
      } catch (e) {
        if (tratarErroFatal(e)) return;
        if (e.doServidor) { P.filaEventos.shift(); continue; }
        setTimeout(enviarFilaEventos, 10000);
        return;
      }
    }
  } finally { P.enviandoEventos = false; }
}

function aoSairDaPagina() {
  if (P.encerrada || !P.monitor) return;
  P.monitor.pendentes().forEach(p => apiBeacon('evento', Object.assign(cred(), { tipo: p.tipo, duracaoMs: p.duracaoMs, detalhe: 'página fechada durante a ocorrência' })));
  P.filaEventos.forEach(ev => apiBeacon('evento', ev));
  backupLocal();
  if (P.pendentes.size) apiBeacon('salvar', Object.assign(cred(), { respostas: pacotePendentes().r }));
}

/* ---------- Tempo ---------- */

function tique() {
  if (P.encerrada || P.prazo === null || P.prazo === undefined) return;
  if (P.sae) {
    P.el.relogio.textContent = 'Tempo livre';
    P.el.relogio.title = 'Prova adaptada (SAE): não há limite de tempo.';
    P.el.relogio.className = 'relogio sem-prazo';
    return;
  }
  if (P.semPrazo) {
    P.el.relogio.textContent = '∞ sem prazo · ' + fmtDuracao(agoraServidor() - (P.sessao.criadoEm || Date.now()));
    P.el.relogio.title = 'Prova aberta com o código sem prazo: não há limite de tempo (mostra o tempo decorrido).';
    P.el.relogio.className = 'relogio sem-prazo';
    return;
  }
  const rest = P.prazo - agoraServidor();
  P.el.relogio.textContent = fmtDuracao(rest);
  P.el.relogio.className = 'relogio' + (rest <= 5 * 60000 ? ' critico' : rest <= 15 * 60000 ? ' alerta' : '');
  if (rest <= 15 * 60000 && rest > 14 * 60000 && !P.avisos.q15) { P.avisos.q15 = true; toast('Faltam 15 minutos para o fim da prova.', 'aviso', 7000); }
  if (rest <= 5 * 60000 && rest > 4 * 60000 && !P.avisos.q5) { P.avisos.q5 = true; toast('Faltam 5 minutos! Revise e entregue a prova.', 'erro', 8000); }
  if (rest <= 0) entregar(true);
}

function encerrarTimers() { clearInterval(P.timer); clearInterval(P.timerSalvar); clearInterval(P.timerPing); pararAlarme(); }

/* ---------- Entrega ---------- */

async function entregar(auto) {
  if (P.encerrada) return;
  if (!auto) {
    const faltam = P.questoes.filter(q => progressoQuestao(q, P.respostas) < 1).map(q => q.numero);
    const ok = await confirmar({
      titulo: 'Entregar a prova agora?',
      html: (faltam.length ? `<div class="aviso-box ambar">Questões sem resposta completa: <b>${faltam.join(', ')}</b>.</div>` : '<p>Todas as questões têm resposta.</p>') +
        '<p>Depois de entregar, não será possível alterar as respostas.</p>',
      ok: 'Entregar definitivamente'
    });
    if (!ok || P.encerrada) return;
  }
  P.encerrada = true;
  encerrarTimers();
  const abertas = P.monitor ? P.monitor.pendentes() : [];
  P.monitor && P.monitor.parar();
  for (const a of abertas) P.filaEventos.push(Object.assign(cred(), { tipo: a.tipo, duracaoMs: a.duracaoMs, detalhe: 'em andamento no momento da entrega' }));
  // eventos ainda não enviados vão junto com a entrega (garante o registro antes do encerramento)
  const eventosEntrega = (P.enviandoEventos ? P.filaEventos.slice(1) : P.filaEventos).map(ev => ({ tipo: ev.tipo, duracaoMs: ev.duracaoMs, detalhe: ev.detalhe }));
  P.filaEventos = [];

  const sobre = h('div', { class: 'sobreposicao' });
  const msg = h('p', {}, 'Enviando suas respostas ao servidor… não feche esta janela.');
  sobre.append(h('div', {}, h('h2', {}, auto ? '⏰ Tempo esgotado' : 'Entregando a prova'), msg));
  app.append(sobre);
  if (P.el.bloqueio) P.el.bloqueio.classList.add('oculto');

  const logo = await logoDataUrl();
  let relatorio = '';
  try { relatorio = await gerarArquivoProva({ config: P.sessao.config, sessao: P.sessao, questoes: P.questoes, respostas: P.respostas, entregueEm: Date.now(), nEventos: P.nEventos, logo }); } catch (e) { relatorio = ''; }

  const enviar = async () => {
    try {
      const r = await api('entregar', Object.assign(cred(), { respostas: P.respostas, auto, relatorioHtml: relatorio, eventos: eventosEntrega }), { tentativas: 2, timeout: 90000 });
      localStorage.removeItem(chaveBackup(P.sessao.tentativaId));
      gravarSessaoLocal({ tentativaId: P.sessao.tentativaId, token: P.sessao.token, dupla: nomesDupla(P.sessao), rotuloTipo: P.sessao.rotuloTipo, sae: P.sae, entregue: true, codigo: r.codigo });
      window.removeEventListener('pagehide', aoSairDaPagina);
      telaFinal(P.sessao, { codigo: r.codigo, entregueEm: r.entregueEm, logo, respostas: P.respostas, nEventos: P.nEventos });
    } catch (e) {
      if (e.codigo === 'SESSAO_SUBSTITUIDA') { tratarErroFatal(e); return; }
      msg.innerHTML = '';
      msg.append('Não foi possível enviar (' + e.message + '). Nova tentativa automática em 10 s. ', h('br'), h('br'),
        h('button', { class: 'btn', onclick: () => { clearTimeout(P.retentar); enviar(); } }, 'Tentar agora'), ' ',
        h('button', { class: 'btn', onclick: () => baixar(nomeArquivo(P.sessao), relatorio, 'text/html;charset=utf-8') }, 'Baixar cópia da prova'));
      P.retentar = setTimeout(enviar, 10000);
    }
  };
  enviar();
}

const nomeArquivo = s => 'Prova_ED_' + (s.matriculas || []).join('_') + '_' + s.tipo + '.html';

async function telaFinal(sessao, { codigo, entregueEm, logo, respostas, nEventos }) {
  encerrarTimers();
  destruirCalculadora();
  document.body.classList.remove('em-prova', 'modo-sae');
  const cfg = sessao.config;
  const resp = respostas || sessao.respostas || {};
  app.innerHTML = '';
  const baixarProva = async () => {
    const html = await gerarArquivoProva({ config: cfg, sessao: Object.assign({}, sessao, { codigo }), questoes: sessao.questoes, respostas: resp, entregueEm, nEventos: nEventos !== undefined ? nEventos : sessao.nEventos, logo: logo || await logoDataUrl() });
    baixar(nomeArquivo(sessao), html, 'text/html;charset=utf-8');
  };
  app.append(cabecalhoInstitucional(cfg),
    h('div', { class: 'pagina' }, h('div', { class: 'cartao final' },
      h('div', { style: { fontSize: '3rem' } }, '✅'),
      h('h1', {}, 'Prova entregue com sucesso'),
      h('p', {}, nomesDupla(sessao) + ' — ' + (sessao.rotuloTipo || sessao.tipo)),
      h('p', { class: 'mudo' }, 'Código de consulta do resultado (anote ou fotografe):'),
      h('div', { class: 'codigo-grande' }, codigo || '—'),
      h('p', { class: 'pequeno' }, 'Quando o professor liberar a correção, acesse “Consultar resultado” e informe a matrícula de qualquer integrante e este código.'),
      h('div', { class: 'linha-flex', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', onclick: baixarProva }, '⬇ Baixar minha prova (.html)'),
        document.fullscreenElement ? h('button', { class: 'btn sec', onclick: e => { sairTelaCheia(); e.target.remove(); } }, 'Sair da tela cheia') : null,
        h('a', { class: 'btn sec', href: 'resultado.html' }, 'Página de resultado')))));
}

paginaInicial();


/* ============================================================
 *  Calculadora flutuante
 *  Janela DENTRO da página (position: fixed), aberta pelo botão "🧮 Calculadora" da barra da prova.
 *  Como não é uma nova janela nem uma nova aba, não tira o foco da página nem sai da tela cheia:
 *  não gera ocorrência. Pode ser arrastada pela barra de título, minimizada e fechada; a conta e o
 *  histórico continuam ao trocar de questão. "Copiar" passa pelo evento de cópia da página, então o
 *  resultado pode ser colado nas respostas (o bloqueio só barra conteúdo vindo de fora da prova).
 * ============================================================ */


function estiloCalculadora() {
  if (document.getElementById('calc-estilo')) return;
  const st = document.createElement('style');
  st.id = 'calc-estilo';
  st.textContent = `
.calc { position: fixed; z-index: 7000; width: 300px; max-width: calc(100vw - 16px); background: #fff; color: #1c2030; border: 1px solid #c9cfe0; border-radius: 12px; box-shadow: 0 12px 34px rgba(20,23,52,.28); font-family: Arial, Helvetica, sans-serif; user-select: none; }
.calc.oculta { display: none; }
.calc-topo { display: flex; align-items: center; gap: 6px; padding: 7px 8px 7px 12px; background: #1f2a6b; color: #fff; border-radius: 11px 11px 0 0; cursor: move; touch-action: none; }
.calc-topo b { flex: 1; font-size: 14px; }
.calc-topo button { width: 30px; height: 28px; border: 0; border-radius: 6px; background: rgba(255,255,255,.14); color: #fff; font-size: 15px; cursor: pointer; }
.calc-topo button:hover { background: rgba(255,255,255,.28); }
.calc.minimizada .calc-corpo { display: none; }
.calc.minimizada .calc-topo { border-radius: 11px; }
.calc-corpo { padding: 10px; }
.calc-visor { width: 100%; box-sizing: border-box; font: 20px/1.2 'Courier New', monospace; text-align: right; padding: 8px 10px; border: 1.5px solid #c9cfe0; border-radius: 8px; background: #f7f8fc; color: #1c2030; user-select: text; }
.calc-visor:focus { outline: none; border-color: #1f2a6b; box-shadow: 0 0 0 3px rgba(31,42,107,.15); }
.calc-res { min-height: 26px; margin: 4px 2px 8px; text-align: right; font: 700 20px 'Courier New', monospace; color: #1f2a6b; user-select: text; word-break: break-all; }
.calc-res.erro { color: #c53030; font: 600 13px Arial, sans-serif; }
.calc-teclas { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.calc-teclas button { height: 40px; border: 1px solid #d5d9e6; border-radius: 8px; background: #f4f6fb; color: #1c2030; font: 600 16px Arial, sans-serif; cursor: pointer; }
.calc-teclas button:hover { background: #e7ebf6; }
.calc-teclas button.op { background: #e9edfa; color: #1f2a6b; }
.calc-teclas button.fn { background: #eef0f5; font-size: 14px; }
.calc-teclas button.limpa { background: #fdecec; color: #b42318; }
.calc-teclas button.igual { background: #1f2a6b; color: #fff; border-color: #1f2a6b; }
.calc-teclas button.largo { grid-column: span 2; }
.calc-acoes { display: flex; gap: 6px; margin-top: 8px; }
.calc-acoes button { flex: 1; height: 32px; border: 1px solid #c9cfe0; border-radius: 8px; background: #fff; color: #1f2a6b; font: 600 13px Arial, sans-serif; cursor: pointer; }
.calc-hist { margin-top: 8px; max-height: 120px; overflow: auto; border-top: 1px dashed #dde1ee; padding-top: 6px; font: 13px 'Courier New', monospace; }
.calc-hist div { display: flex; justify-content: space-between; gap: 8px; padding: 3px 4px; border-radius: 6px; cursor: pointer; }
.calc-hist div:hover { background: #f1f3f9; }
.calc-hist span:last-child { font-weight: 700; color: #1f2a6b; }
.calc-dica { margin-top: 6px; font-size: 11px; color: #6b7194; line-height: 1.35; }
`;
  document.head.append(st);
}

/** Avalia a expressão (sem eval): + − × ÷ ^ ² √ ( ) e vírgula ou ponto decimal; "Ans" = último resultado. */
function avaliarExpressao(txt, ans) {
  const s = String(txt).replace(/\s+/g, '').replace(/[−–—]/g, '-').replace(/[×x*·]/gi, '*').replace(/[÷:]/g, '/').replace(/,/g, '.').replace(/ans/gi, 'A');
  if (!s) throw new Error('Digite uma conta.');
  let i = 0;
  const ver = () => s[i];
  const comer = c => { if (s[i] === c) { i++; return true; } return false; };
  const numero = () => {
    const ini = i;
    while (i < s.length && /[0-9.]/.test(s[i])) i++;
    const t = s.slice(ini, i);
    if (!t || (t.match(/\./g) || []).length > 1) throw new Error('Número inválido.');
    return parseFloat(t);
  };
  const primario = () => {
    if (comer('(')) { const v = expr(); if (!comer(')')) throw new Error('Falta fechar um parêntese.'); return v; }
    if (comer('A')) { if (ans === null || ans === undefined) throw new Error('Ainda não há resultado anterior (Ans).'); return ans; }
    if (/[0-9.]/.test(ver() || '')) return numero();
    throw new Error(i >= s.length ? 'A conta está incompleta.' : 'Símbolo inesperado: “' + s[i] + '”.');
  };
  const posfixo = () => { let v = primario(); while (comer('²')) v = v * v; return v; };
  const potencia = () => { const b = posfixo(); if (comer('^')) return Math.pow(b, unario()); return b; };
  const unario = () => {
    if (comer('-')) return -unario();
    if (comer('+')) return unario();
    if (comer('√')) { const v = unario(); if (v < 0) throw new Error('Raiz de número negativo.'); return Math.sqrt(v); }
    return potencia();
  };
  const termo = () => {
    let v = unario();
    for (;;) {
      if (comer('*')) v *= unario();
      else if (comer('/')) { const d = unario(); if (d === 0) throw new Error('Divisão por zero.'); v /= d; }
      else if (/[(√A0-9.]/.test(ver() || '')) v *= unario(); // multiplicação implícita: 2(3+1), 3√16
      else return v;
    }
  };
  const expr = () => { let v = termo(); for (;;) { if (comer('+')) v += termo(); else if (comer('-')) v -= termo(); else return v; } };
  const v = expr();
  if (i < s.length) throw new Error(s[i] === ')' ? 'Há um parêntese fechando sem abrir.' : 'Símbolo inesperado: “' + s[i] + '”.');
  if (!Number.isFinite(v)) throw new Error('Resultado inválido.');
  return v;
}

function fmtCalc(v) {
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v)).replace('-', '−');
  return String(Number(v.toFixed(6))).replace('.', ',').replace('-', '−');
}

function montarCalculadora() {
  estiloCalculadora();
  const visor = h('input', { type: 'text', class: 'calc-visor', autocomplete: 'off', spellcheck: 'false', placeholder: 'ex.: √(12² + 5²)', 'aria-label': 'Conta' });
  const res = h('div', { class: 'calc-res', 'aria-live': 'polite' });
  const hist = h('div', { class: 'calc-hist' });
  const inserir = t => {
    const a = visor.selectionStart ?? visor.value.length, b = visor.selectionEnd ?? visor.value.length;
    visor.value = visor.value.slice(0, a) + t + visor.value.slice(b);
    const p = a + t.length; visor.focus(); try { visor.setSelectionRange(p, p); } catch (e) { /* ok */ }
    previa();
  };
  const previa = () => {
    res.classList.remove('erro');
    try { res.textContent = visor.value.trim() ? '= ' + fmtCalc(avaliarExpressao(visor.value, CALC.ans)) : ''; } catch (e) { res.textContent = ''; }
  };
  const calcular = () => {
    if (!visor.value.trim()) return;
    try {
      const v = avaliarExpressao(visor.value, CALC.ans);
      CALC.ans = v;
      CALC.historico.unshift({ conta: visor.value.trim(), r: fmtCalc(v) });
      CALC.historico = CALC.historico.slice(0, 8);
      res.classList.remove('erro'); res.textContent = '= ' + fmtCalc(v);
      visor.value = fmtCalc(v); visor.focus(); visor.select();
      desenharHist();
    } catch (e) { res.classList.add('erro'); res.textContent = e.message; }
  };
  const desenharHist = () => {
    hist.innerHTML = '';
    CALC.historico.forEach(x => hist.append(h('div', { title: 'Clique para usar este resultado', onclick: () => inserir(x.r.replace('−', '-')) }, h('span', {}, x.conta), h('span', {}, '= ' + x.r))));
    hist.style.display = CALC.historico.length ? '' : 'none';
  };
  // copiar pelo evento de cópia da própria página (o monitor registra como conteúdo interno)
  const copiar = () => {
    const t = (CALC.ans !== null && CALC.ans !== undefined) ? fmtCalc(CALC.ans).replace('−', '-') : visor.value.trim();
    if (!t) return;
    const ta = h('textarea', { style: { position: 'fixed', left: '-9999px', top: '0' } });
    ta.value = t; document.body.append(ta); ta.focus(); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove(); visor.focus();
    toast(ok ? 'Resultado copiado: ' + t + '. Cole na caixa da resposta com Ctrl+V.' : 'Não foi possível copiar; digite o valor na resposta.', ok ? 'ok' : 'aviso', 3000);
  };
  const limpar = () => { visor.value = ''; res.textContent = ''; res.classList.remove('erro'); visor.focus(); };
  const apagar = () => {
    const a = visor.selectionStart ?? visor.value.length, b = visor.selectionEnd ?? visor.value.length;
    if (a !== b) visor.value = visor.value.slice(0, a) + visor.value.slice(b);
    else if (a > 0) visor.value = visor.value.slice(0, a - 1) + visor.value.slice(a);
    const p = a !== b ? a : Math.max(0, a - 1); visor.focus(); try { visor.setSelectionRange(p, p); } catch (e) { /* ok */ }
    previa();
  };
  const T = (rot, acao, cls, titulo) => h('button', { type: 'button', class: cls || '', title: titulo || '', onmousedown: e => e.preventDefault(), onclick: acao }, rot);
  const teclas = h('div', { class: 'calc-teclas' },
    T('C', limpar, 'limpa', 'Limpar a conta'), T('⌫', apagar, 'fn', 'Apagar o último caractere'), T('(', () => inserir('(')), T(')', () => inserir(')')), T('÷', () => inserir('÷'), 'op'),
    T('7', () => inserir('7')), T('8', () => inserir('8')), T('9', () => inserir('9')), T('×', () => inserir('×'), 'op'), T('√', () => inserir('√('), 'fn', 'Raiz quadrada'),
    T('4', () => inserir('4')), T('5', () => inserir('5')), T('6', () => inserir('6')), T('−', () => inserir('−'), 'op'), T('x²', () => inserir('²'), 'fn', 'Ao quadrado'),
    T('1', () => inserir('1')), T('2', () => inserir('2')), T('3', () => inserir('3')), T('+', () => inserir('+'), 'op'), T('xʸ', () => inserir('^'), 'fn', 'Potência (ex.: 2^3)'),
    T('0', () => inserir('0'), 'largo'), T(',', () => inserir(',')), T('Ans', () => inserir('Ans'), 'fn', 'Último resultado'), T('=', calcular, 'igual', 'Calcular (Enter)'));
  visor.addEventListener('input', previa);
  visor.addEventListener('keydown', e => {
    // (sem atalho no Esc: o navegador usa o Esc para sair da tela cheia, e a página não pode impedir isso)
    if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); calcular(); }
  });
  const btnMin = h('button', { type: 'button', title: 'Minimizar', onclick: () => el.classList.toggle('minimizada') }, '–');
  const topo = h('div', { class: 'calc-topo' }, h('b', {}, '🧮 Calculadora'), btnMin, h('button', { type: 'button', title: 'Fechar (a conta e o histórico ficam guardados)', onclick: () => alternarCalculadora(false) }, '×'));
  const el = h('div', { class: 'calc oculta', role: 'dialog', 'aria-label': 'Calculadora' }, topo,
    h('div', { class: 'calc-corpo' }, visor, res, teclas,
      h('div', { class: 'calc-acoes' }, h('button', { type: 'button', onclick: copiar, title: 'Copia o último resultado para colar numa resposta' }, '⧉ Copiar resultado'), h('button', { type: 'button', onclick: () => { CALC.historico = []; desenharHist(); } }, 'Limpar histórico')),
      hist, h('div', { class: 'calc-dica' }, 'Digite pelo teclado ou use os botões. Enter calcula; o botão C limpa. Vírgula ou ponto para decimais; “Ans” é o último resultado. Arraste pela barra azul. Não use a tecla Esc: ela sai da tela cheia.')));
  desenharHist();
  // arrastar pela barra de título (mouse, caneta ou toque), sempre dentro da tela
  let arr = null;
  const limitar = (x, y) => [Math.max(4, Math.min(window.innerWidth - el.offsetWidth - 4, x)), Math.max(4, Math.min(window.innerHeight - 40, y))];
  topo.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = el.getBoundingClientRect(); arr = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    topo.setPointerCapture(e.pointerId); e.preventDefault();
  });
  topo.addEventListener('pointermove', e => {
    if (!arr) return;
    const [x, y] = limitar(e.clientX - arr.dx, e.clientY - arr.dy);
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto';
  });
  topo.addEventListener('pointerup', () => {
    if (!arr) return; arr = null;
    try { sessionStorage.setItem(CHAVE_CALC, JSON.stringify({ x: el.offsetLeft, y: el.offsetTop })); } catch (e) { /* ok */ }
  });
  window.addEventListener('resize', () => { if (!el.classList.contains('oculta') && el.style.left) { const [x, y] = limitar(el.offsetLeft, el.offsetTop); el.style.left = x + 'px'; el.style.top = y + 'px'; } });
  document.body.append(el);
  Object.assign(CALC, { el, visor, res, hist });
}

function alternarCalculadora(abrir) {
  if (!CALC.el) montarCalculadora();
  const el = CALC.el;
  const mostrar = abrir === undefined ? el.classList.contains('oculta') : abrir;
  el.classList.toggle('oculta', !mostrar);
  if (mostrar) {
    el.classList.remove('minimizada');
    let pos = null;
    try { pos = JSON.parse(sessionStorage.getItem(CHAVE_CALC) || 'null'); } catch (e) { pos = null; }
    if (pos && Number.isFinite(pos.x)) {
      el.style.left = Math.max(4, Math.min(window.innerWidth - el.offsetWidth - 4, pos.x)) + 'px';
      el.style.top = Math.max(4, Math.min(window.innerHeight - 40, pos.y)) + 'px'; el.style.right = 'auto';
    } else if (!el.style.left) { el.style.top = '76px'; el.style.right = '20px'; }
    CALC.visor.focus();
  }
}

function destruirCalculadora() {
  if (CALC.el) CALC.el.remove();
  Object.assign(CALC, { el: null, visor: null, res: null, hist: null, ans: null, historico: [] });
}
