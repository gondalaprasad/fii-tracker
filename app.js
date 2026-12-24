'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CATS = {promoters:['Promoter', h => h[0]], fii:['FII', h => h[1]], dii:['DII', h => h[2] == null && h[3] == null ? null : (h[2]||0) + (h[3]||0)], mf:['Mutual funds', h => h[2]], retail:['Retail & others', h => h[4]]};
const GROUPS = {n500:'NIFTY 500', fno:'F&O', all:'All stored'};
const SEGMENTS = {'NSE_EQ|CASH':'Cash', 'NSE_FO|INDEX_FUTURES':'Index fut', 'NSE_FO|STOCK_FUTURES':'Stock fut', 'NSE_FO|INDEX_OPTIONS':'Index opt', 'NSE_FO|STOCK_OPTIONS':'Stock opt'};
const store = {get(k, d){try{return JSON.parse(localStorage.getItem('ledger.' + k)) ?? d}catch{return d}}, set(k, v){try{localStorage.setItem('ledger.' + k, JSON.stringify(v))}catch{}}};
const ui = Object.assign({tab:'flows', range:'1M', seg:'NSE_EQ|CASH', step:'day', group:'n500', metric:'fii', sort:'up', sector:'', min:0, q:'', limit:40}, store.get('ui', {}), {q:'', limit:40});
let watch = new Set(store.get('watch', []));
let db = null, stocks = [];

/* ---------- storage ---------- */
function idb(mode, fn){return new Promise((res, rej) => {
  const open = indexedDB.open('flow-ledger', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onerror = () => rej(open.error);
  open.onsuccess = () => {const tx = open.result.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => {open.result.close(); res(r.result)}; tx.onerror = () => rej(tx.error)};
})}
function toast(msg){const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3800)}

/* ---------- data ---------- */
function valid(d){return d && typeof d === 'object' && d.version === 1 && d.stocks && d.flows}
function use(d){
  db = d;
  // Values are documented as rupees. If typical daily cash turnover is tiny, they are already in crore.
  const cash = Object.values(d.flows['FII|NSE_EQ|CASH'] || {}).map(r => Math.abs(r[0])).filter(Boolean).sort((a, b) => a - b);
  db.div = cash.length && cash[cash.length >> 1] < 1e7 ? 1 : 1e7;
  stocks = Object.entries(d.stocks).map(([isin, s]) => {
    const q = Object.keys(s.h || {}).sort();
    return {isin, s:s.s, n:s.n, sec:s.sec || 'Unclassified', g:s.g || [], h:s.h || {}, px:s.px || [], q};
  });
  if (ui.group !== 'all' && !stocks.some(inGroup)) ui.group = 'all';
  $('#banner').hidden = !d.demo;
  $('#banner').textContent = d.demo ? 'SAMPLE DATA with made-up companies and numbers. Load your file in the Data tab.' : '';
  $('#stamp').innerHTML = d.generated ? 'data as of<br>' + esc(new Date(d.generated).toLocaleString('en-IN', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Kolkata'})) : '';
}
async function accept(d){
  if (!valid(d)) throw new Error('That is not a tracker.json file.');
  use(d);
  if (!d.demo) await idb('readwrite', s => s.put(d, 'data')).catch(() => toast('Loaded, but this browser would not save it.'));
  render();
}
async function sync(){
  const g = store.get('gh', null);
  if (!g?.token) {toast('Add your GitHub token in the Data tab first.'); return}
  toast('Downloading…');
  try {
    const r = await fetch(`https://api.github.com/repos/${g.repo.split('/').map(encodeURIComponent).join('/')}/contents/data/tracker.json`, {cache:'no-store', headers:{Authorization:'Bearer ' + g.token, Accept:'application/vnd.github.raw+json'}});
    if (!r.ok) throw new Error(r.status === 401 ? 'GitHub rejected the token.' : r.status === 404 ? 'No data file found. Run the fetch workflow, and check the repo name and token access.' : 'GitHub error ' + r.status);
    await accept(await r.json());
    toast(`Updated: ${stocks.length} stocks.`);
  } catch (e) {toast(e.message)}
}
function demo(){
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const secs = ['Banks', 'IT', 'Energy', 'Pharma', 'Auto', 'Metals', 'FMCG', 'Capital Goods'];
  const words = ['Amber', 'Banyan', 'Cobalt', 'Delta', 'Ember', 'Falcon', 'Granite', 'Harbor', 'Indigo', 'Juniper', 'Kite', 'Lotus', 'Monsoon', 'Nimbus', 'Orchid', 'Pepper'];
  const d = {version:1, demo:true, generated:new Date().toISOString(), stocks:{}, flows:{}};
  for (let i = 0; i < 48; i++) {
    let p = 25 + rnd() * 45, f = 5 + rnd() * 25, m = 2 + rnd() * 14, o = 2 + rnd() * 8, price = 100 + rnd() * 2000;
    const h = {}, px = [];
    for (const q of ['2025-12', '2026-03', '2026-06', '2026-09']) {f = Math.max(0, f + (rnd() - .52) * 3); m = Math.max(0, m + (rnd() - .4) * 1.6); p += (rnd() - .5); h[q] = [p, f, m, o, Math.max(0, 100 - p - f - m - o)].map(v => +v.toFixed(2))}
    for (let w = 52; w >= 0; w--) {price *= 1 + (rnd() - .49) * .06; px.push([new Date(Date.now() - w * 6048e5).toISOString().slice(0, 10), +price.toFixed(2)])}
    d.stocks['DEMO' + i] = {s:'DEMO' + String(i + 1).padStart(2, '0'), n:`${words[i % 16]} ${secs[i % 8]} (sample)`, sec:secs[i % 8], g:i % 2 ? ['n500'] : ['n500', 'fno'], h, px};
  }
  for (const who of ['FII', 'DII']) for (const seg of who === 'FII' ? Object.keys(SEGMENTS) : ['NSE_EQ|CASH']) {
    const rows = d.flows[who + '|' + seg] = {};
    for (let t = Date.UTC(2026, 3, 1); t < Date.now(); t += 864e5) {
      if ([0, 6].includes(new Date(t).getUTCDay())) continue;
      const buy = (9000 + rnd() * 9000) * 1e7, sell = buy - (rnd() - (who === 'FII' ? .55 : .42)) * 6000 * 1e7;
      rows[new Date(t).toISOString().slice(0, 10)] = [buy, sell, 90000 + rnd() * 9e4 | 0, 90000 + rnd() * 9e4 | 0, 2e5 + rnd() * 5e4 | 0, 2e11, 4e4 + rnd() * 9e4 | 0, 4e4 + rnd() * 9e4 | 0];
    }
  }
  accept(d);
}

/* ---------- helpers ---------- */
const crore = v => Math.round(v).toLocaleString('en-IN');
const signed = (v, f = crore) => {const t = f(Math.abs(v)); return (/^[0.,%]*$/.test(t) ? '' : v > 0 ? '+' : '−') + t};
const cls = v => v > 0 ? 'up' : v < 0 ? 'down' : 'mute';
const pct = v => v == null ? '–' : v.toFixed(2) + '%';
const qname = q => ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+q.slice(5)] + ' ' + q.slice(0, 4);
const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', {day:'2-digit', month:'short', timeZone:'UTC'});
const chips = (name, options, current) => `<div class="chips" role="group">${Object.entries(options).map(([k, v]) => `<button data-set="${name}" data-v="${esc(k)}" aria-pressed="${k === current}">${esc(v)}</button>`).join('')}</div>`;
function change(s, metric){
  const get = CATS[metric][1], last = s.q.at(-1), prev = s.q.at(-2);
  const now = last ? get(s.h[last]) : null, before = prev ? get(s.h[prev]) : null;
  return {now, d: now == null || before == null ? null : now - before, last, prev};
}
const inGroup = s => ui.group === 'all' || s.g.includes(ui.group);

/* ---------- charts ---------- */
function barsChart(points, series){
  const W = 360, H = 190, L = 4, R = 4, T = 14, B = 18;
  const max = Math.max(1, ...points.flatMap(p => series.map(s => Math.abs(p.v[s.i] ?? 0))));
  const step = (W - L - R) / points.length, mid = T + (H - T - B) / 2, k = (H - T - B) / 2 / max, bw = Math.max(.8, step * .78 / series.length);
  const rects = points.map((p, n) => series.map((s, j) => {const v = p.v[s.i]; if (v == null) return ''; return `<rect x="${L + n * step + step * .11 + j * bw}" y="${v >= 0 ? mid - v * k : mid}" width="${bw}" height="${Math.max(.6, Math.abs(v) * k)}" fill="${s.color(v)}"/>`}).join('')).join('');
  const hits = points.map((p, n) => `<rect class="hit" x="${L + n * step}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" data-tip="${esc(p.label + ' · ' + series.map(s => s.name + ' ' + (p.v[s.i] == null ? '–' : signed(p.v[s.i]))).join(' · '))}"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Net buying and selling by period">${rects}<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="var(--ink)" stroke-width=".8"/><text x="0" y="9">+${crore(max)}</text><text x="0" y="${H - B + 2}">−${crore(max)}</text><text x="0" y="${H - 2}">${esc(points[0].label)}</text><text x="${W}" y="${H - 2}" text-anchor="end">${esc(points.at(-1).label)}</text>${hits}</svg><div class="readout">Tap a bar for values</div>`;
}
function lineChart(labels, series, fmt){
  const W = 360, H = 150, T = 12, B = 18, all = series.flatMap(s => s.v).filter(v => v != null);
  if (all.length < 2) return '<p class="mute">Not enough history yet.</p>';
  let lo = Math.min(...all), hi = Math.max(...all); if (lo === hi) {lo -= 1; hi += 1}
  const x = i => labels.length < 2 ? W / 2 : i / (labels.length - 1) * W, y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const paths = series.map(s => `<path d="${s.v.map((v, i) => v == null ? '' : `${i && s.v[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round"/>`).join('');
  const hits = labels.map((l, i) => `<rect class="hit" x="${x(i) - W / labels.length / 2}" y="0" width="${W / labels.length}" height="${H - B}" fill="transparent" data-tip="${esc(l + ' · ' + series.map(s => s.name + ' ' + (s.v[i] == null ? '–' : fmt(s.v[i]))).join(' · '))}"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.name).join(', '))} over time">${lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--rule)"/>` : ''}${paths}<text x="0" y="9">${esc(fmt(hi))}</text><text x="0" y="${H - B + 2}">${esc(fmt(lo))}</text><text x="0" y="${H - 2}">${esc(labels[0])}</text><text x="${W}" y="${H - 2}" text-anchor="end">${esc(labels.at(-1))}</text>${hits}</svg><div class="readout">Tap the chart for values</div>`;
}

/* ---------- views ---------- */
function flowsView(){
  const net = (who, seg) => db.flows[who + '|' + seg] || {};
  const cash = ui.seg === 'NSE_EQ|CASH', options = ui.seg.endsWith('OPTIONS');
  const value = r => r ? (r[0] - r[1]) / db.div : null;
  const fii = net('FII', ui.seg), dii = cash ? net('DII', ui.seg) : {};
  let dates = [...new Set([...Object.keys(fii), ...Object.keys(dii)])].sort();
  const head = chips('seg', SEGMENTS, ui.seg) + chips('range', {'1W':'1 week', '1M':'1 month', '3M':'3 months', ALL:'All'}, ui.range);
  if (!dates.length) return `<h1>Money flow</h1>${head}<div class="card empty">No flow data for this segment yet.</div>`;
  dates = dates.slice(-({'1W':5, '1M':21, '3M':63}[ui.range] || dates.length));
  const sum = m => dates.some(d => m[d]) ? dates.reduce((a, d) => a + (value(m[d]) || 0), 0) : null;
  const tf = sum(fii), td = cash ? sum(dii) : null, scale = Math.max(1, Math.abs(tf || 0), Math.abs(td || 0));
  const line = (who, v) => v == null ? '' : `<div class="line"><b>${who}</b><div class="track"><span class="bar ${cls(v)}" style="width:${Math.abs(v) / scale * 50}%"></span><span class="val ${cls(v)}">${signed(v)}</span></div></div>`;
  const groups = new Map();
  for (const d of dates) {const key = ui.step === 'month' ? d.slice(0, 7) : d; const g = groups.get(key) || {label: ui.step === 'month' ? qname(key) : day(d), v:{}}; for (const [n, m] of [['f', fii], ['d', dii]]) if (m[d]) g.v[n] = (g.v[n] || 0) + value(m[d]); groups.set(key, g)}
  const pts = [...groups.values()];
  const series = [{i:'f', name:'FII', color:v => v >= 0 ? 'var(--buy)' : 'var(--sell)'}];
  if (cash) series.push({i:'d', name:'DII', color:() => 'var(--gold)'});
  let cf = 0, cd = 0;
  const cum = [{name:'FII', color:'var(--ink)', v:dates.map(d => cf += value(fii[d]) || 0)}];
  if (cash) cum.push({name:'DII', color:'var(--gold)', v:dates.map(d => cd += value(dii[d]) || 0)});
  let fno = '';
  if (!cash) {
    const oi = lineChart(dates.map(day), [{name:'Open interest', color:'var(--ink)', v:dates.map(d => fii[d]?.[4] ?? null)}], v => crore(v));
    const ls = lineChart(dates.map(day), [{name:'Long share %', color:'var(--buy)', v:dates.map(d => {const r = fii[d]; return r && r[6] + r[7] ? r[6] / (r[6] + r[7]) * 100 : null})}], v => v.toFixed(1) + '%');
    fno = `<h2>Open interest <small>contracts</small></h2><div class="card">${oi}</div>` + (options ? '' : `<h2>FII long share <small>long ÷ (long + short)</small></h2><div class="card">${ls}</div>`);
  }
  const rows = dates.slice().reverse().map(d => `<tr><td>${day(d)}</td>${[fii, ...(cash ? [dii] : [])].map(m => `<td class="num ${cls(value(m[d]))}">${m[d] ? signed(value(m[d])) : '–'}</td>`).join('')}${cash ? '' : `<td class="num">${fii[d] ? signed(fii[d][2] - fii[d][3]) : '–'}</td>`}</tr>`).join('');
  return `<h1>Who is buying?</h1>${head}
  <div class="card tug">${line('FII', tf)}${line('DII', td)}<div class="ends"><span>◀ net selling</span><span>₹ crore, ${dates.length} days to ${day(dates.at(-1))}</span><span>net buying ▶</span></div></div>
  <h2>Net flow <small>₹ crore${cash ? ' · gold = DII' : ''}</small></h2>${chips('step', {day:'Daily', month:'Monthly'}, ui.step)}<div class="card">${barsChart(pts, series)}</div>
  <h2>Running total <small>₹ crore${cash ? ' · gold = DII' : ''}</small></h2><div class="card">${lineChart(dates.map(day), cum, v => signed(v))}</div>
  ${fno}<h2>Day by day</h2><div class="card scroll"><table><tr><th>Date</th><th>FII net ₹ cr</th>${cash ? '<th>DII net ₹ cr</th>' : '<th>Net contracts</th>'}</tr>${rows}</table></div>`;
}

function card(s, alert){
  const c = change(s, ui.metric);
  return `<button class="card stock${alert ? ' alert' : ''}" data-open="${esc(s.isin)}"><span><span class="sym">${watch.has(s.isin) ? '★ ' : ''}${esc(s.s)}</span><span class="sub">${esc(s.n)}</span></span>
  <span class="fig">${pct(c.now)}<small class="mute">${esc(CATS[ui.metric][0])}</small></span><span class="fig ${cls(c.d)}">${c.d == null ? '–' : signed(c.d, v => v.toFixed(2))}<small class="mute">pts QoQ</small></span></button>`;
}
function filtered(){
  const q = ui.q.trim().toLowerCase();
  const rows = stocks.filter(s => inGroup(s) && (!ui.sector || s.sec === ui.sector) && (!q || (s.s + ' ' + s.n).toLowerCase().includes(q)))
    .map(s => [s, change(s, ui.metric)]).filter(([, c]) => !ui.min || Math.abs(c.d ?? 0) >= ui.min);
  const key = {up:c => c.d ?? -1e9, down:c => c.d == null ? -1e9 : -c.d, high:c => c.now ?? -1e9}[ui.sort];
  return rows.sort((a, b) => ui.sort === 'name' ? a[0].s.localeCompare(b[0].s) : key(b[1]) - key(a[1])).map(r => r[0]);
}
function results(){
  const rows = filtered(), box = $('#results');
  box.innerHTML = rows.length ? `<p class="mute">${rows.length} stocks</p><div class="list">${rows.slice(0, ui.limit).map(s => card(s)).join('')}</div>
    <div class="actions">${rows.length > ui.limit ? '<button class="btn" data-act="more">Show more</button>' : ''}<button class="btn alt" data-act="csv">Export CSV</button></div>`
    : '<div class="card empty">No stocks match these filters.</div>';
}
const metricNames = Object.fromEntries(Object.entries(CATS).map(([k, v]) => [k, v[0]]));
function stocksView(){
  const sectors = [...new Set(stocks.map(s => s.sec))].sort();
  const opt = (o, cur) => Object.entries(o).map(([k, v]) => `<option value="${esc(k)}"${String(cur) === k ? ' selected' : ''}>${esc(v)}</option>`).join('');
  return `<h1>Stock holdings</h1>${chips('group', GROUPS, ui.group)}${chips('metric', metricNames, ui.metric)}
  <input id="q" type="search" placeholder="Search symbol or company" aria-label="Search symbol or company" value="${esc(ui.q)}">
  <div class="row row4" style="margin-top:8px"><div><label for="sort">Sort</label><select id="sort" data-sel="sort">${opt({up:'Biggest increase', down:'Biggest decrease', high:'Highest holding', name:'A to Z'}, ui.sort)}</select></div>
  <div><label for="min">Minimum change</label><select id="min" data-sel="min">${opt({0:'Any', 0.5:'0.5 pts', 1:'1 pt', 2:'2 pts', 5:'5 pts'}, ui.min)}</select></div></div>
  <label for="sector">Sector</label><select id="sector" data-sel="sector">${opt(Object.fromEntries([['', 'All sectors'], ...sectors.map(s => [s, s])]), ui.sector)}</select>
  <div id="results" style="margin-top:12px"></div>`;
}
function sectorsView(){
  const by = new Map();
  for (const s of stocks.filter(inGroup)) {const c = change(s, ui.metric); if (c.d == null) continue; const x = by.get(s.sec) || {sum:0, n:0, up:0}; x.sum += c.d; x.n++; if (c.d > 0) x.up++; by.set(s.sec, x)}
  const rows = [...by].map(([name, x]) => ({name, avg:x.sum / x.n, ...x})).sort((a, b) => b.avg - a.avg);
  const max = Math.max(.01, ...rows.map(r => Math.abs(r.avg)));
  return `<h1>Sector rotation</h1>${chips('group', GROUPS, ui.group)}${chips('metric', metricNames, ui.metric)}
  <p class="mute">Average change in holding, latest quarter against the one before. Simple average, not weighted by company size. Tap a sector to see its stocks.</p>
  <div class="card" style="margin-top:10px">${rows.map(r => `<button class="sector" data-sector="${esc(r.name)}"><span>${esc(r.name)}<br><small class="mute">${r.up}/${r.n} up</small></span><span class="track"><span class="bar ${cls(r.avg)}" style="width:${Math.abs(r.avg) / max * 50}%"></span></span><span class="num ${cls(r.avg)}">${signed(r.avg, v => v.toFixed(2))}</span></button>`).join('') || '<p class="empty">Needs two quarters of data.</p>'}</div>`;
}
function watchView(){
  const limit = store.get('alert', 1);
  const mine = stocks.filter(s => watch.has(s.isin));
  const hit = s => {const d = change(s, 'fii').d; return d != null && d <= -limit};
  mine.sort((a, b) => hit(b) - hit(a) || a.s.localeCompare(b.s));
  return `<h1>Watchlist</h1>${chips('metric', metricNames, ui.metric)}
  <label for="alert">Flag in red when FII holding fell by at least (points)</label><input id="alert" type="number" inputmode="decimal" min="0.1" step="0.1" value="${esc(limit)}">
  <div class="list" style="margin-top:12px">${mine.map(s => card(s, hit(s))).join('')}</div>${mine.length ? '' : '<div class="card empty">Open any stock and tap ☆ to add it here.</div>'}`;
}
function dataView(){
  const g = store.get('gh', {repo:'gondalaprasad/fii-tracker-data', token:''});
  return `<h1>Your data</h1>
  <div class="card"><h2 style="margin-top:0">Sync from your private repo</h2><label for="repo">Repository</label><input id="repo" value="${esc(g.repo)}" autocapitalize="off" spellcheck="false">
  <label for="token" style="margin-top:8px">GitHub fine-grained token (read-only, that repo only)</label><input id="token" type="password" autocomplete="off" placeholder="${g.token ? 'Saved on this device' : 'github_pat_…'}">
  <div class="actions"><button class="btn" data-act="save">Save and sync</button><button class="btn alt" data-act="forget">Forget token</button></div>
  <p class="mute" style="margin-top:10px">The token stays in this browser and is sent only to api.github.com. Use it on your own devices only.</p></div>
  <h2>Or load a file</h2><div class="card"><input id="file" type="file" accept=".json,application/json" aria-label="Choose tracker.json" style="padding:9px"></div>
  <h2>Other</h2><div class="actions"><button class="btn alt" data-act="demo">Show sample data</button><button class="btn alt" data-act="clear">Remove saved data</button></div>
  <h2>Loaded now</h2><div class="card">${db ? `${stocks.length} stocks (${stocks.filter(s => s.g.includes('n500')).length} Nifty 500, ${stocks.filter(s => s.g.includes('fno')).length} F&amp;O)${db.demo ? ', sample only' : ''}${db.errors?.length ? `<p class="down" style="margin-top:6px">Last fetch had errors:<br>${db.errors.slice(0, 8).map(esc).join('<br>')}</p>` : ''}` : 'Nothing yet.'}</div>`;
}

function render(){
  const views = {flows:flowsView, stocks:stocksView, sectors:sectorsView, watch:watchView, data:dataView};
  if (!views[ui.tab]) ui.tab = 'flows';
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === ui.tab ? 'page' : 'false'));
  if (!db && ui.tab !== 'data') {$('#view').innerHTML = '<h1>Follow the money.</h1><div class="card"><p>FII and DII flows, and who is raising or cutting stakes, stock by stock. Load your data to begin.</p><div class="actions"><button class="btn" data-act="setup">Connect my data</button><button class="btn alt" data-act="demo">Show sample data</button></div></div>'; return}
  $('#view').innerHTML = views[ui.tab]();
  if (ui.tab === 'stocks') results();
  store.set('ui', ui);
}

function openStock(isin){
  const s = stocks.find(x => x.isin === isin); if (!s) return;
  const sheet = $('#sheet'), parts = [['Promoter', 'var(--ink)', CATS.promoters[1]], ['FII', 'var(--buy)', CATS.fii[1]], ['DII', 'var(--gold)', CATS.dii[1]], ['Retail & others', 'var(--rule)', CATS.retail[1]]];
  const stack = s.q.slice(-8).map((q, i, a) => {const w = 360 / Math.max(a.length, 4); let y = 0; return parts.map(([name, color, get]) => {const v = get(s.h[q]) || 0, r = `<rect class="hit" x="${i * w + w * .12}" y="${y}" width="${w * .76}" height="${v * 1.5}" fill="${color}" data-tip="${esc(qname(q) + ' · ' + name + ' ' + pct(v))}"/>`; y += v * 1.5; return r}).join('') + `<text x="${i * w + w / 2}" y="166" text-anchor="middle">${esc(qname(q))}</text>`}).join('');
  const last = s.px.at(-1), first = s.px[0];
  sheet.innerHTML = `<div class="sheethead"><div><h1>${esc(s.s)}</h1><p class="mute">${esc(s.n)} · ${esc(s.sec)}</p></div><div class="actions" style="margin:0;flex-wrap:nowrap"><button class="btn alt" data-star="${esc(isin)}" aria-label="Toggle watchlist">${watch.has(isin) ? '★' : '☆'}</button><button class="btn alt" data-act="close" aria-label="Close">✕</button></div></div>
  <h2>Shareholding <small>% of shares</small></h2>${s.q.length ? `<div class="card"><svg class="chart" viewBox="0 0 360 170" role="img" aria-label="Shareholding by quarter">${stack}</svg><div class="legend">${parts.map(p => `<span><i style="background:${p[1]}"></i>${p[0]}</span>`).join('')}</div><div class="readout">Tap a block for values</div></div>
  <div class="card scroll" style="margin-top:10px"><table><tr><th>Quarter</th>${Object.values(metricNames).map(n => `<th>${esc(n)}</th>`).join('')}</tr>${s.q.slice().reverse().map(q => `<tr><td>${qname(q)}</td>${Object.values(CATS).map(c => `<td class="num">${pct(c[1](s.h[q]))}</td>`).join('')}</tr>`).join('')}</table></div>` : '<div class="card empty">No shareholding data for this stock.</div>'}
  <h2>Weekly close ${last ? `<small class="${cls(last[1] - first[1])}">₹${last[1].toLocaleString('en-IN')} · ${signed((last[1] / first[1] - 1) * 100, v => v.toFixed(1))}% since ${day(first[0])} ${first[0].slice(0, 4)}</small>` : ''}</h2>
  <div class="card">${lineChart(s.px.map(p => day(p[0]) + ' ' + p[0].slice(2, 4)), [{name:'Close', color:'var(--ink)', v:s.px.map(p => p[1])}], v => '₹' + Math.round(v).toLocaleString('en-IN'))}</div>
  <p class="mute" style="margin-top:8px">Prices are as supplied by Upstox. Check splits and bonuses before comparing.</p>`;
  if (!sheet.open) sheet.showModal();
}
function exportCSV(){
  const safe = v => {let t = String(v ?? ''); if (/^[=+@\t\r]/.test(t) || /^-[^0-9]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'};
  const head = ['Symbol', 'Company', 'Sector', 'Quarter', ...Object.values(metricNames), 'Change in ' + metricNames[ui.metric]];
  const lines = filtered().map(s => {const c = change(s, ui.metric); return [s.s, s.n, s.sec, c.last ? qname(c.last) : '', ...Object.values(CATS).map(x => c.last ? x[1](s.h[c.last])?.toFixed(2) : ''), c.d?.toFixed(2)].map(safe).join(',')});
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[head.map(safe).join(','), ...lines].join('\n')], {type:'text/csv'})); a.download = 'holdings.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- events ---------- */
document.addEventListener('click', async e => {
  const tip = e.target.closest?.('[data-tip]');
  if (tip) {const out = tip.closest('.card')?.querySelector('.readout'); if (out) out.textContent = tip.dataset.tip; return}
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) {ui.tab = d.tab; render(); scrollTo(0, 0)}
  else if (d.set) {ui[d.set] = d.v; ui.limit = 40; render()}
  else if (d.open) openStock(d.open);
  else if (d.sector) {ui.sector = d.sector; ui.tab = 'stocks'; ui.q = ''; ui.min = 0; render(); scrollTo(0, 0)}
  else if (d.star) {watch.has(d.star) ? watch.delete(d.star) : watch.add(d.star); store.set('watch', [...watch]); openStock(d.star); render()}
  else if (d.act === 'close') $('#sheet').close();
  else if (d.act === 'more') {ui.limit += 40; results()}
  else if (d.act === 'csv') exportCSV();
  else if (d.act === 'demo') {demo(); toast('Showing sample data.')}
  else if (d.act === 'setup') {ui.tab = 'data'; render()}
  else if (d.act === 'save') {const old = store.get('gh', {}), repo = $('#repo').value.trim(), token = $('#token').value.trim() || old.token; if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) {toast('Enter owner/repo and a token.'); return} store.set('gh', {repo, token}); await sync()}
  else if (d.act === 'forget') {store.set('gh', null); render(); toast('Token removed from this device.')}
  else if (d.act === 'clear') {await idb('readwrite', s => s.delete('data')).catch(() => {}); db = null; stocks = []; $('#banner').hidden = true; $('#stamp').textContent = ''; render(); toast('Saved data removed.')}
});
document.addEventListener('input', e => {
  if (e.target.id === 'q') {ui.q = e.target.value; ui.limit = 40; results()}
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.sel) {ui[t.dataset.sel] = t.dataset.sel === 'min' ? +t.value : t.value; ui.limit = 40; store.set('ui', ui); results()}
  else if (t.id === 'alert') {store.set('alert', Math.max(.1, +t.value || 1)); render()}
  else if (t.id === 'file' && t.files[0]) {try {await accept(JSON.parse(await t.files[0].text())); toast(`Loaded ${stocks.length} stocks.`)} catch (err) {toast(err.message)}}
});
$('#sheet').addEventListener('click', e => {if (e.target.id === 'sheet') e.target.close()});

(async () => {
  try {const saved = await idb('readonly', s => s.get('data')); if (valid(saved)) use(saved)} catch {}
  render();
  const g = store.get('gh', null);
  if (g?.token && (!db || Date.now() - Date.parse(db.generated) > 864e5)) sync();
})();
