'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

global.setTimeout = () => 0; global.clearTimeout = () => {};
global.setInterval = () => 0; global.clearInterval = () => {};
global.requestAnimationFrame = () => 0; global.cancelAnimationFrame = () => {};

function makeEl(tag) {
  const cls = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  return {
    tagName: (tag || 'div').toUpperCase(), classList: cls, style: {}, dataset: {},
    children: [], childNodes: [], innerHTML: '', textContent: '', innerText: '', value: '',
    id: '', className: '', title: '', disabled: false, checked: false,
    scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientWidth: 0,
    offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0,
    getContext() { return null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    appendChild() { return makeEl(); }, removeChild() {}, insertBefore() {}, replaceChild() {},
    append() {}, prepend() {}, before() {}, after() {}, remove() {}, replaceWith() {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, hasAttribute() { return false; },
    closest() { return null; }, contains() { return false; }, matches() { return false; },
    insertAdjacentHTML() {}, insertAdjacentText() {},
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getElementsByTagName() { return []; }, getElementsByClassName() { return []; },
    focus() {}, blur() {}, click() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 }; },
  };
}
const documentStub = {
  documentElement: makeEl('html'), body: makeEl('body'), head: makeEl('head'),
  createElement: (t) => makeEl(t), createElementNS: (ns, t) => makeEl(t),
  getElementById: () => makeEl('div'), querySelector: () => makeEl('div'), querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  createTextNode: () => makeEl(), getElementsByClassName: () => [], getElementsByTagName: () => [],
};
const silentConsole = () => ({ log() {}, info() {}, warn() {}, error() {}, debug() {}, table() {}, trace() {} });
const sandbox = {
  console: silentConsole(),
  setTimeout: global.setTimeout, clearTimeout: global.clearTimeout,
  setInterval: global.setInterval, clearInterval: global.clearInterval,
  requestAnimationFrame: global.requestAnimationFrame, cancelAnimationFrame: global.cancelAnimationFrame,
  document: documentStub,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  location: { href: '', protocol: 'file:', host: '', pathname: '', search: '', hash: '' },
  navigator: { userAgent: 'node' },
  performance: { now: () => Date.now() },
  alert() {}, confirm() { return true; }, prompt() { return null; },
  Image: function () { this.src = ''; this.onload = null; this.onerror = null; },
  AudioContext: function () {}, webkitAudioContext: function () {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
  scrollTo() {}, scrollBy() {}, focus() {}, blur() {}, print() {},
  matchMedia() { return { matches: false, media: '', addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }; },
  innerWidth: 1200, innerHeight: 800,
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function extractScripts(html) {
  const out = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out.join('\n;\n');
}
vm.runInContext(extractScripts(HTML), sandbox, { filename: 'index.html' });

const SIM = sandbox.SIM;
const DD = sandbox.DEFAULT_DECKS;

// 5 套新增卡组
const newDecks = [
  ['D', 'r4', '重甲老兵'],
  ['S', 'r4', '空中猎手'],
  ['U', 'r4', '战略生产'],
  ['B', 'r5', '拖延消耗'],
  ['J', 'r4', '玉碎总攻'],
];

// 各阵营默认对手（r0）
const rivals = [['D', 'r0'], ['S', 'r0'], ['U', 'r0'], ['B', 'r0'], ['J', 'r0']];

const N = 40;
let totalErr = 0;

for (const [fc, id, name] of newDecks) {
  let win = 0, lose = 0, draw = 0, errs = 0, total = 0;
  for (const [rfc, rid] of rivals) {
    for (let i = 0; i < N; i++) {
      try {
        const r = SIM.playGame(fc, rfc, id, rid);
        total++;
        if (r.winner === 'player') win++;
        else if (r.winner === 'enemy') lose++;
        else draw++;
      } catch (e) {
        errs++;
        if (errs <= 2) console.error('[' + fc + ':' + id + ' vs ' + rfc + ':' + rid + '] 异常: ' + e.message);
      }
    }
  }
  totalErr += errs;
  const wr = total ? (win / total * 100).toFixed(1) : '0.0';
  console.log('[' + fc + ':' + id + '] ' + name + ' 总' + total + '局 胜' + win + ' 负' + lose + ' 平' + draw + ' 胜率' + wr + '%' + (errs ? ' 异常=' + errs : ''));
}

console.log(totalErr === 0 ? '=== 全部通过 ===' : '=== 存在异常 ===');
process.exit(totalErr === 0 ? 0 : 1);