// componentes/substituicao.js — resolução guiada de sistema 2×2 pelo método da substituição
// e seletor "adição OU substituição" (item metodo2x2 da prova mista).
// O sistema exibido é o que o próprio aluno montou no item anterior; todas as contas são do aluno.
import { h, esc } from '../util.js';
import { Adicao, htmlAdicao } from './adicao.js';

const fmt = x => (x === undefined || x === null || String(x).trim() === '' ? '?' : String(x).trim().replace(/^-/, '−'));

function sistemaDe(tab) {
  if (!tab || tab.length < 2) return null;
  const s = [0, 1].map(i => (tab[i] || []).slice(0, 3).map(x => String(x ?? '').trim()));
  return s.every(l => l.length === 3 && l.every(x => x !== '')) ? s : null;
}
function eqTexto(l, vs) {
  return `${fmt(l[0])}<i>${vs[0]}</i> + ${fmt(l[1])}<i>${vs[1]}</i> = ${fmt(l[2])}`.replace(/\+ −/g, '− ');
}

export function htmlSubstituicao(v, tabSistema, vs = ['x', 'y']) {
  v = v || {};
  const sis = sistemaDe(tabSistema);
  const iso = v.isola || '?', outra = v.isola === 'x' ? vs[1] : v.isola === 'y' ? vs[0] : '?';
  return '<div class="adicao-leitura">' +
    `<p><b>Sistema usado (item a):</b> ${sis ? eqTexto(sis[0], vs) + ' ; ' + eqTexto(sis[1], vs) : '<span class="mudo">incompleto</span>'}</p>` +
    `<p><b>Isolou</b> <i>${esc(iso)}</i> na equação ${esc(v.eq || '?')}: <i>${esc(iso)}</i> = ${fmt(v.p)} + (${fmt(v.q)})·<i>${esc(outra)}</i></p>` +
    `<p><b>Substituição</b> na outra equação: ${fmt(v.coef)}·<i>${esc(outra)}</i> = ${fmt(v.cte)}</p>` +
    `<p><b>Logo</b>, <i>${esc(outra)}</i> = ${fmt(v.valor1)} e <i>${esc(iso)}</i> = ${fmt(v.valor2)}</p></div>`;
}

export class Substituicao {
  /** op: {vars, valor, obterSistema, aoMudar} */
  constructor(el, op) {
    this.el = el;
    this.vs = op.vars || ['x', 'y'];
    this.obterSistema = op.obterSistema;
    this.aoMudar = op.aoMudar || (() => {});
    const v = op.valor || {};
    this.v = { eq: v.eq || '', isola: v.isola || '', p: v.p || '', q: v.q || '', coef: v.coef || '', cte: v.cte || '', valor1: v.valor1 || '', valor2: v.valor2 || '' };
    this.montar();
  }

  getValor() { return Object.assign({}, this.v); }
  mudou() { this.aoMudar(this.getValor()); }
  atualizar() { if (this.sisBox) this.desenharSistema(); }

  campo(chave, attrs = {}) {
    const i = h('input', Object.assign({ type: 'text', class: 'ad-cel', spellcheck: 'false', autocomplete: 'off' }, attrs));
    i.value = this.v[chave];
    i.addEventListener('input', () => { this.v[chave] = i.value.trim(); this.mudou(); });
    return i;
  }

  desenharSistema() {
    const sis = sistemaDe(this.obterSistema());
    this.sisBox.innerHTML = sis
      ? `<div class="sistema"><div class="eqs"><div><span class="ad-rot">Eq. 1</span> ${eqTexto(sis[0], this.vs)}</div><div><span class="ad-rot">Eq. 2</span> ${eqTexto(sis[1], this.vs)}</div></div></div>`
      : '<div class="aviso-box ambar">Preencha primeiro o item a): os passos abaixo usam o sistema que você montou.</div>';
  }

  montar() {
    const vs = this.vs;
    this.sisBox = h('div', { class: 'figura' });
    this.desenharSistema();
    const rotIso = [], rotOutra = [];
    const novo = (lista, classe) => { const s = h('i', { class: classe || '' }); lista.push(s); return s; };
    const atualizarRotulos = () => {
      const iso = this.v.isola || '?', outra = this.v.isola === vs[0] ? vs[1] : this.v.isola === vs[1] ? vs[0] : '?';
      rotIso.forEach(s => { s.textContent = iso; });
      rotOutra.forEach(s => { s.textContent = outra; });
      outraEq.textContent = this.v.eq === '1' ? 'Eq. 2' : this.v.eq === '2' ? 'Eq. 1' : 'outra equação';
    };
    const eqSel = h('select', { class: 'ad-sel' }, h('option', { value: '' }, 'escolha'), h('option', { value: '1' }, 'Eq. 1'), h('option', { value: '2' }, 'Eq. 2'));
    eqSel.value = this.v.eq;
    eqSel.addEventListener('change', () => { this.v.eq = eqSel.value; atualizarRotulos(); this.mudou(); });
    const chips = h('div', { class: 'linha-flex' });
    const desenharChips = () => {
      chips.innerHTML = '';
      vs.forEach(x => chips.append(h('span', { class: 'chip ad-var' + (this.v.isola === x ? ' na-seq' : ''), html: '<i>' + x + '</i>', onclick: () => { this.v.isola = this.v.isola === x ? '' : x; desenharChips(); atualizarRotulos(); this.mudou(); } })));
    };
    desenharChips();
    const outraEq = h('b');

    this.el.append(h('div', { class: 'adicao' },
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, 'Sistema montado no item a)'), this.sisBox),
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, 'Passo 1 — Escolha a equação e a incógnita que você vai isolar.'),
        h('div', { class: 'linha-flex' }, 'Equação:', eqSel, h('span', { style: { marginLeft: '12px' } }, 'Incógnita a isolar:'), chips)),
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, 'Passo 2 — Isole a incógnita (escreva na forma: incógnita = p + q · outra).'),
        h('div', { class: 'sub-linha' }, novo(rotIso), '=', this.campo('p', { placeholder: 'p' }), '+ (', this.campo('q', { placeholder: 'q' }), ') ·', novo(rotOutra)),
        h('p', { class: 'pequeno mudo' }, 'Aceita inteiros, decimais e frações (ex.: −3, 1/2). Exemplo: de x + 2y = 9 sai x = 9 + (−2)·y.')),
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, h('span', {}, 'Passo 3 — Substitua na '), outraEq, h('span', {}, ' e simplifique até ficar só com uma incógnita.')),
        h('div', { class: 'sub-linha' }, this.campo('coef', { placeholder: 'coef.' }), '·', novo(rotOutra), '=', this.campo('cte', { placeholder: 'constante' }))),
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, 'Passo 4 — Resolva a equação do passo 3.'),
        h('div', { class: 'sub-linha' }, h('b', {}, 'Logo,'), novo(rotOutra), '=', this.campo('valor1'))),
      h('div', { class: 'ad-passo' }, h('div', { class: 'ad-tit' }, 'Passo 5 — Volte à expressão do passo 2 e encontre a outra incógnita.'),
        h('div', { class: 'sub-linha' }, novo(rotIso), '= p + q ·', novo(rotOutra), '=', this.campo('valor2')))));
    atualizarRotulos();
  }
}

/* ============================================================
 *  Seletor de método: adição OU substituição
 * ============================================================ */

export class Metodo2x2 {
  /** op: {vars, valor:{metodo, adicao, subst}, obterSistema, aoMudar} */
  constructor(el, op) {
    this.op = op;
    const v = op.valor || {};
    this.v = { metodo: v.metodo || '', adicao: v.adicao || {}, subst: v.subst || {} };
    this.chips = h('div', { class: 'chips-opcoes' });
    this.caixa = h('div', { style: { marginTop: '10px' } });
    el.append(h('div', { class: 'linha-flex' }, h('b', {}, 'Método:'), this.chips), this.caixa);
    this.desenhar();
  }

  mudou() { this.op.aoMudar(JSON.parse(JSON.stringify(this.v))); }
  atualizar() { if (this.comp) this.comp.atualizar(); }

  desenhar() {
    this.chips.innerHTML = '';
    [['adicao', 'Método da adição'], ['substituicao', 'Método da substituição']].forEach(([id, t]) =>
      this.chips.append(h('button', { type: 'button', class: 'chip-op' + (this.v.metodo === id ? ' marcada' : ''), onclick: () => { this.v.metodo = id; this.desenhar(); this.mudou(); } }, t)));
    this.caixa.innerHTML = '';
    this.comp = null;
    const base = { vars: this.op.vars, obterSistema: this.op.obterSistema };
    if (this.v.metodo === 'adicao') this.comp = new Adicao(this.caixa, Object.assign({}, base, { valor: this.v.adicao, aoMudar: a => { this.v.adicao = a; this.mudou(); } }));
    else if (this.v.metodo === 'substituicao') this.comp = new Substituicao(this.caixa, Object.assign({}, base, { valor: this.v.subst, aoMudar: s => { this.v.subst = s; this.mudou(); } }));
    else this.caixa.append(h('div', { class: 'aviso-box' }, 'Escolha o método. Você pode trocar depois: o que já escreveu em cada método fica guardado, mas só o método selecionado no momento da entrega é corrigido.'));
  }
}

export function htmlMetodo2x2(v, tab, vs) {
  v = v || {};
  if (v.metodo === 'adicao') return '<p><b>Método da adição</b></p>' + htmlAdicao(v.adicao, tab, vs);
  if (v.metodo === 'substituicao') return '<p><b>Método da substituição</b></p>' + htmlSubstituicao(v.subst, tab, vs);
  return '<div class="resposta-lida"><span class="mudo">(método não escolhido)</span></div>';
}
