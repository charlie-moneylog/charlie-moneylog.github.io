/* Charlie's Money Log. Nothing private is in this file: the log comes from Charlie's own Google Sheet, with his code. */
(() => {
'use strict';
const CFG = window.ML_CONFIG || {};
const $ = s => document.querySelector(s);
const main = $('#main'), sheet = $('#sheet');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent, dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
const get = k => { try { return localStorage.getItem('ml-' + k); } catch (e) { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem('ml-' + k) : localStorage.setItem('ml-' + k, v); return true; } catch (e) { return false; } };

// ---------------------------------------------------------------- words and numbers
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const day = d => new Date(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100);
const num = t => t.getFullYear() * 1e4 + (t.getMonth() + 1) * 100 + t.getDate();
const ym = d => Math.floor(d / 100);
const step = (m, n) => { const t = new Date(Math.floor(m / 100), m % 100 - 1 + n, 1); return t.getFullYear() * 100 + t.getMonth() + 1; };
const monthName = m => MON[m % 100 - 1], monthYear = m => monthName(m) + ' ' + Math.floor(m / 100);
const short = d => { const t = day(d); return MON[t.getMonth()].slice(0, 3) + ' ' + t.getDate() + (t.getFullYear() === new Date().getFullYear() ? '' : ', ' + t.getFullYear()); };
const full = d => { const t = day(d); return WD[t.getDay()] + ', ' + MON[t.getMonth()] + ' ' + t.getDate(); };
const clock = m => (Math.floor(m / 60) % 12 || 12) + ':' + String(m % 60).padStart(2, '0') + (m < 720 ? ' AM' : ' PM');
const hour = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
const around = m => { const h = Math.round(m / 60) % 24; return h === 0 ? 'midnight' : h === 12 ? 'noon' : hour(h); };
const between = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const n1 = v => (Math.round(v * 10) / 10).toLocaleString('en-US');
const many = (n, one, more) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : more || one + 's');
/** $1,234.56 in plain text */
const cash = c => (c < 0 ? '-' : '') + '$' + Math.floor(Math.abs(c) / 100).toLocaleString('en-US') + '.' + String(Math.abs(c) % 100).padStart(2, '0');
const bucks = c => (c < 0 ? '-' : '') + '$' + Math.round(Math.abs(c) / 100).toLocaleString('en-US');
/** An amount the way a price tag shows it: big dollars, small raised cents. */
const tag = (c, plus) => { const a = Math.abs(c); return `<span class="amt"><span class="sr">${plus ? 'plus ' : ''}${cash(c)}</span><span aria-hidden="true">${plus ? '+' : c < 0 ? '−' : ''}$${Math.floor(a / 100).toLocaleString('en-US')}<sup>${String(a % 100).padStart(2, '0')}</sup></span></span>`; };
const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);

// ---------------------------------------------------------------- the log
let D = null, busy = false, phase = 'start', lastTry = 0, trouble = '';
const isBuy = r => r.t === 'Purchase', isStore = r => r.t === 'Purchase' || r.t === 'Refund', isIn = r => r.i > 0;
const isWait = r => r.t === 'Gas hold' || r.t === 'Card check', isAtm = r => r.t === 'ATM cash' || r.t === 'ATM fee', isPerson = r => r.t === 'From someone' || r.t === 'Sent to someone';

function unpack(p) {
  const L = p.data.lists;
  const rows = p.data.rows.map(r => ({ k: r[0], d: r[1], m: r[2] || 0, w: L.who[r[3]] || '', i: +r[4] || 0, o: +r[5] || 0, t: L.typ[r[6]] || '', c: L.cat[r[7]] || '', s: +r[8] || 0, h: r[9] === undefined || r[9] === '' ? '' : L.how[r[9]] || '', town: r[10] || '', det: r[11] || '', raw: r[12] || '', e: !!r[13] }));
  rows.sort((a, b) => b.d - a.d || b.m - a.m);
  return { rows, looks: p.data.looks || [], cats: p.data.cats || [], inCats: p.data.inCats || [], sheet: p.data.sheet || '', tag: p.tag, checked: p.checked || 0 };
}
/** Totals for a list, grouped by something. */
function group(list, by) {
  const g = new Map();
  for (const r of list) {
    const k = by(r); let x = g.get(k);
    if (!x) g.set(k, x = { name: k, total: 0, n: 0, first: r.d, last: r.d, mins: 0, live: 0, got: 0, cat: r.c, list: [] });
    x.total += r.o; x.got += r.i; x.list.push(r);
    if (r.t !== 'Refund' && r.t !== 'ATM fee') { x.n++; if (r.d < x.first) x.first = r.d; if (r.d > x.last) x.last = r.d; }
    if (isBuy(r) && r.h === 'In person') { x.mins += r.m; x.live++; }
  }
  return [...g.values()];
}
const gap = x => x.n > 1 ? between(x.first, x.last) / (x.n - 1) : 0;
const everyDays = g => g < .75 ? 'more than once a day' : g < 1.5 ? 'about every day' : g < 10 ? 'every ' + n1(g) + ' days' : 'every ' + Math.round(g) + ' days';
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n.toLocaleString('en-US') + ' times';

// ---------------------------------------------------------------- which stretch of time (shared by Spent, Money in and People)
let P = get('period') || 'y' + new Date().getFullYear();
function periods() {
  const ys = [...new Set(D.rows.map(r => Math.floor(r.d / 1e4)))].sort((a, b) => b - a);
  return [['m0', 'This month'], ['m1', 'Last month'], ...ys.map(y => ['y' + y, String(y)]), ['all', 'All time']];
}
function inside() {
  const now = ym(num(new Date()));
  if (P === 'm0' || P === 'm1') { const m = step(now, P === 'm0' ? 0 : -1); return r => ym(r.d) === m; }
  if (P[0] === 'y') { const y = +P.slice(1); return r => Math.floor(r.d / 1e4) === y; }
  return () => true;
}
const spanName = () => ({ m0: monthName(ym(num(new Date()))) + ' so far', m1: monthName(step(ym(num(new Date())), -1)), all: 'All time' }[P] || (P === 'y' + new Date().getFullYear() ? P.slice(1) + ' so far' : P.slice(1)));
const chips = () => `<div class="chips noswipe" role="group" aria-label="Which stretch of time">${periods().map(([k, n]) => `<button type="button" data-do="period" data-v="${k}" aria-pressed="${k === P}">${n}</button>`).join('')}</div>`;

// ---------------------------------------------------------------- one line of the log
function lineSub(r, withDate) {
  const at = withDate ? short(r.d) + ', ' + clock(r.m) : clock(r.m);
  let s = isStore(r) ? r.c : isAtm(r) ? (r.t === 'ATM fee' ? 'Fee' : 'Cash out') : r.t === 'From someone' ? 'Sent to you' : r.t === 'Sent to someone' ? 'You sent' : r.t === 'Moved to savings' ? 'Not counted as spent' : r.t === 'Direct deposit' ? r.c : r.t;
  if (r.t === 'Refund') s = 'Money back, ' + r.c;
  if (isWait(r)) s = r.det;
  else if (isPerson(r) && r.det) s += ' for ' + r.det;
  return at + '. ' + s;
}
function lineRow(r, withDate) {
  const c = isIn(r) ? ' got' : isWait(r) || r.s ? ' quiet' : '';
  const a = isWait(r) ? `<span class="amt word">${r.t === 'Gas hold' ? 'Not counted' : 'Test charge'}</span>` : isIn(r) ? tag(r.i, true) : r.s ? tag(r.s) : tag(r.o);
  return `<li><a class="row${c}" href="#line/${enc(r.k)}"><span class="n">${esc(r.t === 'Moved to savings' ? 'Moved to savings' : r.w)}</span><span class="s">${esc(lineSub(r, withDate))}</span>${a}</a></li>`;
}
let cut = {};   // how many lines each long list shows
function lines(list, id, withDate, first = 40) {
  const n = cut[id] || first;
  return `<ul>${list.slice(0, n).map(r => lineRow(r, withDate)).join('')}</ul>` + (list.length > n ? `<button type="button" class="more" data-do="more" data-v="${esc(id)}" data-n="${n + 100}">Show more (${(list.length - n).toLocaleString('en-US')} left)</button>` : '');
}
const back = (to, name) => `<a class="back" href="#${to}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>${name}</a>`;
const barRow = (href, name, sub, amount, w) => `<li><a class="row" href="${href}"><span class="n">${esc(name)}</span><span class="s">${esc(sub)}</span>${amount}<span class="track" aria-hidden="true"><i style="--w:${Math.max(0, w).toFixed(1)}"></i></span></a></li>`;

// ---------------------------------------------------------------- screens
const V = {};

V.days = arg => {
  const now = ym(num(new Date())), all = [...new Set(D.rows.map(r => ym(r.d)))], m = +arg || Math.max(now, all[0] || now);
  if (!all.includes(now)) all.unshift(now);
  const list = D.rows.filter(r => ym(r.d) === m), out = sum(list, r => r.o), got = sum(list, r => r.i);
  const byDay = new Map(); for (const r of list) { if (!byDay.has(r.d)) byDay.set(r.d, []); byDay.get(r.d).push(r); }
  const n = new Date(Math.floor(m / 100), m % 100, 0).getDate(), today = num(new Date());
  const spent = Array.from({ length: n }, (_, i) => { const l = byDay.get(m * 100 + i + 1) || []; return { d: m * 100 + i + 1, o: Math.max(0, sum(l, r => r.o)), got: l.some(isIn), any: l.length > 0 }; });
  const top = Math.max(1, ...spent.map(x => x.o));
  const older = step(m, -1), newer = step(m, 1), oldest = all[all.length - 1];
  let h = `<div class="head"><div class="month"><button class="step" type="button" data-go="days/${older}" aria-label="${monthYear(older)}" ${m <= oldest ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
    <label><span class="sr">Month</span><select data-pick="month">${all.map(x => `<option value="${x}" ${x === m ? 'selected' : ''}>${monthYear(x)}</option>`).join('')}</select></label>
    <button class="step" type="button" data-go="days/${newer}" aria-label="${monthYear(newer)}" ${m >= now ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>
    <div class="two"><div>Went out${tag(out)}</div><div class="plus">Came in${tag(got, true)}</div></div>
    <div class="strip" data-strip role="img" aria-label="What went out each day in ${monthYear(m)}. Tap a day to jump to it.">${spent.map(x => `<i class="${x.got ? 'got' : ''}${x.d > today ? ' off' : ''}" data-d="${x.d}" style="--h:${(x.o / top * 82).toFixed(1)}"><b style="--min:${x.o ? '3px' : '0'}"></b></i>`).join('')}</div>
    <div class="ticks" aria-hidden="true"><span>1</span><span>Dots are days money came in</span><span>${n}</span></div></div>`;
  if (D.looks.length && m === now) h += `<a class="look" href="#looks"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v6M12 16.6v.1"/></svg>${D.looks.length === 1 ? 'One thing needs a look' : D.looks.length + ' things need a look'}</a>`;
  h += `<div class="find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg><input id="q" type="search" placeholder="Find a place, person or amount" aria-label="Find a place, person or amount" autocomplete="off" enterkeyhint="search"></div><div id="list">`;
  if (m === now) h += offers();
  if (!list.length) h += `<section class="slip"><p class="none">Nothing in ${monthYear(m)} yet. New purchases show up here a few minutes after Cash App emails you.</p></section>`;
  for (const [d, l] of byDay) {
    const o = sum(l, r => r.o), i = sum(l, r => r.i), name = d === today ? 'Today' : d === num(new Date(Date.now() - 864e5)) ? 'Yesterday' : '';
    h += `<section class="slip" id="d${d}"><h2>${name || full(d)}${name ? `<small>${full(d)}</small>` : ''}</h2><ul>${l.map(r => lineRow(r)).join('')}</ul><p class="sum"><span>${i ? cash(i) + ' came in' : many(l.filter(isBuy).length, 'purchase')}</span>${tag(o)}</p></section>`;
  }
  h += '</div>' + (m > oldest ? `<button type="button" class="on-counter" data-go="days/${older}">See ${monthYear(older)}</button>` : '');
  return h;
};

function found(q) {
  const t = q.toLowerCase().replace(/[$,]/g, '').trim(), isNum = /^\d+(\.\d{1,2})?$/.test(t);
  const hit = D.rows.filter(r => isNum ? (cash(r.o || r.i || r.s).replace(/[$,-]/g, '').startsWith(t)) : (r.w + ' ' + r.c + ' ' + r.t + ' ' + r.det + ' ' + r.raw + ' ' + r.town).toLowerCase().includes(t));
  if (!hit.length) return `<section class="slip"><p class="none">Nothing matches "${esc(q)}".</p></section>`;
  const o = sum(hit, r => r.o), i = sum(hit, r => r.i);
  return `<section class="slip"><h2>${many(hit.length, 'match', 'matches')}</h2><p class="say">${[o ? cash(o) + ' went out' : '', i ? cash(i) + ' came in' : ''].filter(Boolean).join(', ')}.</p>${lines(hit, 'find', true)}</section>`;
}

let seg = get('seg') || 'places', sort = get('sort') || 'total', heatOf = 'n';
V.spent = () => {
  const list = D.rows.filter(inside()).filter(isStore), total = sum(list, r => r.o), n = list.filter(isBuy).length;
  let h = `<div class="head"><h1>Spent</h1><p class="say">${spanName()}: ${many(n, 'purchase')} at ${many(new Set(list.map(r => r.w)).size, 'place')}</p><div class="two big"><div>${tag(total)}</div></div></div>${chips()}
    <div class="seg" role="group" aria-label="Sort of view">${[['places', 'Places'], ['kinds', 'Kinds'], ['when', 'When']].map(([k, t]) => `<button type="button" data-do="seg" data-v="${k}" aria-pressed="${k === seg}">${t}</button>`).join('')}</div>`;
  if (!list.length) return h + `<section class="slip"><p class="none">No purchases in this stretch.</p></section>`;
  if (seg === 'when') return h + whenView(list);
  if (seg === 'kinds') {
    const g = group(list, r => r.c).sort((a, b) => b.total - a.total), top = g[0].total;
    return h + `<section class="slip"><h2>Kinds of spending</h2><ul>${g.map(x => barRow('#kind/' + enc(x.name), x.name, `${n1(x.total / total * 100)}% of the total, ${times(x.n)}`, tag(x.total), x.total / top * 100)).join('')}</ul></section>`;
  }
  const g = group(list, r => r.w), by = { total: (a, b) => b.total - a.total, often: (a, b) => b.n - a.n || b.total - a.total, last: (a, b) => b.last - a.last || b.total - a.total, name: (a, b) => a.name.localeCompare(b.name) };
  const top = Math.max(...g.map(x => x.total)); g.sort(by[sort] || by.total);
  const k = cut.places || 40;
  return h + `<section class="slip"><h2>Places</h2><p class="sortby"><label for="so">Sort by</label><select id="so" data-pick="sort">${[['total', 'most money'], ['often', 'most often'], ['last', 'latest'], ['name', 'name']].map(([v, t]) => `<option value="${v}" ${v === sort ? 'selected' : ''}>${t}</option>`).join('')}</select></p><ul>${g.slice(0, k).map(x => barRow('#place/' + enc(x.name), x.name, placeSub(x), tag(x.total), x.total / top * 100)).join('')}</ul>${g.length > k ? `<button type="button" class="more" data-do="more" data-v="places" data-n="999">Show all ${g.length} places</button>` : ''}</section>`;
};
const placeSub = x => sort === 'last' ? 'Last on ' + short(x.last) + ', ' + times(x.n) : [times(x.n).replace(/^./, c => c.toUpperCase()), x.n > 2 ? everyDays(gap(x)) : '', x.live && x.live >= x.n / 2 ? 'around ' + around(x.mins / x.live) : ''].filter(Boolean).join(', ');

function whenView(list) {
  const buys = list.filter(isBuy), live = buys.filter(r => r.h === 'In person'), total = sum(list, r => r.o);
  const first = buys[buys.length - 1].d, today = num(new Date()), lastDay = P === 'all' || P === 'm0' || P === 'y' + new Date().getFullYear() ? today : buys[0].d, days = Math.max(1, between(first, lastDay) + 1), hrs = days * 24 / buys.length;
  let h = `<section class="slip"><h2>How often, how much</h2><p class="say">You buy something about every <b>${hrs < 48 ? n1(hrs) + ' hours' : n1(hrs / 24) + ' days'}</b>. Each one averages <b>${cash(Math.round(sum(buys, r => r.o) / buys.length))}</b>, which comes to about <b>${bucks(total / days * 7)}</b> a week or <b>${bucks(total / days * 30.4375)}</b> a month.</p>`;
  if (!live.length) return h + '</section>';
  const wd = Array.from({ length: 7 }, (_, i) => { const l = live.filter(r => day(r.d).getDay() === (i + 1) % 7); return { name: WD[(i + 1) % 7], n: l.length, o: sum(l, r => r.o) }; });
  const hs = Array.from({ length: 24 }, (_, x) => live.filter(r => Math.floor(r.m / 60) === x)), bh = hs.reduce((a, l, i) => l.length > hs[a].length ? i : a, 0);
  const busy1 = wd.reduce((a, b) => b.n > a.n ? b : a), most = wd.reduce((a, b) => b.o > a.o ? b : a), v = x => heatOf === 'n' ? x.n : x.o, mx = Math.max(1, ...wd.map(v));
  h += `<p class="say">In person, it's usually around <b>${around(sum(live, r => r.m) / live.length)}</b>. Your busiest hour is <b>${hour(bh)} to ${hour((bh + 1) % 24)}</b>. ${busy1.name === most.name ? `You buy most often, and spend the most, on <b>${busy1.name}s</b>.` : `You buy most often on <b>${busy1.name}s</b> and spend the most on <b>${most.name}s</b>.`}</p></section>`;
  h += `<section class="slip"><h2>By day and hour</h2><p class="fine" style="padding-top:0">In-person purchases only. Online and billed charges land at any hour.</p><div class="seg" role="group" aria-label="What to show">${[['n', 'How many'], ['o', 'How much']].map(([k, t]) => `<button type="button" data-do="heat" data-v="${k}" aria-pressed="${k === heatOf}">${t}</button>`).join('')}</div>
    <ul>${wd.map(x => `<li><div class="row"><span class="n">${x.name}</span><span class="s">${heatOf === 'n' ? cash(x.o) : many(x.n, 'purchase')}</span><span class="amt">${heatOf === 'n' ? x.n.toLocaleString('en-US') : bucks(x.o)}</span><span class="track" aria-hidden="true"><i style="--w:${(v(x) / mx * 100).toFixed(1)}"></i></span></div></li>`).join('')}</ul></section>`;
  const cell = {}; let top = 1, lo = 23, hi = 0;
  for (const r of live) { const x = Math.floor(r.m / 60), c = (day(r.d).getDay() + 6) % 7, k = x + '-' + c; cell[k] = (cell[k] || 0) + (heatOf === 'n' ? 1 : r.o); if (cell[k] > top) top = cell[k]; if (x < lo) lo = x; if (x > hi) hi = x; }
  h += `<section class="slip"><h2>Hour by hour</h2><p class="fine" style="padding-top:0">Darker means ${heatOf === 'n' ? 'more purchases' : 'more money'}.</p><table class="heat"><thead><tr><td style="background:none"></td>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>`;
  for (let x = lo; x <= hi; x++) h += `<tr><th scope="row">${hour(x)}</th>${[0, 1, 2, 3, 4, 5, 6].map(c => { const q = cell[x + '-' + c] || 0, p = q / top * 100; return `<td class="${p > 80 ? 'dk' : ''}" style="--v:${p.toFixed(0)}">${q ? heatOf === 'n' ? q : Math.round(q / 100) : ''}</td>`; }).join('')}</tr>`;
  return h + '</tbody></table></section>';
}

/** Columns by month (last 12) or by year, with a line that says what a tapped one is. */
function columns(list, val, cls = '') {
  const last = ym(num(new Date())), months = Array.from({ length: 12 }, (_, i) => step(last, i - 11)), old = list.some(r => ym(r.d) < months[0]);
  const make = (keys, of, name, lab) => { const x = keys.map(k => { const l = list.filter(r => of(r) === k); return { k, v: Math.max(0, sum(l, val)), n: l.filter(r => r.t !== 'Refund').length }; }), top = Math.max(1, ...x.map(q => q.v)); return `<p class="read" data-read>${x.some(q => q.v) ? 'Tap a bar to see it.' : 'Nothing in the last 12 months.'}</p><div class="cols noswipe ${cls}">${x.map(q => `<button type="button" data-do="bar" aria-pressed="false" data-say="${esc(name(q.k))}: ${cash(q.v)}, ${times(q.n)}" aria-label="${esc(name(q.k))}: ${cash(q.v)}, ${times(q.n)}"><i style="--h:${(q.v / top * 96).toFixed(0)}"></i>${lab(q.k)}</button>`).join('')}</div>`; };
  const y1 = Math.floor(last / 100), y0 = list.length ? Math.floor(list[list.length - 1].d / 1e4) : y1, years = Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i);
  const bm = make(months, r => ym(r.d), monthYear, k => MON[k % 100 - 1].slice(0, 1)), by = make(years, r => Math.floor(r.d / 1e4), String, k => k);
  const pick = old && list.filter(r => ym(r.d) >= months[0]).length < 3 ? 'y' : 'm';
  return old ? `<div class="seg" role="group" aria-label="Months or years"><button type="button" data-do="span" data-v="m" aria-pressed="${pick === 'm'}">Last 12 months</button><button type="button" data-do="span" data-v="y" aria-pressed="${pick === 'y'}">By year</button></div><div data-span="m" ${pick === 'm' ? '' : 'hidden'}>${bm}</div><div data-span="y" ${pick === 'y' ? '' : 'hidden'}>${by}</div>` : bm;
}

V.place = name => {
  const list = D.rows.filter(r => isStore(r) && r.w === name), wait = D.rows.filter(r => isWait(r) && r.w === name);
  if (!list.length && !wait.length) return back('spent', 'Spent') + `<section class="slip"><p class="none">Nothing in the log for ${esc(name)}.</p></section>`;
  const x = group(list, () => name)[0] || { total: 0, n: 0, list: [] }, wd = Array(7).fill(0); list.filter(isBuy).forEach(r => wd[day(r.d).getDay()]++);
  const bd = wd.indexOf(Math.max(...wd)), refunds = sum(list.filter(r => r.o < 0), r => -r.o);
  let h = `<div class="head">${back('spent', 'Spent')}<h1>${esc(name)}</h1><div class="two big"><div>${tag(x.total)}</div></div></div><section class="slip"><p class="say">`;
  const did = x.live >= x.n / 2 ? 'been here' : /^(Utilities|Insurance|Subscriptions|Fees|School)/.test(x.cat) ? 'paid them' : 'bought from them';
  h += x.n > 1 ? `You've ${did} <b>${times(x.n)}</b> since ${monthYear(ym(x.first))}, ${everyDays(gap(x))} on average. It runs about <b>${cash(Math.round(sum(list.filter(isBuy), r => r.o) / x.n))}</b> each time.` : x.n ? `Just once, on ${full(x.first)}, ${Math.floor(x.first / 1e4)}.` : 'Nothing counted yet.';
  if (x.live >= 3 && x.live >= x.n / 2) h += ` You usually go around <b>${around(x.mins / x.live)}</b>${wd[bd] >= x.n * .2 && x.n >= 8 ? `, most often on a <b>${WD[bd]}</b>` : ''}.`;
  if (refunds) h += ` ${cash(refunds)} came back in refunds, and that's taken off the total.`;
  h += `</p><p class="fine">Under <b>${esc(x.cat || wait[0].c)}</b></p><div class="btns"><button type="button" class="btn alt" data-do="kind" data-v="${esc(name)}">Change kind</button><button type="button" class="btn alt" data-do="rename" data-v="${esc(name)}">Rename</button></div></section>`;
  if (x.n > 2) h += `<section class="slip"><h2>Over time</h2>${columns(list, r => r.o)}</section>`;
  return h + `<section class="slip"><h2>Every time</h2>${lines([...list, ...wait].sort((a, b) => b.d - a.d || b.m - a.m), 'pl-' + name, true)}</section>`;
};

V.kind = name => {
  const list = D.rows.filter(r => isStore(r) && r.c === name);
  if (!list.length) return back('spent', 'Spent') + `<section class="slip"><p class="none">Nothing under ${esc(name)}.</p></section>`;
  const x = group(list, () => name)[0], g = group(list, r => r.w).sort((a, b) => b.total - a.total), k = cut['kd-' + name] || 12;
  return `<div class="head">${back('spent', 'Spent')}<h1>${esc(name)}</h1><p class="say">${times(x.n).replace(/^./, c => c.toUpperCase())} since ${monthYear(ym(x.first))}, ${cash(Math.round(sum(list.filter(isBuy), r => r.o) / Math.max(1, x.n)))} each time</p><div class="two big"><div>${tag(x.total)}</div></div></div>
    <section class="slip"><h2>Over time</h2>${columns(list, r => r.o)}</section>
    <section class="slip"><h2>Where</h2><ul>${g.slice(0, k).map(p => barRow('#place/' + enc(p.name), p.name, times(p.n).replace(/^./, c => c.toUpperCase()), tag(p.total), p.total / g[0].total * 100)).join('')}</ul>${g.length > k ? `<button type="button" class="more" data-do="more" data-v="kd-${esc(name)}" data-n="999">Show all ${g.length} places</button>` : ''}</section>
    <section class="slip"><h2>Every purchase</h2>${lines(list, 'kl-' + name, true, 20)}</section>`;
};

V.in = () => {
  const list = D.rows.filter(inside()).filter(isIn), pay = list.filter(r => r.c === 'Paychecks'), rest = list.filter(r => r.c !== 'Paychecks'), saved = sum(D.rows.filter(inside()), r => r.s);
  let h = `<div class="head"><h1>Money in</h1><p class="say">${spanName()}</p><div class="two big"><div class="plus">${tag(sum(list, r => r.i), true)}</div></div></div>${chips()}`;
  if (!list.length) return h + `<section class="slip"><p class="none">No money came in during this stretch.</p></section>`;
  if (pay.length) {
    const t = sum(pay, r => r.i), a = pay.map(r => r.i);
    h += `<section class="slip"><h2>Paychecks</h2><p class="say">${pay.length === 1 ? `One paycheck of <b>${cash(t)}</b>.` : `<b>${pay.length}</b> paychecks came to <b>${cash(t)}</b>, averaging <b>${cash(Math.round(t / pay.length))}</b>. The smallest was ${cash(Math.min(...a))} and the biggest ${cash(Math.max(...a))}.`}${saved ? ` ${cash(saved)} of it went to Cash App savings.` : ''}</p>${pay.length > 2 ? columns(D.rows.filter(r => r.c === 'Paychecks'), r => r.i, 'in') : ''}</section><section class="slip"><h2>Each paycheck</h2>${lines(pay, 'pay', true, 10)}</section>`;
  }
  if (rest.length) {
    const g = group(rest, r => r.c === 'From people' ? 'People' : r.w).sort((a, b) => b.got - a.got);
    h += `<section class="slip"><h2>Everything else that came in</h2><ul>${g.map(x => `<li><a class="row" href="${x.name === 'People' ? '#people' : '#source/' + enc(x.name)}"><span class="n">${esc(x.name)}</span><span class="s">${times(x.list.length).replace(/^./, c => c.toUpperCase())}, last on ${short(x.last)}</span>${tag(x.got)}</a></li>`).join('')}</ul></section>`;
  }
  return h;
};
V.source = name => {
  const list = D.rows.filter(r => isIn(r) && r.w === name);
  return `<div class="head">${back('in', 'Money in')}<h1>${esc(name)}</h1><p class="say">${times(list.length).replace(/^./, c => c.toUpperCase())}</p><div class="two big"><div class="plus">${tag(sum(list, r => r.i), true)}</div></div></div>` + (list.length > 2 ? `<section class="slip"><h2>Over time</h2>${columns(list, r => r.i, 'in')}</section>` : '') + `<section class="slip"><h2>Every time</h2>${lines(list, 'src-' + name, true)}</section>`;
};

V.months = () => {
  const g = new Map(); for (const r of D.rows) { const m = ym(r.d); let x = g.get(m); if (!x) g.set(m, x = { m, i: 0, o: 0 }); x.i += r.i; x.o += r.o; }
  const all = [...g.values()], top = Math.max(1, ...all.map(x => Math.max(x.i, x.o))), ys = [...new Set(all.map(x => Math.floor(x.m / 100)))];
  let h = `<div class="head"><h1>Months</h1><p class="say">Tap a month to see where it went.</p></div>`;
  ys.forEach((y, j) => { const l = all.filter(x => Math.floor(x.m / 100) === y), i = sum(l, x => x.i), o = sum(l, x => x.o);
    h += `<section class="slip"><h2>${y}</h2><p class="say">${cash(i)} came in and ${cash(o)} went out, so ${i >= o ? `<b>${cash(i - o)}</b> more came in than went out` : `<b>${cash(o - i)}</b> more went out than came in`}.</p>${j ? '' : '<p class="key"><span style="--c:var(--in)">Came in</span><span style="--c:var(--out)">Went out</span></p>'}<ul>${l.map(x => `<li><a class="row mrow" href="#month/${x.m}"><span class="n">${monthName(x.m)}</span><span class="pair" aria-hidden="true"><i class="a" style="--w:${(x.i / top * 100).toFixed(1)}"></i><i class="b" style="--w:${(x.o / top * 100).toFixed(1)}"></i></span><span class="v"><span class="sr">Came in </span>${bucks(x.i)}<br><span class="sr">Went out </span>${bucks(x.o)}</span></a></li>`).join('')}</ul></section>`; });
  return h + `<section class="slip"><p class="fine" style="padding-top:0">When more went out than came in, the difference was probably money added from your own bank. Cash App doesn't email about that, or about moving money out of savings.</p></section>`;
};
V.month = a => {
  const m = +a, list = D.rows.filter(r => ym(r.d) === m), i = sum(list, r => r.i), o = sum(list, r => r.o), stores = list.filter(isStore);
  const part = (name, f, v, href) => { const l = list.filter(f); return l.length ? `<li><${href ? `a href="${href}"` : 'div'} class="row"><span class="n">${name}</span><span class="s">${times(l.filter(r => r.t !== 'ATM fee' && r.t !== 'Refund').length || l.length).replace(/^./, c => c.toUpperCase())}</span>${tag(sum(l, v))}</${href ? 'a' : 'div'}></li>` : ''; };
  const kinds = group(stores, r => r.c).sort((x, y) => y.total - x.total), places = group(stores, r => r.w).sort((x, y) => y.total - x.total).slice(0, 10);
  return `<div class="head">${back('months', 'Months')}<h1>${monthYear(m)}</h1><div class="two"><div>Went out${tag(o)}</div><div class="plus">Came in${tag(i, true)}</div></div></div>
    <section class="slip"><h2>Came in</h2><ul>${part('Paychecks', r => r.c === 'Paychecks', r => r.i) + part('From people', r => r.t === 'From someone', r => r.i) + part('Everything else', r => isIn(r) && r.c !== 'Paychecks' && r.t !== 'From someone', r => r.i) || '<li><p class="none">Nothing came in.</p></li>'}</ul></section>
    <section class="slip"><h2>Went out</h2><ul>${part('Stores and bills', isStore, r => r.o) + part('ATM cash and fees', isAtm, r => r.o) + part('Sent to people', r => r.t === 'Sent to someone', r => r.o) + part('Stocks and Bitcoin', r => /bought$/.test(r.t), r => r.o)}</ul>${sum(list, r => r.s) ? `<p class="fine">${cash(sum(list, r => r.s))} also went to savings. That isn't counted as spent.</p>` : ''}<div class="btns"><button type="button" class="btn alt" data-go="days/${m}">See it day by day</button></div></section>
    ${kinds.length ? `<section class="slip"><h2>Kinds of spending</h2><ul>${kinds.map(x => barRow('#kind/' + enc(x.name), x.name, times(x.n).replace(/^./, c => c.toUpperCase()), tag(x.total), x.total / kinds[0].total * 100)).join('')}</ul></section><section class="slip"><h2>Biggest places</h2><ul>${places.map(x => barRow('#place/' + enc(x.name), x.name, times(x.n).replace(/^./, c => c.toUpperCase()), tag(x.total), x.total / places[0].total * 100)).join('')}</ul></section>` : ''}`;
};

V.people = () => {
  const list = D.rows.filter(inside()), g = group(list.filter(isPerson), r => r.w).sort((a, b) => (b.got + b.total) - (a.got + a.total)), atm = list.filter(isAtm), spots = group(atm, r => r.w).sort((a, b) => b.total - a.total), trips = atm.filter(r => r.t === 'ATM cash');
  let h = `<div class="head"><h1>People and cash</h1><p class="say">${spanName()}</p><div class="two"><div>You sent${tag(sum(g, x => x.total))}</div><div class="plus">They sent you${tag(sum(g, x => x.got), true)}</div></div></div>${chips()}`;
  h += `<section class="slip"><h2>People</h2>${g.length ? `<ul>${g.map(x => `<li><a class="row" href="#person/${enc(x.name)}"><span class="n">${esc(x.name)}</span><span class="s">${many(x.list.length, 'payment')}, last on ${short(x.last)}</span><span class="v2">${x.got ? `<b class="g"><span class="sr">Sent you </span>+${bucks(x.got)}</b>` : ''}${x.total ? `<b><span class="sr">You sent </span>${bucks(x.total)}</b>` : ''}</span></a></li>`).join('')}</ul><p class="fine">Yellow is what they sent you.</p>` : '<p class="none">No payments between people in this stretch.</p>'}</section>`;
  if (trips.length) { const span = trips.length > 1 ? between(trips[trips.length - 1].d, trips[0].d) / (trips.length - 1) : 0, fee = sum(atm.filter(r => r.t === 'ATM fee'), r => r.o);
    h += `<section class="slip"><h2>ATM cash</h2><p class="say"><b>${cash(sum(trips, r => r.o))}</b> in ${many(trips.length, 'trip')}${span ? `, ${everyDays(span)}` : ''}, about <b>${bucks(sum(trips, r => r.o) / trips.length)}</b> each time.${fee ? ` Fees came to ${cash(fee)}.` : ''}</p><ul>${spots.map(x => `<li><a class="row" href="#atm/${enc(x.name)}"><span class="n">${esc(x.name.replace(/^ATM: /, '').replace(/^./, c => c.toUpperCase()))}</span><span class="s">${times(x.n).replace(/^./, c => c.toUpperCase())}, last on ${short(x.last)}</span>${tag(x.total)}</a></li>`).join('')}</ul></section>`; }
  return h;
};
V.person = name => {
  const list = D.rows.filter(r => isPerson(r) && r.w === name), i = sum(list, r => r.i), o = sum(list, r => r.o);
  return `<div class="head">${back('people', 'People and cash')}<h1>${esc(name)}</h1><div class="two"><div>You sent${tag(o)}</div><div class="plus">Sent you${tag(i, true)}</div></div></div><section class="slip"><p class="say">${i === o ? 'You\'re even.' : i > o ? `${esc(name)} has sent you <b>${cash(i - o)}</b> more than you've sent back.` : `You've sent <b>${cash(o - i)}</b> more than you've gotten back.`}</p></section><section class="slip"><h2>Every payment</h2>${lines(list, 'pp-' + name, true)}</section>`;
};
V.atm = name => {
  const list = D.rows.filter(r => isAtm(r) && r.w === name);
  return `<div class="head">${back('people', 'People and cash')}<h1>${esc(name)}</h1><div class="two big"><div>${tag(sum(list, r => r.o))}</div></div></div><section class="slip"><h2>Every time</h2>${lines(list, 'at-' + name, true)}</section>`;
};

V.line = key => {
  const r = D.rows.find(x => x.k === key);
  if (!r) return back('days', 'Days') + `<section class="slip"><p class="none">That line isn't in the log any more.</p></section>`;
  const v = r.i || r.o || r.s, f = [['When', full(r.d) + ', ' + Math.floor(r.d / 1e4) + ' at ' + clock(r.m)], ['Type', r.t], [isStore(r) || isWait(r) ? 'Kind of spending' : 'Kind', r.c], ['How', r.h], ['Town', r.town], ['Details', r.det], ['Name in the email', r.raw]].filter(x => x[1]);
  const place = isStore(r) || isWait(r), dep = r.t === 'Direct deposit';
  return `<div class="head">${back('days/' + ym(r.d), monthName(ym(r.d)))}<h1>${esc(r.t === 'Moved to savings' ? 'Moved to savings' : r.w)}</h1><div class="two big"><div class="${isIn(r) ? 'plus' : ''}">${isWait(r) ? 'Not counted' : tag(v, isIn(r))}</div></div></div>
    <section class="slip"><dl class="facts">${f.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>${r.e ? '<p class="fine">You changed this one, so new emails won\'t.</p>' : ''}
    <div class="btns">${r.t === 'Gas hold' ? `<button type="button" class="btn" data-do="amount" data-v="${esc(key)}">Type the final price</button>` : ''}${place || dep ? `<button type="button" class="btn alt" data-do="kind1" data-v="${esc(key)}">Change kind</button>` : ''}<button type="button" class="btn alt" data-do="note" data-v="${esc(key)}">${r.det ? 'Change details' : 'Add a note'}</button></div>
    ${place ? `<a class="more" style="display:grid;place-items:center" href="#place/${enc(r.w)}">See everything at ${esc(r.w)}</a>` : isPerson(r) ? `<a class="more" style="display:grid;place-items:center" href="#person/${enc(r.w)}">See everything with ${esc(r.w)}</a>` : ''}</section>`;
};

V.looks = () => {
  let h = `<div class="head">${back('days', 'Days')}<h1>Needs a look</h1><p class="say">${D.looks.length ? 'A quick answer keeps the log right.' : ''}</p></div><section class="slip">`;
  if (!D.looks.length) return h + '<p class="none">All caught up. If a new store or an odd email comes in, it shows up here.</p></section>';
  const b = (t, act, l, x = '') => `<button type="button" class="btn ${x}" data-do="${act}" data-id="${esc(l.id)}" data-kind="${esc(l.kind)}">${t}</button>`;
  return h + D.looks.map(l => `<div class="ask"><div class="n"><span>${esc(l.what)}</span>${l.amt == null ? '' : tag(Math.round(l.amt * 100))}</div><p>${short(l.d)}. ${esc(l.why)}</p><div class="btns">${
    l.kind === 'store' ? b('That\'s right', 'fine', l) + b('Change kind', 'fixkind', l, 'alt') : l.kind === 'debit' ? b('That\'s right', 'fine', l) + b('It was somebody else', 'fixwho', l, 'alt') : l.kind === 'deposit' ? b('That\'s right', 'fine', l) + b('Change it', 'fixkind', l, 'alt')
    : l.kind === 'hold' || l.kind === 'amount' ? b('Type the amount', 'fixamt', l) + b('Leave it', 'fine', l, 'alt') : b('Got it', 'fine', l)}</div></div>`).join('') + '</section>';
};

// ---------------------------------------------------------------- small offers at the top of Days
let installer = null, pkOK = false;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (phase === 'on' && spot().startsWith('days')) render(); });
addEventListener('appinstalled', () => { installer = null; });
function offers() {
  if (installer && !get('noinstall')) return `<section class="slip"><h2>Put it on your home screen</h2><p class="say">Then it opens like your other apps.</p><div class="btns"><button type="button" class="btn" data-do="install">Add it</button><button type="button" class="btn alt" data-do="noinstall">Not now</button></div></section>`;
  if (pkOK && !get('pk') && !get('nopk')) return `<section class="slip"><h2>Save your code</h2><p class="say">Your phone has cleared your other apps before and made you type the code again. Save it with your fingerprint and one tap gets you back in.</p><div class="btns"><button type="button" class="btn" data-do="pksave">Save my code</button><button type="button" class="btn alt" data-do="nopk">Not now</button></div></section>`;
  return '';
}

// ---------------------------------------------------------------- moving around: Back always goes to your last spot
const TABS = ['days', 'spent', 'in', 'months', 'people'], UNDER = { place: 'spent', kind: 'spent', source: 'in', month: 'months', person: 'people', atm: 'people', line: 'days', looks: 'days' };
try { history.scrollRestoration = 'manual'; } catch (e) { /* older phones */ }
const spot = () => location.hash.slice(1) || 'days';
const pos = {}; let trail = [spot()], how = 'same', slide = '';
function tabOf(s) { const a = s.split('/')[0]; if (TABS.includes(a)) return a; if (a === 'line') { for (let i = trail.length - 2; i >= 0; i--) { const b = trail[i].split('/')[0]; if (b !== 'line') return TABS.includes(b) ? b : UNDER[b] || 'days'; } } return UNDER[a] || 'days'; }
function render() {
  if (phase !== 'on') return;
  const s = spot(), i = s.indexOf('/'), name = i < 0 ? s : s.slice(0, i), arg = i < 0 ? '' : dec(s.slice(i + 1));
  const y = scrollY, q = $('#q'), typed = q && how === 'same' ? q.value : '', at = document.activeElement === q;
  main.innerHTML = (V[name] || V.days)(arg);
  const t = tabOf(s); document.querySelectorAll('#nav a').forEach(a => { a.classList.toggle('on', a.dataset.t === t); a.dataset.t === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
  if (typed) { $('#q').value = typed; search(typed); if (at) $('#q').focus(); }
  scrollTo(0, how === 'back' ? pos[s] || 0 : how === 'fwd' ? 0 : y);
  const on = main.querySelector('.chips [aria-pressed=true]'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 60;
  if (slide) { main.classList.remove('sl', 'sr2'); void main.offsetWidth; main.classList.add(slide); slide = ''; }
  how = 'same';
}
function search(v) { const l = $('#list'); if (!l) return; if (v.trim().length < 2) { if (l.dataset.f) { delete l.dataset.f; const q = $('#q'); q.value = ''; render(); $('#q').focus(); } return; } l.dataset.f = '1'; l.innerHTML = found(v.trim()); }
addEventListener('scroll', () => { pos[spot()] = scrollY; }, { passive: true });
addEventListener('hashchange', () => {
  const s = spot(); if (sheet.open) sheet.close();
  if (trail.length > 1 && trail[trail.length - 2] === s) { trail.pop(); how = 'back'; } else if (s !== trail[trail.length - 1]) { trail.push(s); how = 'fwd'; }
  render();
});
const go = s => { location.hash = s; };
let sx = 0, sy = 0, st = 0, sw = false;
main.addEventListener('touchstart', e => { sw = e.touches.length === 1 && phase === 'on' && TABS.includes(spot().split('/')[0]) && !e.target.closest('input,select,.noswipe,.strip'); sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
main.addEventListener('touchend', e => {
  if (!sw) return; sw = false; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Date.now() - st > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
  const n = TABS.indexOf(tabOf(spot())) + (dx < 0 ? 1 : -1); if (n < 0 || n >= TABS.length) return; slide = dx < 0 ? 'sl' : 'sr2'; go(TABS[n]);
}, { passive: true });

// ---------------------------------------------------------------- talking to the sheet
async function ask(body) {
  const r = await fetch(CFG.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ code: get('code') || '', tag: D ? D.tag : '', ...body }), redirect: 'follow', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('The sheet answered with ' + r.status);
  return r.json();
}
function accept(p) {
  if (p.same) { D.checked = p.checked || D.checked; put('checked', D.checked); return 0; }
  const had = D ? new Set(D.rows.map(r => r.k)) : null; D = unpack(p);
  put('data', JSON.stringify(p)); put('checked', D.checked);
  if (!had) return 0;
  const fresh = D.rows.filter(r => !had.has(r.k) && r.t !== 'ATM fee');
  if (fresh.length) toast(fresh.length === 1 ? 'New: ' + fresh[0].w + ' ' + cash(fresh[0].i || fresh[0].o || fresh[0].s) : fresh.length + ' new lines');
  return fresh.length;
}
async function check(kind) {
  if (busy || !CFG.url || !get('code')) return;
  busy = true; lastTry = Date.now(); trouble = ''; status();
  try {
    const p = await ask({ do: kind || 'sync' });
    if (p.error === 'code') { put('code', null); phase = 'gate'; gate('That code didn\'t work. It may have been changed.'); return; }
    if (!p.ok) throw new Error(p.message || 'Something went wrong in the sheet');
    const was = D ? D.tag : ''; accept(p); trouble = p.problem || '';
    if (phase !== 'on') { phase = 'on'; frame(); } if (D.tag !== was) render();
  } catch (e) {
    trouble = navigator.onLine === false ? 'No signal' : 'Couldn\'t reach the sheet';
    if (!D) { phase = 'gate'; gate(trouble + '. Check your signal and try again.'); }
  } finally { busy = false; status(); }
}
/** Saves a change, then shows the log the way the sheet has it now. */
async function change(body, done) {
  if (navigator.onLine === false) { toast('No signal. Changes need service.'); return false; }
  toast('Saving');
  try { const p = await ask(body); if (!p.ok) throw new Error(p.message || 'It didn\'t save'); D.tag = ''; if (p.data) accept(p); render(); toast(done || 'Saved'); return true; }
  catch (e) { toast('That didn\'t save. ' + (e.message || '')); return false; }
}
function ago(ms) { const s = (Date.now() - ms) / 1000; return s < 90 ? 'just now' : s < 5400 ? Math.round(s / 60) + ' min ago' : s < 129600 ? many(Math.round(s / 3600), 'hour') + ' ago' : many(Math.round(s / 86400), 'day') + ' ago'; }
function status() {
  const b = $('#status'), late = D && D.checked && Date.now() - D.checked > 36e5 * 3;
  b.classList.toggle('busy', busy); b.classList.toggle('late', !busy && (!!trouble || late));
  $('#when').textContent = busy ? 'Checking' : trouble && D ? trouble + ', showing ' + (D.checked ? ago(D.checked).replace(/ ago$/, ' old') : 'the saved copy') : D && D.checked ? 'Checked ' + ago(D.checked) : 'Check now';
}
setInterval(() => { if (phase !== 'on' || document.hidden) return; status(); if (Date.now() - lastTry > 24e4) check('load'); }, 3e4);
document.addEventListener('visibilitychange', () => { if (!document.hidden && phase === 'on') { status(); if (Date.now() - lastTry > 6e4) check(); } });
addEventListener('online', () => { if (phase === 'on') check(); });

let tt = 0; function toast(t) { const x = $('#toast'); x.textContent = t; x.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => x.classList.remove('on'), 3600); }

// ---------------------------------------------------------------- the panel that slides up
function open(h) { sheet.innerHTML = h; sheet.showModal(); }
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
const cancel = '<div class="btns"><button type="button" class="btn alt" data-do="close">Cancel</button></div>';
function pickKind(title, note, now, list, then) {
  open(`<h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}<ul>${list.map(c => `<li><button type="button" class="row${c === now ? ' on' : ''}" data-pickone="${esc(c)}"><span class="n">${esc(c)}</span></button></li>`).join('')}</ul>${cancel}`);
  sheet.onpick = c => { sheet.close(); if (c !== now) then(c); };
}
function typeIn(title, note, label, val, attrs, button, then) {
  open(`<form method="dialog" data-form><h2>${esc(title)}</h2>${note ? `<p>${esc(note)}</p>` : ''}<label class="field">${esc(label)}<input name="v" value="${esc(val)}" ${attrs}></label><div class="btns"><button class="btn" type="submit">${button}</button><button type="button" class="btn alt" data-do="close">Cancel</button></div></form>`);
  const i = sheet.querySelector('input'); i.focus(); i.select(); sheet.onsend = () => { const v = i.value.trim(); if (!v) return; sheet.close(); then(v); };
}
sheet.addEventListener('submit', e => { e.preventDefault(); if (sheet.onsend) sheet.onsend(); });
const lineOf = k => D.rows.find(r => r.k === k);
const askAmount = (key, was) => typeIn('What did it come to?', was || '', 'Final amount', '', 'inputmode="decimal" placeholder="42.50" autocomplete="off"', 'Save', v => { const n = parseFloat(v.replace(/[$,]/g, '')); if (!(n >= 0)) return toast('Type an amount, like 42.50'); change({ do: 'one', key, amount: n }); });

const DO = {
  period: v => { P = v; put('period', v); cut.pay = cut.places = 0; render(); },
  seg: v => { seg = v; put('seg', v); render(); }, heat: v => { heatOf = v; render(); },
  more: (v, b) => { cut[v] = +b.dataset.n; if (v === 'find') search($('#q').value); else render(); },
  span: (v, b) => { const s = b.closest('.slip'); s.querySelectorAll('[data-span]').forEach(x => { x.hidden = x.dataset.span !== v; }); b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); },
  bar: (v, b) => { const on = b.getAttribute('aria-pressed') === 'true', c = b.parentElement; c.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', !on && x === b)); c.previousElementSibling.textContent = on ? 'Tap a bar to see it.' : b.dataset.say; },
  close: () => sheet.close(),
  kind: name => { const r = D.rows.find(x => x.w === name && (isStore(x) || isWait(x))); pickKind('What kind of place is it?', 'This moves everything at ' + name + ', now and from now on.', r && r.c, D.cats, c => change({ do: 'kind', place: name, cat: c }, 'Moved to ' + c)); },
  rename: name => typeIn('What should it be called?', 'Use a name that\'s already in the log to join the two.', 'Name', name, 'maxlength="60" autocomplete="off"', 'Save', async v => { if (v !== name && await change({ do: 'rename', place: name, to: v }, 'Renamed')) { trail[trail.length - 1] = 'place/' + enc(v); history.replaceState(null, '', '#place/' + enc(v)); render(); } }),
  kind1: key => { const r = lineOf(key), dep = r.t === 'Direct deposit'; pickKind(dep ? 'What was this deposit?' : 'What kind was this one?', dep ? 'The next one from the same sender goes there too.' : 'This changes only this line. To move the whole place, open the place and tap Change kind.', r.c, dep ? D.inCats : D.cats, c => change({ do: 'one', key, cat: c }, 'Moved to ' + c)); },
  note: key => { const r = lineOf(key); typeIn(r.det ? 'Change the details' : 'Add a note', '', 'Note', r.det, 'maxlength="200" autocomplete="off"', 'Save', v => change({ do: 'one', key, note: v })); },
  amount: key => askAmount(key, lineOf(key).det),
  fine: (v, b) => change({ do: 'look', id: b.dataset.id, kind: b.dataset.kind, said: 'Yes' }, D.looks.length > 1 ? 'Thanks' : 'All caught up'),
  fixkind: (v, b) => { const l = D.looks.find(x => x.id === b.dataset.id && x.kind === b.dataset.kind); if (l.kind === 'store') DO.kind(l.what); else DO.kind1(l.id); },
  fixamt: (v, b) => { const l = D.looks.find(x => x.id === b.dataset.id && x.kind === b.dataset.kind); askAmount(l.id, l.what + ', ' + short(l.d)); },
  fixwho: (v, b) => {
    const id = b.dataset.id, g = group(D.rows.filter(r => isStore(r) && /^(Utilities|Insurance|Subscriptions|Fees|School)/.test(r.c)), r => r.w).sort((x, y) => y.last - x.last).slice(0, 14);
    open(`<h2>Who got it?</h2><p>The next direct debit that size goes to the same place.</p><ul>${g.map(x => `<li><button type="button" class="row" data-pickone="${esc(x.name)}"><span class="n">${esc(x.name)}</span><span class="s">${esc(x.cat)}</span></button></li>`).join('')}<li><button type="button" class="row" data-pickone=""><span class="n">Somebody else</span></button></li></ul>${cancel}`);
    sheet.onpick = w => { sheet.close(); if (w) return change({ do: 'one', key: id, who: w, cat: g.find(x => x.name === w).cat }); typeIn('Who got it?', '', 'Name', '', 'maxlength="60" autocomplete="off"', 'Next', n => pickKind('What kind of spending is it?', '', '', D.cats, c => change({ do: 'one', key: id, who: n, cat: c }))); };
  },
  install: async () => { if (!installer) return; installer.prompt(); try { await installer.userChoice; } catch (e) { /* closed */ } installer = null; render(); },
  noinstall: () => { put('noinstall', '1'); render(); }, nopk: () => { put('nopk', '1'); render(); }, pksave: () => savePasskey(), pkuse: () => usePasskey(),
  forget: () => { ['code', 'data', 'checked', 'pk', 'nopk', 'noinstall'].forEach(k => put(k, null)); D = null; sheet.close(); phase = 'gate'; frame(); gate(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'); if (b) { e.preventDefault(); return DO[b.dataset.do](b.dataset.v, b); }
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const p = e.target.closest('[data-pickone]'); if (p && sheet.onpick) return sheet.onpick(p.dataset.pickone);
  const s = e.target.closest('[data-strip]'); if (s) { const x = [...s.children].reduce((a, c) => { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - e.clientX); return document.getElementById('d' + c.dataset.d) && d < a.d ? { d, c } : a; }, { d: 1e9 }); if (x.c) document.getElementById('d' + x.c.dataset.d).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
  const a = e.target.closest('a.back'); if (a && trail.length > 1) { e.preventDefault(); history.back(); }
  const n = e.target.closest('#nav a'); if (n && n.getAttribute('href').slice(1) === spot()) { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); }
});
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.pick; if (k === 'month') go('days/' + e.target.value); if (k === 'sort') { sort = e.target.value; put('sort', sort); render(); } });
document.addEventListener('input', e => { if (e.target.id === 'q') { cut.find = 0; search(e.target.value); } });
$('#status').addEventListener('click', () => check());
$('#gear').addEventListener('click', () => open(`<h2>Settings</h2><p>${D ? D.rows.length.toLocaleString('en-US') + ' lines, back to ' + short(D.rows[D.rows.length - 1].d) + '. ' : ''}Your log lives in your Google Sheet. This phone keeps a copy so it opens with no signal.</p><ul>
  ${D && D.sheet ? `<li><a class="row" href="${esc(D.sheet)}" target="_blank" rel="noopener noreferrer"><span class="n">Open the master sheet</span></a></li>` : ''}
  ${pkOK ? `<li><button type="button" class="row" data-do="pksave"><span class="n">${get('pk') ? 'Save my code again' : 'Save my code with my fingerprint'}</span></button></li>` : ''}
  ${installer ? '<li><button type="button" class="row" data-do="install"><span class="n">Put it on my home screen</span></button></li>' : ''}
  <li><button type="button" class="row" data-do="forget"><span class="n">Take my log off this phone</span><span class="s">You'll need your code to get back in.</span></button></li></ul><div class="btns"><button type="button" class="btn alt" data-do="close">Close</button></div>`));

// ---------------------------------------------------------------- the code
const tidy = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), dashed = c => tidy(c).replace(/(.{4})(?=.)/g, '$1-');
function frame() { $('#bar').hidden = $('#nav').hidden = phase !== 'on'; }
function gate(note) {
  frame(); const wait = !CFG.url;
  main.innerHTML = `<section class="slip gate"><h2>${wait ? 'Almost ready' : 'Your Money Log'}</h2>${wait ? '<p class="say">The sheet isn\'t hooked up yet. Once it is, your log shows up here.</p>' : `<p class="say">Type your code. You only do this once on this phone.</p>${note ? `<p class="bad pad" role="alert">${esc(note)}</p>` : ''}<form id="cf"><label class="field"><span class="sr">Your code</span><input id="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" maxlength="24" required value="${esc(dashed(get('code') || ''))}"></label><div class="btns"><button class="btn" type="submit">Open my log</button>${pkOK ? '<button type="button" class="btn alt" data-do="pkuse">Use my saved code</button>' : ''}</div></form>`}</section>`;
}
document.addEventListener('submit', e => { if (e.target.id !== 'cf') return; e.preventDefault(); enter($('#code').value); });
async function enter(c) { c = tidy(c); if (c.length < 12) return gate('The code has 12 letters and numbers.'); put('code', c); const b = main.querySelector('.btn'); if (b) { b.disabled = true; b.textContent = 'Opening'; } await check('load'); if (phase === 'on') { how = 'fwd'; render(); check(); } }

// The code can be kept in the phone's password manager behind a fingerprint, where clearing the app doesn't touch it.
const rnd = n => crypto.getRandomValues(new Uint8Array(n));
async function savePasskey() {
  if (sheet.open) sheet.close(); const code = tidy(get('code')); if (!code) return;
  try {
    await navigator.credentials.create({ publicKey: { rp: { id: location.hostname, name: 'Money Log' }, user: { id: new TextEncoder().encode('ML1:' + code), name: 'Money Log', displayName: 'Money Log' }, challenge: rnd(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' }, timeout: 120000, attestation: 'none' } });
    put('pk', '1'); toast('Saved. If the phone clears the app, tap Use my saved code.'); if (phase === 'on') render();
  } catch (e) { if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') toast('This phone couldn\'t save it. Keep the code somewhere safe.'); }
}
async function usePasskey() {
  try {
    const c = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, allowCredentials: [], userVerification: 'preferred', timeout: 120000 } });
    const t = new TextDecoder().decode(c.response.userHandle || new Uint8Array()); if (!t.startsWith('ML1:')) throw new Error('none'); put('pk', '1'); $('#code').value = dashed(t.slice(4)); enter(t.slice(4));
  } catch (e) { toast('No saved code came back. Type it in this once.'); }
}
async function canPasskey() { try { return !!(window.PublicKeyCredential && isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (e) { return false; } }

// ---------------------------------------------------------------- start
(async () => {
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => { /* works without it */ });
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* best effort */ }
  const link = location.hash.match(/^#code=([A-Za-z0-9-]+)/); if (link) { history.replaceState(null, '', location.pathname); trail = ['days']; put('code', tidy(link[1])); }
  const saved = get('data');
  if (get('code') && saved) { try { D = unpack(JSON.parse(saved)); D.checked = +get('checked') || D.checked; phase = 'on'; frame(); how = 'fwd'; render(); status(); } catch (e) { D = null; } }
  canPasskey().then(ok => { pkOK = ok; if (!ok) return; if (phase === 'gate') { const v = $('#code') && $('#code').value; gate(); if (v) $('#code').value = v; } else if (phase === 'on' && spot() === 'days' && !get('pk') && !get('nopk')) render(); });
  if (!get('code') || !CFG.url) { phase = 'gate'; gate(); return; }
  if (!D) main.innerHTML = '<section class="slip gate"><p class="none">Getting your log. The first time takes a few seconds.</p></section>';
  check(D ? 'sync' : 'load').then(() => { if (!saved && phase === 'on') check(); });
})();
})();
