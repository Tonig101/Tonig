'use strict';
// 临时验证：首领大招·绝地反击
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

const checks = [];
function check(label, cond, info) { checks.push({ label, ok: !!cond, info }); }

function reset() {
  SIM._uiBoss = true; SIM._uiBossHp = 40; SIM._uiBossAtk = 8; SIM._uiBossBodyHp = 14;
  SIM._uiBossDmg = 2; SIM._uiBossTeamHp = 30; SIM._uiBossHqDmg = 2;
  SIM._uiBossSkill1 = false; SIM._uiBossSkill2 = false; SIM._uiBossSkill3 = false;
  SIM._uiBossSkill4 = false; SIM._uiBossSkill5 = false; SIM._uiBossSkill6 = false;
  SIM._uiBossUlt = true; SIM._uiBossUltPct = 50;
  SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
}
function addUnit(side, zone, cn, fc, atk, hp) {
  var u = new Card([cn, cn, fc, 'I', atk, hp, 2, 1, 0, '', '', '']);
  u.owner = side; u.zone = zone;
  if (zone === 'frontline') side.fl.push(u); else side.support.push(u);
  return u;
}

// ===== 1) 初始化后 bossUltUsed 已复位 =====
reset();
check('大招：初始 bossUltUsed=false', GAME.bossUltUsed === false, 'bossUltUsed=' + GAME.bossUltUsed);

// ===== 2) 血量高于阈值时不触发 =====
reset();
addUnit(GAME.player, 'frontline', '蓝方步兵', 'D', 2, 2);
addUnit(GAME.enemy, 'frontline', '首领仆从', 'U', 2, 2);
var buBefore = GAME.bossUnit;
GAME.enemy.hp = 21; // floor(40*50%)=20，21 高于阈值
var cmdBefore2 = GAME.enemy.cmd, handBefore2 = GAME.enemy.hand.length;
SIM._bossAct(GAME.enemy);
check('大招：高于阈值不触发', GAME.bossUltUsed === false && GAME.enemy.hp === 21, 'hp=' + GAME.enemy.hp + ' used=' + GAME.bossUltUsed);
check('大招：高于阈值不清场', GAME.player.fl.length === 1 && GAME.enemy.fl.length === 1, 'pfl=' + GAME.player.fl.length + ' efl=' + GAME.enemy.fl.length);
check('大招：高于阈值不加指挥点不抽牌', GAME.enemy.cmd === cmdBefore2 && GAME.enemy.hand.length === handBefore2, 'cmd=' + GAME.enemy.cmd + ' hand=' + GAME.enemy.hand.length);

// ===== 3) 达到阈值时触发：回血+清场+指挥点+抽牌 =====
reset();
addUnit(GAME.player, 'frontline', '蓝方步兵', 'D', 2, 2);
addUnit(GAME.player, 'support', '蓝方炮兵', 'D', 3, 3);
addUnit(GAME.enemy, 'frontline', '首领仆从', 'U', 2, 2);
var bu = GAME.bossUnit;
GAME.enemy.hp = 20; // 达到阈值
var cmdBefore3 = GAME.enemy.cmd, handBefore3 = GAME.enemy.hand.length;
SIM._bossAct(GAME.enemy);
check('大招：触发后 bossUltUsed=true', GAME.bossUltUsed === true, 'bossUltUsed=' + GAME.bossUltUsed);
check('大招：总部回 20 血（封顶 maxHp）', GAME.enemy.hp === 40, 'hp=' + GAME.enemy.hp);
check('大招：蓝方单位全部消灭', GAME.player.fl.length === 0 && GAME.player.support.length === 0, 'pfl=' + GAME.player.fl.length + ' psup=' + GAME.player.support.length);
check('大招：首领仆从消灭', GAME.enemy.fl.length === 0, 'efl=' + GAME.enemy.fl.length);
check('大招：首领本体保留', GAME.bossUnit && GAME.bossUnit.hp > 0 && GAME.enemy.support.indexOf(GAME.bossUnit) >= 0, 'bossUnit=' + (GAME.bossUnit && GAME.bossUnit.hp));
check('大招：+10 指挥点', GAME.enemy.cmd === cmdBefore3 + 10, 'cmd=' + GAME.enemy.cmd + ' before=' + cmdBefore3);
check('大招：抽 2 牌', GAME.enemy.hand.length === handBefore3 + 2, 'hand=' + GAME.enemy.hand.length + ' before=' + handBefore3);

// ===== 4) 只触发一次，不重复释放 =====
var hpAfter = GAME.enemy.hp, cmdAfter = GAME.enemy.cmd, handAfter = GAME.enemy.hand.length;
GAME.enemy.hp = 5; // 再次压到阈值以下
SIM._bossAct(GAME.enemy);
check('大招：不重复触发', GAME.enemy.hp === 5 && GAME.enemy.cmd === cmdAfter && GAME.enemy.hand.length === handAfter, 'hp=' + GAME.enemy.hp + ' cmd=' + GAME.enemy.cmd + ' hand=' + GAME.enemy.hand.length);

// ===== 5) 回血不封顶场景（hp=15 → 35） =====
reset();
SIM._uiBossHp = 40;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
GAME.enemy.hp = 15;
SIM._bossAct(GAME.enemy);
check('大招：回血不封顶（15→35）', GAME.enemy.hp === 35, 'hp=' + GAME.enemy.hp);

// ===== 6) 大招开关关闭时不触发 =====
reset();
addUnit(GAME.player, 'frontline', '蓝方步兵', 'D', 2, 2);
SIM._uiBossUlt = false;
GAME.enemy.hp = 20;
SIM._bossAct(GAME.enemy);
check('大招：开关关闭不触发', GAME.bossUltUsed === false && GAME.enemy.hp === 20 && GAME.player.fl.length === 1, 'hp=' + GAME.enemy.hp + ' used=' + GAME.bossUltUsed + ' pfl=' + GAME.player.fl.length);

let fail = 0;
checks.forEach(function (c) {
  if (!c.ok) fail++;
  console.log((c.ok ? 'PASS' : 'FAIL') + ' - ' + c.label + (c.info != null ? '  [' + c.info + ']' : ''));
});
console.log('\n结果: ' + (checks.length - fail) + '/' + checks.length + ' 通过');
process.exit(fail ? 1 : 0);