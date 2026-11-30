// A JavaScript tokenizer: strings, template chunks, regexes, comments, punctuators, words and numbers, with their offsets. Kept from
// tools/wrap.js (VB-161), which wrapped lines over 160 characters and went with VB-380, when Prettier formats every file; used by the
// source scans (tools/writes.js, tests/commands.js, tests/record.js, tests/lint-rules.js).
const OPS = [
  '>>>=',
  '...',
  '===',
  '!==',
  '**=',
  '<<=',
  '>>=',
  '>>>',
  '&&=',
  '||=',
  '??=',
  '=>',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '??',
  '?.',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
  '**',
  '<<',
  '>>',
];
const BEFORE_REGEX = /^(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;

// tokens {t, s, e, v?, open?}: t is str, tpl (a template chunk with its delimiters; open when it ends in ${), re, com, punct, word or num
function tokenize(src) {
  const toks = [],
    tplStack = [],
    n = src.length;
  let i = 0,
    braces = 0;
  const prev = () => {
    for (let k = toks.length - 1; k >= 0; k--) if (toks[k].t !== 'com') return toks[k];
    return null;
  };
  const regexAllowed = () => {
    const p = prev();
    if (!p) return true;
    if (p.t === 'num' || p.t === 'str' || p.t === 're') return false;
    if (p.t === 'tpl') return p.open;
    if (p.t === 'word') return BEFORE_REGEX.test(p.v);
    return !/^[)\]}]$/.test(p.v);
  };
  const readTpl = (j) => {
    // from after ` or }, to after the closing ` or the next ${
    for (; j < n; j++) {
      if (src[j] === '\\') {
        j++;
        continue;
      }
      if (src[j] === '`') return [j + 1, false];
      if (src[j] === '$' && src[j + 1] === '{') return [j + 2, true];
    }
    throw new Error('unterminated template literal');
  };
  const tpl = (s) => {
    const [e, open] = readTpl(s + 1);
    toks.push({ t: 'tpl', s, e, open });
    if (open) tplStack.push(braces);
    i = e;
  };
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const e = src.indexOf('\n', i),
        end = e < 0 ? n : e;
      toks.push({ t: 'com', s: i, e: end });
      i = end;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2) + 2;
      toks.push({ t: 'com', s: i, e: end });
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; src[j] !== c; j++) {
        if (src[j] === '\\') j++;
        if (j >= n || src[j] === '\n') throw new Error('unterminated string at ' + i);
      }
      toks.push({ t: 'str', s: i, e: j + 1 });
      i = j + 1;
      continue;
    }
    if (c === '`') {
      tpl(i);
      continue;
    }
    if (c === '}' && tplStack.length && tplStack[tplStack.length - 1] === braces) {
      tplStack.pop();
      tpl(i);
      continue;
    }
    if (c === '/' && regexAllowed()) {
      let j = i + 1,
        cls = false;
      for (; src[j] !== '/' || cls; j++) {
        if (src[j] === '\\') {
          j++;
          continue;
        }
        if (j >= n || src[j] === '\n') throw new Error('unterminated regex at ' + i);
        if (src[j] === '[') cls = true;
        else if (src[j] === ']') cls = false;
      }
      for (j++; /[a-z]/.test(src[j]); j++);
      toks.push({ t: 're', s: i, e: j });
      i = j;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && /[\w$]/.test(src[j])) j++;
      toks.push({ t: 'word', s: i, e: j, v: src.slice(i, j) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      let j = i;
      while (j < n && /[\w.]/.test(src[j])) {
        if (/[eE]/.test(src[j]) && /[+-]/.test(src[j + 1])) j++;
        j++;
      }
      toks.push({ t: 'num', s: i, e: j });
      i = j;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i)) || c;
    if (op === '{') braces++;
    if (op === '}') braces--;
    toks.push({ t: 'punct', s: i, e: i + op.length, v: op });
    i += op.length;
  }
  return toks;
}

module.exports = { tokenize };
