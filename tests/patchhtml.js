// @suite fast
// A part's HTML written over what it shows (page/ui2kit patchHTML): the page then reads as if it were written whole, whatever stood there
// before, and what did not change is the same element still.
const assert = require('assert');
const { JSDOM } = require('jsdom');
const vm = require('vm'),
  { readSource } = require('../tools/lib/source.js');
const { document } = new JSDOM('<div id="el"></div>').window,
  page = { ui: {}, document: { createElement: (t) => document.createElement(t), addEventListener() {} } };
page.window = { addEventListener() {} };
vm.createContext(page);
vm.runInContext(readSource('src/page/ui2kit.js') + '\nthis.patchHTML = patchHTML;', page);
const el = document.getElementById('el'),
  whole = document.createElement('div'),
  states = [
    '<i class="a">1</i><b style="left:1%">x</b>',
    '<i class="a">1</i><b style="left:2%" title="t">x</b><u></u>',
    '<b style="left:2%">x</b>',
    'words <svg viewBox="0 0 2 2"><path d="M0 0"></path></svg>',
    '<svg viewBox="0 0 2 2"><path d="M1 1"></path><path d="M0 0"></path></svg> words',
    '',
    '<i class="a"><b>1</b></i>',
  ];
for (const a of states)
  for (const b of states) {
    el.innerHTML = a;
    page.patchHTML(el, b);
    whole.innerHTML = b;
    assert(whole.childNodes.length === el.childNodes.length, `${a} -> ${b}`);
    whole.childNodes.forEach((n, i) => assert(n.isEqualNode(el.childNodes[i]), `${a} -> ${b}: ${el.innerHTML}`));
  }
el.innerHTML = states[0];
const [i, b] = el.children;
b.setAttribute('data-own', '1'); // set by the page itself: gone, as when written whole
page.patchHTML(el, states[1]);
assert(el.children[0] === i && el.children[1] === b, 'what stays is the same element');
assert(!b.hasAttribute('data-own') && b.getAttribute('style') === 'left:2%', 'its attributes are those of the HTML');
// entries with a data-key stay the same element when others come, go or change places round them
const row = (/** @type {string} */ ks) => [...ks].map((k) => `<div data-key="${k}"><b>${k}</b></div>`).join(''),
  keyed = ['ab', 'b', 'xb', 'xyb', 'byx', 'cxb', ''].map(row).concat('<div><b>no key</b></div>', '<i>1</i>' + row('b'));
for (const a of keyed)
  for (const b of keyed) {
    el.innerHTML = a;
    const was = new Map([...el.children].map((c) => [c.getAttribute('data-key'), c]));
    page.patchHTML(el, b);
    assert(el.innerHTML === b, `${a} -> ${b}: ${el.innerHTML}`);
    for (const c of el.children) {
      const k = c.getAttribute('data-key');
      if (k !== null && was.has(k)) assert(was.get(k) === c, `${a} -> ${b}: entry ${k} is the same element`);
    }
  }
console.log(`patchhtml ok: ${states.length ** 2} changes read as written whole; what stays is left standing`);
