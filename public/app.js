const state = { view:'overview', mode:'band', band:'s30_60', n:5, minGames:50, q:'', meta:null, matchupName:'', soulShishen:'' };

const $ = (s,r=document)=>r.querySelector(s);
const el = (tag, attrs={}, ...kids)=>{
  const n = document.createElement(tag);
  for (const [k,v] of Object.entries(attrs)) {
    if (k==='class') n.className=v;
    else if (k==='html') n.innerHTML=v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v!==undefined && v!==null) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid!=null) n.append(kid.nodeType?kid:document.createTextNode(String(kid)));
  return n;
};
const esc = (s)=>String(s??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let toastTimer;
function toast(msg, isErr){
  const t=$('#toast'); t.textContent=msg; t.className='toast show'+(isErr?' err':'');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.className='toast',2600);
}
async function api(path){
  const r = await fetch(path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || ('HTTP '+r.status));
  return j;
}
const bandLabel = (k)=>(state.meta?.bands.find(b=>b.key===k)||{}).label||k;
const pctCell = (v)=> v==null? '-' : Number(v).toFixed(1)+'%';
const catClass = (r)=>({N:'n',R:'r',SR:'sr',SSR:'ssr',SP:'sp',UR:'ur'}[r]||'');
const teamChips = (arr)=> '<div class="team5">'+arr.map(n=>'<span class="chip">'+esc(n)+'</span>').join('')+'</div>';

function mkTable(cols, rows, emptyText='暂无数据'){
  if (!rows.length) return el('div',{class:'card'}, el('div',{class:'empty'}, emptyText));
  const thead = el('thead',{}, el('tr',{}, ...cols.map(c=>el('th',{class:c.num?'num':''}, c.title))));
  const trs = rows.map(r=>{
    const tr = el('tr',{});
    for (const c of cols){
      const td = el('td',{class:(c.num?'num ':'')+(c.wrap?'wrap':'')});
      const v = c.render ? c.render(r[c.key], r) : r[c.key];
      if (c.html) td.innerHTML = v==null?'':String(v);
      else td.textContent = v==null?'':String(v);
      tr.append(td);
    }
    return tr;
  });
  return el('div',{class:'tablewrap'}, el('table',{}, thead, el('tbody',{}, ...trs)));
}

function scopeBar(){
  const sel = el('select',{onchange:(e)=>{state.band=e.target.value;render();}});
  for (const b of state.meta.bands){
    const o=el('option',{value:b.key}, b.label); if (b.key===state.band) o.selected=true; sel.append(o);
  }
  const seg = el('div',{class:'seg'},
    el('button',{class:state.mode==='band'?'on':'',onclick:()=>{state.mode='band';render();}},'按分数段'),
    el('button',{class:state.mode==='all'?'on':'',onclick:()=>{state.mode='all';render();}},'全部合并'));
  return el('div',{class:'toolbar'}, seg, state.mode==='band'?sel:null,
    el('span',{class:'hint'}, state.mode==='band'?('口径：'+bandLabel(state.band)):'口径：全部战报合并'));
}
function kpi(k,v,d){ return el('div',{class:'kpi'}, el('div',{class:'k'},k), el('div',{class:'v'},v), el('div',{class:'d'},d||'')); }

async function viewOverview(){
  const d = await api('/api/overview?mode='+state.mode+'&band='+state.band);
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'首页'), el('div',{class:'sub'},'数据来自「斗技助手」抓取的全服斗技战报，共 '+d.games.toLocaleString()+' 场 · '+d.days[0]+' ~ '+d.days[d.days.length-1]));
  m.append(scopeBar());
  m.append(el('div',{class:'grid c4'},
    kpi('对局总数', d.games.toLocaleString(), d.days.length+' 天 · 已去重镜像'),
    kpi('平均胜率', pctCell(d.winRate), '胜 '+d.wins.toLocaleString()),
    kpi('式神', String(state.meta.dicts.shishen.length), '含 SP/UR'),
    kpi('原始行数', d.rawRows.toLocaleString(), '含双方各一行的镜像')));
  const card = el('div',{class:'card'}, el('h3',{},'各分数段分布'));
  card.append(mkTable([
    {key:'label',title:'分数段'},
    {key:'games',title:'场次',num:true},
    {key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
    {key:'share',title:'占全量',num:true,render:v=>pctCell(v)},
    {key:'bar',title:'',render:(_,r)=>'<div class="bar" style="width:200px"><i style="width:'+Math.min(100,(r.games/d.games)*100)+'%"></i></div>',html:true},
  ], d.byBand));
  m.append(card);
  const dc = el('div',{class:'card'}, el('h3',{},'每日数据量'));
  dc.append(mkTable([
    {key:'day',title:'日期'},
    {key:'games',title:'场次',num:true},
    {key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], d.daily));
  m.append(dc);
  const tc = el('div',{class:'card'}, el('h3',{},'出场率前 10 式神'));
  tc.append(mkTable([
    {key:'key',title:'式神',render:v=>'<a href="#" data-ss="'+esc(v)+'">'+esc(v)+'</a>',html:true},
    {key:'games',title:'总出场',num:true},
    {key:'myGames',title:'我方出场',num:true},
    {key:'myWinRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
    {key:'enemyWinRate',title:'敌方胜率',num:true,render:v=>pctCell(v)},
  ], d.topShishen));
  m.append(tc);
  m.querySelectorAll('[data-ss]').forEach(a=>a.addEventListener('click',(e)=>{e.preventDefault(); state.matchupName=a.dataset.ss; go('shishen-detail');}));
}

async function viewShishen(){
  const d = await api('/api/shishen?mode='+state.mode+'&band='+state.band+'&q='+encodeURIComponent(state.q));
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'式神榜'), el('div',{class:'sub'},'全服出场次数与胜率；点击查看每日趋势与御魂。'));
  m.append(scopeBar());
  const search = el('input',{placeholder:'搜索式神', value:state.q, oninput:(e)=>{state.q=e.target.value;}, onkeydown:(e)=>{if(e.key==='Enter')render();}});
  m.append(el('div',{class:'toolbar'}, search));
  const dict = new Map(state.meta.dicts.shishen.map(x=>[x.name,x]));
  m.append(mkTable([
    {key:'key',title:'式神',render:(v)=>'<a href="#" data-ss="'+esc(v)+'">'+esc(v)+'</a>',html:true},
    {key:'rarity',title:'稀有度',render:(_,r)=>'<span class="badge '+catClass((dict.get(r.key)||{}).rarityName)+'">'+esc((dict.get(r.key)||{}).rarityName||'?')+'</span>',html:true},
    {key:'games',title:'总出场',num:true},
    {key:'myGames',title:'我方出场',num:true},
    {key:'myWinRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
    {key:'enemyGames',title:'敌方出场',num:true},
    {key:'enemyWinRate',title:'敌方胜率',num:true,render:v=>pctCell(v)},
  ], d.rows));
  m.querySelectorAll('[data-ss]').forEach(a=>a.addEventListener('click',(e)=>{e.preventDefault(); state.matchupName=a.dataset.ss; go('shishen-detail');}));
}

async function topShishenName(){
  try { const d = await api('/api/shishen?mode='+state.mode+'&band='+state.band); return (d.rows[0]||{}).name || ''; }
  catch { return ''; }
}

async function viewShishenDetail(){
  const name = state.matchupName || await topShishenName() || (state.meta.dicts.shishen[0]||{}).name || '';
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'式神详情'), el('div',{class:'sub'},'基础统计 + 每日趋势 + 常用御魂。'));
  const order = await api('/api/shishen?mode='+state.mode+'&band='+state.band);
  const sel = el('select',{onchange:(e)=>{state.matchupName=e.target.value;render();}});
  for (const s of order.rows){ const o=el('option',{value:s.name},s.name+' ('+s.games+')'); if(s.name===name)o.selected=true; sel.append(o); }
  m.append(el('div',{class:'toolbar'}, sel));
  if (!name) return;
  state.matchupName = name;
  const [d, souls, mu] = await Promise.all([
    api('/api/shishen-detail?name='+encodeURIComponent(name)),
    api('/api/souls?mode='+state.mode+'&band='+state.band+'&shishen='+encodeURIComponent(name)),
    api('/api/matchup?mode='+state.mode+'&band='+state.band+'&name='+encodeURIComponent(name)),
  ]);
  m.append(el('div',{class:'grid c4'},
    kpi('总出场', d.rows?d.rows.games.toLocaleString():'0', name),
    kpi('我方出场', d.rows?d.rows.myGames.toLocaleString():'0', '敌方 '+(d.rows?d.rows.enemyGames.toLocaleString():'0')),
    kpi('我方胜率', pctCell(d.rows?d.rows.myWinRate:0), '胜 '+(d.rows?d.rows.myWins.toLocaleString():'0')),
    kpi('稀有度', (d.meta.rarityName||'?'), d.meta.id?'ID '+d.meta.id:'')));
  if (d.daily.length) {
    const c = el('div',{class:'card'}, el('h3',{},'每日趋势'));
    c.append(mkTable([
      {key:'day',title:'日期'},{key:'games',title:'出场',num:true},{key:'wins',title:'胜',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
      {key:'bar',title:'',render:(_,r)=>'<div class="bar" style="width:180px"><i style="width:'+(r.winRate||0)+'%"></i></div>',html:true},
    ], d.daily));
    m.append(c);
  }
  const sc = el('div',{class:'card'}, el('h3',{},'常用御魂（该式神携带的套装）'));
  sc.append(mkTable([
    {key:'soul',title:'御魂套装'},{key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], souls.rows, '没有该式神的御魂数据'));
  m.append(sc);
  m.append(el('div',{class:'grid c2'},
    el('div',{}, el('div',{class:'card'}, el('h3',{},'我方带 '+name+' 时，对手用了谁'),
      mkTable([{key:'name',title:'对手式神'},{key:'games',title:'同场',num:true},{key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)}], mu.asMine.slice(0,12)))),
    el('div',{}, el('div',{class:'card'}, el('h3',{},'对手带 '+name+' 时，我方用了谁'),
      mkTable([{key:'name',title:'我方式神'},{key:'games',title:'同场',num:true},{key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)}], mu.asEnemy.slice(0,12))))));
}

async function viewTeams(){
  const d = await api('/api/teams?mode='+state.mode+'&band='+state.band+'&n='+state.n+'&minGames='+state.minGames);
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'阵容榜'), el('div',{class:'sub'},'前 N 手阵容的选用与胜率。场次低于门槛的不列出。'));
  m.append(scopeBar());
  const seg = el('div',{class:'seg'}, ...[1,2,3,4,5].map(n=>el('button',{class:state.n===n?'on':'',onclick:()=>{state.n=n;render();}},'前 '+n+' 手')));
  const mg = el('select',{onchange:(e)=>{state.minGames=Number(e.target.value);render();}},
    ...[1,10,50,100,300].map(x=>el('option',{value:x}, '≥'+x+' 场')));
  mg.value = String(state.minGames);
  m.append(el('div',{class:'toolbar'}, seg, mg));
  m.append(mkTable([
    {key:'team',title:'阵容',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},
    {key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
    {key:'act',title:'',render:(_,r)=>'<button class="ghost sm" data-counter="'+esc(r.key)+'">看对抗</button>',html:true},
  ], d.rows));
  m.querySelectorAll('[data-counter]').forEach(b=>b.addEventListener('click',()=>{ state.picks=b.dataset.counter.split('|'); go('vs-result'); }));
}

async function viewCounter(){
  const d = await api('/api/counter?mode='+state.mode+'&band='+state.band+'&n='+state.n+'&minGames='+state.minGames);
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'阵容对抗'), el('div',{class:'sub'},'我方阵容 对 敌方阵容 的实际对局数据。'));
  m.append(scopeBar());
  const seg = el('div',{class:'seg'}, ...[1,2,3,4,5].map(n=>el('button',{class:state.n===n?'on':'',onclick:()=>{state.n=n;render();}},'前 '+n+' 手')));
  m.append(el('div',{class:'toolbar'}, seg));
  let rows = d.rows;
  if (state.counterTeam) rows = rows.filter(r=>r.my.join('|').startsWith(state.counterTeam.split('|').slice(0,state.n).join('|')));
  if (state.counterTeam) m.append(el('div',{class:'toolbar'}, el('span',{class:'hint'},'筛选：我方阵容 = '+state.counterTeam.split('|').join(' ')), el('button',{class:'ghost',onclick:()=>{state.counterTeam=null;render();}},'取消筛选')));
  m.append(mkTable([
    {key:'my',title:'我方',wrap:true,render:v=>teamChips(v),html:true},
    {key:'enemy',title:'敌方',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},
    {key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], rows));
}

async function viewSouls(){
  const d = await api('/api/souls?mode='+state.mode+'&band='+state.band);
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'御魂胜率'), el('div',{class:'sub'},'各「式神 + 御魂套装」组合的出场与胜率。'));
  m.append(scopeBar());
  const sel = el('select',{onchange:(e)=>{state.soulShishen=e.target.value;render();}}, el('option',{value:''},'全部式神'));
  const names=[...new Set(d.rows.map(r=>r.shishen))].sort();
  for (const n of names) { const o=el('option',{value:n},n); if(n===state.soulShishen)o.selected=true; sel.append(o); }
  m.append(el('div',{class:'toolbar'}, sel));
  const rows = state.soulShishen ? d.rows.filter(r=>r.shishen===state.soulShishen) : d.rows;
  m.append(mkTable([
    {key:'shishen',title:'式神'},{key:'soul',title:'御魂套装'},{key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], rows));
}

async function viewMatchup(){
  const name = state.matchupName || await topShishenName() || (state.meta.dicts.shishen[0]||{}).name || '';
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'式神克制'), el('div',{class:'sub'},'某式神在场时，与各个对手式神对位的实际胜率。'));
  const sel = el('select',{onchange:(e)=>{state.matchupName=e.target.value;render();}});
  for (const s of state.meta.dicts.shishen){ const o=el('option',{value:s.name},s.name); if(s.name===name)o.selected=true; sel.append(o); }
  m.append(scopeBar(), el('div',{class:'toolbar'}, sel));
  if (!name) return;
  state.matchupName = name;
  const d = await api('/api/matchup?mode='+state.mode+'&band='+state.band+'&name='+encodeURIComponent(name));
  m.append(el('div',{class:'grid c2'},
    el('div',{}, el('div',{class:'card'}, el('h3',{},'我方带 '+name+' 时，遇谁最吃力'),
      mkTable([{key:'name',title:'对手式神'},{key:'games',title:'同场',num:true},{key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)}], d.asMine.filter(r=>r.games>=10).sort((a,b)=>a.winRate-b.winRate).slice(0,15)))),
    el('div',{}, el('div',{class:'card'}, el('h3',{},'对手带 '+name+' 时，我方谁最好使'),
      mkTable([{key:'name',title:'我方式神'},{key:'games',title:'同场',num:true},{key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)}], d.asEnemy.filter(r=>r.games>=10).sort((a,b)=>b.winRate-a.winRate).slice(0,15))))));
}



/**
 * 可搜索式神选择器：支持中文、拼音全拼、拼音首字母。
 * 用法：ssPicker(value, onChange) -> 返回一个「看起来像输入框」的按钮 + 弹出面板
 */
function ssMatch(dict, q){
  const t = q.trim().toLowerCase();
  if (!t) return dict;
  return dict.filter((x) =>
    x.name.includes(q.trim()) ||
    (x.pinyin || '').includes(t) ||
    (x.initials || '').includes(t));
}

function ssPicker(current, onChange, placeholder){
  const wrap = el('div',{class:'pk-wrap'});
  const btn = el('button',{class:'pk-btn ' + (current?'':'empty'), type:'button'},
    current ? current : (placeholder || '选择式神'));
  wrap.append(btn);

  let panel = null;
  const close = ()=>{ if (panel) { panel.remove(); panel = null; } document.removeEventListener('mousedown', outside); };
  const outside = (e)=>{ if (panel && !wrap.contains(e.target) && !panel.contains(e.target)) close(); };

  const open = ()=>{
    if (panel) return;
    panel = el('div',{class:'pk-panel'});
    const input = el('input',{class:'pk-input', placeholder:'搜索：名字 / 拼音 / 首字母（如 qj = 千姬）', autofocus:'true'});
    const list = el('div',{class:'pk-list'});
    const dict = state.meta.dicts.shishen;
    const renderList = ()=>{
      const rows = ssMatch(dict, input.value).slice(0, 120);
      list.innerHTML='';
      if (!rows.length) { list.append(el('div',{class:'pk-empty'}, '没有匹配的式神')); return; }
      for (const x of rows){
        const item = el('div',{class:'pk-item' + (x.name===current?' on':''), onclick:()=>{
          onChange(x.name); close();
        }},
          el('span',{class:'pk-name'}, x.name),
          el('span',{class:'pk-meta'}, (x.rarityName||'') + ' · ' + (x.pinyin||'')));
        list.append(item);
      }
    };
    input.addEventListener('input', renderList);
    input.addEventListener('keydown',(e)=>{
      if (e.key==='Escape') close();
      if (e.key==='Enter'){ const first = ssMatch(dict, input.value)[0]; if (first){ onChange(first.name); close(); } }
    });
    panel.append(input, list);
    wrap.append(panel);
    renderList();
    setTimeout(()=>input.focus(), 0);
    document.addEventListener('mousedown', outside);
    btn.textContent = current || (placeholder || '选择式神');
  };
  btn.addEventListener('click', open);

  // 外部更新时刷新按钮文案
  wrap.update = (v)=>{ btn.textContent = v || (placeholder||'选择式神'); btn.className = 'pk-btn ' + (v?'':'empty'); };
  return wrap;
}

/* ---- 自选阵容：选 5 个式神，查对面用什么 —— 对应原站「阵容对抗」 ---- */
async function viewVsPick(){
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'阵容对抗 · 自选查询'), el('div',{class:'sub'},'选 5 个式神作为我方阵容，查看这套阵容实际对上了谁、打得怎么样。'));
  m.append(scopeBar());

  const picks = state.picks || (state.picks = []);
  const order = await api('/api/shishen?mode='+state.mode+'&band='+state.band);
  const names = order.rows.map(r=>r.name);

  const slots = el('div',{class:'slots'});
  for (let i=0;i<5;i++){
    const pk = ssPicker(picks[i] || '', (v)=>{ picks[i] = v || null; pk.update(v); }, '第 '+(i+1)+' 位');
    slots.append(el('div',{class:'slot'}, pk));
  }
  m.append(el('div',{class:'card'}, el('h3',{},'我方阵容'), slots,
    el('div',{class:'toolbar'},
      el('button',{class:'primary', onclick:()=>runVs()}, '查询'),
      el('button',{class:'ghost', onclick:()=>{ state.picks=[null,null,null,null,null]; render(); }}, '清空'),
      el('span',{class:'hint', id:'vsHint'}, '顺序不影响匹配（按集合比对）'))));

  const quick = el('div',{class:'card'}, el('h3',{},'或从常用阵容一键带入'));
  const top = order.rows.slice(0,0); // 占位
  const teamsData = await api('/api/teams?mode='+state.mode+'&band='+state.band+'&n=5&minGames='+Math.max(50,state.minGames));
  const tbox = el('div',{class:'toolbar wrap'});
  for (const t of teamsData.rows.slice(0,15)){
    tbox.append(el('button',{class:'ghost sm', onclick:()=>{ state.picks=t.team.slice(); go('vs'); }}, t.team.join(' ')));
  }
  quick.append(tbox);
  m.append(quick);

  const resultBox = el('div',{id:'vsResult'});
  m.append(resultBox);

  async function runVs(){
    const my = picks.filter(Boolean);
    const hint = $('#vsHint');
    if (my.length !== 5) { hint.textContent = '还需要选 '+(5-my.length)+' 个（当前 '+my.length+' 个）'; hint.style.color='#e5484d'; return; }
    if (new Set(my).size !== 5) { hint.textContent='5 个式神不能重复'; hint.style.color='#e5484d'; return; }
    hint.textContent='查询中…'; hint.style.color='';
    try {
      const d = await api('/api/vs?mode='+state.mode+'&band='+state.band+'&my='+encodeURIComponent(my.join(',')));
      hint.textContent='';
      resultBox.innerHTML='';
      resultBox.append(el('div',{class:'grid c3'},
        kpi('对局数', d.summary.games.toLocaleString(), my.join(' ')),
        kpi('胜率', pctCell(d.summary.winRate), '胜 '+d.summary.wins),
        kpi('对手阵容', String(d.opponents.length), '不重复组合')));
      const oc = el('div',{class:'card'}, el('h3',{},'对面都用什么阵容打我们'));
      oc.append(mkTable([
        {key:'team',title:'对方阵容',wrap:true,render:v=>teamChips(v),html:true},
        {key:'games',title:'场次',num:true},
        {key:'wins',title:'我方胜',num:true},
        {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
      ], d.opponents));
      resultBox.append(oc);
      const mc = el('div',{class:'card'}, el('h3',{},'对面各个式神遇上我们时的胜率'));
      mc.append(mkTable([
        {key:'name',title:'对方式神'},
        {key:'games',title:'同场',num:true},
        {key:'wins',title:'我方胜',num:true},
        {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
      ], d.matchups));
      resultBox.append(mc);
      const rc = el('div',{class:'card'}, el('h3',{},'最近对局'));
      rc.append(mkTable([
        {key:'day',title:'日期'},
        {key:'win',title:'结果',render:v=>'<span class="badge '+(v?'win':'lose')+'">'+(v?'胜':'负')+'</span>',html:true},
        {key:'score',title:'我方分',num:true},
        {key:'oppName',title:'对手'},
        {key:'oppScore',title:'对手分',num:true},
        {key:'dur',title:'时长',num:true,render:v=>v?(v+'s'):'-'},
        {key:'oppTeam',title:'对方阵容',wrap:true,render:v=>teamChips(v),html:true},
      ], d.recent.slice(0,50)));
      resultBox.append(rc);
    } catch(e){ hint.textContent=e.message; hint.style.color='#e5484d'; }
  }
}

/* 从阵容榜点「看对抗」跳来的：直接带入那套阵容查 */
async function viewVs(){
  if (!state.picks || state.picks.filter(Boolean).length !== 5) { go('vs'); return; }
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'阵容对抗'), el('div',{class:'sub'},''));
  m.append(scopeBar());
  const my = state.picks.filter(Boolean);
  const want = 'vs-result:' + my.join(',');
  if (location.hash.slice(1) !== want) history.replaceState(null, '', '#' + want);
  const d = await api('/api/vs?mode='+state.mode+'&band='+state.band+'&my='+encodeURIComponent(my.join(',')));
  m.append(el('div',{class:'toolbar'}, el('button',{class:'ghost',onclick:()=>go('vs')},'← 重新选择')));
  m.append(el('div',{class:'grid c3'},
    kpi('对局数', d.summary.games.toLocaleString(), my.join(' ')),
    kpi('胜率', pctCell(d.summary.winRate), '胜 '+d.summary.wins),
    kpi('对手阵容', String(d.opponents.length), '不重复组合')));
  const mc = el('div',{class:'card'}, el('h3',{},'对面各个式神遇上我们时的胜率'));
  mc.append(mkTable([
    {key:'name',title:'对方式神'},{key:'games',title:'同场',num:true},{key:'wins',title:'我方胜',num:true},
    {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
  ], d.matchups));
  m.append(mc);
  const oc = el('div',{class:'card'}, el('h3',{},'对面都用什么阵容打我们（共 '+d.opponents.length+' 种）'));
  oc.append(mkTable([
    {key:'team',title:'对方阵容',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},{key:'wins',title:'我方胜',num:true},
    {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
  ], d.opponents));
  m.append(oc);
  const rc = el('div',{class:'card'}, el('h3',{},'具体对局（最近 50 场）'));
  rc.append(mkTable([
    {key:'day',title:'日期'},
    {key:'win',title:'结果',render:v=>'<span class="badge '+(v?'win':'lose')+'">'+(v?'胜':'负')+'</span>',html:true},
    {key:'score',title:'我方分',num:true},{key:'oppName',title:'对手'},{key:'oppScore',title:'对手分',num:true},
    {key:'dur',title:'时长',num:true,render:v=>v?(v+'s'):'-'},
    {key:'oppTeam',title:'对方阵容',wrap:true,render:v=>teamChips(v),html:true},
  ], d.recent.slice(0,50)));
  m.append(rc);
}

/* ---- 我的战报 ---- */
async function vsMy(view){
  const d = await api('/api/my?view=' + view);
  if (!d.ok) return null;
  return d;
}

async function viewMy(){
  const m=$('#main'); m.innerHTML='';
  const d = await vsMy('overview');
  if (!d) { m.append(el('h1',{},'我的战报'), el('div',{class:'card'},el('div',{class:'empty'},'还没有个人战报数据，先跑 node scripts/grab-my.mjs'))); return; }
  m.append(el('h1',{},'我的战报'), el('div',{class:'sub'}, d.firstDate+' ~ '+d.lastDate+' · 共 '+d.games+' 场（页面显示：'+(d.head||'').split(' ').slice(0,6).join(' ')+'…）'));
  m.append(el('div',{class:'grid c4'},
    kpi('对局数', String(d.games), '已抓到详情的'),
    kpi('胜率', pctCell(d.winRate), d.wins+' 胜 / '+d.losses+' 负'),
    kpi('常用阵容', String(d.myTeams.length), '不重复组合'),
    kpi('抓取时间', (d.grabbedAt||'').slice(5,16).replace('T',' '), '本地文件')));

  const dc = el('div',{class:'card'}, el('h3',{},'每日战绩'));
  dc.append(mkTable([
    {key:'day',title:'日期'},{key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
    {key:'scoreMax',title:'当日最高分',num:true},{key:'scoreMin',title:'当日最低分',num:true},
  ], d.daily));
  m.append(dc);

  const tc = el('div',{class:'card'}, el('h3',{},'我常用的阵容'));
  tc.append(mkTable([
    {key:'teamNames',title:'阵容',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], d.myTeams));
  m.append(tc);

  const ec = el('div',{class:'card'}, el('h3',{},'最常遇到的对手式神'));
  ec.append(mkTable([
    {key:'name',title:'式神'},{key:'games',title:'同场',num:true},
    {key:'winRate',title:'我的胜率',num:true,render:v=>pctCell(v)},
  ], d.topEnemy));
  m.append(ec);
}

async function viewMyTeams(){
  const d = await vsMy('teams');
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'我的阵容'), el('div',{class:'sub'},'我实际用过的阵容，顺序就是翻卡顺序。'));
  if (!d) { m.append(el('div',{class:'card'},el('div',{class:'empty'},'还没有数据'))); return; }
  m.append(mkTable([
    {key:'teamNames',title:'阵容',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], d.rows));
}

async function viewMyShishen(){
  const d = await vsMy('shishen');
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'我的式神表现'), el('div',{class:'sub'},'我携带的式神胜率 / 对手携带的式神我的胜率。'));
  if (!d) { m.append(el('div',{class:'card'},el('div',{class:'empty'},'还没有数据'))); return; }
  m.append(el('div',{class:'grid c2'},
    el('div',{}, el('div',{class:'card'}, el('h3',{},'我带的式神'),
      mkTable([{key:'name',title:'式神'},{key:'games',title:'场次',num:true},{key:'wins',title:'胜',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)}], d.mine))),
    el('div',{}, el('div',{class:'card'}, el('h3',{},'对手带的式神（我的胜率）'),
      mkTable([{key:'name',title:'式神'},{key:'games',title:'同场',num:true},{key:'wins',title:'我胜',num:true},{key:'winRate',title:'我的胜率',num:true,render:v=>pctCell(v)}], d.enemy)))));
}

async function viewMyBan(){
  const d = await vsMy('ban');
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'我的 Ban 位'), el('div',{class:'sub'},'我方 Ban 与对方 Ban 的统计。'));
  if (!d) { m.append(el('div',{class:'card'},el('div',{class:'empty'},'还没有数据'))); return; }
  m.append(el('div',{class:'grid c2'},
    el('div',{}, el('div',{class:'card'}, el('h3',{},'我方 Ban'),
      mkTable([{key:'name',title:'式神'},{key:'count',title:'次数',num:true},{key:'rate',title:'占比',num:true,render:v=>pctCell(v)}], d.self))),
    el('div',{}, el('div',{class:'card'}, el('h3',{},'对方 Ban'),
      mkTable([{key:'name',title:'式神'},{key:'count',title:'次数',num:true},{key:'rate',title:'占比',num:true,render:v=>pctCell(v)}], d.enemy)))));
}

async function viewMyList(){
  const d = await vsMy('list');
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'我的对局流水'), el('div',{class:'sub'},'逐场明细：双方阵容、Ban 位、分数、时长。'));
  if (!d) { m.append(el('div',{class:'card'},el('div',{class:'empty'},'还没有数据'))); return; }
  m.append(mkTable([
    {key:'time',title:'时间'},
    {key:'win',title:'结果',render:v=>'<span class="badge '+(v?'win':'lose')+'">'+(v?'胜':'负')+'</span>',html:true},
    {key:'score',title:'我的分',num:true},{key:'oppScore',title:'对手分',num:true},
    {key:'myTeam',title:'我方',wrap:true,render:v=>teamChips(v),html:true},
    {key:'enemyTeam',title:'敌方',wrap:true,render:v=>teamChips(v),html:true},
    {key:'banSelf',title:'我Ban'},{key:'banEnemy',title:'敌Ban'},
    {key:'dur',title:'时长',num:true,render:v=>v?(v+'s'):'-'},
    {key:'oppName',title:'对手'},{key:'oppServer',title:'区服'},
  ], d.rows));
}

/* ---- 阵容深挖：以我的常用阵容为条件，扫全服 ---- */
async function viewDeep(){
  const m=$('#main'); m.innerHTML='';
  m.append(el('h1',{},'阵容深挖'), el('div',{class:'sub'},'选一套阵容，扫全服所有用到它的对局，按对手/我方/御魂/胜负交叉整理。扫描约 7 秒。'));
  const picks = state.picks || (state.picks = []);
  const slots = el('div',{class:'slots'});
  for (let i=0;i<5;i++){
    const pk = ssPicker(picks[i] || '', (v)=>{ picks[i]=v||null; pk.update(v); }, '第 '+(i+1)+' 位');
    slots.append(el('div',{class:'slot'}, pk));
  }
  const hint = el('span',{class:'hint'}, '');
  const btn = el('button',{class:'primary'}, '开始扫描');
  m.append(el('div',{class:'card'}, el('h3',{},'目标阵容'), slots,
    el('div',{class:'toolbar'}, btn, el('button',{class:'ghost',onclick:()=>{state.picks=[null,null,null,null,null];go('deep');}},'清空'), hint)));
  const myData = await api('/api/my?view=teams').catch(()=>null);
  if (myData && myData.ok && myData.rows.length) {
    const box = el('div',{class:'toolbar wrap'});
    for (const t of myData.rows.slice(0,10)) box.append(el('button',{class:'ghost sm', onclick:()=>{ state.picks=t.teamNames.slice(); go('deep'); }}, t.teamNames.join(' ')+' ('+t.games+'场)'));
    m.append(el('div',{class:'card'}, el('h3',{},'我的常用阵容（点一下带入）'), box));
  }
  const out = el('div',{id:'deepOut'});
  m.append(out);
  btn.addEventListener('click', async()=>{
    const my = picks.filter(Boolean);
    if (my.length!==5) { hint.textContent='还需要 '+(5-my.length)+' 个'; hint.style.color='#e5484d'; return; }
    if (new Set(my).size!==5) { hint.textContent='不能重复'; hint.style.color='#e5484d'; return; }
    hint.textContent='扫描中（约 7 秒）…'; hint.style.color=''; btn.disabled=true;
    try {
      const d = await api('/api/lineup-deep?mode='+state.mode+'&band='+state.band+'&my='+encodeURIComponent(my.join(',')));
      hint.textContent=''; btn.disabled=false; renderDeep(out, d);
    } catch(e){ hint.textContent=e.message; hint.style.color='#e5484d'; btn.disabled=false; }
  });
}

function renderDeep(box, d){
  box.innerHTML='';
  box.append(el('div',{class:'grid c4'},
    kpi('命中对局', d.matched.toLocaleString(), '全库 '+d.scanned.toLocaleString()+' 行'),
    kpi('胜率', pctCell(d.winRate), d.wins+' 胜 / '+d.losses+' 负'),
    kpi('平均时长', d.avgDuration?(d.avgDuration+'s'):'-', '每场'),
    kpi('御魂覆盖', d.coverage.soul+'%', '对方 '+d.coverage.oppSoul+'%')));
  const t1 = el('div',{class:'card'}, el('h3',{},'打我们最多的敌方阵容（共 '+d.opponents.length+' 种）'));
  t1.append(mkTable([
    {key:'team',title:'对方阵容',wrap:true,render:v=>teamChips(v),html:true},
    {key:'games',title:'场次',num:true},{key:'wins',title:'我方胜',num:true},
    {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
  ], d.opponents));
  box.append(t1);
  const t2 = el('div',{class:'card'}, el('h3',{},'对方每个式神遇上我们时的胜率'));
  t2.append(mkTable([
    {key:'name',title:'对方式神'},{key:'games',title:'同场',num:true},
    {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
  ], d.opponentShishen));
  box.append(t2);
  const t3 = el('div',{class:'card'}, el('h3',{},'我方御魂：单式神用什么套最赚'));
  t3.append(mkTable([
    {key:'shishen',title:'式神'},{key:'soul',title:'御魂套装'},{key:'games',title:'场次',num:true},
    {key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], d.mySoulPerShishen));
  box.append(t3);
  const t4 = el('div',{class:'card'}, el('h3',{},'整套御魂组合的战绩'));
  t4.append(mkTable([
    {key:'souls',title:'御魂组合',wrap:true,render:v=>Object.entries(v).map(([k,s])=>'<span class="chip"><b>'+esc(k)+'</b>'+esc(s)+'</span>').join(''),html:true},
    {key:'games',title:'场次',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)},
  ], d.mySoulCombos.slice(0,30)));
  box.append(t4);
  if (d.opponentSouls.length) {
    const t5 = el('div',{class:'card'}, el('h3',{},'对方御魂（他们用什么打我们）'));
    t5.append(mkTable([
      {key:'shishen',title:'对方式神'},{key:'soul',title:'御魂套装'},{key:'games',title:'场次',num:true},
      {key:'winRate',title:'我方胜率',num:true,render:v=>pctCell(v)},
    ], d.opponentSouls.slice(0,60)));
    box.append(t5);
  }
  const t6 = el('div',{class:'card'}, el('h3',{},'分段与每日'));
  t6.append(mkTable([{key:'band',title:'分数段'},{key:'games',title:'场次',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)}], d.byBand));
  t6.append(mkTable([{key:'day',title:'日期'},{key:'games',title:'场次',num:true},{key:'winRate',title:'胜率',num:true,render:v=>pctCell(v)}], d.byDay));
  box.append(t6);
}

const views = { deep:viewDeep, my:viewMy, 'my-teams':viewMyTeams, 'my-shishen':viewMyShishen, 'my-ban':viewMyBan, 'my-list':viewMyList, overview:viewOverview, shishen:viewShishen, 'shishen-detail':viewShishenDetail, teams:viewTeams, counter:viewCounter, souls:viewSouls, matchup:viewMatchup, vs:viewVsPick, 'vs-result':viewVs };

function applyHash(){
  const raw = decodeURIComponent(location.hash.replace(/^#/,''));
  const [v, arg] = raw.split(':');
  if (v === 'vs-result' && arg) {
    state.picks = arg.split(',').map(x=>x.trim()).filter(Boolean);
    state.view = 'vs-result';
    return;
  }
  if (views[v]) state.view = v;
}
function go(view){ state.view=view; if (location.hash!=='#'+view) location.hash=view; else render(); }
async function render(){
  document.querySelectorAll('.nav').forEach(n=>n.classList.toggle('on', n.dataset.view===state.view));
  try { await (views[state.view]||viewOverview)(); }
  catch(e){ $('#main').innerHTML='<div class="card"><div class="empty">加载失败：'+esc(e.message)+'</div></div>'; }
}

document.querySelectorAll('.nav').forEach(n=>n.addEventListener('click',()=>go(n.dataset.view)));
window.addEventListener('hashchange', ()=>{applyHash();render();});
(async()=>{ applyHash(); state.meta = await api('/api/meta'); await render(); })();