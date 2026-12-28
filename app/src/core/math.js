// Port de MathSolver, EquationSolver y MathSuggestion (CardsAndMath.swift). Probado contra la salida de Swift.
const number = digits => (digits && !Number.isNaN(Number(digits)) ? Number(digits) : null);
const isDigit = c => c !== undefined && /\p{N}/u.test(c);

export function solve(text) {
  const chars = [...text.replace(/[×·x]/g, '*').replace(/÷/g, '/').replace(/,/g, '.').replace(/−/g, '-').replace(/\s/g, '')];
  while (chars.at(-1) === '=' || chars.at(-1) === '?') chars.pop();
  let at = 0, operators = 0;
  const sum = depth => {
    let value = product(depth);
    while (value !== null && (chars[at] === '+' || chars[at] === '-')) {
      const sign = chars[at++]; operators++;
      const next = product(depth);
      value = next === null ? null : sign === '+' ? value + next : value - next;
    }
    return value;
  };
  const product = depth => {
    let value = power(depth);
    while (value !== null && (chars[at] === '*' || chars[at] === '/')) {
      const sign = chars[at++]; operators++;
      const next = power(depth);
      value = next === null ? null : sign === '*' ? value * next : value / next;
    }
    return value;
  };
  const power = depth => {
    const base = atom(depth);
    if (base === null || chars[at] !== '^') return base;
    at++; operators++;
    const exponent = power(depth);
    return exponent === null ? null : base ** exponent;
  };
  const atom = depth => {
    if (depth >= 40) return null;
    if (chars[at] === '-') { at++; const v = atom(depth + 1); return v === null ? null : -v; }
    if (chars[at] === '√') { at++; operators++; const v = atom(depth + 1); return v === null ? null : Math.sqrt(v); }
    if (chars[at] === '(') {
      at++;
      const value = sum(depth + 1);
      if (chars[at] !== ')') return null;
      at++;
      return value;
    }
    let digits = '';
    while (isDigit(chars[at]) || chars[at] === '.') digits += chars[at++];
    return number(digits);
  };
  if (chars.length >= 200) return null;
  const value = sum(0);
  return value !== null && at === chars.length && operators > 0 && Number.isFinite(value) ? value : null;
}

/** «12 + 3 = 16»: si está bien y lo que da el lado izquierdo. */
export function check(line) {
  const sides = line.split('=').map(s => s.trim());
  if (sides.length !== 2 || !sides[1]) return null;
  const value = solve(sides[0]);
  if (value === null) return null;
  const written = number(sides[1].replace(/,/g, '.').replace(/−/g, '-')) ?? solve(sides[1]);
  if (written === null) return null;
  const decimals = sides[1].split(/[.,]/).filter(Boolean).slice(1).at(-1)?.length ?? 0;
  const slack = decimals === 0 ? 1e-9 * Math.max(1, Math.abs(value)) : 0.5 * 10 ** -decimals;
  return { right: Math.abs(value - written) <= slack, value };
}

/** Coeficientes de 1, x y x². */
function polynomial(chars) {
  let at = 0;
  const times = (a, b) => {
    const result = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (a[i] && b[j]) {
      if (i + j >= 3) return null;
      result[i + j] += a[i] * b[j];
    }
    return result;
  };
  const sum = depth => {
    let value = product(depth);
    while (value && (chars[at] === '+' || chars[at] === '-')) {
      const sign = chars[at++], next = product(depth);
      value = next && value.map((v, i) => (sign === '+' ? v + next[i] : v - next[i]));
    }
    return value;
  };
  const product = depth => {
    let value = factor(depth);
    while (value && chars[at] !== undefined) {
      const next = chars[at];
      if (next === '*' || (next === 'x' && isDigit(chars[at + 1]) && isDigit(chars[at - 1]))) {
        at++;
        const other = factor(depth);
        value = other && times(value, other);
      } else if (next === '/') {
        at++;
        const other = factor(depth);
        value = other && !other[1] && !other[2] && other[0] ? value.map(v => v / other[0]) : null;
      } else if (next === 'x' || next === '(') {
        const other = factor(depth);
        value = other && times(value, other);
      } else break;
    }
    return value;
  };
  const factor = depth => {
    const first = chars[at];
    if (depth >= 20 || first === undefined) return null;
    let base;
    if (first === '-') { at++; return factor(depth + 1)?.map(v => -v) ?? null; }
    if (first === 'x') { at++; base = [0, 1, 0]; } else if (first === '(') {
      at++;
      const value = sum(depth + 1);
      if (!value || chars[at] !== ')') return null;
      at++;
      base = value;
    } else {
      let digits = '';
      while (isDigit(chars[at]) || chars[at] === '.') digits += chars[at++];
      const n = number(digits);
      if (n === null) return null;
      base = [n, 0, 0];
    }
    if (chars[at] === '^') {
      at++;
      const exponent = chars[at];
      if (exponent !== '1' && exponent !== '2') return null;
      at++;
      if (exponent === '2') return times(base, base);
    }
    return base;
  };
  const value = sum(0);
  return value && at === chars.length ? value : null;
}

function coefficients(text) {
  const clean = [...text.toLowerCase().replace(/²/g, '^2').replace(/−/g, '-').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/').replace(/\s/g, '')];
  const sides = clean.join('').split('=');
  if (sides.length !== 2 || clean.length >= 120) return null;
  const left = polynomial([...sides[0]]), right = polynomial([...sides[1]]);
  if (!left || !right) return null;
  // «2x4» es una multiplicación; una x en otro sitio es la incógnita.
  const unknown = clean.some((c, i) => c === 'x' && !(i > 0 && i + 1 < clean.length && (isDigit(clean[i - 1]) || clean[i - 1] === ')') && (isDigit(clean[i + 1]) || clean[i + 1] === '(')));
  return unknown ? left.map((v, i) => v - right[i]) : null;
}

/** Soluciones reales, de menor a mayor; null si no es una ecuación. */
export function roots(text) {
  const p = coefficients(text);
  if (!p) return null;
  if (p[2] === 0) return p[1] === 0 ? null : [-p[0] / p[1] + 0];
  const d = p[1] * p[1] - 4 * p[2] * p[0];
  if (d < 0) return [];
  if (d === 0) return [-p[1] / (2 * p[2]) + 0];
  return [(-p[1] - Math.sqrt(d)) / (2 * p[2]), (-p[1] + Math.sqrt(d)) / (2 * p[2])].sort((a, b) => a - b);
}

const rounded = places => value => String(Math.round(Math.abs(value) * places) / places * Math.sign(value) + 0);

export function steps(text) {
  const p = coefficients(text), found = roots(text);
  if (!p || !found) return [];
  const n = rounded(10000), wrapped = v => (v < 0 ? `(${n(v)})` : n(v));
  let terms = '';
  for (const [value, name] of [[p[2], 'x²'], [p[1], 'x'], [p[0], '']]) {
    if (!value) continue;
    const size = Math.abs(value) === 1 && name ? name : n(Math.abs(value)) + name;
    terms += terms ? (value < 0 ? ' − ' : ' + ') + size : (value < 0 ? '−' : '') + size;
  }
  const lines = [terms + ' = 0'];
  if (p[2] === 0) {
    lines.push(`${n(p[1])}x = ${n(-p[0])}`, `x = ${n(-p[0])} / ${wrapped(p[1])} = ${n(found[0])}`);
  } else {
    const d = p[1] * p[1] - 4 * p[2] * p[0];
    lines.push(`Δ = b² − 4ac = ${wrapped(p[1])}² − 4·${wrapped(p[2])}·${wrapped(p[0])} = ${n(d)}`);
    if (d < 0) lines.push('Δ < 0 → x ∉ ℝ');
    else lines.push(`x = (−b ± √Δ) / 2a = (${n(-p[1])} ± √${n(d)}) / ${wrapped(2 * p[2])}`, found.map(r => 'x = ' + n(r)).join(',  '));
  }
  return lines;
}

/** Los renglones donde una ecuación resuelta paso a paso deja de coincidir. */
export function wrongSteps(lines) {
  const wrong = new Set();
  let before = null;
  lines.forEach((line, i) => {
    const found = roots(line);
    if (!found) return;
    if (before && (before.length !== found.length || before.some((v, k) => Math.abs(v - found[k]) > 1e-6 * Math.max(1, Math.abs(v))))) wrong.add(i);
    else before = found;
  });
  return wrong;
}

/** Lo que se ofrece junto a una cuenta que acaba en «=» o una ecuación sin resolver. */
export function suggestion(line) {
  const text = line.trim(), n = rounded(1e6);
  if (text.endsWith('=')) {
    const value = solve(text);
    return value === null ? null : { shown: n(value), answer: n(value) };
  }
  if (!/x/i.test(text) || !text.includes('=') || /^x\s*=\s*[-−]?[0-9.,]+$/i.test(text)) return null;
  const found = roots(text);
  if (!found) return null;
  const answer = found.length ? found.map(r => 'x = ' + n(r)).join(',  ') : 'x ∉ ℝ';
  const working = steps(text).slice(1);
  return { shown: working.length ? working.join('\n') : answer, answer };
}
