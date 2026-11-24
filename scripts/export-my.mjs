import { openSource, loadDicts } from '../lib/source.mjs';
import fs from 'node:fs';
const d = loadDicts();
const src = openSource();
const rows = src.prepare('SELECT * FROM mybattles ORDER BY btime').all();
src.close();

// 脱敏：只保留分析所需，删除一切身份字段
const out = rows.map((r) => ({
  t: r.btime,
  day: r.day,
  score: r.score,
  star: r.star,
  win: r.win === 1,
  dur: r.dur,
  round: r.round,
  yys: r.yys,
  team: String(r.ss||'').split(',').map(Number).filter(Boolean),
  opp: String(r.opp_ss||'').split(',').map(Number).filter(Boolean),
  ban: r.ban === null || r.ban === undefined ? null : Number(r.ban),
  oppBan: r.opp_ban === null || r.opp_ban === undefined ? null : Number(r.opp_ban),
  oppScore: r.opp_score,
  oppYys: r.opp_yys,
  mySouls: r.ss_souls || null,
  oppSouls: r.opp_ss_souls || null,
}));

const payload = {
  meta: {
    exportedAt: new Date().toISOString(),
    battles: out.length,
    note: '个人斗技战报。已脱敏：删除本人与对手的昵称、区服、role_id，只保留对局内容。',
    format: '{t: unix秒, day, score, star, win, dur, round, yys, team[5], opp[5], ban, oppBan, oppScore, oppYys, mySouls, oppSouls}',
    range: [out[0] && out[0].day, out[out.length-1] && out[out.length-1].day],
  },
  data: out,
};
fs.writeFileSync('data/my-battles.json', JSON.stringify(payload));
console.log('导出', out.length, '场 → data/my-battles.json');
console.log('大小', (fs.statSync('data/my-battles.json').size/1024).toFixed(0)+' KB');
// 验证无残留
const s = fs.readFileSync('data/my-battles.json','utf8');
const leaks = ['嘉点孜然','15024','role_id','role_name','opp_name','opp_id','server'].filter(k=>s.includes(k));
console.log('残留检查:', leaks.length ? '发现 '+leaks.join(',') : '干净 ✓');
