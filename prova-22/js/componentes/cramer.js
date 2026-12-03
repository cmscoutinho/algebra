// componentes/cramer.js — montagem do sistema 3×3 com Regra de Sarrus e resolução guiada pela Regra de Cramer.
// Tudo é calculado pelo aluno; a plataforma só destaca as diagonais e monta a matriz com a coluna escolhida.
import { h, esc } from '../util.js';
import { htmlMat, numTxt, subscrito } from './matrizes.js';

const TIPO_DND = 'application/x-prova-coluna-b';
const vazio = v => v === undefined || v === null || String(v).trim() === '';

// Diagonais de Sarrus na matriz estendida 3×5 (convenção da aula: DP1..3, DS1..3)
const DIAG = {
  dp: [[[0, 0], [1, 1], [2, 2]], [[0, 1], [1, 2], [2, 3]], [[0, 2], [1, 3], [2, 4]]],
  ds: [[[0, 2], [1, 1], [2, 0]], [[0, 3], [1, 2], [2, 1]], [[0, 4], [1, 3], [2, 2]]]
};

/** Sistema (strings) a partir da resposta de um item "tabela" ou "sistema_sarrus". */
export function sistemaDe(valor, n) {
  const tab = Array.isArray(valor) ? valor : (valor && valor.sis) || null;
  if (!tab) return null;
  const s = Array.from({ length: n }, (_, i) => ((tab[i] || []).slice(0, n + 1)).map(x => String(x ?? '').trim()));
  return s.every(l => l.length === n + 1 && l.every(x => x !== '')) ? s : null;
}

function eqHtml(l, vs) {
  let s = '';
  vs.forEach((v, k) => { s += (k ? ' + ' : '') + `${esc(numTxt(l[k]) || '?')}<i>${v}</i>`; });
  return (s + ' = ' + esc(numTxt(l[vs.length]) || '?')).replace(/\+ −/g, '− ');
}

/* ============================================================
 *  Sistema + Sarrus
 * ============================================================ */

export class SistemaSarrus {
  /** op: {config:{n, vars, rotLinhas}, valor:{sis, dp, ds, det}, aoMudar} */
  constructor(el, op) {
    this.cfg = op.config;
    this.n = this.cfg.n || 3;
    this.vs = this.cfg.vars || ['x', 'y', 'z'];
    this.aoMudar = op.aoMudar || (() => {});
    const v = op.valor || {};
    this.v = {
      sis: Array.from({ length: this.n }, (_, i) => Array.from({ length: this.n + 1 }, (_, j) => String(((v.sis || [])[i] || [])[j] ?? ''))),
      dp: (v.dp || ['', '', '']).slice(), ds: (v.ds || ['', '', '']).slice(), det: v.det || ''
    };
    this.el = el;
    this.montar();
  }

  mudou() { this.aoMudar(JSON.parse(JSON.stringify(this.v))); }

  campo(valor, aoMudar, attrs = {}) {
    const i = h('input', Object.assign({ type: 'text', inputmode: 'numeric', spellcheck: 'false', autocomplete: 'off', class: 'cel-mat' }, attrs));
    i.value = valor;
    i.addEventListener('input', () => { aoMudar(i.value.trim()); this.mudou(); });
    return i;
  }

  montar() {
    const vs = this.vs;
    // Passo 1 — sistema em forma de equações
    const eqs = h('div', { class: 'eqs-edit' });
    this.v.sis.forEach((l, i) => {
      const linha = h('div', { class: 'eq-edit' }, h('span', { class: 'eq-rot' }, (this.cfg.rotLinhas || [])[i] || 'Equação ' + (i + 1)));
      vs.forEach((x, k) => {
        if (k) linha.append(h('span', { class: 'eq-op' }, '+'));
        linha.append(this.campo(l[k], val => { l[k] = val; this.desenharSarrus(); }, { 'aria-label': 'coeficiente de ' + x + ' na equação ' + (i + 1) }), h('i', { class: 'eq-var' }, x));
      });
      linha.append(h('span', { class: 'eq-op' }, '='), this.campo(l[this.n], val => { l[this.n] = val; this.desenharSarrus(); }, { 'aria-label': 'termo independente da equação ' + (i + 1) }));
      eqs.append(linha);
    });

    // Passo 2 — Sarrus
    this.tabSarrus = h('table', { class: 'sarrus-tab' });
    const prod = (tipo, k) => {
      const inp = this.campo(this.v[tipo][k], val => { this.v[tipo][k] = val; });
      const rot = h('span', { class: 'sarrus-rot ' + tipo }, (tipo === 'dp' ? 'DP' : 'DS') + subscrito(k + 1) + ' =');
      const ligar = el => {
        el.addEventListener('mouseenter', () => this.destacar(tipo, k));
        el.addEventListener('mouseleave', () => this.destacar());
      };
      inp.addEventListener('focus', () => this.destacar(tipo, k));
      inp.addEventListener('blur', () => this.destacar());
      const linha = h('div', { class: 'sarrus-prod' }, rot, inp);
      ligar(linha);
      return linha;
    };
    const det = this.campo(this.v.det, val => { this.v.det = val; }, { class: 'cel-mat largo' });

    this.el.append(h('div', { class: 'passos' },
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, '1. Monte o sistema (coeficientes de cada equação)'),
        h('p', { class: 'pequeno mudo' }, 'Use 0 quando a incógnita não aparece e 1 quando aparece sem número. Aceita negativos (−2).'), eqs),
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, '2. Regra de Sarrus: produtos das diagonais'),
        h('p', { class: 'pequeno mudo' }, 'A matriz dos coeficientes do SEU sistema aparece abaixo, com as duas primeiras colunas repetidas. Passe o mouse ou clique em um produto para ver a diagonal correspondente; faça a multiplicação no rascunho.'),
        h('div', { class: 'sarrus' },
          h('div', { class: 'sarrus-mat' }, this.tabSarrus),
          h('div', { class: 'sarrus-lista' }, h('div', { class: 'sarrus-col' }, h('b', { class: 'dp' }, 'Diagonais principais (↘)'), prod('dp', 0), prod('dp', 1), prod('dp', 2)),
            h('div', { class: 'sarrus-col' }, h('b', { class: 'ds' }, 'Diagonais secundárias (↙)'), prod('ds', 0), prod('ds', 1), prod('ds', 2))))),
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, '3. Determinante'),
        h('div', { class: 'linha-flex' }, h('span', { html: 'Δ = (DP₁ + DP₂ + DP₃) − (DS₁ + DS₂ + DS₃) =' }), det))));
    this.desenharSarrus();
  }

  desenharSarrus() {
    const t = this.tabSarrus;
    t.innerHTML = '';
    this.celulas = [];
    for (let i = 0; i < 3; i++) {
      const tr = h('tr');
      const linha = [];
      for (let j = 0; j < 5; j++) {
        const val = (this.v.sis[i] || [])[j % 3];
        const td = h('td', { class: j >= 3 ? 'rep' : '' }, vazio(val) ? '·' : numTxt(val));
        linha.push(td);
        tr.append(td);
      }
      this.celulas.push(linha);
      t.append(tr);
    }
  }

  destacar(tipo, k) {
    (this.celulas || []).forEach(l => l.forEach(td => td.classList.remove('dp', 'ds')));
    if (!tipo) return;
    DIAG[tipo][k].forEach(([i, j]) => this.celulas[i][j].classList.add(tipo));
  }
}

export function htmlSistemaSarrus(cfg, v) {
  v = v || {};
  const vs = cfg.vars || ['x', 'y', 'z'];
  const sis = v.sis || [];
  const eqs = sis.length ? sis.map((l, i) => `<div><span class="eq-rot">${esc((cfg.rotLinhas || [])[i] || 'Eq. ' + (i + 1))}</span> ${eqHtml(l || [], vs)}</div>`).join('') : '<span class="mudo">(vazio)</span>';
  const lista = (arr, p) => [0, 1, 2].map(k => `${p}${subscrito(k + 1)} = <b>${esc(numTxt((arr || [])[k]) || '_')}</b>`).join(' · ');
  return `<div class="sistema"><div class="eqs">${eqs}</div></div>` +
    `<p class="pequeno">${lista(v.dp, 'DP')}<br>${lista(v.ds, 'DS')}</p><p><b>Δ = ${esc(numTxt(v.det) || '_')}</b></p>`;
}

/* ============================================================
 *  Regra de Cramer guiada
 * ============================================================ */

export class Cramer {
  /** op: {config:{fonte, n, vars, pedirDelta}, valor:{col, det, sol, delta}, obterFonte: () => valor do item fonte, aoMudar} */
  constructor(el, op) {
    this.cfg = op.config;
    this.n = this.cfg.n;
    this.vs = this.cfg.vars;
    this.obterFonte = op.obterFonte;
    this.aoMudar = op.aoMudar || (() => {});
    const v = op.valor || {};
    this.v = { col: Object.assign({}, v.col || {}), det: Object.assign({}, v.det || {}), sol: Object.assign({}, v.sol || {}), delta: v.delta || '' };
    this.id = 'cr' + Math.random().toString(36).slice(2, 8);
    this.el = el;
    this.montar();
  }

  mudou() { this.aoMudar(JSON.parse(JSON.stringify(this.v))); }

  /** Chamado quando o item-fonte muda. */
  atualizar() { this.desenharTopo(); this.cartoes.forEach(c => { c.redesenhar(); c.atualizarDelta(); }); }

  campo(valor, aoMudar, attrs = {}) {
    const i = h('input', Object.assign({ type: 'text', inputmode: 'numeric', spellcheck: 'false', autocomplete: 'off', class: 'cel-mat largo' }, attrs));
    i.value = valor;
    i.addEventListener('input', () => { aoMudar(i.value.trim()); this.mudou(); });
    return i;
  }

  sistema() { return sistemaDe(this.obterFonte(), this.n); }

  deltaTexto() {
    if (this.cfg.pedirDelta) return this.v.delta;
    const f = this.obterFonte();
    return f && !Array.isArray(f) ? f.det || '' : '';
  }

  montar() {
    this.topo = h('div', { class: 'cramer-topo' });
    this.cartoes = [];
    const grade = h('div', { class: 'cramer-grade' });
    this.vs.forEach((x, k) => {
      const c = this.cartao(x, k);
      this.cartoes.push(c);
      grade.append(c.el);
    });
    this.el.append(h('div', { class: 'passos' },
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, 'Sistema e determinante principal'), this.topo),
      h('div', { class: 'passo' }, h('div', { class: 'passo-tit' }, 'Para cada incógnita: troque a coluna certa pela coluna b dos termos independentes, calcule o determinante e divida por Δ'),
        h('p', { class: 'pequeno mudo' }, 'Arraste o cartão “b” até o cabeçalho da coluna que deve ser substituída (ou clique no cabeçalho). Clique de novo para desfazer. Calcule o determinante no rascunho.'),
        grade)));
    this.desenharTopo();
  }

  desenharTopo() {
    this.topo.innerHTML = '';
    const sis = this.sistema();
    if (!sis) { this.topo.append(h('div', { class: 'aviso-box ambar' }, 'Preencha primeiro o item anterior: a Regra de Cramer usa o sistema que você montou.')); return; }
    const coef = sis.map(l => l.slice(0, this.n));
    const b = sis.map(l => [l[this.n]]);
    const linha = h('div', { class: 'linha-flex', style: { alignItems: 'center', gap: '18px' } },
      h('span', { html: htmlMat(coef, { nome: 'A' }) }), h('span', { html: htmlMat(b, { nome: 'b' }) }));
    this.topo.append(linha);
    if (this.cfg.pedirDelta) {
      this.topo.append(h('div', { class: 'linha-flex', style: { marginTop: '10px' } }, h('span', { html: 'Δ = det <i>A</i> =' }),
        this.campo(this.v.delta, val => { this.v.delta = val; this.cartoes.forEach(c => c.atualizarDelta()); })));
    } else {
      const d = this.deltaTexto();
      this.topo.append(h('p', { style: { marginTop: '10px' } }, 'Δ calculado no item anterior: ', h('b', {}, d ? numTxt(d) : '(ainda não informado)')));
    }
  }

  cartao(x, k) {
    const caixa = h('div', { class: 'cramer-cartao' });
    const corpo = h('div');
    const rotDelta = h('span', { class: 'pequeno mudo' });
    const det = this.campo(this.v.det[x] || '', val => { this.v.det[x] = val; });
    const sol = this.campo(this.v.sol[x] || '', val => { this.v.sol[x] = val; });
    const self = this;
    const c = {
      el: caixa,
      atualizarDelta() { const d = self.deltaTexto(); rotDelta.textContent = d ? '(Δ = ' + numTxt(d) + ')' : ''; },
      redesenhar() {
        corpo.innerHTML = '';
        const sis = self.sistema();
        if (!sis) { corpo.append(h('p', { class: 'mudo pequeno' }, 'Aguardando o sistema do item anterior.')); return; }
        const escolhida = self.v.col[x] === undefined || self.v.col[x] === '' ? -1 : Number(self.v.col[x]);
        const fich = h('span', { class: 'chip ficha-b' + (escolhida >= 0 ? ' usada' : ''), draggable: 'true', title: 'Arraste até a coluna que será substituída' }, 'b');
        fich.addEventListener('dragstart', ev => ev.dataTransfer.setData(TIPO_DND, JSON.stringify({ id: self.id, x })));
        const tab = h('table', { class: 'cramer-mat' });
        const cab = h('tr');
        self.vs.forEach((vv, j) => {
          const th = h('th', { class: 'col-alvo' + (j === escolhida ? ' escolhida' : ''), title: 'Substituir a coluna de ' + vv + ' por b', html: j === escolhida ? 'b' : '<i>' + vv + '</i>' });
          th.addEventListener('click', () => { self.v.col[x] = escolhida === j ? '' : String(j); c.redesenhar(); self.mudou(); });
          th.addEventListener('dragover', ev => { if (Array.from(ev.dataTransfer.types).includes(TIPO_DND)) { ev.preventDefault(); th.classList.add('alvo'); } });
          th.addEventListener('dragleave', () => th.classList.remove('alvo'));
          th.addEventListener('drop', ev => {
            th.classList.remove('alvo');
            const raw = ev.dataTransfer.getData(TIPO_DND); if (!raw) return;
            ev.preventDefault();
            const d = JSON.parse(raw); if (d.id !== self.id || d.x !== x) return;
            self.v.col[x] = String(j); c.redesenhar(); self.mudou();
          });
          cab.append(th);
        });
        tab.append(cab);
        sis.forEach(l => {
          tab.append(h('tr', {}, ...self.vs.map((_, j) => h('td', { class: j === escolhida ? 'subst' : '' }, numTxt(j === escolhida ? l[self.n] : l[j])))));
        });
        corpo.append(h('div', { class: 'linha-flex', style: { alignItems: 'center', gap: '14px' } },
          h('span', { class: 'mat-br' }, tab), fich, escolhida >= 0 ? h('span', { class: 'pequeno mudo' }, 'coluna ' + (escolhida + 1) + ' substituída') : h('span', { class: 'pequeno mudo' }, '← escolha a coluna')));
      }
    };
    caixa.append(h('div', { class: 'cramer-tit', html: 'Δ<i>' + x + '</i>' }), corpo,
      h('div', { class: 'linha-flex cramer-res' }, h('span', { html: 'Δ<i>' + x + '</i> =' }), det),
      h('div', { class: 'linha-flex cramer-res' }, h('span', { html: '<i>' + x + '</i> = Δ<i>' + x + '</i> / Δ =' }), sol, rotDelta));
    c.redesenhar();
    c.atualizarDelta();
    return c;
  }
}

export function htmlCramer(cfg, v, fonte) {
  v = v || {};
  const sis = sistemaDe(fonte, cfg.n);
  let s = '';
  if (sis) s += `<div class="linha-flex">${htmlMat(sis.map(l => l.slice(0, cfg.n)), { nome: 'A' })}${htmlMat(sis.map(l => [l[cfg.n]]), { nome: 'b' })}</div>`;
  else s += '<p class="mudo pequeno">(sistema do item anterior incompleto)</p>';
  if (cfg.pedirDelta) s += `<p>Δ = <b>${esc(numTxt(v.delta) || '_')}</b></p>`;
  s += '<table class="dados"><tr><th>Incógnita</th><th>Coluna substituída por b</th><th>Determinante</th><th>Valor</th></tr>' +
    cfg.vars.map(x => {
      const c = (v.col || {})[x];
      const col = c === undefined || c === '' ? '<span class="mudo">—</span>' : 'coluna ' + (Number(c) + 1) + ' (' + cfg.vars[Number(c)] + ')';
      return `<tr><td><i>${x}</i></td><td>${col}</td><td>Δ<i>${x}</i> = ${esc(numTxt((v.det || {})[x]) || '_')}</td><td><i>${x}</i> = ${esc(numTxt((v.sol || {})[x]) || '_')}</td></tr>`;
    }).join('') + '</table>';
  return s;
}
