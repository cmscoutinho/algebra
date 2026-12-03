// componentes/matrizes.js — entrada de matrizes, perguntas curtas, multiplicação guiada e verdadeiro/falso.
// A plataforma não faz as contas pelo aluno: ela só organiza a resposta e destaca as posições envolvidas.
import { h, esc } from '../util.js';

const SUBS = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
export const subscrito = s => String(s).split('').map(c => SUBS[c] || c).join('');
export const numTxt = v => {
  const s = v === null || v === undefined ? '' : String(v).trim();
  return s === '' ? '' : s.replace(/^-/, '−');
};
const vazio = v => v === undefined || v === null || String(v).trim() === '';

/** Matriz em branco (strings). */
export function matrizVazia(m, n, base) {
  return Array.from({ length: m }, (_, i) => Array.from({ length: n }, (_, j) => (((base || [])[i] || [])[j] ?? '') + ''));
}

/** HTML somente leitura de uma matriz com colchetes. */
export function htmlMat(m, { nome, rotLinhas, unidade } = {}) {
  if (!m || !m.length) return `<span class="mat-exib">${nome ? '<i>' + esc(nome) + '</i> = ' : ''}<span class="mudo pequeno">(vazia)</span></span>`;
  let t = '<span class="mat-br"><table>';
  m.forEach((l, i) => {
    t += '<tr>' + (rotLinhas ? `<th class="mat-rot">${esc(rotLinhas[i])}</th>` : '') +
      l.map(x => `<td>${vazio(x) ? '<span class="mudo">_</span>' : esc(numTxt(x))}</td>`).join('') + '</tr>';
  });
  t += '</table></span>';
  return `<span class="mat-exib">${nome ? '<i>' + esc(nome) + '</i> = ' : ''}${unidade ? '<span class="pequeno mudo">(' + esc(unidade) + ')</span> ' : ''}${t}</span>`;
}

/**
 * Grade editável com colchetes. op: {nome, letra, linhas, colunas, valor, aoMudar, aoFocar(i,j), rotLinhas, unidade}
 * Ao focar uma célula, mostra o elemento e a posição (ex.: l₂₃ — linha 2, coluna 3).
 */
export class Grade {
  constructor(op) {
    this.op = op;
    this.v = matrizVazia(op.linhas, op.colunas, op.valor);
    this.el = h('div', { class: 'grade-mat' });
    this.dica = h('div', { class: 'grade-dica' }, ' ');
    this.montar();
  }

  getValor() { return this.v.map(l => l.slice()); }

  montar() {
    const op = this.op;
    this.el.innerHTML = '';
    this.inputs = [];
    const tab = h('table');
    for (let i = 0; i < op.linhas; i++) {
      const tr = h('tr', {}, op.rotLinhas ? h('th', { class: 'mat-rot' }, op.rotLinhas[i]) : null);
      const linha = [];
      for (let j = 0; j < op.colunas; j++) {
        const inp = h('input', { type: 'text', class: 'cel-mat', inputmode: 'numeric', spellcheck: 'false', autocomplete: 'off', 'aria-label': `${op.letra || 'a'}${i + 1}${j + 1}` });
        inp.value = this.v[i][j];
        inp.addEventListener('input', () => { this.v[i][j] = inp.value.trim(); op.aoMudar && op.aoMudar(this.getValor()); });
        inp.addEventListener('focus', () => {
          this.dica.innerHTML = `<i>${esc(op.letra || 'a')}</i><sub>${i + 1}${j + 1}</sub> — linha ${i + 1}, coluna ${j + 1}`;
          this.dica.classList.add('ativa');
          op.aoFocar && op.aoFocar(i, j);
        });
        inp.addEventListener('blur', () => { this.dica.classList.remove('ativa'); this.dica.innerHTML = '\u00a0'; op.aoSair && op.aoSair(); });
        inp.addEventListener('keydown', ev => this.navegar(ev, i, j));
        linha.push(inp);
        tr.append(h('td', {}, inp));
      }
      this.inputs.push(linha);
      tab.append(tr);
    }
    this.tab = tab;
    this.el.append(h('div', { class: 'grade-linha' },
      op.nome ? h('span', { class: 'grade-nome', html: '<i>' + esc(op.nome) + '</i>' + (op.unidade ? ' <span class="pequeno mudo">(' + esc(op.unidade) + ')</span>' : '') + ' =' }) : null,
      h('span', { class: 'mat-br' }, tab),
      h('span', { class: 'pequeno mudo grade-ordem' }, op.linhas + '×' + op.colunas)), this.dica);
  }

  /** Setas e Enter movem entre as células. */
  navegar(ev, i, j) {
    const mov = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0], Enter: [0, 1] }[ev.key];
    if (!mov) return;
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && ev.target.selectionStart !== (ev.key === 'ArrowRight' ? ev.target.value.length : 0)) return;
    let ni = i + mov[0], nj = j + mov[1];
    if (ev.key === 'Enter' && nj >= this.op.colunas) { ni = i + 1; nj = 0; }
    const alvo = (this.inputs[ni] || [])[nj];
    if (alvo) { ev.preventDefault(); alvo.focus(); alvo.select(); }
  }

  destacar({ linha = -1, coluna = -1 } = {}) {
    this.inputs.forEach((l, i) => l.forEach((inp, j) => inp.parentElement.classList.toggle('dest', i === linha || j === coluna)));
  }
}

/* ============================================================
 *  Perguntas curtas (opções, lista suspensa ou número)
 * ============================================================ */

export function montarPerguntas(perguntas, valores, aoMudar) {
  const v = Object.assign({}, valores || {});
  const caixa = h('div', { class: 'perguntas' });
  (perguntas || []).forEach(p => {
    let ctrl;
    if (p.tipo === 'opcoes') {
      ctrl = h('div', { class: 'chips-opcoes' });
      const desenhar = () => {
        ctrl.innerHTML = '';
        p.opcoes.forEach(o => ctrl.append(h('button', { type: 'button', class: 'chip-op' + (v[p.id] === o ? ' marcada' : ''), onclick: () => { v[p.id] = v[p.id] === o ? '' : o; desenhar(); aoMudar(Object.assign({}, v)); } }, o)));
      };
      desenhar();
    } else if (p.tipo === 'selecao') {
      ctrl = h('select', {}, h('option', { value: '' }, '— selecione —'), ...p.opcoes.map(o => h('option', { value: o }, o)));
      ctrl.value = v[p.id] || '';
      ctrl.addEventListener('change', () => { v[p.id] = ctrl.value; aoMudar(Object.assign({}, v)); });
    } else {
      const inp = h('input', { type: 'text', inputmode: 'numeric', class: 'num-curto', spellcheck: 'false', autocomplete: 'off' });
      inp.value = v[p.id] || '';
      inp.addEventListener('input', () => { v[p.id] = inp.value.trim(); aoMudar(Object.assign({}, v)); });
      ctrl = h('span', { class: 'num-unid' }, p.unidade === 'R$' ? h('span', { class: 'unid' }, 'R$') : null, inp, p.unidade && p.unidade !== 'R$' ? h('span', { class: 'unid' }, p.unidade) : null);
    }
    caixa.append(h('div', { class: 'pergunta' }, h('span', { class: 'pergunta-txt', html: p.texto }), ctrl));
  });
  return caixa;
}

export function htmlPerguntas(perguntas, valores) {
  if (!perguntas || !perguntas.length) return '';
  const v = valores || {};
  return '<div class="perguntas leitura">' + perguntas.map(p => {
    const r = v[p.id];
    const txt = vazio(r) ? '<span class="mudo">(não respondido)</span>' : esc((p.unidade === 'R$' ? 'R$ ' : '') + r + (p.unidade && p.unidade !== 'R$' ? ' ' + p.unidade : ''));
    return `<div class="pergunta"><span class="pergunta-txt">${p.texto}</span><b>${txt}</b></div>`;
  }).join('') + '</div>';
}

/* ============================================================
 *  Item "matrizes": uma ou mais grades + perguntas
 * ============================================================ */

export class Matrizes {
  /** op: {config:{grades:[{id,nome,letra,linhas,colunas}], perguntas}, valor:{g:{}, p:{}}, aoMudar} */
  constructor(el, op) {
    const cfg = op.config || {};
    this.v = { g: Object.assign({}, (op.valor && op.valor.g) || {}), p: Object.assign({}, (op.valor && op.valor.p) || {}) };
    const mudar = () => op.aoMudar({ g: Object.assign({}, this.v.g), p: Object.assign({}, this.v.p) });
    const linha = h('div', { class: 'grades' });
    (cfg.grades || []).forEach(g => {
      const grade = new Grade(Object.assign({}, g, { valor: this.v.g[g.id], aoMudar: m => { this.v.g[g.id] = m; mudar(); } }));
      linha.append(grade.el);
    });
    el.append(linha);
    if (cfg.perguntas && cfg.perguntas.length) el.append(montarPerguntas(cfg.perguntas, this.v.p, p => { this.v.p = p; mudar(); }));
  }
}

export function htmlMatrizes(cfg, v) {
  v = v || {};
  return '<div class="grades">' + (cfg.grades || []).map(g => htmlMat((v.g || {})[g.id], { nome: g.nome, rotLinhas: g.rotLinhas, unidade: g.unidade })).join('') + '</div>' + htmlPerguntas(cfg.perguntas, v.p);
}

/* ============================================================
 *  Item "formulario": só perguntas
 * ============================================================ */

export class Formulario {
  constructor(el, op) {
    this.p = Object.assign({}, (op.valor && op.valor.p) || {});
    el.append(montarPerguntas((op.config || {}).perguntas, this.p, p => { this.p = p; op.aoMudar({ p }); }));
  }
}
export const htmlFormulario = (cfg, v) => htmlPerguntas(cfg.perguntas, (v || {}).p);

/* ============================================================
 *  Item "multiplicacao": montar A e B, decidir se A·B existe e calcular C
 *  Ao focar c_ij, a linha i de A e a coluna j de B ficam destacadas.
 * ============================================================ */

export class Multiplicacao {
  constructor(el, op) {
    this.cfg = op.config;
    this.aoMudar = op.aoMudar || (() => {});
    const v = op.valor || {};
    this.v = { g: Object.assign({}, v.g || {}), possivel: v.possivel || '', ordem: (v.ordem || ['', '']).slice(), p: Object.assign({}, v.p || {}) };
    this.el = el;
    this.montar();
  }

  mudou() { this.aoMudar(JSON.parse(JSON.stringify(this.v))); }

  montar() {
    const { A, B, C } = this.cfg;
    this.gA = new Grade(Object.assign({}, A, { valor: this.v.g[A.id], aoMudar: m => { this.v.g[A.id] = m; this.mudou(); } }));
    this.gB = new Grade(Object.assign({}, B, { valor: this.v.g[B.id], aoMudar: m => { this.v.g[B.id] = m; this.mudou(); } }));

    // Passo 2 — é possível? qual a ordem?
    const chips = h('div', { class: 'chips-opcoes' });
    const desenharChips = () => {
      chips.innerHTML = '';
      [['sim', 'Sim, é possível'], ['nao', 'Não é possível']].forEach(([id, t]) => chips.append(h('button', { type: 'button', class: 'chip-op' + (this.v.possivel === id ? ' marcada' : ''), onclick: () => { this.v.possivel = this.v.possivel === id ? '' : id; desenharChips(); this.desenharC(); this.mudou(); } }, t)));
    };
    desenharChips();
    const sel = k => {
      const s = h('select', { class: 'sel-ordem' }, h('option', { value: '' }, '?'), ...[1, 2, 3].map(n => h('option', { value: String(n) }, String(n))));
      s.value = this.v.ordem[k] || '';
      s.addEventListener('change', () => { this.v.ordem[k] = s.value; this.desenharC(); this.mudou(); });
      return s;
    };
    this.caixaC = h('div');
    this.dicaC = h('div', { class: 'mult-dica pequeno' });

    this.el.append(h('div', { class: 'passos' },
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, '1. Monte as matrizes a partir das tabelas do enunciado'),
        h('div', { class: 'grades' }, this.gA.el, this.gB.el)),
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit', html: `2. O produto <i>${esc(A.nome)}</i>·<i>${esc(B.nome)}</i> é possível? Qual é a ordem do resultado?` }),
        h('div', { class: 'linha-flex' }, chips, h('span', { class: 'ordem-res' }, 'Ordem de ', h('i', {}, C.nome), ': ', sel(0), ' × ', sel(1)))),
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit', html: `3. Calcule <i>${esc(C.nome)}</i> = <i>${esc(A.nome)}</i>·<i>${esc(B.nome)}</i>` }),
        h('p', { class: 'pequeno mudo' }, `Ao clicar em um elemento de ${C.nome}, a linha de ${A.nome} e a coluna de ${B.nome} usadas na conta ficam destacadas. As contas são suas: use o rascunho.`),
        this.caixaC, this.dicaC)));
    if (this.cfg.perguntas && this.cfg.perguntas.length) {
      this.el.append(h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, '4. Interprete o resultado'),
        montarPerguntas(this.cfg.perguntas, this.v.p, p => { this.v.p = p; this.mudou(); })));
    }
    this.desenharC();
  }

  desenharC() {
    const { A, B, C } = this.cfg;
    this.caixaC.innerHTML = '';
    this.dicaC.textContent = '';
    if (this.v.possivel === 'nao') { this.caixaC.append(h('div', { class: 'aviso-box ambar' }, 'Você indicou que o produto não é possível. Se mudar de ideia, marque “Sim” no passo 2.')); return; }
    const m = Number(this.v.ordem[0]), n = Number(this.v.ordem[1]);
    if (this.v.possivel !== 'sim' || !m || !n) { this.caixaC.append(h('div', { class: 'aviso-box' }, 'Responda o passo 2 (marque se é possível e escolha a ordem) para liberar a matriz do resultado.')); return; }
    const anterior = this.v.g[C.id];
    this.v.g[C.id] = matrizVazia(m, n, anterior);
    const g = new Grade(Object.assign({}, C, {
      linhas: m, colunas: n, valor: this.v.g[C.id],
      aoMudar: mm => { this.v.g[C.id] = mm; this.mudou(); },
      aoFocar: (i, j) => {
        this.gA.destacar({ linha: i }); this.gB.destacar({ coluna: j });
        this.dicaC.innerHTML = `<i>${esc(C.letra)}</i><sub>${i + 1}${j + 1}</sub> = (linha ${i + 1} de <i>${esc(A.nome)}</i>) · (coluna ${j + 1} de <i>${esc(B.nome)}</i>): multiplique elemento a elemento e some.`;
      },
      aoSair: () => { this.gA.destacar(); this.gB.destacar(); }
    }));
    this.caixaC.append(g.el);
  }
}

export function htmlMultiplicacao(cfg, v) {
  v = v || {};
  const g = v.g || {};
  const ord = (v.ordem || []).filter(Boolean).join('×');
  return '<div class="grades">' + htmlMat(g[cfg.A.id], { nome: cfg.A.nome }) + htmlMat(g[cfg.B.id], { nome: cfg.B.nome }) + '</div>' +
    `<p>Produto <i>${esc(cfg.A.nome)}</i>·<i>${esc(cfg.B.nome)}</i>: <b>${v.possivel === 'sim' ? 'possível' : v.possivel === 'nao' ? 'não é possível' : '<span class="mudo">(não respondido)</span>'}</b>` +
    (ord ? ` · ordem do resultado: <b>${esc(ord)}</b>` : '') + '</p>' +
    '<div class="grades">' + htmlMat(g[cfg.C.id], { nome: cfg.C.nome }) + '</div>' + htmlPerguntas(cfg.perguntas, v.p);
}

/* ============================================================
 *  Item "vf": verdadeiro ou falso + justificativa
 * ============================================================ */

export class VF {
  constructor(el, op) {
    this.v = { vf: (op.valor && op.valor.vf) || '', just: (op.valor && op.valor.just) || '' };
    const mudar = () => op.aoMudar(Object.assign({}, this.v));
    const botoes = h('div', { class: 'vf-botoes' });
    const desenhar = () => {
      botoes.innerHTML = '';
      [['V', 'Verdadeira'], ['F', 'Falsa']].forEach(([k, t]) => botoes.append(h('button', { type: 'button', class: 'vf-btn vf-' + k + (this.v.vf === k ? ' marcada' : ''), onclick: () => { this.v.vf = this.v.vf === k ? '' : k; desenhar(); mudar(); } },
        h('b', {}, k), ' ', t)));
    };
    desenhar();
    const ta = h('textarea', { rows: '3', spellcheck: 'false', placeholder: 'Justifique a sua classificação (por que a afirmação é verdadeira ou falsa?)' });
    ta.value = this.v.just;
    ta.addEventListener('input', () => { this.v.just = ta.value; mudar(); });
    el.append(botoes, h('label', { class: 'campo', style: { marginTop: '10px' } }, 'Justificativa', ta));
  }
}

export function htmlVF(v) {
  v = v || {};
  return `<div class="resposta-lida"><b>${v.vf === 'V' ? 'V — Verdadeira' : v.vf === 'F' ? 'F — Falsa' : '<span class="mudo">(sem classificação)</span>'}</b><br>` +
    `<span class="pequeno mudo">Justificativa:</span> ${v.just ? esc(v.just) : '<span class="mudo">(em branco)</span>'}</div>`;
}
