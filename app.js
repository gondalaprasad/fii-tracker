'use strict';
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HOLD = {fii:['FII', h => h[1]], dii:['DII', h => h[2] == null && h[3] == null ? null : (h[2] || 0) + (h[3] || 0)], promoters:['Promoter', h => h[0]], mf:['Mutual funds', h => h[2]], retail:['Retail & others', h => h[4]]};
const KEYS = Object.keys(HOLD);
const GROUPS = {n500:'Nifty 500', fno:'F&O', all:'All'};
const SEGMENTS = {'NSE_EQ|CASH':'Cash', 'NSE_FO|INDEX_FUTURES':'Index fut', 'NSE_FO|STOCK_FUTURES':'Stock fut', 'NSE_FO|INDEX_OPTIONS':'Index opt', 'NSE_FO|STOCK_OPTIONS':'Stock opt'};
const SIGNALS = [['FII + DII both buying', {fii:'up', dii:'up'}], ['FII buying, DII selling', {fii:'up', dii:'down'}], ['FII selling, DII buying', {fii:'down', dii:'up'}], ['FII + DII both selling', {fii:'down', dii:'down'}], ['Promoter + FII buying', {promoters:'up', fii:'up'}], ['Institutions buying, retail exiting', {fii:'up', dii:'up', retail:'down'}]];
const store = {get(k, d){try{return JSON.parse(localStorage.getItem('ledger.' + k)) ?? d}catch{return d}}, set(k, v){try{localStorage.setItem('ledger.' + k, JSON.stringify(v))}catch{}}};
const ui = Object.assign({group:'n500', n:3, steady:false, sector:'', range:'1M', seg:'NSE_EQ|CASH', side:{}}, store.get('ui2', {}));
let watch = new Set(store.get('watch', []));
let db = null, stocks = [], latest = '', quarters = [], maxN = 3, view = null;
/* ---------- storage ---------- */
function idb(mode, fn){return new Promise((res, rej) => {
  const open = indexedDB.open('flow-ledger', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('kv');
  open.onerror = () => rej(open.error);
  open.onsuccess = () => {const tx = open.result.transaction('kv', mode), r = fn(tx.objectStore('kv')); tx.oncomplete = () => {open.result.close(); res(r.result)}; tx.onerror = () => rej(tx.error)};
})}
function toast(msg){const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3800)}

/* ---------- data ---------- */
function use(d){
  db = d;
  // Values are documented as rupees; if typical daily cash turnover is tiny they are already in crore.
  const cash = Object.values(d.flows['FII|NSE_EQ|CASH'] || {}).map(r => Math.abs(r[0])).filter(Boolean).sort((a, b) => a - b);
  db.div = cash.length && cash[cash.length >> 1] < 1e7 ? 1 : 1e7;
  stocks = Object.entries(d.stocks).map(([isin, s]) => {
    const all = Object.keys(s.h || {}).sort();
    // Rankings use true quarter-ends only; off-cycle filings stay visible in the stock view.
    return {isin, s:s.s, n:s.n, sec:s.sec || 'Unclassified', g:s.g || [], h:s.h || {}, px:s.px || [], all, q:all.filter(x => +x.slice(5) % 3 === 0)};
  });
  const count = {};
  for (const s of stocks) for (const q of s.q) count[q] = (count[q] || 0) + 1;
  latest = Object.keys(count).filter(q => count[q] >= stocks.length / 2).sort().at(-1) || Object.keys(count).sort().at(-1) || '';
  quarters = [3, 2, 1, 0].map(n => back(latest, n));
  maxN = Math.max(1, ...[1, 2, 3].filter(n => (count[back(latest, n)] || 0) >= stocks.length / 3));
  if (ui.n > maxN) ui.n = maxN;
  if (ui.group !== 'all' && !stocks.some(inGroup)) ui.group = 'all';
  $('#stamp').textContent = (d.demo ? 'SAMPLE DATA (made up) · ' : '') + `${stocks.length} stocks · holdings to ${latest ? qname(latest) : '–'} · fetched ${new Date(d.generated).toLocaleDateString('en-IN', {day:'2-digit', month:'short', timeZone:'Asia/Kolkata'})}`;
}
function valid(d){return d && typeof d === 'object' && d.version === 1 && d.stocks && d.flows}
async function accept(d){
  if (!valid(d)) throw new Error('That is not a tracker.json file.');
  use(d);
  if (!d.demo) await idb('readwrite', s => s.put(d, 'data')).catch(() => toast('Loaded, but this browser would not save it.'));
  render();
}
async function sync(){
  const g = store.get('gh', null);
  if (!g?.token) {toast('Add your GitHub token under Data first.'); return}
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
function back(q, n){if (!q) return ''; const m = +q.slice(0, 4) * 12 + +q.slice(5) - 1 - n * 3; return `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`}
const crore = v => Math.round(v).toLocaleString('en-IN');
const signed = (v, f = crore) => {const t = f(Math.abs(v)); return (/^[0.,%]*$/.test(t) ? '' : v > 0 ? '+' : '−') + t};
const cls = v => v > 0.004 ? 'up' : v < -0.004 ? 'down' : '';
const pct = v => v == null ? '–' : v.toFixed(2) + '%';
const two = v => v.toFixed(2);
const badge = v => v == null ? '<span class="badge">–</span>' : `<span class="badge ${cls(v)}">${signed(v, two)}</span>`;
const qname = q => ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+q.slice(5)] + ' ' + q.slice(2, 4);
const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', {day:'2-digit', month:'short', timeZone:'UTC'});
const inGroup = s => ui.group === 'all' || s.g.includes(ui.group);
const at = (s, k, q) => s.h[q] ? HOLD[k][1](s.h[q]) : null;
const delta = (s, k) => {const a = at(s, k, latest), b = at(s, k, back(latest, ui.n)); return a == null || b == null ? null : a - b};
// True when the holding moved the same way in every quarter of the period.
function steady(s, k, dir){for (let i = 0; i < ui.n; i++) {const a = at(s, k, back(latest, i)), b = at(s, k, back(latest, i + 1)); if (a == null || b == null || (dir === 'up' ? a - b <= 0.004 : a - b >= -0.004)) return false} return true}
function priceChg(s){
  if (!s.px.length) return null;
  const q = back(latest, ui.n), end = new Date(Date.UTC(+q.slice(0, 4), +q.slice(5), 0)).toISOString().slice(0, 10);
  // Weekly candles are dated by week start, so take the last week that closed on or before the quarter end.
  const cut = new Date(Date.parse(end) - 4 * 864e5).toISOString().slice(0, 10);
  const base = s.px.filter(p => p[0] <= cut).at(-1);
  return base ? (s.px.at(-1)[1] / base[1] - 1) * 100 : null;
}
const universe = () => stocks.filter(s => inGroup(s) && (!ui.sector || s.sec === ui.sector));
function matches(cond){
  return universe().filter(s => Object.entries(cond).every(([k, dir]) => {
    if (!dir) return true;
    const d = delta(s, k);
    return d != null && (dir === 'up' ? d > 0.004 : d < -0.004) && (!ui.steady || steady(s, k, dir));
  }));
}
function ranked(k, dir){return matches({[k]:dir}).sort((a, b) => dir === 'up' ? delta(b, k) - delta(a, k) : delta(a, k) - delta(b, k))}
const tabs = (name, options, current) => `<div class="tabs" role="group">${Object.entries(options).map(([k, v]) => `<button data-set="${name}" data-v="${esc(k)}" aria-pressed="${String(k) === String(current)}">${esc(v)}</button>`).join('')}</div>`;
const option = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(label)}</option>`;
const symCell = (s, i) => `<span class="cellsym">${i == null ? '' : `<span class="rank">${i + 1}</span>`}<span><button class="sym" data-open="${esc(s.isin)}">${watch.has(s.isin) ? '★ ' : ''}${esc(s.s)}</button><span class="name">${esc(s.n)}</span></span></span>`;

/* ---------- charts ---------- */
function barChart(labels, series, width){
  const W = width || Math.max(320, Math.min(innerWidth - 64, 1200) / (innerWidth >= 900 ? 2 : 1)), H = 220, L = 46, T = 8, B = 20;
  const all = series.flatMap(s => s.v).filter(v => v != null);
  if (!all.length) return '<p class="empty">No data.</p>';
  let lo = Math.min(0, ...all), hi = Math.max(0, ...all); if (lo === hi) hi = 1;
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B), step = (W - L) / labels.length, bw = Math.max(1, step * .7 / series.length);
  const grid = [0, .25, .5, .75, 1].map(f => {const v = lo + (hi - lo) * f; return `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.abs(v) >= 1000 ? (v / 1000).toFixed(hi - lo < 4000 ? 1 : 0) + 'k' : v.toFixed(hi - lo < 4 ? 2 : hi - lo < 20 ? 1 : 0)}</text>`}).join('');
  const bars = labels.map((l, i) => series.map((s, j) => {const v = s.v[i]; if (v == null) return ''; return `<rect x="${L + i * step + step * .15 + j * bw}" y="${Math.min(y(v), y(0))}" width="${bw}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="${Math.min(3, bw / 3)}" fill="${s.color}"/>`}).join('')).join('');
  const hits = labels.map((l, i) => `<rect x="${L + i * step}" y="0" width="${step}" height="${H - B}" fill="transparent" data-tip="${esc(l + '\n' + series.map(s => s.name + ': ' + (s.v[i] == null ? '–' : signed(s.v[i]))).join('\n'))}"/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Net flow chart">${grid}${bars}<text x="${L}" y="${H - 4}">${esc(labels[0])}</text><text x="${W}" y="${H - 4}" text-anchor="end">${esc(labels.at(-1))}</text>${hits}</svg>`;
}

/* ---------- page ---------- */
function filtersBar(){
  const sectors = [...new Set(stocks.map(s => s.sec))].sort();
  const periods = Object.fromEntries([1, 2, 3].filter(n => n <= maxN).map(n => [n, n === 1 ? '1 quarter' : n + ' quarters']));
  $('#filters').innerHTML = !db ? '' : `${tabs('group', GROUPS, ui.group)}${tabs('n', periods, ui.n)}
    <select class="input" data-ui="sector" aria-label="Sector">${option('', 'All sectors', ui.sector)}${sectors.map(s => option(s, s, ui.sector)).join('')}</select>
    <button class="btn ${ui.steady ? '' : 'outline'}" data-act="steady" aria-pressed="${ui.steady}" title="Only stocks that moved the same way every quarter">${ui.steady ? '✓ ' : ''}Every quarter</button>
    <input class="input" id="find" list="syms" placeholder="Find a stock…" aria-label="Find a stock" autocapitalize="characters"><datalist id="syms">${stocks.map(s => `<option value="${esc(s.s)}">${esc(s.n)}</option>`).join('')}</datalist>`;
}
function flowSection(){
  const get = (who, seg) => db.flows[who + '|' + seg] || {};
  const cash = ui.seg === 'NSE_EQ|CASH', fii = get('FII', ui.seg), dii = cash ? get('DII', ui.seg) : {};
  let dates = [...new Set([...Object.keys(fii), ...Object.keys(dii)])].sort();
  dates = dates.slice(-({'1W':5, '1M':21, '3M':63}[ui.range] || dates.length));
  const val = (m, d) => m[d] ? (m[d][0] - m[d][1]) / db.div : null;
  const monthly = ui.range === 'ALL';
  const g = new Map();
  for (const d of dates) {const k = monthly ? d.slice(0, 7) : d, x = g.get(k) || {f:null, d:null}; for (const [key, m] of [['f', fii], ['d', dii]]) if (val(m, d) != null) x[key] = (x[key] || 0) + val(m, d); g.set(k, x)}
  const labels = [...g.keys()].map(k => monthly ? qname(k) : day(k));
  const series = [{name:'FII', color:'var(--c1)', v:[...g.values()].map(x => x.f)}];
  if (cash) series.push({name:'DII', color:'var(--c2)', v:[...g.values()].map(x => x.d)});
  let cf = 0, cd = 0;
  const cum = [{name:'FII', color:'var(--c1)', v:dates.map(d => cf += val(fii, d) || 0)}];
  if (cash) cum.push({name:'DII', color:'var(--c2)', v:dates.map(d => cd += val(dii, d) || 0)});
  const legend = `<div class="legend"><span><i style="background:var(--c1)"></i>FII</span>${cash ? '<span><i style="background:var(--c2)"></i>DII</span>' : ''}</div>`;
  return `<h2 id="flows">Daily money flow</h2><p class="muted">Market-wide, ₹ crore${dates.length ? ', to ' + day(dates.at(-1)) : ''}</p>
  <div class="group" style="margin:10px 0">${tabs('seg', SEGMENTS, ui.seg)}${tabs('range', {'1W':'1W', '1M':'1M', '3M':'3M', ALL:'All'}, ui.range)}</div>
  <div class="grid two"><div class="card"><div class="cardhead"><h3>${monthly ? 'Monthly' : 'Daily'} net</h3>${legend}</div><div class="cardbody">${barChart(labels, series)}</div></div>
  <div class="card"><div class="cardhead"><h3>Running total</h3>${legend}</div><div class="cardbody">${barChart(dates.map(day), cum)}</div></div></div>`;
}
function kpis(){
  const flow = who => {const m = db.flows[who + '|NSE_EQ|CASH'] || {}, d = Object.keys(m).sort().slice(-21); return d.length ? d.reduce((a, k) => a + (m[k][0] - m[k][1]) / db.div, 0) : null};
  const breadth = k => {let up = 0, down = 0; for (const s of universe()) {const d = delta(s, k); if (d > 0.004) up++; else if (d < -0.004) down++} return [up, down]};
  const money = (title, v) => `<div class="card kpi"><span class="muted">${title} net, last 21 days</span><b class="${cls(v)}">${v == null ? '–' : '₹' + signed(v) + ' cr'}</b><span class="muted">cash market</span></div>`;
  const stake = (title, k) => {const [u, d] = breadth(k); return `<div class="card kpi"><span class="muted">${title} stake, ${ui.n}Q</span><b><span class="up">${u}▲</span> <span class="down">${d}▼</span></b><span class="muted">stocks raised vs cut</span></div>`};
  return `<div class="grid kpis">${money('FII', flow('FII'))}${money('DII', flow('DII'))}${stake('FII', 'fii')}${stake('DII', 'dii')}</div>`;
}
function topTable(k, dir){
  const all = ranked(k, dir), rows = all.slice(0, 10);
  if (!rows.length) return '<p class="empty">No stocks match.</p>';
  return `<table><thead><tr><th>Stock</th><th>Holding</th><th>Change</th></tr></thead><tbody>${rows.map((s, i) => `<tr data-open="${esc(s.isin)}"><td>${symCell(s, i)}</td><td>${pct(at(s, k, latest))}</td><td>${badge(delta(s, k))}</td></tr>`).join('')}</tbody></table>
  <div class="foot"><button class="btn ghost" data-list="${k}:${dir}">View all ${all.length} →</button></div>`;
}
function boards(){
  const period = `${qname(back(latest, ui.n))} → ${qname(latest)}${ui.steady ? ', every quarter' : ''}`;
  return `<h2 id="top">Top 10 movers</h2><p class="muted">Change in % of shares held, ${period}. New share issues and mergers move these too, not only buying and selling.</p>
  <nav class="jump">${KEYS.map(k => `<a href="#h-${k}">${HOLD[k][0]}</a>`).join('')}<a href="#signals">Combinations</a><a href="#sectors">Sectors</a><a href="#flows">Flows</a></nav>
  ${KEYS.map(k => {const side = ui.side[k] || 'up'; return `<h2 id="h-${k}">${HOLD[k][0]}</h2>
    <div class="sidetabs">${tabs('side.' + k, {up:'▲ Increased', down:'▼ Decreased'}, side)}</div>
    <div class="boards">${['up', 'down'].map(dir => `<div class="card side"${dir !== side ? ' hidden-m' : ''}><div class="cardhead"><h3 class="${dir}">${dir === 'up' ? '▲ Top increased' : '▼ Top decreased'}</h3></div>${topTable(k, dir)}</div>`).join('')}</div>`}).join('')}`;
}
function signals(){
  return `<h2 id="signals">Combinations</h2><p class="muted">Stocks matching two or more moves over ${ui.n}Q, strongest first</p>
  <div class="grid three" style="margin-top:10px">${SIGNALS.map(([title, cond], n) => {const list = combined(cond); return `<div class="card"><div class="cardhead"><h3>${esc(title)}</h3><span class="badge">${list.length}</span></div>
    ${list.length ? `<div class="scroll"><table class="tight"><thead><tr><th>Stock</th>${Object.keys(cond).map(k => `<th>${k === 'promoters' ? 'Prom.' : k === 'retail' ? 'Retail' : HOLD[k][0]}</th>`).join('')}</tr></thead><tbody>${list.slice(0, 10).map((s, i) => `<tr data-open="${esc(s.isin)}"><td>${symCell(s, i)}</td>${Object.keys(cond).map(k => `<td>${badge(delta(s, k))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="foot"><button class="btn ghost" data-signal="${n}">View all ${list.length} →</button></div>` : '<p class="empty">No stocks match.</p>'}</div>`}).join('')}</div>
  <div style="margin-top:12px"><button class="btn" data-act="builder">Build your own combination →</button></div>`;
}
function combined(cond){
  const score = s => Object.keys(cond).reduce((a, k) => a + Math.abs(delta(s, k)), 0);
  return matches(cond).sort((a, b) => score(b) - score(a));
}
function sectorSection(){
  const by = new Map();
  for (const s of stocks.filter(inGroup)) {const x = by.get(s.sec) || {n:0, v:{}}; x.n++; for (const k of KEYS) {const d = delta(s, k); if (d != null) {const c = x.v[k] || (x.v[k] = [0, 0]); c[0] += d; c[1]++}} by.set(s.sec, x)}
  const rows = [...by].map(([name, x]) => ({name, n:x.n, v:Object.fromEntries(KEYS.map(k => [k, x.v[k] ? x.v[k][0] / x.v[k][1] : null]))})).sort((a, b) => (b.v.fii ?? -99) - (a.v.fii ?? -99));
  const max = Math.max(.1, ...rows.flatMap(r => Object.values(r.v).map(v => Math.abs(v || 0))));
  const cell = v => v == null ? '<td>–</td>' : `<td style="background:color-mix(in srgb,var(--${v >= 0 ? 'up' : 'down'}) ${Math.round(Math.abs(v) / max * 32)}%,transparent)">${signed(v, two)}</td>`;
  return `<h2 id="sectors">Sector heatmap</h2><p class="muted">Simple average change over ${ui.n}Q. Tap a sector to filter the page.</p>
  <div class="card scroll" style="margin-top:10px"><table class="heat"><thead><tr><th>Sector</th>${KEYS.map(k => `<th>${k === 'retail' ? 'Retail' : k === 'mf' ? 'MF' : HOLD[k][0]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td data-sector="${esc(r.name)}"><b>${esc(r.name)}</b> <span class="muted">${r.n}</span></td>${KEYS.map(k => cell(r.v[k])).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function watchSection(){
  const mine = stocks.filter(s => watch.has(s.isin));
  if (!mine.length) return '';
  return `<h2>Watchlist</h2><div class="card scroll" style="margin-top:10px">${fullTable(mine, {key:'fii', dir:1})}</div>`;
}
const COLS = [...KEYS.map(k => [k, k === 'retail' ? 'Retail Δ' : k === 'mf' ? 'MF Δ' : HOLD[k][0] + ' Δ', s => delta(s, k)]), ['hfii', 'FII %', s => at(s, 'fii', latest)], ['hdii', 'DII %', s => at(s, 'dii', latest)], ['price', 'Price %', priceChg]];
function fullTable(list, sort, sortable){
  const fn = sort.key === 's' ? null : COLS.find(c => c[0] === sort.key)[2];
  const rows = list.map(s => [s, fn && fn(s)]).sort((a, b) => !fn ? sort.dir * a[0].s.localeCompare(b[0].s) : (a[1] == null) - (b[1] == null) || sort.dir * (b[1] - a[1])).map(r => r[0]);
  const th = (key, label) => `<th>${sortable ? `<button data-sort="${key}">${label}${sort.key === key ? (sort.dir === 1 ? ' ↓' : ' ↑') : ''}</button>` : label}</th>`;
  return `<table><thead><tr>${th('s', 'Stock')}${COLS.map(c => th(c[0], c[1])).join('')}</tr></thead><tbody>${rows.map((s, i) => `<tr data-open="${esc(s.isin)}"><td>${symCell(s, i)}</td>${COLS.map(([key, , get]) => {const v = get(s); return `<td>${key === 'hfii' || key === 'hdii' ? pct(v) : key === 'price' ? (v == null ? '–' : `<span class="${cls(v)}">${signed(v, x => x.toFixed(1))}</span>`) : badge(v)}</td>`}).join('')}</tr>`).join('')}</tbody></table>`;
}
function render(){
  filtersBar();
  $('#view').innerHTML = !db ? `<div class="card empty" style="margin-top:24px"><h2 style="margin:0 0 6px">Connect your data</h2><p>Sync from your private repo, load a file, or look around with sample data.</p><div class="group" style="justify-content:center;margin-top:14px"><button class="btn" data-act="data">Connect</button><button class="btn outline" data-act="demo">Sample data</button></div></div>`
    : (db.demo ? '<div class="note">Sample data with made-up companies. Tap <b>Data</b> to load yours.</div>' : '') + kpis() + boards() + signals() + sectorSection() + watchSection() + flowSection();
  store.set('ui2', ui);
}

/* ---------- dialogs ---------- */
const dlg = () => $('#dlg');
function show(title, sub, body, actions = ''){
  dlg().innerHTML = `<div class="dhead"><div><h3 style="font-size:17px">${title}</h3><p class="muted">${sub}</p></div><div class="group" style="flex-wrap:nowrap">${actions}<button class="btn outline icon" data-act="close" aria-label="Close">✕</button></div></div><div class="dbody">${body}</div>`;
  if (!dlg().open) {dlg().showModal(); document.body.style.overflow = 'hidden'}
  dlg().scrollTop = 0;
}
function openList(cond, title){
  view = {cond:{...cond}, title, sort:{key:Object.keys(cond).find(k => cond[k]) || 'fii', dir:Object.values(cond).find(Boolean) === 'down' ? -1 : 1}, q:''};
  show(esc(title), `${qname(back(latest, ui.n))} → ${qname(latest)} · ${GROUPS[ui.group]}${ui.sector ? ' · ' + esc(ui.sector) : ''}${ui.steady ? ' · every quarter' : ''}`,
    `<div class="conds">${KEYS.map(k => `<div><label for="c-${k}">${HOLD[k][0]}</label><select class="input" id="c-${k}" data-cond="${k}">${option('', 'Any', view.cond[k] || '')}${option('up', '▲ Increased', view.cond[k])}${option('down', '▼ Decreased', view.cond[k])}</select></div>`).join('')}</div>
     <input class="input" id="listq" placeholder="Search in this list" aria-label="Search in this list"><p class="muted" id="count"></p><div class="card scroll" id="rows" style="max-height:60dvh"></div>`,
    '<button class="btn outline" data-act="csv">CSV</button>');
  listRows();
}
function listed(){
  const q = view.q.trim().toLowerCase();
  return matches(view.cond).filter(s => !q || (s.s + ' ' + s.n).toLowerCase().includes(q));
}
function listRows(){
  const rows = listed();
  $('#count').textContent = `${rows.length} stocks. Δ is the change in points of shares held. Tap a column to sort.`;
  $('#rows').innerHTML = rows.length ? fullTable(rows, view.sort, true) : '<p class="empty">No stocks match.</p>';
}
function openStock(isin){
  const s = stocks.find(x => x.isin === isin); if (!s) return;
  const from = view || dlg()._from; view = null;
  const qs = s.q.slice(-8), colors = {fii:'var(--c1)', dii:'var(--c2)', promoters:'var(--mutedfg)', mf:'var(--up)', retail:'var(--down)'};
  const trend = k => `<div class="card"><div class="cardhead"><h3>${HOLD[k][0]}</h3>${badge(delta(s, k))}</div><div class="cardbody">${barChart(qs.map(qname), [{name:HOLD[k][0] + ' %', color:colors[k], v:qs.map(q => at(s, k, q))}], 320).replace(/: \+/g, ': ')}</div></div>`;
  const step = Math.max(1, Math.ceil(s.px.length / 60)), px = s.px.filter((p, i) => (s.px.length - 1 - i) % step === 0);
  show(esc(s.s), `${esc(s.n)} · ${esc(s.sec)}${s.px.length ? ' · ₹' + s.px.at(-1)[1].toLocaleString('en-IN') : ''}`,
    `<div class="grid three">${['fii', 'dii', 'promoters'].map(trend).join('')}</div>
     <div class="card scroll"><table><thead><tr><th>Filing</th>${KEYS.map(k => `<th>${HOLD[k][0]}</th>`).join('')}</tr></thead><tbody>${s.all.slice().reverse().map(q => `<tr><td>${qname(q)}</td>${KEYS.map(k => `<td>${pct(at(s, k, q))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
     <div class="card"><div class="cardhead"><h3>Weekly close</h3><span class="muted">₹, check splits and bonuses</span></div><div class="cardbody">${barChart(px.map(p => day(p[0]) + ' ' + p[0].slice(2, 4)), [{name:'Close', color:'var(--c1)', v:px.map(p => p[1])}]).replace(/: \+/g, ': ₹')}</div></div>`,
    `${from ? '<button class="btn outline" data-act="backlist">← List</button>' : ''}<button class="btn outline" data-star="${esc(isin)}">${watch.has(isin) ? '★ Watching' : '☆ Watch'}</button>`);
  dlg()._from = from;
}
function openData(){
  const g = store.get('gh', {repo:'gondalaprasad/fii-tracker-data', token:''});
  view = null;
  show('Your data', db ? `${stocks.length} stocks loaded${db.demo ? ' (sample)' : ''}` : 'Nothing loaded',
    `${g?.token ? `<div class="card" style="padding:14px"><b class="up">✓ GitHub token saved on this device</b><p class="muted">${esc(g.repo)} · no need to enter it again</p><div class="group" style="margin-top:10px"><button class="btn" data-act="syncnow">Sync now</button><button class="btn outline" data-act="forget">Change token</button></div></div>`
     : `<div class="field"><label for="repo">Private repository</label><input class="input" id="repo" value="${esc(g?.repo || 'gondalaprasad/fii-tracker-data')}" autocapitalize="off" spellcheck="false"></div>
     <div class="field"><label for="token">GitHub read-only token (not the Upstox one)</label><input class="input" id="token" type="password" autocomplete="off" placeholder="github_pat_…"></div>
     <div class="group"><button class="btn" data-act="save">Save and sync</button></div>
     <p class="muted">Needed once per browser. It stays here and is sent only to api.github.com.</p>`}
     <div class="field"><label for="file">Or load tracker.json</label><input class="input" id="file" type="file" accept=".json,application/json" style="padding:6px"></div>
     <div class="group"><button class="btn outline" data-act="demo">Sample data</button><button class="btn outline" data-act="clear">Remove saved data</button></div>`);
}
function exportCSV(){
  const safe = v => {let t = String(v ?? ''); if (/^[=+@\t\r]/.test(t) || /^-[^0-9]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'};
  const head = ['Symbol', 'Company', 'Sector', ...COLS.map(c => c[1].replace('Δ', 'change'))];
  const lines = listed().map(s => [s.s, s.n, s.sec, ...COLS.map(c => c[2](s)?.toFixed(2))].map(safe).join(','));
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([[head.map(safe).join(','), ...lines].join('\n')], {type:'text/csv'})); a.download = 'holdings.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- events ---------- */
function tip(e){
  const t = $('#tip'), el = e.target.closest?.('[data-tip]');
  if (!el) {t.hidden = true; return}
  // A modal dialog sits above the page, so the tooltip has to live inside it.
  (dlg().open ? dlg() : document.body).appendChild(t);
  t.textContent = el.dataset.tip; t.hidden = false;
  t.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - t.offsetWidth - 8)) + 'px';
  t.style.top = Math.max(8, e.clientY - t.offsetHeight - 12) + 'px';
}
document.addEventListener('pointermove', tip);
addEventListener('scroll', () => $('#tip') && ($('#tip').hidden = true), {passive:true});
document.addEventListener('click', async e => {
  tip(e);
  const el = e.target.closest('[data-set],[data-list],[data-signal],[data-sort],[data-star],[data-act],[data-sector],[data-open]'); if (!el) return;
  const d = el.dataset;
  if (d.set) {const [a, b] = d.set.split('.'); if (b) ui.side[b] = d.v; else ui[a] = a === 'n' ? +d.v : d.v; render()}
  else if (d.list) {const [k, dir] = d.list.split(':'); openList({[k]:dir}, `${HOLD[k][0]} ${dir === 'up' ? 'increased' : 'decreased'}`)}
  else if (d.signal) openList(SIGNALS[+d.signal][1], SIGNALS[+d.signal][0]);
  else if (d.sort) {view.sort = {key:d.sort, dir:view.sort.key === d.sort ? -view.sort.dir : 1}; listRows()}
  else if (d.star) {watch.has(d.star) ? watch.delete(d.star) : watch.add(d.star); store.set('watch', [...watch]); openStock(d.star); render()}
  else if (d.sector) {ui.sector = ui.sector === d.sector ? '' : d.sector; render(); $('#top').scrollIntoView()}
  else if (d.open) openStock(d.open);
  else if (d.act === 'steady') {ui.steady = !ui.steady; render()}
  else if (d.act === 'builder') openList({fii:'up'}, 'Build a combination');
  else if (d.act === 'backlist') {const f = dlg()._from; openList(f.cond, f.title); view.sort = f.sort; listRows()}
  else if (d.act === 'close') dlg().close();
  else if (d.act === 'csv') exportCSV();
  else if (d.act === 'data') openData();
  else if (d.act === 'theme') setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark', true);
  else if (d.act === 'demo') {demo(); dlg().close(); toast('Showing sample data.')}
  else if (d.act === 'save') {const old = store.get('gh', {}), repo = $('#repo').value.trim(), token = $('#token').value.trim() || old?.token; if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) {toast('Enter owner/repo and a token.'); return} store.set('gh', {repo, token}); navigator.storage?.persist?.().catch(() => {}); dlg().close(); await sync()}
  else if (d.act === 'syncnow') {dlg().close(); await sync()}
  else if (d.act === 'forget') {store.set('gh', null); openData(); toast('Token removed from this device.')}
  else if (d.act === 'clear') {await idb('readwrite', s => s.delete('data')).catch(() => {}); db = null; stocks = []; $('#stamp').textContent = 'No data loaded'; dlg().close(); render(); toast('Saved data removed.')}
});
document.addEventListener('input', e => {
  if (e.target.id === 'listq') {view.q = e.target.value; listRows()}
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.ui) {ui[t.dataset.ui] = t.value; render()}
  else if (t.dataset.cond) {view.cond[t.dataset.cond] = t.value; listRows()}
  else if (t.id === 'find') {const s = stocks.find(x => x.s === t.value.trim().toUpperCase()); if (s) {t.value = ''; view = null; dlg()._from = null; openStock(s.isin)}}
  else if (t.id === 'file' && t.files[0]) {try {await accept(JSON.parse(await t.files[0].text())); dlg().close(); toast(`Loaded ${stocks.length} stocks.`)} catch (err) {toast(err.message)}}
});
dlg().addEventListener('click', e => {if (e.target.id === 'dlg') e.target.close()});
dlg().addEventListener('close', () => {document.body.style.overflow = ''; view = null; dlg()._from = null; document.body.appendChild($('#tip')); $('#tip').hidden = true});
function setTheme(t, save){document.documentElement.dataset.theme = t; if (save) store.set('theme', t)}

(async () => {
  setTheme(store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  try {const saved = await idb('readonly', s => s.get('data')); if (valid(saved)) use(saved)} catch {}
  render();
  const g = store.get('gh', null);
  if (g?.token && (!db || Date.now() - Date.parse(db.generated) > 864e5)) sync();
})();
