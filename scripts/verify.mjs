import fs from 'node:fs';
const agg = JSON.parse(fs.readFileSync(new URL('../data/agg.json', import.meta.url), 'utf8'));
const fail = [];
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) fail.push(msg); };

console.log('数据日期 ' + agg.source.days[0] + ' ~ ' + agg.source.days[agg.source.days.length-1]);
console.log('原始行 ' + agg.source.rawRows + ' → 去重后 ' + agg.source.battles + ' 场（去掉镜像 ' + (agg.source.rawRows - agg.source.battles) + ' 行）');

console.log('\n[1] 镜像去重是否生效');
ok(agg.source.battles < agg.source.rawRows, '去重后场次少于原始行');

console.log('\n[2] 阵容侧：两侧各记一次，games 总和应为对局×2');
const tg = agg.teams.reduce((a,x)=>a+x.games,0);
ok(tg === agg.source.battles * 2, '阵容 games ' + tg + ' = ' + agg.source.battles + '×2');

console.log('\n[3] 分数段场次之和 = 总对局');
const bg = Object.values(agg.bandBattles).reduce((a,x)=>a+x.games,0);
ok(bg === agg.source.battles, '分段合计 ' + bg + ' = ' + agg.source.battles);

console.log('\n[4] 式神出场（我方+敌方）= 对局×10');
const sg = agg.shishen.reduce((a,x)=>a+x.games,0);
ok(sg === agg.source.battles * 10, '式神出场 ' + sg + ' = ' + agg.source.battles + '×10');

console.log('\n[5] 胜率不再恒为 50%（分侧统计生效）');
const wr = agg.shishen.filter(x=>x.myGames>1000).map(x=>x.myWinRate);
const allSame = wr.every(v=>Math.abs(v-wr[0])<0.05);
ok(!allSame, '各主力式神我方胜率存在差异（' + Math.min(...wr) + '% ~ ' + Math.max(...wr) + '%）');

console.log('\n[6] 分段胜率存在差异');
const bwr = Object.values(agg.bandBattles).map(x=>x.winRate);
ok(new Set(bwr).size > 1, '分段胜率 ' + bwr.join(' / '));

console.log('\n[7] 字典完整：没有 #id 残留');
const bad = agg.shishen.filter(x=>/^#/.test(x.name));
ok(bad.length === 0, bad.length ? '仍有未命名：' + bad.map(x=>x.name).join(',') : '全部式神都有名字');

console.log('\n' + (fail.length ? '失败 ' + fail.length + ' 项' : '全部通过 ✓'));
process.exit(fail.length ? 1 : 0);
