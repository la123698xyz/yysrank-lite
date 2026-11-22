import fs from 'node:fs';
import { openSource, loadDicts } from '../lib/source.mjs';

const dict = loadDicts();
const src = openSource();
const seen = new Set();
const out = [];
const stmt = src.prepare('SELECT day, score, ms_ids, os_ids, ms_souls, os_souls, win, btime, dur, yys_id FROM lineups ORDER BY btime, id');
let n = 0;
for (const r of stmt.iterate()) {
  if (r.btime) {
    const a=String(r.ms_ids), b=String(r.os_ids);
    const bk = r.btime+'|'+(a<b?a+'::'+b:b+'::'+a);
    if (seen.has(bk)) continue;
    seen.add(bk);
  }
  const mine = String(r.ms_ids||'').split(',').map(Number).filter(Boolean);
  const theirs = String(r.os_ids||'').split(',').map(Number).filter(Boolean);
  if (mine.length!==5 || theirs.length!==5) continue;
  // 紧凑数组格式： [day, score, win, btime, dur, yys, [ms ids], [os ids], ms_souls, os_souls]
  out.push([r.day, r.score, r.win?1:0, r.btime, r.dur||0, Number(r.yys_id)||0, mine, theirs, r.ms_souls||'', r.os_souls||'']);
  n++;
}
src.close();
const payload = { meta: { builtAt: new Date().toISOString(), battles: n, format: '[day, score, win, btime, dur, yysId, myIds[5], enemyIds[5], mySouls, enemySouls]', source: '斗技助手 采集于本机，榜单前100 x 46区服' }, data: out };
const f = process.argv[2] || 'data/battles-compact.json';
fs.writeFileSync(f, JSON.stringify(payload));
console.log('写出', n, '场 →', f, (fs.statSync(f).size/1024/1024).toFixed(1)+' MB');
