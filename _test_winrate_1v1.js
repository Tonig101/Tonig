'use strict';
// 1v1 胜率统计（无头批量模拟）：苏军各构筑 vs 其他阵营默认构筑
// 用法：node _test_winrate_1v1.js [局数]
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
const FA = { D: '德国', S: '苏联', U: '美国', B: '英国', J: '日本' };

const N = parseInt(process.argv[2] || '40', 10);

const sovietDecks = [
  ['r0', '人海洪流'],
  ['r1', '炮兵压制'],
  ['r2', '近卫守护'],
  ['r3', '部署人海'],
  ['r4', '空中猎手'],
];
const rivals = [['D', 'r0'], ['U', 'r0'], ['B', 'r0'], ['J', 'r0']];

console.log('==============================================');
console.log('1v1 胜率统计（苏军各构筑 vs 其他阵营默认构筑）');
console.log('每对局 ' + N + ' 局 | 苏军为先手/后手随机');
console.log('==============================================');

let aggWin = 0, aggTotal = 0, aggErr = 0;
for (const [id, name] of sovietDecks) {
  let win = 0, lose = 0, draw = 0, errs = 0, total = 0;
  for (const [rfc, rid] of rivals) {
    let w = 0, l = 0, d = 0, t = 0;
    for (let i = 0; i < N; i++) {
      try {
        const r = SIM.playGame('S', rfc, id, rid);
        t++;
        if (r.winner === 'player') w++;
        else if (r.winner === 'enemy') l++;
        else d++;
      } catch (e) {
        errs++;
        if (errs <= 2) console.error('  [S:' + id + ' vs ' + rfc + ':' + rid + '] 异常: ' + e.message);
      }
    }
    win += w; lose += l; draw += d; total += t;
    const wr = t ? (w / t * 100).toFixed(1) : '0.0';
    console.log('   vs ' + FA[rfc] + ':r0  胜' + w + ' 负' + l + ' 平' + d + ' (' + wr + '%)');
  }
  aggWin += win; aggTotal += total; aggErr += errs;
  const wr = total ? (win / total * 100).toFixed(1) : '0.0';
  console.log('[' + FA.S + ':' + id + '] ' + name + '  总' + total + '局 胜' + win + ' 负' + lose + ' 平' + draw + ' 胜率' + wr + '%' + (errs ? ' 异常=' + errs : ''));
  console.log('');
}

const aggWr = aggTotal ? (aggWin / aggTotal * 100).toFixed(1) : '0.0';
console.log('苏军 5 套构筑合计：' + aggTotal + ' 局，胜 ' + aggWin + '，综合胜率 ' + aggWr + '%' + (aggErr ? '，异常 ' + aggErr : ''));
console.log('==============================================');
process.exit(aggErr === 0 ? 0 : 1);