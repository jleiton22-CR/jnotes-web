// Árbol del diagrama y comparación de versiones, como Insights.swift e History.swift.
export function outlineTree(root, text) {
  const lines = [];
  let heading = 0;
  for (const raw of text.split('\n')) {
    if (!raw) continue;
    let line = raw.replace(/^\s+/, '');
    const indent = Math.floor([...raw.slice(0, raw.length - line.length)].reduce((n, c) => n + (c === '\t' ? 2 : 1), 0) / 2);
    const hashes = /^#*/.exec(line)[0].length;
    let depth;
    if (hashes > 0 && line[hashes] === ' ') {
      heading = hashes;
      depth = hashes - 1;
      line = line.slice(hashes + 1);
    } else {
      depth = heading + indent;
      const first = [...line][0];
      if (first && '-•*○☐☑❗❓'.includes(first)) line = line.slice(first.length);
    }
    const title = line.trim();
    if (title) lines.push([depth, title]);
  }
  let next = 1, index = 0;
  const children = parent => {
    const result = [];
    while (index < lines.length && lines[index][0] > parent) {
      const [depth, title] = lines[index++];
      const node = { id: next++, title };
      node.children = children(depth);
      result.push(node);
    }
    return result;
  };
  return { id: 0, title: root, children: children(-1) };
}

/** [{kind: 'same'|'added'|'removed', text}] de `old` a `next`. */
export function lineDiff(old, next) {
  const a = old.split('\n'), b = next.split('\n');
  const table = Array.from({ length: a.length + 1 }, () => new Int32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const result = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { result.push({ kind: 'same', text: b[j] }); i++; j++; }
    else if (i < a.length && (j >= b.length || table[i + 1][j] >= table[i][j + 1])) result.push({ kind: 'removed', text: a[i++] });
    else result.push({ kind: 'added', text: b[j++] });
  }
  return result.filter(l => !(l.kind === 'same' && !l.text));
}
