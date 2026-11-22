import fs from 'node:fs';
import { loadDicts } from '../lib/source.mjs';
const d = loadDicts();
const out = {
  note: '从斗技助手 meta.json / meta_patch.json / yuhun.json 导出，供本仓库离线使用',
  yys: [...d.yys.entries()].map(([id, name]) => ({ id, name })),
  servers: [...d.servers.entries()].map(([id, s]) => ({ id, name: s.name, region: s.region || '' })),
  shishen: [...d.shishen.entries()].map(([id, s]) => ({ id, name: s.name, rarityName: s.rarityName || '', pinyin: s.pinyin || '', initials: s.initials || '' })),
  souls: [...d.souls.entries()].map(([id, name]) => ({ id, name })),
  alias: [...d.alias.entries()].map(([id, name]) => ({ id, name })),
};
fs.writeFileSync('data/dicts.json', JSON.stringify(out));
console.log('式神', out.shishen.length, '| 阴阳师', out.yys.length, '| 御魂', out.souls.length, '| 区服', out.servers.length);
console.log('大小', (fs.statSync('data/dicts.json').size/1024).toFixed(0)+' KB');
