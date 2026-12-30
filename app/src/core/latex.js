// Port de LatexText: una ecuación en LaTeX como caracteres que caben en una línea de texto.
export const SYMBOLS = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', omega: 'ω', Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω',
  times: '×', div: '÷', cdot: '·', pm: '±', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', approx: '≈', infty: '∞', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', rightarrow: '→', to: '→', Rightarrow: '⇒', in: '∈', forall: '∀', exists: '∃' };
const table = (from, to) => Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));
const RAISED = table('0123456789+-=()ni', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'), LOWERED = table('0123456789+-=()', '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎');

export function linear(source) {
  const chars = [...source];
  let at = 0;
  const grouped = part => ([...part].length > 1 && /[+\-−±×÷/ ]/.test(part) ? `(${part})` : part);
  const atom = () => {
    if (at >= chars.length) return '';
    const next = chars[at++];
    if (next === '{') { const inside = row(); if (chars[at] === '}') at++; return inside; }
    if (next !== '\\') return next;
    let name = '';
    while (at < chars.length && /\p{L}/u.test(chars[at])) name += chars[at++];
    if (name === 'frac') { const top = atom(), bottom = atom(); return grouped(top) + '/' + grouped(bottom); }
    if (name === 'sqrt') return '√' + grouped(atom());
    if (!name) return at < chars.length ? chars[at++] : '';
    return SYMBOLS[name] ?? name;
  };
  const row = () => {
    let out = '';
    while (at < chars.length && chars[at] !== '}') {
      const next = chars[at];
      if (next === '^' || next === '_') {
        at++;
        const part = atom(), map = next === '^' ? RAISED : LOWERED;
        out += [...part].every(c => map[c]) ? [...part].map(c => map[c]).join('') : next + grouped(part);
      } else out += atom();
    }
    return out;
  };
  return row();
}
