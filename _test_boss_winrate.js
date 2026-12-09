'use strict';
// 临时验证：首领战 2v1 胜率统计（无头批量模拟）
// 用法：node _test_boss_winrate.js [总局数] [首领阵营|all]
//   例：node _test_boss_winrate.js 50      -> 蓝方 D+S vs 首领 U，跑 50 局
//   例：node _test_boss_winrate.js 20 all  -> 五大阵营各当首领，各跑 20 局
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

const syncQueue = [];
global.setTimeout = (fn) => { if (typeof fn === 'function') syncQueue.push(fn); return 0; };
global.clearTimeout = () => {};
global.setInterval = () => 0; global.clearInterval = () => {};
global.requestAnimationFrame = global.setTimeout; global.cancelAnimationFrame = () => {};

function makeEl(tag) {
  const cls = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  return {
    tagName: (tag || 'div').toUpperCase(), classList: cls, style: {}, dataset: {},
    children: [], childNodes: [], innerHTML: '', textContent: '', innerText: '', value: '', id: '',
    className: '', title: '', disabled: false, checked: false, scrollTop: 0, scrollHeight: 0,
    clientHeight: 0, clientWidth: 0, offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0,
    getContext() { return null; }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    appendChild() { return makeEl(); }, removeChild() {}, insertBefore() {}, replaceChild() {},
    append() {}, prepend() {}, before() {}, after() {}, remove() {}, replaceWith() {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, hasAttribute() { return false; },
    closest() { return null; }, contains() { return false; }, matches() { return false; },
    insertAdjacentHTML() {}, insertAdjacentText() {}, querySelector() { return makeEl(); },
    querySelectorAll() { return []; }, getElementsByTagName() { return []; }, getElementsByClassName() { return []; },
    focus() {}, blur() {}, click() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 }; },
  };
}
const documentStub = {
  documentElement: makeEl('html'), body: makeEl('body'), head: makeEl('head'),
  createElement: (t) => makeEl(t), createElementNS: (ns, t) => makeEl(t),
  getElementById: () => makeEl('div'), querySelector: () => makeEl('div'), querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {}, createTextNode: () => makeEl(),
  getElementsByClassName: () => [], getElementsByTagName: () => [],
};
const sandbox = {
  console: { log() {}, info() {}, warn() {}, error() {}, debug() {}, table() {}, trace() {} },
  setTimeout: global.setTimeout, clearTimeout: global.clearTimeout, setInterval: global.setInterval,
  clearInterval: global.clearInterval, requestAnimationFrame: global.requestAnimationFrame,
  cancelAnimationFrame: global.cancelAnimationFrame, document: documentStub,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  location: { href: '', protocol: 'file:', host: '', pathname: '', search: '', hash: '' },
  navigator: { userAgent: 'node' }, performance: { now: () => Date.now() },
  alert() {}, confirm() { return true; }, prompt() { return null; },
  Image: function () {}, AudioContext: function () {}, webkitAudioContext: function () {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, scrollTo() {}, scrollBy() {},
  focus() {}, blur() {}, print() {}, matchMedia() { return { matches: false, media: '', addListener() {}, removeListener() {} }; },
  innerWidth: 1200, innerHeight: 800,
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
let m; const out = [];
while ((m = re.exec(HTML))) out.push(m[1]);
vm.runInContext(out.join('\n;\n'), sandbox, { filename: 'index.html' });

const GAME = sandbox.GAME, SIM = sandbox.SIM;
GAME.render = function () {}; GAME.log = function () {};
GAME.waitAnims = function () { return Promise.resolve(); };
GAME.showDmgEffect = function () {}; GAME.cleanupBattlefield = function () {};

function drain() { while (syncQueue.length) { const f = syncQueue.shift(); f(); } }

const FA = { D: '德国', S: '苏联', U: '美国', B: '英国', J: '日本' };
const N = parseInt(process.argv[2] || '50', 10);
const ALL = (process.argv[3] || '').toLowerCase() === 'all';

function runSeries(fcA1, fcA2, fcB, games) {
  const res = { player: 0, enemy: 0, draw: 0, timeout: 0, turns: [] };
  for (let i = 0; i < games; i++) {
    const r = SIM.playGame2v1Boss(fcA1, fcA2, fcB, null, null, null);
    res[r.winner] = (res[r.winner] || 0) + 1;
    res.turns.push(r.turns);
    drain();
  }
  return res;
}

function fmt(res, games) {
  const p = (res.player / games * 100).toFixed(1);
  const e = (res.enemy / games * 100).toFixed(1);
  const avg = (res.turns.reduce((a, b) => a + b, 0) / games).toFixed(1);
  return '蓝方胜 ' + res.player + '/' + games + ' (' + p + '%) | 首领胜 ' + res.enemy + ' (' + e + '%) | 平 ' + res.draw + ' | 超时 ' + res.timeout + ' | 平均回合 ' + avg;
}

console.log('==============================================');
console.log('首领战 2v1 胜率统计（蓝方 德国+苏联 vs 首领）');
console.log('首领设置：总部40 / 本体8·14 / 技能全开 / 大招开(阈值50%) / 蓝方总部30');
console.log('==============================================');

if (!ALL) {
  const res = runSeries('D', 'S', 'U', N);
  console.log('首领阵营: 美国(U)');
  console.log(fmt(res, N));
} else {
  ['U', 'B', 'J', 'S', 'D'].forEach(function (fcB) {
    const res = runSeries('D', 'S', fcB, N);
    console.log('首领阵营: ' + FA[fcB] + '(' + fcB + ')');
    console.log('  ' + fmt(res, N));
  });
}

console.log('==============================================');
process.exit(0);