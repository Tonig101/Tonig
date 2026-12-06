'use strict';
// 临时验证：首领血量调血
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
try {
  vm.runInContext(out.join('\n;\n'), sandbox, { filename: 'index.html' });
} catch (e) {
  console.log('加载 index.html 失败：' + e.message);
  process.exit(2);
}

const SIM = sandbox.SIM;
const GAME = sandbox.GAME;
const Player = sandbox.Player;
const Card = sandbox.Card;
GAME.render = function () {}; GAME.log = function () {};
GAME.waitAnims = function () { return Promise.resolve(); };
GAME.showDmgEffect = function () {}; GAME.cleanupBattlefield = function () {};

function drain() { while (syncQueue.length) syncQueue.shift()(); }

let pass = 0, fail = 0;
function check(label, ok, info) {
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + ' - ' + label + (info ? '  [' + info + ']' : ''));
}

// 1) 初始值
check('初始 _uiBossHp=40', SIM._uiBossHp === 40, '_uiBossHp=' + SIM._uiBossHp);
check('默认 _uiBoss=true（首领战默认启用）', SIM._uiBoss === true, '_uiBoss=' + SIM._uiBoss);

// 2) _simChangeBossStat 修改 _uiBossHp（min 已改为 1）
GAME._simChangeBossStat('_uiBossHp', 'sim-bosshp-val', 10, 1, 100);
check('调血 +10 后 =50', SIM._uiBossHp === 50, '_uiBossHp=' + SIM._uiBossHp);
GAME._simChangeBossStat('_uiBossHp', 'sim-bosshp-val', -40, 1, 100);
check('调血 -40 后 =10（未触发下限）', SIM._uiBossHp === 10, '_uiBossHp=' + SIM._uiBossHp);
GAME._simChangeBossStat('_uiBossHp', 'sim-bosshp-val', 5, 1, 100);
check('调血 +5 后 =15', SIM._uiBossHp === 15, '_uiBossHp=' + SIM._uiBossHp);
GAME._simChangeBossStat('_uiBossHp', 'sim-bosshp-val', 100, 1, 100);
check('调血 +100 后受 max 限制 =100', SIM._uiBossHp === 100, '_uiBossHp=' + SIM._uiBossHp);
GAME._simChangeBossStat('_uiBossHp', 'sim-bosshp-val', -99, 1, 100);
check('调血 -99 后 =1（下限 1）', SIM._uiBossHp === 1, '_uiBossHp=' + SIM._uiBossHp);

// 3) initGame2v1Boss 后首领总部血量
SIM._uiBoss = true;
SIM._uiBossHp = 60;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
check('首领总部 hp=_uiBossHp(60)', GAME.enemy.hp === 60 && GAME.enemy.maxHp === 60, 'hp=' + GAME.enemy.hp);

// 4) 红方让分血量叠加
SIM._uiHandiHp = 5;
SIM._uiBossHp = 60;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
check('首领总部 hp=60+让分5=65', GAME.enemy.hp === 65 && GAME.enemy.maxHp === 65, 'hp=' + GAME.enemy.hp);
SIM._uiHandiHp = 0;

// 5) _uiBoss 关闭时
SIM._uiBoss = false;
SIM._uiBossHp = 60;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
check('关闭首领战时首领总部保持默认 20', GAME.enemy.hp === 20, 'hp=' + GAME.enemy.hp);
SIM._uiBoss = true;

console.log('\n结果: ' + pass + '/' + (pass + fail) + ' 通过');
process.exit(fail === 0 ? 0 : 1);