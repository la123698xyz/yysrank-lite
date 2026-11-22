import fs from 'node:fs';
import path from 'node:path';
import { evalOn } from '../lib/cdp.mjs';

/**
 * 个人战报抓取（CDP 直读，绕开斗技助手 2.3.5.0 在真机上的抓取 bug）
 *
 * 列表页: BattleItem.battleInfo 有 我方battle_list / 胜负 / 双方分数 / 对手昵称区服 / 双方阴阳师
 *        但没有对方阵容。
 * 详情页: zhenrongDetails.originData 有 d_battle_list(对方7位) 与 ban_select(双方ban)
 * 所以流程 = 读列表 -> 逐条点进详情 -> 返回列表。
 *
 * 只点击与返回，不写任何数据。
 */
const BATTLE = /\/battle/;
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ''));
const OUT = process.argv[2] || path.join(HERE, '..', 'data', 'my-battles.json');
const MAX = Number(process.env.GRAB_MAX || 0);

const READ_LIST = '(()=>{const a=document.querySelector("#app").__vue__;const o=[];const s=new Set();(function w(v){if(!v)return;if(v.$options&&v.$options.name==="BattleItem"&&v.battleInfo){const b=v.battleInfo;if(!s.has(b.team_id)){s.add(b.team_id);o.push(b);}}(v.$children||[]).forEach(w);})(a,0);return JSON.stringify(o);})()';
const READ_DETAIL = '(()=>{const a=document.querySelector("#app").__vue__;const out=[];(function w(v){if(!v)return;const z=v.$props&&v.$props.zhenrongDetails;if(z&&z.originData)out.push({prefix:z.prefix,o:z.originData});(v.$children||[]).forEach(w);})(a,0);return JSON.stringify(out);})()';

function parseBans(origin) {
  const raw = origin && origin.ban_select;
  if (!raw) return { self: null, enemy: null };
  try {
    const obj = JSON.parse(String(raw).replace(/'/g, '"'));
    const my = obj[origin.role_id];
    const op = obj[origin.d_role_id];
    return { self: my === undefined ? null : String(my), enemy: op === undefined ? null : String(op) };
  } catch (e) { return { self: null, enemy: null }; }
}

console.log('读取列表…');
const rawList = await evalOn(BATTLE, READ_LIST, 25000);
const all = JSON.parse(rawList).map((b) => ({ ...b }));  // 深拷贝快照，点击后不再重读
console.log('列表对局:', all.length);
const list = MAX ? all.slice(0, MAX) : all;

// 列表数据必须在点击前全部取好：点进详情后 BattleItem 组件会被替换，再读就错位。
const out = [];
for (let i = 0; i < list.length; i++) {
  const b = list[i];
  process.stdout.write('\r  抓详情 ' + (i + 1) + '/' + list.length + '  ' + String(b.team_id).slice(0, 8) + '…   ');
  let nav = 'skip';
  try {
    nav = await evalOn(BATTLE, '(async()=>{const el=document.querySelectorAll(".battle-item")[' + i + '];if(!el)return "noitem";el.click();await new Promise(r=>setTimeout(r,1300));return location.href.indexOf("' + b.team_id + '")>=0?"ok":"miss";})()', 20000);
  } catch (e) { nav = 'err'; }

  let detail = [];
  if (nav === 'ok') {
    try { detail = JSON.parse(await evalOn(/\/battle\//, READ_DETAIL, 20000)); } catch (e) { detail = []; }
  }

  // ban_select 在双方的 originData 里都有，优先取我方（prefix ''）
  const mine = detail.find((x) => x.prefix === '') || null;
  const theirs = detail.find((x) => x.prefix === 'd_') || null;
  const origin = mine ? mine.o : (theirs ? theirs.o : null);
  const bans = parseBans(origin);
  const enemyRaw = theirs && theirs.o && Array.isArray(theirs.o.d_battle_list) ? theirs.o.d_battle_list : [];

  out.push({
    teamId: b.team_id,
    time: b.time,
    win: String(b.battle_result) === '1',  // 已与页面「勝/敗」图标逐条对齐验证
    score: Number(b.score),
    oppScore: Number(b.d_score),
    dur: Number(b.total_battle_time),
    round: Number(b.round),
    myYys: String(b.yys_id || ''),
    enemyYys: String(b.d_yys_id || ''),
    myTeam: (b.battle_list || []).map((x) => Number(x.shishen_id)).filter(Boolean),
    enemyTeam: enemyRaw.map((x) => Number(x.shishen_id)).filter(Boolean),
    banSelf: bans.self,
    banEnemy: bans.enemy,
    myName: b.role_name || '',
    myServer: String(b.server || ''),
    oppName: b.d_role_name || '',
    oppServer: String(b.d_server || ''),
    star: String(b.star || ''),
    nav,
  });

  if (nav === 'ok') {
    try { await evalOn(/\/battle\//, '(async()=>{history.back();await new Promise(r=>setTimeout(r,1100));return location.href;})()', 15000); } catch (e) {}
  }
}

const ok = out.filter((r) => r.enemyTeam.length > 0).length;
console.log('\n完成: ' + out.length + ' 场, 拿到对方阵容 ' + ok + ' 场');

let head = '';
try { head = await evalOn(BATTLE, 'document.body.innerText.slice(0,160).replace(/\\s+/g," ")', 15000); } catch (e) {}
if (head) console.log('页面头部:', head);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ grabbedAt: new Date().toISOString(), head, battles: out }, null, 1));
console.log('已保存 ->', OUT);