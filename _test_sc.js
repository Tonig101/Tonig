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
const sandbox = {
  console: { log(){}, info(){}, warn(){}, error(){}, debug(){}, table(){}, trace(){} },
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

const GAME = sandbox.GAME;
const SIM = sandbox.SIM;
const Card = sandbox.Card;
const CP = sandbox.CP;

// 让 shuffle 变为恒等（不洗牌），使"随机翻3张"变为"取前3张"，便于确定性验证
sandbox.shuffle = function (a) { return a; };

SIM.suppress();
SIM.initGame('D', 'S');
SIM.restore();

const opp = GAME.enemy; const owner = GAME.player;

function addUnit(side, def, zone) {
  const c = new Card(def);
  c.owner = side; c.zone = zone;
  if (zone === 'fl') side.fl.push(c); else side.support.push(c);
  return c;
}
const infDef = CP.find(d => d[3] === 'I');
const tankDef = CP.find(d => d[3] === 'T');
const airDef = CP.find(d => d[3] === 'F');

// === 1. 战略重心：敌方仅地面 → 选陆军；敌方仅空军 → 选空军（确定性）===
const g1 = addUnit(opp, infDef, 'support');
const g2 = addUnit(opp, tankDef, 'support');
SIM._autoStrategicCenter(owner);
console.log('[战略重心-地面] 敌方步兵hp=' + g1.hp + ' 坦克hp=' + g2.hp + '（应各-6）');
opp.support = []; // 清空
const a1 = addUnit(opp, airDef, 'support');
SIM._autoStrategicCenter(owner);
console.log('[战略重心-空军] 敌方空军hp=' + a1.hp + '（应-6）');

// === 2. 开发(指令三选一)：从3张中选评分最高 ===
const orderDefs = CP.filter(d => new Card(d).isOrder);
console.log('[开发] 卡组中共有指令 ' + orderDefs.length + ' 种');
owner.deck = orderDefs.slice(0, 3).map(d => new Card(d));
const beforeDev = owner.deck.map(c => c.cn).join(',');
const devScores = owner.deck.map(c => SIM.orderScore(c, owner, opp));
const devBestIdx = devScores.indexOf(Math.max.apply(null, devScores));
SIM._autoDevelop(owner);
const pickedDev = owner.hand[owner.hand.length - 1];
console.log('[开发] 3候选=' + beforeDev + ' 评分=' + devScores.map(s => s.toFixed(1)).join('/'));
console.log('[开发] 选中=' + pickedDev.cn + ' 期望=' + new Card(orderDefs[devBestIdx]).cn + '（' + (pickedDev.cn === new Card(orderDefs[devBestIdx]).cn ? '一致' : '不一致') + '）');

// === 3. 征召(单位三选一)：从3张中选评分最高 ===
const unitDefs = CP.filter(d => new Card(d).isUnit);
console.log('[征召] 卡组中共有单位 ' + unitDefs.length + ' 种');
owner.hand = [];
owner.deck = unitDefs.slice(0, 3).map(d => new Card(d));
const beforeUnit = owner.deck.map(c => c.cn).join(',');
const unitScores = owner.deck.map(c => SIM.deployValue(c, owner, opp));
const unitBestIdx = unitScores.indexOf(Math.max.apply(null, unitScores));
SIM._autoDevelopUnit(owner);
const pickedUnit = owner.hand[owner.hand.length - 1];
console.log('[征召] 3候选=' + beforeUnit + ' 评分=' + unitScores.map(s => s.toFixed(1)).join('/'));
console.log('[征召] 选中=' + pickedUnit.cn + ' 期望=' + new Card(unitDefs[unitBestIdx]).cn + '（' + (pickedUnit.cn === new Card(unitDefs[unitBestIdx]).cn ? '一致' : '不一致') + '）');

// === 4. 预报(天气三选一)：应加入1张天气牌，且无前线时不应选 blitzFront ===
owner.hand = [];
const handBefore = owner.hand.length;
SIM._autoForecast(owner);
const fc = owner.hand[owner.hand.length - 1];
console.log('[预报] 加入=' + (fc ? fc.cn : '无') + ' fx=' + (fc ? fc.fx : '') + ' 手牌数 ' + handBefore + '→' + owner.hand.length + '（应+1）');

console.log('=== 结束 ===');