'use strict';
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function grabBody(name) {
  const pat = name + ':function';
  const i = src.indexOf(pat);
  if (i < 0) return null;
  let s = i + name.length + 1;
  let depth = 0;
  for (let k = s; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(s, k + 1); }
  }
  return null;
}

const body = grabBody('_specialCardValue');
if (!body) { console.error('抽取失败: _specialCardValue'); process.exit(1); }

const GAME = { turn: 0 };
const build = new Function('GAME', 'var API={_specialCardValue:' + body + '}; return API;');
const G = build(GAME);
GAME._specialCardValue = G._specialCardValue;

// 构造阵营：fl=前线单位，support=支援单位，allUnits 返回全部存活单位
function side(flUnits, supportUnits) {
  const fl = flUnits || [];
  const support = supportUnits || [];
  return { hp: 20, maxHp: 20, fc: 'D', fl: fl, support: support, allUnits: () => fl.concat(support) };
}
function mkUnit(o) {
  return Object.assign({
    hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, cost: 3, armor: 0, zone: 'frontline',
    hasG: false, hasB: false, hasC: false, hasFr: false, isA: false, isO: false,
    isT: false, isI: false, isF: false, isGround: false, isMobilizer: false, passive: '', effCode: '',
  }, o);
}
function mkCard(o) {
  return Object.assign({
    isOrder: false, fx: '', effCode: '', passive: '', isMobilizer: false, cost: 3, cn: '测试',
    isGround: false, hasC: false, effectiveAtk: 0, hp: 1, armor: 0, uid: 0,
  }, o);
}

const checks = [];
function check(label, cond, info) { checks.push({ label, ok: !!cond, info }); }

// ===== 一、牺牲部署（神风/Ki-49） =====
{
  const c = mkCard({ effCode: 'sacrificeDeploy' });
  // 无可牺牲单位 → 负分
  const v1 = GAME._specialCardValue(c, side([]), side([mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 })]));
  check('牺牲部署·无可牺牲单位 → 负分', v1 < 0, '得分=' + v1);
  // 敌方无目标 → 负分（白牺牲）
  const v2 = GAME._specialCardValue(c, side([mkUnit({ hp: 1, atk: 5, effectiveAtk: 5 })]), side([]));
  check('牺牲部署·敌方无目标 → 负分', v2 < 0, '得分=' + v2);
}

// ===== 二、牺牲增益（第101空降师） =====
{
  const c = mkCard({ effCode: 'sacrificeDeployBuff' });
  // 有低费可牺牲单位 → 白嫖+4/+4+闪击，正分
  const vCheap = GAME._specialCardValue(c, side([mkUnit({ cost: 1, hp: 1, atk: 1, effectiveAtk: 1 })]), side([]));
  // 只有高费单位可牺牲 → 不划算，负分
  const vExp = GAME._specialCardValue(c, side([mkUnit({ cost: 6, hp: 6, atk: 6, effectiveAtk: 6 })]), side([]));
  check('牺牲增益·有低费可牺牲 → 正分', vCheap > 0, '得分=' + vCheap);
  check('牺牲增益·只剩高费可牺牲 → 负分', vExp < 0, '得分=' + vExp);
}

// ===== 三、配合条件部署（突击炮营） =====
{
  const c = mkCard({ effCode: 'cooperateTank' });
  const vNone = GAME._specialCardValue(c, side([]), side([]));
  const vBoth = GAME._specialCardValue(c, side([mkUnit({ isI: true, hp: 1 }), mkUnit({ isT: true, hp: 1 })]), side([]));
  check('配合部署·无步兵无坦克 → 负分', vNone < 0, '得分=' + vNone);
  check('配合部署·有步兵+坦克 → 正分', vBoth > 0, '得分=' + vBoth);
}

// ===== 四、光环（三式中战车） =====
{
  const c = mkCard({ passive: 'shockAura' });
  const v1 = GAME._specialCardValue(c, side([mkUnit({ hasC: true, hp: 1 })]), side([]));
  const v3 = GAME._specialCardValue(c, side([mkUnit({ hasC: true, hp: 1 }), mkUnit({ hasC: true, hp: 1 }), mkUnit({ hasC: true, hp: 1 })]), side([]));
  check('光环·冲击单位越多越值', v3 > v1, v3.toFixed(1) + ' vs ' + v1.toFixed(1));
}

// ===== 五、动员（越早越值） =====
{
  const c = mkCard({ isMobilizer: true });
  GAME.turn = 2; const vEarly = GAME._specialCardValue(c, side([]), side([]));
  GAME.turn = 10; const vLate = GAME._specialCardValue(c, side([]), side([]));
  GAME.turn = 0;
  check('动员·前期出加分 > 后期出', vEarly > vLate, vEarly + ' vs ' + vLate);
}

// ===== 六、协同指令（协同作战/钳击战术D） =====
{
  const c = mkCard({ isOrder: true, fx: 'cooperateTank' });
  const vNone = GAME._specialCardValue(c, side([]), side([]));
  const vBoth = GAME._specialCardValue(c, side([mkUnit({ isI: true, hp: 1 }), mkUnit({ isT: true, hp: 1 })]), side([]));
  check('协同指令·条件不满足 → 负分', vNone < 0, '得分=' + vNone);
  check('协同指令·有步兵+坦克 → 正分', vBoth > 0, '得分=' + vBoth);
}

// ===== 七、人海/空降（按支援线空位计值） =====
{
  const hw = mkCard({ isOrder: true, fx: 'humanWave' });
  const vRoom = GAME._specialCardValue(hw, side([], []), side([]));
  const vFull = GAME._specialCardValue(hw, side([], [mkUnit(), mkUnit(), mkUnit(), mkUnit()]), side([]));
  check('人海·支援线空位越多越值', vRoom > vFull, vRoom + ' vs ' + vFull);

  const para = mkCard({ isOrder: true, fx: 'summonPara' });
  const vRoom2 = GAME._specialCardValue(para, side([], []), side([]));
  const vNoRoom2 = GAME._specialCardValue(para, side([], [mkUnit(), mkUnit(), mkUnit()]), side([]));
  check('空降·空位≥2 → 正分', vRoom2 > 0, '得分=' + vRoom2);
  check('空降·空位<2 → 负分', vNoRoom2 < 0, '得分=' + vNoRoom2);
}

// ===== 八、闪击号令（闪电集结） =====
{
  const c = mkCard({ isOrder: true, fx: 'blitzRally' });
  const vNone = GAME._specialCardValue(c, side([]), side([]));
  const vSome = GAME._specialCardValue(c, side([mkUnit({ isGround: true, hp: 1 })]), side([]));
  check('闪击号令·无地面单位 → 负分', vNone < 0, '得分=' + vNone);
  check('闪击号令·有地面单位 → 正分', vSome > 0, '得分=' + vSome);
}

// ===== 九、撤退/雷达（按敌方单位数计值） =====
{
  const rt = mkCard({ isOrder: true, fx: 'retreatAll' });
  const vEmpty = GAME._specialCardValue(rt, side([]), side([], []));
  const vCrowded = GAME._specialCardValue(rt, side([]), side([mkUnit(), mkUnit()], []));
  check('撤退·敌方前线越满越值', vCrowded > vEmpty, vCrowded + ' vs ' + vEmpty);

  const ra = mkCard({ isOrder: true, fx: 'radarAlert' });
  const v0 = GAME._specialCardValue(ra, side([]), side([]));
  const v4 = GAME._specialCardValue(ra, side([]), side([mkUnit(), mkUnit(), mkUnit(), mkUnit()]));
  check('雷达·敌方单位越多越值', v4 > v0, v4 + ' vs ' + v0);
}

// ===== 十、2v2 队友配合 =====
// 构造 team：members 数组里当前成员 activeMember，队友在 1-activeMember
// mateRes 可设置队友资源（maxCmd/cmd），用于费用门控测试
function mkTeam(flUnits, supportUnits, mateHand, activeIdx, mateRes) {
  const fl = flUnits || [];
  const support = supportUnits || [];
  const t = {
    hp: 20, maxHp: 20, fc: 'D',
    fl: fl, support: support,
    allUnits: () => fl.concat(support),
    members: [], activeMember: (activeIdx == null ? 0 : activeIdx),
  };
  const mateMember = Object.assign({ hand: mateHand || [] }, mateRes || {});
  t.members = [{ hand: [] }, mateMember];
  t.members[t.activeMember] = { hand: [] };
  t.members[1 - t.activeMember] = mateMember;
  return t;
}
{
  // 协同条件补齐：队友手上有协同指令，当前部署缺失兵种 → 加分
  const c = mkCard({ isI: true });
  const noMate = GAME._specialCardValue(c, side([]), side([]));
  const withMate = GAME._specialCardValue(c, mkTeam([], [], [mkCard({ isOrder: true, fx: 'cooperateTank' })], 0), side([]));
  check('2v2配合·队友有协同指令→当前补步兵加分', withMate > noMate, withMate + ' vs ' + noMate);
}
{
  // 铺场留位：队友手上有铺场号令，当前支援线空位紧张 → 少占位减分
  const c = mkCard({});
  const tight = GAME._specialCardValue(c, mkTeam([], [mkUnit(), mkUnit(), mkUnit()], [mkCard({ isOrder: true, fx: 'humanWave' })], 0), side([]));
  const roomy = GAME._specialCardValue(c, mkTeam([], [], [mkCard({ isOrder: true, fx: 'humanWave' })], 0), side([]));
  check('2v2配合·队友要铺场→当前空位紧张少占位', tight < roomy, tight + ' vs ' + roomy);
}
{
  // 光环协同：队友手上有冲击光环单位，当前部署冲击单位 → 加分
  const c = mkCard({ hasC: true });
  const noMate = GAME._specialCardValue(c, side([]), side([]));
  const withMate = GAME._specialCardValue(c, mkTeam([], [], [mkCard({ passive: 'shockAura' })], 0), side([]));
  check('2v2配合·队友有光环→当前部署冲击单位加分', withMate > noMate, withMate + ' vs ' + noMate);
}
{
  // 牺牲素材：队友手上有需牺牲友方单位的牌，当前低费单位 → 加分
  const c = mkCard({ cost: 1 });
  const noMate = GAME._specialCardValue(c, side([]), side([]));
  const withMate = GAME._specialCardValue(c, mkTeam([], [], [mkCard({ effCode: 'sacrificeDeployBuff' })], 0), side([]));
  check('2v2配合·队友有牺牲牌→当前低费单位作素材加分', withMate > noMate, withMate + ' vs ' + noMate);
}
{
  // 解场分工：队友手上有群解，当前群解让位 → 减分
  const c = mkCard({ isOrder: true, fx: 'dmg3all' });
  const noMate = GAME._specialCardValue(c, side([]), side([]));
  const withMate = GAME._specialCardValue(c, mkTeam([], [], [mkCard({ isOrder: true, fx: 'dmg2all' })], 0), side([]));
  check('2v2配合·队友有群解→当前群解让位减分', withMate < noMate, withMate + ' vs ' + noMate);
}

let fail = 0;
checks.forEach(c => {
  console.log((c.ok ? '  PASS  ' : '  FAIL  ') + c.label + (c.info ? '  (' + c.info + ')' : ''));
  if (!c.ok) fail++;
});
console.log('\n---- ' + (checks.length - fail) + ' passed, ' + fail + ' failed ----');
if (fail) process.exitCode = 1;