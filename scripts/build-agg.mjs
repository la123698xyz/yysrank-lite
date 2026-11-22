import { buildAggregate, writeAggregate } from '../lib/aggregate.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const out = process.env.AGG_OUT || path.join(ROOT, 'data', 'agg.json');
const t0 = Date.now();
console.log('开始扫描斗技助手数据库…');
const agg = buildAggregate({
  onProgress: (n, total) => {
    const p = ((n / total) * 100).toFixed(0);
    process.stdout.write('\r  ' + n + '/' + total + ' (' + p + '%)  ' + ((Date.now() - t0) / 1000).toFixed(0) + 's');
  },
});
writeAggregate(agg, out);
console.log('\n完成：' + agg.source.total + ' 场 → ' + out + ' （' + ((Date.now() - t0) / 1000).toFixed(1) + 's）');
console.log('式神 ' + agg.shishen.length + ' | 阵容 ' + agg.teams.length + ' | 对抗组合 ' + agg.pairs.length + ' | 御魂搭配 ' + agg.souls.length);
console.log('日期: ' + agg.source.days.join(', '));
