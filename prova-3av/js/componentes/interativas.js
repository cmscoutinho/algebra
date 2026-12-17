// interativas.js — componente das questões interativas de Teoria de Grafos:
//   Sequencia: uma fileira de caixas em que o aluno digita, na ordem, os valores pedidos
//   (sequência de um percurso, estimativas e predecessores do Dijkstra etc.).
import { h, esc } from '../util.js';

const norm = (x, letras) => {
  let s = String(x === undefined || x === null ? '' : x).trim().replace(/[−–—]/g, '-');
  return letras ? s.toUpperCase() : s;
};

export class Sequencia {
  /** op: {n, cabecalho?:[rótulos], letras?:bool, placeholder?, valor:[...], aoMudar} */
  constructor(el, op) {
    this.el = el; this.op = op;
    const v = Array.isArray(op.valor) ? op.valor : [];
    this.vals = Array.from({ length: op.n }, (_, i) => norm(v[i], op.letras));
    this.montar();
  }

  montar() {
    const op = this.op;
    this.caixas = this.vals.map((x, i) => {
      const inp = h('input', {
        type: 'text', class: 'seq-caixa', maxlength: '4', autocomplete: 'off', spellcheck: 'false',
        inputmode: op.letras ? 'text' : 'numeric', 'aria-label': (op.cabecalho ? op.cabecalho[i] : 'posição ' + (i + 1))
      });
      inp.value = x;
      inp.addEventListener('input', () => {
        const nv = norm(inp.value, op.letras);
        if (op.letras && inp.value !== nv) { const p = inp.selectionStart; inp.value = nv; try { inp.setSelectionRange(p, p); } catch (e) { /* ok */ } }
        this.vals[i] = nv; inp.classList.toggle('cheia', nv !== '');
        op.aoMudar(this.vals.slice());
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' || (e.key === ' ' && inp.value.trim() !== '')) { e.preventDefault(); this.focar(i + 1); }
        else if (e.key === 'Backspace' && inp.value === '' && i > 0) { e.preventDefault(); this.focar(i - 1); }
        else if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length) { e.preventDefault(); this.focar(i + 1); }
        else if (e.key === 'ArrowLeft' && inp.selectionStart === 0) { e.preventDefault(); this.focar(i - 1); }
      });
      inp.classList.toggle('cheia', x !== '');
      return inp;
    });
    const col = (i, inp) => h('div', { class: 'seq-col' }, op.cabecalho ? h('span', { class: 'seq-cab' }, op.cabecalho[i]) : h('span', { class: 'seq-cab mudo' }, (i + 1) + 'º'), inp);
    this.el.append(
      h('div', { class: 'seq-linha' }, ...this.caixas.map((inp, i) => col(i, inp)),
        h('button', { type: 'button', class: 'btn sec peq seq-limpar', title: 'Apagar todas as caixas deste item', onclick: () => this.limpar() }, '✕ Limpar')));
  }

  focar(i) { const c = this.caixas[i]; if (c) { c.focus(); c.select(); } }

  limpar() {
    this.caixas.forEach(c => { c.value = ''; c.classList.remove('cheia'); });
    this.vals = this.vals.map(() => '');
    this.op.aoMudar(this.vals.slice());
    this.focar(0);
  }
}

/** Somente leitura (arquivo da prova, professor, resultado). gabarito: array esperado (opcional). */
export function htmlSequencia(cfg, v, gabarito) {
  const vals = Array.isArray(v) ? v : [];
  const vazio = !vals.some(x => String(x || '').trim() !== '');
  const igual = (a, b) => {
    const n = x => String(x === undefined || x === null ? '' : x).trim().replace(/[−–—]/g, '-').toUpperCase();
    const x = n(a), y = n(b);
    if (!x) return false;
    return /^[+-]?\d+$/.test(x) && /^[+-]?\d+$/.test(y) ? Number(x) === Number(y) : x === y;
  };
  let s = '<table class="seq-lida">';
  s += '<tr><th></th>' + Array.from({ length: cfg.n }, (_, i) => `<th>${esc(cfg.cabecalho ? cfg.cabecalho[i] : (i + 1) + 'º')}</th>`).join('') + '</tr>';
  s += '<tr><td class="mudo">Resposta</td>' + Array.from({ length: cfg.n }, (_, i) => {
    const x = String(vals[i] === undefined || vals[i] === null ? '' : vals[i]).trim();
    const marca = gabarito ? (igual(x, gabarito[i]) ? ' ok' : ' nok') : '';
    return `<td class="seq-v${marca}">${x ? esc(x) : '<span class="mudo">□</span>'}</td>`;
  }).join('') + '</tr>';
  if (gabarito) s += '<tr><td class="mudo">Esperado</td>' + gabarito.map(x => `<td class="seq-v">${esc(x)}</td>`).join('') + '</tr>';
  s += '</table>';
  return vazio && !gabarito ? '<div class="resposta-lida"><span class="mudo">(não preenchido)</span></div>' : s;
}

/* ============================================================
 *  Plano cartesiano: o aluno clica no ponto (inteiro) onde termina o vetor pedido.
 *  config: {xmin, xmax, ymin, ymax, vetores:[{nome, de:[x,y], para:[x,y]}], rotulo:'r'}
 *  valor: {x, y} ou null
 * ============================================================ */
const COR_VET = ['#2b6cb0', '#c05621', '#2f855a', '#805ad5'];

function svgPlano(cfg, ponto, op = {}) {
  const { xmin, xmax, ymin, ymax } = cfg;
  const u = op.unidade || 34, pad = 26;
  const W = (xmax - xmin) * u + 2 * pad, H = (ymax - ymin) * u + 2 * pad;
  const X = x => pad + (x - xmin) * u, Y = y => pad + (ymax - y) * u;
  let s = `<svg class="plano" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="plano cartesiano">`;
  s += '<defs>' + COR_VET.concat(['#1c2030', '#c53030']).map((c, i) => `<marker id="pl${op.idm || ''}${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('') + '</defs>';
  for (let x = xmin; x <= xmax; x++) s += `<line x1="${X(x)}" y1="${Y(ymin)}" x2="${X(x)}" y2="${Y(ymax)}" stroke="${x === 0 ? '#1c2030' : '#e2e5ef'}" stroke-width="${x === 0 ? 1.6 : 1}"/>`;
  for (let y = ymin; y <= ymax; y++) s += `<line x1="${X(xmin)}" y1="${Y(y)}" x2="${X(xmax)}" y2="${Y(y)}" stroke="${y === 0 ? '#1c2030' : '#e2e5ef'}" stroke-width="${y === 0 ? 1.6 : 1}"/>`;
  for (let x = xmin; x <= xmax; x++) if (x !== 0 && x % 2 === 0) s += `<text x="${X(x)}" y="${Y(0) + 15}" font-size="11" text-anchor="middle" fill="#6b7194" font-family="Arial">${x}</text>`;
  for (let y = ymin; y <= ymax; y++) if (y !== 0 && y % 2 === 0) s += `<text x="${X(0) - 6}" y="${Y(y) + 4}" font-size="11" text-anchor="end" fill="#6b7194" font-family="Arial">${y}</text>`;
  s += `<text x="${X(xmax) - 4}" y="${Y(0) - 6}" font-size="13" font-style="italic" text-anchor="end" fill="#1c2030" font-family="Arial">x</text><text x="${X(0) + 8}" y="${Y(ymax) + 12}" font-size="13" font-style="italic" fill="#1c2030" font-family="Arial">y</text>`;
  (cfg.vetores || []).forEach((v, i) => {
    const [x1, y1] = v.de || [0, 0], [x2, y2] = v.para, c = COR_VET[i % COR_VET.length];
    s += `<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="${c}" stroke-width="3" marker-end="url(#pl${op.idm || ''}${i % COR_VET.length})"/>`;
    s += `<text x="${(X(x1) + X(x2)) / 2 + 8}" y="${(Y(y1) + Y(y2)) / 2 - 6}" font-size="14" font-weight="700" fill="${c}" font-family="Arial">${esc(v.nome)}</text>`;
  });
  if (ponto && Number.isFinite(ponto.x) && Number.isFinite(ponto.y)) {
    const k = op.errado ? COR_VET.length + 1 : COR_VET.length, c = op.errado ? '#c53030' : '#1c2030';
    s += `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(ponto.x)}" y2="${Y(ponto.y)}" stroke="${c}" stroke-width="3.5" stroke-dasharray="${op.esperado ? '6 4' : ''}" marker-end="url(#pl${op.idm || ''}${k})"/>`;
    s += `<circle cx="${X(ponto.x)}" cy="${Y(ponto.y)}" r="5" fill="${c}"/><text x="${X(ponto.x) + 8}" y="${Y(ponto.y) - 8}" font-size="14" font-weight="700" fill="${c}" font-family="Arial">${esc(cfg.rotulo || 'r')} = (${ponto.x}, ${ponto.y})</text>`;
  }
  if (op.extra) s += op.extra;
  return s + '</svg>';
}

let idPlano = 0;
export class Plano {
  constructor(el, op) {
    this.el = el; this.op = op; this.idm = 'p' + (++idPlano);
    const v = op.valor;
    this.ponto = v && Number.isFinite(Number(v.x)) && Number.isFinite(Number(v.y)) ? { x: Number(v.x), y: Number(v.y) } : null;
    this.caixa = h('div', { class: 'plano-caixa' });
    this.info = h('div', { class: 'plano-info' });
    this.el.append(this.caixa, h('div', { class: 'linha-flex', style: { marginTop: '6px' } }, this.info,
      h('button', { type: 'button', class: 'btn sec peq', onclick: () => { this.ponto = null; this.desenhar(); this.op.aoMudar(null); } }, '✕ Apagar ponto')));
    this.desenhar();
  }
  desenhar() {
    const cfg = this.op;
    this.caixa.innerHTML = svgPlano(cfg, this.ponto, { idm: this.idm });
    const svg = this.caixa.querySelector('svg');
    svg.style.cursor = 'crosshair';
    svg.addEventListener('click', e => {
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
      const px = (e.clientX - r.left) * vb.width / r.width, py = (e.clientY - r.top) * vb.height / r.height;
      const u = 34, pad = 26;
      const x = Math.round((px - pad) / u + cfg.xmin), y = Math.round(cfg.ymax - (py - pad) / u);
      if (x < cfg.xmin || x > cfg.xmax || y < cfg.ymin || y > cfg.ymax) return;
      this.ponto = { x, y }; this.desenhar(); this.op.aoMudar({ x, y });
    });
    this.info.innerHTML = this.ponto ? `Ponto marcado: <b>(${this.ponto.x}, ${this.ponto.y})</b>` : '<span class="mudo">Clique no plano para marcar o ponto.</span>';
  }
}

export function htmlPlano(cfg, v, gabarito) {
  const p = v && Number.isFinite(Number(v.x)) ? { x: Number(v.x), y: Number(v.y) } : null;
  const ok = gabarito && p && p.x === gabarito[0] && p.y === gabarito[1];
  let extra = '';
  if (gabarito && !ok) {
    // mostra a resposta esperada tracejada
    const u = 34, pad = 26, X = x => pad + (x - cfg.xmin) * u, Y = y => pad + (cfg.ymax - y) * u;
    extra = `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(gabarito[0])}" y2="${Y(gabarito[1])}" stroke="#2f855a" stroke-width="2.5" stroke-dasharray="6 4"/><circle cx="${X(gabarito[0])}" cy="${Y(gabarito[1])}" r="5" fill="#2f855a"/><text x="${X(gabarito[0]) + 8}" y="${Y(gabarito[1]) + 18}" font-size="13" font-weight="700" fill="#2f855a" font-family="Arial">esperado (${gabarito[0]}, ${gabarito[1]})</text>`;
  }
  return `<div class="figura">${svgPlano(cfg, p, { errado: gabarito && !ok, extra, idm: 'l' + Math.random().toString(36).slice(2, 7) })}</div>` +
    `<div class="resposta-lida">${p ? `Ponto marcado: <b>(${p.x}, ${p.y})</b>` : '<span class="mudo">(nenhum ponto marcado)</span>'}${gabarito ? ` <span class="pequeno mudo">· esperado: <b>(${gabarito[0]}, ${gabarito[1]})</b></span>` : ''}</div>`;
}

/* ============================================================
 *  Matriz de caixas: o aluno digita cada elemento de uma matriz m × n (um passo do cálculo).
 *  config: {m, n, nome}; valor: [[...], ...] (texto)
 * ============================================================ */
export class Matriz {
  constructor(el, op) {
    this.el = el; this.op = op;
    const v = Array.isArray(op.valor) ? op.valor : [];
    this.vals = Array.from({ length: op.m }, (_, i) => Array.from({ length: op.n }, (_, j) => norm((v[i] || [])[j])));
    const grade = h('div', { class: 'mat-grade', style: { gridTemplateColumns: `repeat(${op.n}, auto)` } });
    this.caixas = [];
    for (let i = 0; i < op.m; i++) for (let j = 0; j < op.n; j++) {
      const inp = h('input', { type: 'text', class: 'seq-caixa mat-caixa', maxlength: '5', autocomplete: 'off', spellcheck: 'false', inputmode: 'text', 'aria-label': `${op.nome || 'matriz'}: linha ${i + 1}, coluna ${j + 1}` });
      inp.value = this.vals[i][j]; inp.classList.toggle('cheia', inp.value !== '');
      const k = i * op.n + j;
      inp.addEventListener('input', () => { this.vals[i][j] = norm(inp.value); inp.classList.toggle('cheia', this.vals[i][j] !== ''); op.aoMudar(this.vals.map(r => r.slice())); });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); this.focar(k + 1); }
        else if (e.key === 'ArrowRight' && inp.selectionStart === inp.value.length) { e.preventDefault(); this.focar(k + 1); }
        else if (e.key === 'ArrowLeft' && inp.selectionStart === 0) { e.preventDefault(); this.focar(k - 1); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); this.focar(k + op.n); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); this.focar(k - op.n); }
        else if (e.key === 'Backspace' && inp.value === '' && k > 0) { e.preventDefault(); this.focar(k - 1); }
      });
      this.caixas.push(inp); grade.append(inp);
    }
    el.append(h('div', { class: 'mat-linha' },
      op.nome ? h('span', { class: 'mat-nome', html: op.nome + ' =' }) : null,
      h('div', { class: 'mat-colchetes' }, grade),
      h('span', { class: 'pequeno mudo' }, op.m + ' × ' + op.n),
      h('button', { type: 'button', class: 'btn sec peq', title: 'Apagar todas as caixas desta matriz', onclick: () => {
        this.caixas.forEach(c => { c.value = ''; c.classList.remove('cheia'); });
        this.vals = this.vals.map(r => r.map(() => '')); op.aoMudar(this.vals.map(r => r.slice())); this.focar(0);
      } }, '✕ Limpar')));
  }
  focar(k) { const c = this.caixas[k]; if (c) { c.focus(); c.select(); } }
}

export function htmlMatriz(cfg, v, gabarito) {
  const vals = Array.isArray(v) ? v : [];
  const igual = (a, b) => {
    const n = x => String(x === undefined || x === null ? '' : x).trim().replace(/[−–—]/g, '-');
    const x = n(a), y = n(b);
    return x !== '' && /^[+-]?\d+$/.test(x) && /^[+-]?\d+$/.test(y) ? Number(x) === Number(y) : x !== '' && x === y;
  };
  const tab = (M, marcar) => '<table class="mat-lida"><tbody>' + Array.from({ length: cfg.m }, (_, i) => '<tr>' + Array.from({ length: cfg.n }, (_, j) => {
    const x = String(((M || [])[i] || [])[j] ?? '').trim();
    const cls = marcar && gabarito ? (igual(x, gabarito[i][j]) ? ' class="ok"' : ' class="nok"') : '';
    return `<td${cls}>${x ? esc(x.replace(/^-/, '−')) : '<span class="mudo">□</span>'}</td>`;
  }).join('') + '</tr>').join('') + '</tbody></table>';
  const vazio = !vals.some(r => (r || []).some(x => String(x || '').trim() !== ''));
  let s = '<div class="mat-leitura">' + (cfg.nome ? `<span class="mat-nome">${cfg.nome} =</span>` : '') + (vazio && !gabarito ? '<span class="mudo">(não preenchida)</span>' : tab(vals, true));
  if (gabarito) s += '<span class="pequeno mudo" style="margin:0 6px">esperado:</span>' + tab(gabarito, false);
  return s + '</div>';
}
