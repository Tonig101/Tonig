'use strict';
// 临时验证：拖延战术——只有回手的单位才重置数值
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

const GAME = sandbox.GAME, SIM = sandbox.SIM, Card = sandbox.Card;
GAME.render = function () {}; GAME.log = function () {};
GAME.waitAnims = function () { return Promise.resolve(); };
GAME.showDmgEffect = function () {}; GAME.cleanupBattlefield = function () {};
GAME.cleanup = function () {}; GAME.triggerPassive = function () {};
GAME.checkEnd = function () { return false; };
sandbox.orderFlash = function () {};
if (sandbox.SFX) sandbox.SFX.play = function () {};

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS - ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('FAIL - ' + name + (extra ? '  [' + extra + ']' : '')); }
}

SIM._uiBoss = false;
SIM.initGame('D', 'S', null, null);
const enemy = GAME.enemy;
const player = GAME.player;

function mkUnit(cn, atk, hp, cost) {
  const c = new Card([cn, cn, 'S', 'I', atk, hp, cost, cost, 0, '', '', '']);
  c.owner = enemy;
  return c;
}

// 支援阵线：1 个被增益的单位（base 3/4，增益为 5/6）→ 应弹回手牌并重置为 3/4
const sup = mkUnit('支援兵', 3, 4, 3);
sup.atk = 5; sup.hp = 6; sup.maxHp = 6; sup.kw = 'G';
sup.zone = 'support';
enemy.support = [sup];

// 前线：A(受伤 3/4→1血)、B、C、D 四个占满支援位，E 为第 5 个（溢出）
const A = mkUnit('前线A', 3, 4, 3); A.hp = 1; A.zone = 'frontline';
const B = mkUnit('前线B', 2, 2, 2); B.zone = 'frontline';
const C = mkUnit('前线C', 2, 2, 2); C.zone = 'frontline';
const D = mkUnit('前线D', 2, 2, 2); D.zone = 'frontline';
const E = mkUnit('前线E', 3, 4, 3); E.atk = 7; E.hp = 8; E.maxHp = 8; E.zone = 'frontline';
enemy.fl = [A, B, C, D, E];
enemy.hand = [];

GAME.execOrder(player, { fx: 'retreatAll' });

ok('支援阵线单位弹回手牌', enemy.hand.indexOf(sup) >= 0, 'supInHand=' + (enemy.hand.indexOf(sup) >= 0));
ok('回手支援兵重置攻击力 3', sup.atk === 3 && sup.hp === 4 && sup.maxHp === 4, 'atk=' + sup.atk + ' hp=' + sup.hp + ' maxHp=' + sup.maxHp);
ok('回手支援兵重置词条', sup.kw === '', 'kw=' + JSON.stringify(sup.kw));

ok('前线A 退回支援阵线', enemy.support.indexOf(A) >= 0 && A.zone === 'support', 'zone=' + A.zone);
ok('前线A 不重置（保持 1 血）', A.hp === 1 && A.maxHp === 4, 'hp=' + A.hp + ' maxHp=' + A.maxHp);

ok('支援阵线共 4 个单位', enemy.support.length === 4, 'support=' + enemy.support.length);
ok('溢出前线E 弹回手牌', enemy.hand.indexOf(E) >= 0, 'EInHand=' + (enemy.hand.indexOf(E) >= 0));
ok('回手前线E 重置数值', E.atk === 3 && E.hp === 4 && E.maxHp === 4, 'atk=' + E.atk + ' hp=' + E.hp + ' maxHp=' + E.maxHp);
ok('手牌共 2 个单位（支援兵+E）', enemy.hand.length === 2, 'hand=' + enemy.hand.length);
ok('前线已清空', enemy.fl.length === 0, 'fl=' + enemy.fl.length);

console.log('\n结果: ' + pass + '/' + (pass + fail) + ' 通过');
process.exit(fail > 0 ? 1 : 0);