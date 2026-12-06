'use strict';
// 临时验证：首领战 2v1（蓝方双人组队 vs 红方首领）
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
function drain() { while (syncQueue.length) { const f = syncQueue.shift(); f(); } }

// ===== 1) 初始化 2v1 首领战 =====
SIM._uiBoss = true; SIM._uiBossHp = 40; SIM._uiBossAtk = 8; SIM._uiBossBodyHp = 14; SIM._uiBossDmg = 2; SIM._uiBossTeamHp = 30;
SIM._uiBossSkill1 = true; SIM._uiBossSkill2 = true; SIM._uiBossSkill3 = true;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
check('2v1：bossMode=true', GAME.bossMode === true, 'bossMode=' + GAME.bossMode);
check('2v1：蓝方是双人队伍', !!GAME.player.members && GAME.player.members.length === 2, 'members=' + (GAME.player.members && GAME.player.members.length));
check('2v1：红方是首领（单人）', !GAME.enemy.members, 'members=' + GAME.enemy.members);
check('2v1：蓝方双人总部 hp=30', GAME.player.hp === 30 && GAME.player.maxHp === 30, 'hp=' + GAME.player.hp);
check('2v1：首领总部 hp=40', GAME.enemy.hp === 40 && GAME.enemy.maxHp === 40, 'hp=' + GAME.enemy.hp);
const bu = GAME.bossUnit;
check('2v1：首领本体 8/14', bu && bu.atk === 8 && bu.hp === 14, 'atk=' + (bu && bu.atk) + ' hp=' + (bu && bu.hp));
check('2v1：首领本体在支援阵线', bu && GAME.enemy.support.indexOf(bu) >= 0 && GAME.enemy.fl.indexOf(bu) < 0, 'zone=' + (bu && bu.zone));

// ===== 2) 技能循环（含可配置技能伤害）=====
SIM._uiBossDmg = 3;
const u1 = new Card(['受测单位', 'Test', 'D', 'I', 2, 3, 2, 1, 0, '', '', '']);
u1.owner = GAME.player; u1.zone = 'frontline';
GAME.player.fl.push(u1);
GAME.bossSkillIdx = 1; // 直接跳到技能②
SIM._bossAct(GAME.enemy);
check('技能②：蓝方全体 -3（3 血单位归零）', u1.hp <= 0, 'hp=' + u1.hp);
check('技能②：死亡单位已清理', GAME.player.fl.indexOf(u1) < 0);

// ===== 3) 技能开关（可配置首领释放的技能）=====
SIM._uiBossSkill1 = false; SIM._uiBossSkill2 = true; SIM._uiBossSkill3 = false;
SIM._uiBossSkill4 = false; SIM._uiBossSkill5 = false; SIM._uiBossSkill6 = false;
SIM._uiBossDmg = 2;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const bAtk0 = GAME.bossUnit.atk, bHp0 = GAME.bossUnit.hp;
const fl0 = GAME.enemy.fl.length;
GAME.bossSkillIdx = 0;
SIM._bossAct(GAME.enemy);
check('技能开关：禁用①③，不召唤仆从', GAME.enemy.fl.length === fl0, 'fl=' + fl0 + '->' + GAME.enemy.fl.length);
check('技能开关：禁用③，本体不回复不加攻', GAME.bossUnit.atk === bAtk0 && GAME.bossUnit.hp === bHp0, 'atk=' + bAtk0 + '->' + GAME.bossUnit.atk + ' hp=' + bHp0 + '->' + GAME.bossUnit.hp);
check('技能开关：仅剩技能②，idx 恒 0', GAME.bossSkillIdx === 0, 'idx=' + GAME.bossSkillIdx);

SIM._uiBossSkill1 = false; SIM._uiBossSkill2 = false; SIM._uiBossSkill3 = false;
SIM._uiBossSkill4 = false; SIM._uiBossSkill5 = false; SIM._uiBossSkill6 = false;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const fl1 = GAME.enemy.fl.length;
SIM._bossAct(GAME.enemy);
check('技能开关：全部禁用，不释放任何技能', GAME.enemy.fl.length === fl1, 'fl=' + fl1);
SIM._uiBossSkill1 = true; SIM._uiBossSkill2 = true; SIM._uiBossSkill3 = true;
SIM._uiBossSkill4 = true; SIM._uiBossSkill5 = true; SIM._uiBossSkill6 = true;

// ===== 3b) 新增技能④⑤⑥ =====
// 技能④：召唤 1 个 5/5 守护精锐
SIM._uiBossSkill1 = false; SIM._uiBossSkill2 = false; SIM._uiBossSkill3 = false;
SIM._uiBossSkill4 = true; SIM._uiBossSkill5 = false; SIM._uiBossSkill6 = false;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const flE4 = GAME.enemy.fl.length;
SIM._bossAct(GAME.enemy);
const elite4 = GAME.enemy.fl[GAME.enemy.fl.length - 1];
check('技能④：召唤 1 个 5/5 守护精锐', GAME.enemy.fl.length === flE4 + 1 && elite4 && elite4.atk === 5 && elite4.hp === 5 && elite4.kw.indexOf('G') >= 0,
  'fl=' + flE4 + '->' + GAME.enemy.fl.length + ' kw=' + (elite4 && elite4.kw));

// 技能⑤：对蓝方总部造成伤害（可配置 _uiBossHqDmg）
SIM._uiBossSkill4 = false; SIM._uiBossSkill5 = true;
SIM._uiBossHqDmg = 3;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const pHp5 = GAME.player.hp;
SIM._bossAct(GAME.enemy);
check('技能⑤：对蓝方总部造成 3 点伤害', GAME.player.hp === pHp5 - 3, 'hp=' + pHp5 + '->' + GAME.player.hp);

// 技能⑥：首领全体单位 +1/+1
SIM._uiBossSkill5 = false; SIM._uiBossSkill6 = true;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const bu6 = GAME.bossUnit;
const bu6atk = bu6.atk, bu6hp = bu6.hp, bu6max = bu6.maxHp;
SIM._bossAct(GAME.enemy);
check('技能⑥：首领本体 +1/+1', bu6.atk === bu6atk + 1 && bu6.hp === bu6hp + 1 && bu6.maxHp === bu6max + 1,
  'atk=' + bu6atk + '->' + bu6.atk + ' hp=' + bu6hp + '->' + bu6.hp);
SIM._uiBossSkill1 = true; SIM._uiBossSkill2 = true; SIM._uiBossSkill3 = true;
SIM._uiBossSkill4 = true; SIM._uiBossSkill5 = true; SIM._uiBossSkill6 = true;
SIM._uiBossHqDmg = 2;

// ===== 4) Boss 死亡反噬 =====
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const hpBefore = GAME.enemy.hp;
GAME.bossUnit.hp = 0;
GAME.enemy.support = GAME.enemy.support.filter(function (c) { return c !== GAME.bossUnit; });
SIM._bossAct(GAME.enemy);
check('反噬：首领总部 -8', GAME.enemy.hp === hpBefore - 8, 'hp=' + hpBefore + '->' + GAME.enemy.hp);
check('反噬：bossUnit 清空', GAME.bossUnit === null);

// ===== 4) 首领存活时总部被守护 =====
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
const atk = new Card(['测试步兵', 'Test', 'D', 'I', 2, 2, 2, 1, 0, '', '', '']);
atk.owner = GAME.player; atk.zone = 'frontline';
GAME.player.fl.push(atk);
const targets = GAME.getTargets(atk);
const hasHQ = targets.some(function (t) { return t.card === null && t.zone === 'hq'; });
check('首领存活：蓝方不可直接打总部', !hasHQ, 'zones=' + targets.map(function (t) { return t.zone; }).join(','));

// ===== 4) 共享指挥点槽开关 =====
SIM._uiSharedCmd = true;
SIM.initGame2v1Boss('D', 'S', 'U', null, null, null);
check('共享槽：开关生效', GAME.player.sharedCmd === true);
SIM._activateMember(GAME.player, 0);
const m0max = GAME.player.maxCmd;
GAME.player.maxCmd += 2; GAME.player.baseMaxCmd += 2; // 模拟跳费
SIM._saveActiveMember(GAME.player);
check('共享槽：队友 2 号同步 maxCmd', GAME.player.members[1].maxCmd === GAME.player.maxCmd,
  'm1.maxCmd=' + GAME.player.members[1].maxCmd + ' team.maxCmd=' + GAME.player.maxCmd);

// ===== 5) 完整模拟一局（不崩溃，能分出胜负）=====
SIM._uiBoss = true; SIM._uiBossHp = 40; SIM._uiBossDmg = 2; SIM._uiBossTeamHp = 30;
let r = null, err = null;
try { r = SIM.playGame2v1Boss('D', 'S', 'U', null, null, null); drain(); } catch (e) { err = e; }
check('完整模拟：无异常', err === null, err ? String(err) : '');
check('完整模拟：返回 winner', !!r && !!r.winner, JSON.stringify(r));
check('完整模拟：有回合数', !!r && typeof r.turns === 'number' && r.turns > 0, 'turns=' + (r && r.turns));

// ===== 6) 批量模拟统计 =====
let series = null, serr = null;
try {
  SIM.runSeries2v1Boss('D', 'S', 'U', 5,
    function () {},
    function (results) { series = results; },
    null, null, null);
  drain();
} catch (e) { serr = e; }
check('批量模拟：无异常', serr === null, serr ? String(serr) : '');
if (series) {
  const total = series.player + series.enemy + series.draw + series.timeout;
  check('批量模拟：共 5 局', total === 5, 'total=' + total);
  check('批量模拟：胜率有统计', series.detail.length === 5, 'detail=' + series.detail.length);
}

// ===== 7) 1v1 / 2v2 不受首领污染 =====
SIM._uiBoss = true;
SIM.initGame('D', 'S', null, null);
check('1v1：bossMode 强制关闭', GAME.bossMode === false, 'bossMode=' + GAME.bossMode);
SIM.initGame2v2('D', 'S', 'U', 'B', null, null, null, null);
check('2v2：bossMode 强制关闭', GAME.bossMode === false, 'bossMode=' + GAME.bossMode);

let pass = 0;
checks.forEach(c => {
  if (c.ok) pass++;
  console.log((c.ok ? 'PASS' : 'FAIL') + ' - ' + c.label + (c.info ? '  [' + c.info + ']' : ''));
});
console.log('\n结果: ' + pass + '/' + checks.length + ' 通过');
process.exit(pass === checks.length ? 0 : 1);