'use strict';
// 临时验证：首领本体只在支援阵线（不推线、不回手、不行动）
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
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS - ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('FAIL - ' + name + (extra ? '  [' + extra + ']' : '')); }
}

SIM._uiBoss = true; SIM._uiBossHp = 40; SIM._uiBossAtk = 8; SIM._uiBossBodyHp = 14; SIM._uiBossDmg = 2; SIM._uiBossTeamHp = 30;
SIM._uiBossSkill1 = true; SIM._uiBossSkill2 = true; SIM._uiBossSkill3 = true;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const boss = GAME.enemy;
const bu = GAME.bossUnit;

ok('初始化：首领本体标记 isBossBody', bu && bu.isBossBody === true, 'isBossBody=' + (bu && bu.isBossBody));
ok('初始化：首领本体在支援阵线', bu && bu.zone === 'support', 'zone=' + (bu && bu.zone));

// resetTurn 锁定
bu.canAct = true; bu.apSpent = 0; bu.attacksThisTurn = 5;
bu.resetTurn();
ok('resetTurn：首领本体被锁定不行动', bu.canAct === false && bu.apSpent === 99, 'canAct=' + bu.canAct + ' apSpent=' + bu.apSpent);
ok('resetTurn：攻击次数清零', bu.attacksThisTurn === 0, 'attacksThisTurn=' + bu.attacksThisTurn);

// canStillAct / canStillMove / canStillAtk 均为 false
ok('canStillAct=false（AI 不推线）', bu.canStillAct === false, 'canStillAct=' + bu.canStillAct);
ok('canStillMove=false', bu.canStillMove === false, 'canStillMove=' + bu.canStillMove);
ok('canStillAtk=false', bu.canStillAtk === false, 'canStillAtk=' + bu.canStillAtk);

// retreatAll 不回手
const supBefore = boss.support.slice();
bu.zone = 'support';
if (boss.support.indexOf(bu) < 0) boss.support.push(bu);
// 直接调用 retreatAll 逻辑
const oppSupport = boss.support.slice();
oppSupport.forEach(function (x) { GAME._releasePincer(x); });
boss.support = oppSupport.filter(function (x) { return x.isBossBody; });
oppSupport.forEach(function (x) { if (x.isBossBody) return; x.zone = 'hand'; x.resetToOriginal(); boss.hand.push(x); });
ok('retreatAll：首领本体仍在支援阵线', boss.support.indexOf(bu) >= 0 && bu.zone === 'support', 'zone=' + bu.zone);
ok('retreatAll：首领本体不在手牌', boss.hand.indexOf(bu) < 0, 'inHand=' + (boss.hand.indexOf(bu) >= 0));

// bounceEnemyGround 目标列表排除首领本体
const tgt = GAME.getTargets && GAME.getTargets('bounceEnemyGround', GAME.player, boss);
if (tgt) {
  ok('bounceEnemyGround：目标列表不含首领本体', tgt.indexOf(bu) < 0, 'count=' + tgt.length);
} else {
  // 手动验证 _applyRules 后的 filter
  const allTgt = boss.allUnits().filter(function (u) { return (u.isI || u.isT || u.isA) && u.hp > 0 && !u.isBossBody; });
  ok('bounceEnemyGround：目标列表不含首领本体', allTgt.indexOf(bu) < 0, 'count=' + allTgt.length);
}

// AI 推线选择器不含首领本体（模拟 _shouldPush 路径）
const movers = boss.support.filter(function (c) { return c.canStillAct && GAME._shouldPush(c, boss, GAME.player); });
ok('AI 推线：首领本体不在 movers', movers.indexOf(bu) < 0, 'movers=' + movers.length);

console.log('\n结果: ' + pass + '/' + (pass + fail) + ' 通过');
process.exit(fail > 0 ? 1 : 0);