'use strict';
// 临时验证：2v2 总部血量 + 共享指挥点槽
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

const checks = [];
function check(label, cond, info) { checks.push({ label, ok: !!cond, info }); }

// 1) 总部血量设置
SIM._uiHp = 30;
SIM._uiSharedCmd = false;
SIM.initGame2v2('D', 'S', 'U', 'B', null, null, null, null);
check('总部血量：双方 hp=30', GAME.player.hp === 30 && GAME.enemy.hp === 30,
  'blue=' + GAME.player.hp + ' red=' + GAME.enemy.hp);
check('总部血量：maxHp=30', GAME.player.maxHp === 30 && GAME.enemy.maxHp === 30,
  'blue=' + GAME.player.maxHp + ' red=' + GAME.enemy.maxHp);

// 2) 共享指挥点槽：队友跳费同步
SIM._uiHp = 20;
SIM._uiSharedCmd = true;
SIM.initGame2v2('D', 'S', 'U', 'B', null, null, null, null);
const t = GAME.player;
SIM._activateMember(t, 0);
t.cmdBonus = 3; t.baseMaxCmd = 6; t.maxCmd = 9; t.cmd = 5; // 1号队员跳费后状态
SIM._saveActiveMember(t);
check('共享指挥点：队友 cmdBonus 同步', t.members[1].cmdBonus === 3, 'm1.cmdBonus=' + t.members[1].cmdBonus);
check('共享指挥点：队友 baseMaxCmd 同步', t.members[1].baseMaxCmd === 6, 'm1.baseMaxCmd=' + t.members[1].baseMaxCmd);
check('共享指挥点：队友 maxCmd 同步', t.members[1].maxCmd === 9, 'm1.maxCmd=' + t.members[1].maxCmd);

// 3) 关闭共享时队员指挥点独立
SIM._uiSharedCmd = false;
SIM.initGame2v2('D', 'S', 'U', 'B', null, null, null, null);
const t2 = GAME.player;
SIM._activateMember(t2, 0);
t2.cmdBonus = 3; t2.baseMaxCmd = 6; t2.maxCmd = 9; t2.cmd = 5;
SIM._saveActiveMember(t2);
check('关闭共享：队友 cmdBonus 独立', t2.members[1].cmdBonus === 0, 'm1.cmdBonus=' + t2.members[1].cmdBonus);
check('关闭共享：队友 maxCmd 独立', t2.members[1].maxCmd === 0, 'm1.maxCmd=' + t2.members[1].maxCmd);

let pass = 0;
checks.forEach(c => {
  if (c.ok) pass++;
  console.log((c.ok ? 'PASS' : 'FAIL') + ' - ' + c.label + (c.info ? '  [' + c.info + ']' : ''));
});
console.log('\n结果: ' + pass + '/' + checks.length + ' 通过');
process.exit(pass === checks.length ? 0 : 1);