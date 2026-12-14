function pl(n,w){return `${n} ${w}${Number(n)===1?'':'s'}`;}
/* PMOSolve ad learnings, ROUND 4 (4–13 Dec 2026). Copy of dashboard-r3/app.js. Every number is read from window.DATA (dashboard-r4/data.js,
   built by dashboard-r4/build_data.py). Findings and "what to do" are driven by the round-4 deep checks with their own confidence labels;
   the campaign table (with the sales campaign as its own row) and the comparison window are new. See CONTEXT-dashboard-r4.md. */
(() => {
'use strict';
const D = window.DATA, T = D.total, C = D.creatives, H = D.headline;
const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DUR = reduce ? 0 : 650;

/* ---------- formatting ---------- */
const inr = (v) => v == null || v === 'inf' ? '—' : '₹' + Math.round(v).toLocaleString('en-IN');
const inr2 = (v) => v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const int = (v) => v == null ? '—' : Math.round(v).toLocaleString('en-IN');
const pct = (v, d = 1) => v == null || v === '' ? '—' : (Math.round(v * 100 * Math.pow(10, d) + 1e-7) / Math.pow(10, d)).toFixed(d) + '%';
const lakh = (v) => '₹' + (v / 1e5).toFixed(2) + 'L';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const ci = (r) => r && r[1] != null ? `${pct(r[0], 2)} [${pct(r[1], 2)}–${pct(r[2], 2)}]` : (r ? pct(r[0], 2) : '—');
const cacci = (c) => c.cac ? `${inr(c.cac)} [${inr(c.cac_lo)}–${c.cac_hi === 'inf' ? '∞' : inr(c.cac_hi)}]` : 'no orders';
const fmtD = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
const num = (v) => { if (v == null || v === 'inf' || v === '' || v === 'none') return null; const n = +v; return Number.isFinite(n) ? n : null; };

/* ---------- lookups (same as the source report) ---------- */
const by = (k) => C.find((c) => c.creative.startsWith(k));
const g = (tag, val) => D.groups.find((x) => x.tag === tag && String(x.value) === String(val));
const G = g;
const EGG = by('AIvideo2Quizled'), KIT = by('AIVideo-_AIVID__TYP_LivePcosKit');
const QZ = [...C].filter((c) => c.rs_per_quiz != null).sort((a, b) => a.rs_per_quiz - b.rs_per_quiz)[0];           // cheapest quiz (computed)
const CU = [...C].filter((c) => c.orders >= 5 && c.cac != null).sort((a, b) => a.cac - b.cac)[0];                  // cheapest customer, 5+ orders (computed)
const TOPC = [...C].sort((a, b) => b.spend - a.spend)[0];                                                          // most spend (computed)
const NC = C.length;
/* evidence label for two rates, codebook E: STRONG = intervals exclude AND 30+ orders in the better group; DIRECTIONAL = >20% apart; else UNKNOWN */
const labelOf = (a, b, ordersA) => { if (!a || !b || a[1] == null || b[1] == null) return 'UNKNOWN'; const ex = a[1] > b[2] || a[2] < b[1]; if (ex && ordersA >= 30) return 'STRONG'; return Math.abs(a[0] - b[0]) / Math.max(1e-9, Math.min(a[0], b[0])) > .2 ? 'DIRECTIONAL' : 'UNKNOWN'; };
const wilsonJs = (k, n) => { if (!n) return null; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [p, Math.max(0, c - h), Math.min(1, c + h)]; };
const byId = new Map(C.map((c) => [c.creative, c]));
const findC = (k) => !k ? null : (C.find((c) => c.creative === k) || (k.includes(' / ') ? null : C.find((c) => k.startsWith(c.creative) || c.creative.startsWith(k))) || null);
C.forEach((c) => {
  c.short = c.name.replace(/\s*\([^)]*\)\s*$/, '');
  c.reliable = String(c.cac_evidence || '').startsWith('rankable');
  c.thumb = c.poster || c.image || null;
  if (!c.format) c.format = '';
});
const FMT = {ai_character: 'AI organ character', ai_scene: 'AI people scene', creator: 'Real creator', splitscreen_text: 'Text split-screen', static_single: 'Static image', static_carousel: 'Static carousel'};
const FKEYS = Object.keys(FMT);
const fcol = (f) => FKEYS.includes(f) ? `var(--f${FKEYS.indexOf(f) + 1})` : 'var(--muted)';
const fmtName = (f) => FMT[f] || 'Format not tagged yet';
const sumBy = (list, k) => list.reduce((a, c) => a + (+c[k] || 0), 0);
const P = {}; ['impressions', 'outbound', 'sessions', 'quiz_starts', 'quiz_completes', 'consults', 'orders', 'spend', 'plays_3s'].forEach((k) => P[k] = sumBy(C, k));
const allOpl = P.orders / P.quiz_completes, allCac = P.spend / P.orders, allRpq = P.spend / P.quiz_completes;
const vidC = C.filter((c) => c.type === 'video');
const allHook = T['hook_%'] != null ? T['hook_%'] / 100 : null;  /* ad-set level, all in-scope ad sets (funnel_total); per-creative sums would double-count shared ad sets */

/* ---------- shared state + linking ---------- */
const state = {sel: (CU || TOPC).creative, focus: null, hover: null, metric: 'cac', show: 'all', view: 'list'};
const paint = () => {
  const f = state.focus, h = state.hover;
  document.querySelectorAll('[data-id]').forEach((el) => {
    const id = el.getAttribute('data-id');
    const dim = (f && !f.ids.has(id)) || (h && id !== h && !el.closest('.detail') && !el.classList.contains('row') && !el.classList.contains('dc'));
    el.classList.toggle('is-dim', !!dim);
    el.classList.toggle('is-sel', id === state.sel);
  });
};
const st = document.createElement('style');
st.textContent = '[data-id]{transition:opacity .25s} .is-dim{opacity:.13!important} .row.is-dim{opacity:.3!important} circle.is-sel{stroke:var(--ink)!important;stroke-width:2.5px!important} rect.is-sel{stroke:var(--ink)!important;stroke-width:1.25px!important}';
document.head.appendChild(st);
document.addEventListener('mouseover', (e) => { const el = e.target.closest && e.target.closest('[data-id]'); const id = el && !el.closest('.detail') ? el.getAttribute('data-id') : null; if (id !== state.hover) { state.hover = id; paint(); } });
document.addEventListener('mouseleave', () => { state.hover = null; paint(); });
document.addEventListener('click', (e) => {
  const el = e.target.closest && e.target.closest('[data-id]');
  if (!el || el.closest('.detail') || el.closest('a,button.show')) return;
  const id = el.getAttribute('data-id'); if (!byId.has(id)) return;
  select(id, !el.closest('#ads'));
});
const setFocus = (label, ids) => {
  state.focus = ids ? {label, ids: new Set(ids)} : null;
  $('#focusTxt').innerHTML = ids ? `Highlighting <b>${esc(label)}</b> across the page` : '';
  $('#focus').classList.toggle('on', !!ids);
  renderExplorer(); paint();
};
$('#focusClear').addEventListener('click', () => setFocus(null));
function select(id, scroll) {
  state.sel = id; renderDetail(); renderExplorer(); renderFunnel(); paint();
  if (scroll) $('#ads').scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'start'});
}
const go = (sel) => $(sel).scrollIntoView({behavior: reduce ? 'auto' : 'smooth', block: 'start'});

/* ---------- tooltip ---------- */
const tip = $('#tip');
const showTip = (ev, title, rows, foot) => {
  tip.innerHTML = `<b>${esc(title)}</b>` + rows.map(([k, v]) => `<div class="k"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('') + (foot ? `<div class="m">${esc(foot)}</div>` : '');
  tip.classList.add('on');
  const r = tip.getBoundingClientRect();
  let x = ev.clientX + 16, y = ev.clientY + 16;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 16;
  if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 16;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
};
const hideTip = () => tip.classList.remove('on');
const adTip = (c) => [['Spend', inr(c.spend)], ['₹ per quiz', inr2(c.rs_per_quiz)], ['Orders', `${c.orders} (${c.web_orders} web, ${c.crm_orders} tele)`], ['Orders per 100 quizzes', (c.orders_per_lead * 100).toFixed(2)], ['Cost per customer', c.cac ? inr(c.cac) : 'no orders']];
const bindTip = (sel, fn) => sel.on('mousemove', function (ev, d) { const t = fn(d); if (t) showTip(ev, t[0], t[1], t[2]); }).on('mouseleave', hideTip);

/* ---------- theme ---------- */
const themes = ['system', 'light', 'dark']; let ti = 0;
try { const t = localStorage.getItem('pmoTheme'); if (themes.includes(t)) ti = themes.indexOf(t); } catch (e) {}
const applyTheme = () => { const t = themes[ti]; if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t); $('#themeBtn').textContent = 'Theme: ' + t; };
$('#themeBtn').addEventListener('click', () => { ti = (ti + 1) % 3; try { localStorage.setItem('pmoTheme', themes[ti]); } catch (e) {} applyTheme(); });
applyTheme();

/* ---------- svg helpers ---------- */
const svgIn = (el, W, H, label) => { el.innerHTML = ''; return d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', label); };
const grow = (sel, attr, to) => reduce ? sel.attr(attr, to) : sel.transition().duration(DUR).ease(d3.easeCubicOut).attr(attr, to);
const measure = (() => { const cx = document.createElement('canvas').getContext('2d'); return (t, px = 12, w = 400) => { cx.font = `${w} ${px}px Inter, system-ui, sans-serif`; return cx.measureText(t).width; }; })();

/* Bars with 95% interval whiskers: rows {label, v, lo, hi, color, id} */
function ciBars(el, rows, {fmt = (v) => pct(v, 2), max, labelW, h = 30} = {}) {
  const W = el.clientWidth || 320; const lw = labelW || Math.min(150, d3.max(rows, (r) => measure(r.label, 12, 500)) + 10);
  const H = rows.length * h + 16; const svg = svgIn(el, W, H, rows.map((r) => `${r.label} ${fmt(r.v)}`).join(', '));
  const mx = max || d3.max(rows, (r) => Math.max(r.hi ?? r.v, r.v)) * 1.12;
  const x = d3.scaleLinear().domain([0, mx]).range([lw, W - 60]);
  rows.forEach((r, i) => {
    const y = i * h + 6, g0 = svg.append('g').attr('data-id', r.id || null);
    g0.append('text').attr('x', 0).attr('y', y + 10).attr('dy', '.35em').attr('class', 'ink').style('font-weight', 500).text(r.label);
    g0.append('rect').attr('x', lw).attr('y', y + 2).attr('height', 16).attr('rx', 5).attr('width', W - 60 - lw).style('fill', 'var(--sunk)');
    grow(g0.append('rect').attr('x', lw).attr('y', y + 2).attr('height', 16).attr('rx', 5).attr('width', 0).style('fill', r.color || 'var(--accent)'), 'width', Math.max(2, x(r.v) - lw));
    if (r.lo != null) {
      g0.append('line').attr('x1', x(r.lo)).attr('x2', x(Math.min(r.hi, mx))).attr('y1', y + 10).attr('y2', y + 10).style('stroke', 'var(--ink)').style('stroke-width', 1.5).style('opacity', .55);
      [r.lo, Math.min(r.hi, mx)].forEach((v) => g0.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', y + 5).attr('y2', y + 15).style('stroke', 'var(--ink)').style('stroke-width', 1.5).style('opacity', .55));
    }
    g0.append('text').attr('x', W).attr('y', y + 10).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono ink b').text(fmt(r.v));
    if (r.lo != null) bindTip(g0, () => [r.label, [['Value', fmt(r.v)], ['95% interval', `${fmt(r.lo)} to ${r.hi >= 1e6 ? '∞' : fmt(r.hi)}`]], r.note]);
  });
}

/* =================== 1. ANSWER =================== */
const FD = D.findings, TC = D.compare_total, CAMPS = D.campaigns;
const quizC = CAMPS.filter((c) => c.kind === 'quiz' && c.main && c.main.spend > 0), salesC = CAMPS.filter((c) => c.kind === 'sales' && c.main && c.main.spend > 0);
const dly = FD.daily, d0 = dly[0], d1 = dly[dly.length - 1], bofFirst = (dly.find((d) => d.bof > 0) || {}).date;
const LABTXT = {HIGH: 'high confidence', MEDIUM: 'medium confidence', OBSERVED: 'observed', EXPLORATORY: 'exploratory'};
$('#win').textContent = `KapivaHer · PMOSolve ads on Meta · ${D.window}`;
const qzRate = wilsonJs(QZ.orders, QZ.quiz_completes);
$('#h1').textContent = CU && QZ.creative !== CU.creative ? 'The cheapest quiz is not the cheapest customer' : 'Quiz cost and customer cost, ad by ad';
$('#lead').innerHTML = `In ${esc(D.window)}, ${quizC.length} Meta quiz campaigns${salesC.length ? ` and one sales campaign (running from ${fmtD(bofFirst)})` : ''} spent <b>${inr(T.spend)}</b> for <b>${int(T.quiz_completed)}</b> finished quizzes and <b>${int(T.orders)}</b> orders. Meta's cost per quiz in the quiz campaigns went from <b>${inr2(d0.cpq)}</b> on ${fmtD(d0.date)} to <b>${inr2(d1.cpq)}</b> on ${fmtD(d1.date)}, after the ${esc(EGG.short)} ad was switched off on ${fmtD(FD.account.egg_off_date)} and budgets were cut and ad sets paused on 11–12 Dec. The ad with the cheapest quiz (${esc(QZ.short)}, ${inr2(QZ.rs_per_quiz)}) turns <b>${pct(qzRate[0], 2)}</b> of its quizzes into orders.` + (CU ? ` The lowest cost per customer among ads with 5+ orders is ${esc(CU.short)} at <b>${inr(CU.cac)}</b>.` : '') + (() => { const w = FD.wear[0], c = findC(w.creative); return ` The biggest AI videos are wearing out: ${esc(c ? c.short : w.creative)} went from <b>${inr2(w.base)}</b> to <b>${inr2(w.recent)}</b> per quiz between its first and latest weeks.`; })();
const kpis = [[lakh(T.spend), 'Meta spend'], [int(T.quiz_completed), 'Quiz completes (leads)'], [inr2(T.cpl), 'Per quiz complete'], [int(T.orders), `Orders: ${T.web_orders} website, ${T.crm_orders} telesales`], [inr(T.cac), 'Cost per customer (spend ÷ orders)'], ['₹' + Number(T.roas).toFixed(2), `Back per ₹1 spent (${inr(T.revenue)} revenue; first orders only, repeat purchases not tracked yet)`, T.roas < 1]];
$('#kpis').innerHTML = kpis.map(([b, s, bad]) => `<div class="kpi${bad ? ' alert' : ''}"><b>${b}</b><span>${esc(s)}</span></div>`).join('');
$('#notFinal').textContent = `Orders and doctor consultations for 4–13 Dec are still coming in; final around ${FD.settle}.`;
$('#cmpLine').textContent = `For comparison, ${D.compare_window} on the same data: ${lakh(TC.spend)} spend, ${int(TC.quiz_completed)} finished quizzes (${inr2(TC.cpl)} each), ${int(TC.dc_booked)} doctor consultations, ${TC.orders} orders (${inr(TC.cac)} per order).`;
const duelCard = (c, badge, win, stats) => `<button type="button" class="dc ${win ? 'win' : ''}" data-id="${esc(c.creative)}"><div class="ph">${c.thumb ? `<img src="${encodeURI(c.thumb)}" alt="${esc(c.name)}">` : ''}<span class="badge">${badge}</span></div><div class="tx"><h4>${esc(c.short)}</h4><div class="row2">${stats.map(([l, v, cl]) => `<div><small>${l}</small><b class="${cl || ''}">${v}</b></div>`).join('')}</div></div></button>`;
$('#duel').innerHTML = duelCard(QZ, 'Cheapest quiz', false, [['₹ per quiz', inr2(QZ.rs_per_quiz), 'g'], ['Per customer', QZ.cac ? inr(QZ.cac) : 'no orders'], ['Orders / 100 quizzes', (QZ.orders_per_lead * 100).toFixed(2)], ['Revenue per ₹1', Number(QZ.roas).toFixed(2)]])
  + (CU && CU.creative !== QZ.creative ? '<div class="vs">vs</div>'
  + duelCard(CU, 'Cheapest customer (5+ orders)', true, [['₹ per quiz', inr2(CU.rs_per_quiz)], ['Per customer', inr(CU.cac), 'g'], ['Orders / 100 quizzes', (CU.orders_per_lead * 100).toFixed(2), 'g'], ['Revenue per ₹1', Number(CU.roas).toFixed(2)]]) : '');

/* =================== 2. FINDINGS (round 4: from the deep checks; labels are the checks' own confidence) =================== */
const topShare = D.delivery.filter((d) => d.creative === TOPC.creative).sort((a, b) => a.week_start.localeCompare(b.week_start));
const shareTrend = (w) => { const v = w.map((d) => d.share), dn = v.every((x, i) => !i || x <= v[i - 1]), up = v.every((x, i) => !i || x >= v[i - 1]);
  const path = w.map((d) => `${pct(d.share, 1)} (week of ${fmtD(d.week_start)})`).join(' → ');
  if (w.length < 2) return `was ${path}`; return dn ? `fell: ${path}` : up ? `rose: ${path}` : `went ${path}`; };
const egMax = topShare.reduce((a, b) => (b.share > a.share ? b : a), topShare[0]);
/* small column chart for the finding cards: rows {label, v, hi} */
function miniCols(el, rows, fmt, label) {
  const W = el.clientWidth || 320, H = 112, m = {l: 6, r: 6, t: 16, b: 20};
  const svg = svgIn(el, W, H, label);
  const x = d3.scaleBand().domain(rows.map((r, i) => i)).range([m.l, W - m.r]).padding(.2);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.v) * 1.12]).range([H - m.b, m.t]);
  rows.forEach((r, i) => {
    const b = svg.append('rect').attr('x', x(i)).attr('width', x.bandwidth()).attr('rx', 3).attr('y', y(0)).attr('height', 0).style('fill', r.hi ? 'var(--bad)' : 'var(--accent)').style('opacity', r.hi ? .95 : .75);
    (reduce ? b : b.transition().duration(DUR).delay(i * 30)).attr('y', y(r.v)).attr('height', y(0) - y(r.v));
    if (i === 0 || i === rows.length - 1 || r.hi) svg.append('text').attr('x', x(i) + x.bandwidth() / 2).attr('y', y(r.v) - 4).attr('text-anchor', 'middle').attr('class', 'mono ink b').style('font-size', '10px').text(fmt(r.v));
    if (i === 0 || i === rows.length - 1) svg.append('text').attr('x', x(i) + x.bandwidth() / 2).attr('y', H - 5).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').text(r.label);
    svg.append('rect').attr('x', x(i)).attr('y', m.t).attr('width', x.bandwidth()).attr('height', H - m.b - m.t).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, r.label, [[label, fmt(r.v)], ...(r.extra || [])])).on('mouseleave', hideTip);
  });
}
const truths = [];
{ const A = FD.account;
  truths.push({t: `Cost per quiz doubled inside the window: ${inr(d0.cpq)} on ${fmtD(d0.date)}, ${inr(d1.cpq)} on ${fmtD(d1.date)}`, l: 'OBSERVED', big: `${inr2(d0.cpq)} → ${inr2(d1.cpq)} per quiz (Meta, quiz campaigns)`,
    p: `What changed in the account: on ${fmtD(A.egg_off_date)} the ${EGG.short} ad in the top-performing ad set was switched off; it had been bringing the cheapest quizzes, and spend moved to ads with dearer quizzes. Then came budget cuts and pauses on 11–12 Dec: budgets were cut on ${A.budget_cut_adsets} quiz ad sets, the 3 Uterus ad set and a group of test ads were switched off, and average daily spend in the quiz ad sets was ${inr(Math.abs(A.net_daily_spend_change))} lower on 12–13 Dec than on 4–11 Dec. The dates and costs are facts; that the switch-off drove the rise is a judgement (medium-high confidence). The rise shows in every placement and in both main age groups, so it is not a change in who saw the ads.`,
    n: `Meta spend and quiz results per day for the quiz campaigns, ${fmtD(d0.date)}–${fmtD(d1.date)}, and the account's change history (what changed, not who).`,
    mini: (el) => miniCols(el, dly.map((d) => ({label: fmtD(d.date), v: d.cpq, hi: d.date === A.egg_off_date || d.date >= '2026-12-11', extra: [['Spend', inr(d.spend)], ['Meta quizzes', int(d.quiz)]]})), inr, 'Meta ₹ per quiz'),
    btn: `Open ${EGG.short}`, act: () => select(EGG.creative, true)}); }
{ const ch = FD.cheap, s0 = ch.settled[0], s1 = ch.settled[1], r0 = wilsonJs(s0.orders, s0.quiz), r1 = wilsonJs(s1.orders, s1.quiz);
  truths.push({t: 'Cheaper quizzes bring fewer buyers per quiz', l: 'HIGH', big: `Rank correlation ${ch.rho_A.rho.toFixed(2)} and ${ch.rho_B.rho.toFixed(2)} in two periods`,
    p: `Across ads with ₹5k+ spend, the higher an ad's cost per quiz, the larger the share of its advisable quizzes that became orders: rank correlation ${ch.rho_A.rho.toFixed(2)} over ${ch.rho_A.n} ads in 1 Oct–18 Nov and ${ch.rho_B.rho.toFixed(2)} over ${ch.rho_B.n} ads in 19 Nov–13 Dec. In the settled weeks of 1 Oct–18 Nov, ${EGG.short} cost ${inr2(s0.cpq)} per quiz and ${pct(r0[0], 2)} of its quizzes ordered (${inr(s0.cpo)} per order); ${KIT.short} cost ${inr2(s1.cpq)} per quiz and ${pct(r1[0], 2)} ordered (${inr(s1.cpo)} per order). The pattern check rates this high confidence; it has not yet been re-checked independently.`,
    n: `${EGG.short}: ${pl(s0.orders, 'order')} from ${int(s0.quiz)} quizzes. ${KIT.short}: ${pl(s1.orders, 'order')} from ${int(s1.quiz)} quizzes (1 Oct–18 Nov).`,
    mini: (el) => ciBars(el, [{label: EGG.short, v: r0[0], lo: r0[1], hi: r0[2], color: 'var(--f1)', id: EGG.creative}, {label: KIT.short, v: r1[0], lo: r1[1], hi: r1[2], color: 'var(--good)', id: KIT.creative}], {fmt: (v) => pct(v, 2)}),
    btn: 'Rank ads by orders per quiz', act: () => { state.metric = 'opl'; state.view = 'list'; syncSegs(); renderExplorer(); go('#ads'); }}); }
{ const W = FD.nonadv_weeks, f = W[0], l = W[W.length - 1], ho = FD.held_order, ra = ho.adv[0] / ho.adv[1], rn = ho.nonadv[0] / ho.nonadv[1];
  truths.push({t: 'Most doctor consultations are booked by women the quiz marks non-advisable, and few of them buy', l: 'HIGH', big: `${pct(f.share)} → ${pct(l.share)} of bookings (weeks of ${fmtD(f.week)} → ${fmtD(l.week)})`,
    p: `Since the week of ${fmtD(f.week)}, women whose quiz result is non-advisable are sent to book a doctor consultation. Their share of bookings by week: ${W.map((w) => pct(w.share)).join(', ')}, so it is falling, not flat. After a doctor consultation that took place, ${pct(rn)} of non-advisable women ordered (${ho.nonadv[0]} of ${ho.nonadv[1]}) against ${pct(ra)} of advisable women (${ho.adv[0]} of ${ho.adv[1]}; visits up to 24 Nov). That is why doctor consultations grew far faster than orders. The numbers are checked; that a site change around 2 Nov caused it is a judgement.`,
    n: `Doctor consultation bookings from the quiz campaigns by week of the visit, split by quiz result.`,
    mini: (el) => miniCols(el, W.map((w) => ({label: fmtD(w.week), v: w.share, extra: [['Bookings that week', int(w.n)]]})), (v) => pct(v, 0), 'Non-advisable share of bookings'),
    btn: 'See the doctor consultations', act: () => go('#funnel')}); }
{ const L = FD.lead, r = L.rates.map((x) => wilsonJs(x.x, x.n)), s = L.share3, now = s['23 Nov-13 Dec'], bef = s['before 2 Nov'];
  truths.push({t: 'The longer the wait for a doctor consultation, the fewer women turn up', l: 'HIGH', big: `${pct(r[0][0])} turn up the same day vs ${pct(r[2][0])} at 3+ days`,
    p: `Non-advisable bookings from 2–22 Nov: ${pct(r[0][0])} turned up when the doctor consultation was the same day (${L.rates[0].x} of ${L.rates[0].n}), ${pct(r[1][0])} at 1–2 days (${L.rates[1].x} of ${L.rates[1].n}) and ${pct(r[2][0])} at 3+ days (${L.rates[2].x} of ${L.rates[2].n}). Now almost every booking is 3+ days out: ${pct(now[0] / now[1], 0)} of bookings from 23 Nov–13 Dec that have taken place or been missed, against ${pct(bef[0] / bef[1], 0)} before 2 Nov. The link is strong; that the wait itself causes the no-shows is not proven.`,
    n: `Bookings that have taken place or been missed.`,
    mini: (el) => ciBars(el, L.rates.map((x, i) => ({label: ['Same day', '1–2 days', '3+ days'][i], v: r[i][0], lo: r[i][1], hi: r[i][2], color: i === 2 ? 'var(--bad)' : 'var(--good)'})), {fmt: (v) => pct(v, 0), max: 1}),
    btn: 'See the sales funnel', act: () => go('#funnel')}); }
{ const W = FD.wear, k = W[0], M = FD.wear_model, byS = (cr) => (findC(cr) || {short: cr}).short;
  truths.push({t: 'The biggest AI videos wear out as Meta shows them more', l: 'HIGH', big: `${byS(k.creative)}: ${inr2(k.base)} → ${inr2(k.recent)} per quiz`,
    p: `First two active weeks vs last two (Meta quizzes): ${W.map((w) => `${byS(w.creative)} ${inr2(w.base)} → ${inr2(w.recent)} per quiz, link clicks per impression ${w.ctr_base.toFixed(2)}% → ${w.ctr_recent.toFixed(2)}%`).join('; ')}. Frequency stayed low, so the wear shows as fewer clicks, not as the same women seeing the ad too often. The pattern check adds that for ${M.n_up} of ${M.n} creatives over ₹20k, cost per quiz rose ${Math.round(M.lo)}–${Math.round(M.hi)}% each time their total impressions doubled (not yet re-checked independently).`,
    n: `Weekly Meta delivery per creative since its first spend; weeks with ₹2,000+ spend.`,
    mini: (el) => ciBars(el, W.slice(0, 2).flatMap((w) => [{label: `${byS(w.creative)}: first`, v: w.base, color: 'var(--good)'}, {label: `${byS(w.creative)}: latest`, v: w.recent, color: 'var(--bad)'}]), {fmt: inr2}),
    btn: `Open ${byS(k.creative)}`, act: () => select(k.creative, true)}); }
$('#truthlist').innerHTML = truths.map((x, i) => `<article class="truth" id="truth${i + 1}"><span class="n">${i + 1}</span><h3>${esc(x.t)}</h3><div><span class="lab ${x.l}">${LABTXT[x.l] || x.l.toLowerCase()}</span></div><div class="big">${esc(x.big)}</div><div class="mini chart" id="mini${i}"></div><p>${esc(x.p)}</p><p class="basis">Based on: ${esc(x.n)}</p><button type="button" class="show" data-t="${i}">${esc(x.btn)}</button></article>`).join('');
document.querySelectorAll('#truthlist .show').forEach((b) => b.addEventListener('click', () => truths[+b.dataset.t].act()));
{ const e = FD.engmix; $('#notyet').textContent = `Not a finding yet: language. Every voiced video is Hinglish, so "Hindi vs English" can't be tested; the old Hindi-vs-English gap was really videos vs statics. Among voiced videos, those with more English words turned more quizzes into orders (${e.A[0].toFixed(2)}% vs ${e.A[1].toFixed(2)}% in 1 Oct–18 Nov, ${e.B[0].toFixed(2)}% vs ${e.B[1].toFixed(2)}% after), but one ad carries the light-English group, so this is medium confidence at best. Test T2 below would settle it.`; }
const renderMinis = () => truths.forEach((x, i) => x.mini($('#mini' + i)));

/* =================== 3. WHAT TO DO =================== */
const affordable = D.ab.filter((a) => a.affordable === 'yes');
const HYP = {T1: 'A symptom call-out opening stops more women than a talking-organ opening', T2: 'Heavy English mix gets quizzes as cheaply as light English mix (same AI script, one ad set)', T3: 'Asking for the quiz at about 15 s instead of about 30 s makes more quiz-takers buy', T4: 'Same test as T3, but only detecting a doubling (a larger effect, so it needs fewer quizzes)', T5: 'A kit or shop end card lowers cost per order against a quiz-only end card', T6: 'Same test as T5, but only detecting half the cost per order (a larger effect)', T7: 'Same-day doctor consultation slots double the telesales sales per doctor consultation (an ops change: no new ad spend needed if ops alternates days)'};
const tid = (a) => (String(a.test).match(/^T\d+/) || [''])[0];
const testHyp = D.ab.map((a) => HYP[tid(a)] || a.test);
{ const L = FD.lead, r = L.rates.map((x) => x.x / x.n), now = L.share3['23 Nov-13 Dec'], q = FD.quizdrop, rp = FD.report_adv, k = FD.wear[0];
  const dos = [['k2', 'Meta setup', 'Rank and scale ads on orders per quiz and cost per order, not on cost per quiz.', `Cheaper quizzes brought fewer buyers in both periods checked (finding 2). Here, ${QZ.short} (cheapest quiz) turned ${pct(QZ.orders_per_lead, 2)} of its quizzes into orders vs ${pct(allOpl, 2)} for all ${pl(NC, 'ad')}. Sending doctor consultation-booked or order events to Meta would let delivery learn buyers instead of quiz takers.`, '#ads', 'Rank ads by orders per quiz'],
    ['k3', 'Sales ops', 'Offer doctor consultation slots sooner.', `${pct(r[0], 0)} of women turned up for a same-day doctor consultation vs ${pct(r[2], 0)} for one 3+ days out, and ${pct(now[0] / now[1], 0)} of recent bookings are 3+ days out. Test same-day slots (T7) before changing everything.`, '#tests', 'See test T7'],
    ['k4', 'Website', 'Find out why women stop at the last two quiz questions.', `${int(q.total)} women submitted the quiz but never got a result; ${pct((q.q13 + q.q14) / q.total, 1)} of them stopped at question 13 or 14. The share of advisable quiz completions that reached their report fell from about ${Math.round(Math.max(...rp.first))}% in early October to ${Math.min(...rp.last6).toFixed(1)}–${Math.max(...rp.last6).toFixed(1)}% in the weeks from 2 Nov. The cause is not known: a job for the tech team.`, '#funnel', 'See the funnel'],
    ['k2', 'Creative', `Refresh ${(findC(k.creative) || {short: ''}).short} and the other big AI videos before giving them more budget.`, `${(findC(k.creative) || {short: ''}).short} now costs ${inr2(k.recent)} per quiz against ${inr2(k.base)} in its first weeks, and it is still the biggest spender. Its cost rises with total impressions, not with how often the same women see it (finding 5).`, '#ads', 'Open the ad explorer'],
    ['k3', 'Testing', `${affordable.length} of ${D.ab.length} tests fit a ₹3 lakh budget at this window's rates.`, affordable.map((a) => `${tid(a)}: ${testHyp[D.ab.indexOf(a)]} (${inr(a.budget_rs)})`).join('; ') + '.', '#tests', 'See all tests']];
  $('#dos').innerHTML = dos.map(([kk, eb, b, p, href, l]) => `<div class="do ${kk}"><span class="k">${eb}</span><b>${esc(b)}</b><p>${esc(p)}</p><a href="${href}">${l} →</a></div>`).join(''); }

/* =================== 4. AD EXPLORER =================== */
const METRICS = {
  cac: {label: 'Cost per customer', get: (c) => num(c.cac), fmt: inr, asc: true, sub: (c) => `${pl(c.orders,'order')} · ${inr2(c.rs_per_quiz)}/quiz`},
  opl: {label: 'Orders per 100 quizzes', get: (c) => c.orders_per_lead * 100, fmt: (v) => v.toFixed(2), asc: false, sub: (c) => `${c.orders} of ${int(c.quiz_completes)} quizzes`},
  rpq: {label: '₹ per quiz', get: (c) => c.rs_per_quiz, fmt: inr2, asc: true, sub: (c) => `${int(c.quiz_completes)} quizzes · ${c.cac ? inr(c.cac) + '/cust.' : 'no orders'}`},
  spend: {label: 'Spend', get: (c) => c.spend, fmt: inr, asc: false, sub: (c) => `${pl(c.orders,'order')} · ${pct(c.spend / T.spend, 1)} of spend`},
  hook: {label: 'Stop-scroll rate', get: (c) => num(c.hook_rate), fmt: (v) => pct(v), asc: false, sub: (c) => c.hook_rate == null ? (c.type === 'video' ? 'shared ad set: not shown' : 'static, no video plays') : `hold ${pct(c.hold_rate, 0)}`}
};
const SHOW = {all: ['All', () => true], video: ['Videos', (c) => c.type === 'video'], static: ['Statics', (c) => c.type === 'static'], rel: ['10+ orders', (c) => c.reliable]};
const VIEWS = {list: 'Ranked list', map: 'Quiz cost vs customer cost', flip: 'Rank flip'};
const seg = (el, opts, cur, on) => { el.innerHTML = ''; Object.entries(opts).forEach(([k, l]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = Array.isArray(l) ? l[0] : (l.label || l); b.setAttribute('aria-pressed', String(k === cur())); b.addEventListener('click', () => { on(k); el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); el.appendChild(b); }); };
const syncSegs = () => { seg($('#viewSeg'), VIEWS, () => state.view, (k) => { state.view = k; renderExplorer(); }); seg($('#metricSeg'), METRICS, () => state.metric, (k) => { state.metric = k; state.view = 'list'; syncSegs(); renderExplorer(); }); seg($('#showSeg'), SHOW, () => state.show, (k) => { state.show = k; renderExplorer(); }); };
$('#fmtLegend').innerHTML = FKEYS.map((f) => `<span><i class="dot" style="background:${fcol(f)}"></i>${FMT[f]}</span>`).join('') + '<span class="pill rel">10+ orders</span><span class="muted">= enough orders to judge alone</span>';
const shown = () => C.filter(SHOW[state.show][1]);

function renderExplorer() {
  const box = $('#exView');
  $('#metricSeg').parentElement.style.display = state.view === 'list' ? '' : 'none';
  if (state.view === 'list') renderList(box); else if (state.view === 'map') renderMap(box); else renderFlip(box);
  paint();
}
function renderList(box) {
  const m = METRICS[state.metric];
  const list = shown().sort((a, b) => { const va = m.get(a), vb = m.get(b); if (va == null) return 1; if (vb == null) return -1; return m.asc ? va - vb : vb - va; });
  const max = d3.max(list, (c) => m.get(c)) || 1;
  const prev = new Map([...box.querySelectorAll('.fill')].map((f) => [f.dataset.n, f.style.width]));
  const lead = list.find((c) => m.get(c) != null), nRelL = list.filter((c) => c.reliable).length;
  box.innerHTML = `<h3 class="take" style="margin-bottom:4px">${lead ? `${esc(lead.name)} is first on ${esc(m.label.toLowerCase())}: ${m.fmt(m.get(lead))}` : ''}</h3><p class="how" style="margin-bottom:10px">Each row is one ad; the bar shows its ${esc(m.label.toLowerCase())}. Ads marked "10+ orders" (${nRelL} here) have enough sales to judge alone. Click a row to open it on the right.</p><p class="note" style="margin-bottom:8px">${m.asc ? 'Lowest first' : 'Highest first'} · ${pl(list.length,'ad')} · bar length = ${esc(m.label.toLowerCase())}</p><div class="lb">` + list.map((c, i) => {
    const v = m.get(c);
    return `<button type="button" class="row" data-id="${esc(c.creative)}" aria-current="${c.creative === state.sel}"><span class="rk">${v == null ? '–' : i + 1}</span>${c.thumb ? `<img class="th" src="${encodeURI(c.thumb)}" alt="" loading="lazy">` : '<span class="th"></span>'}<span class="who"><b>${esc(c.name)}</b><small><i class="dot" style="background:${fcol(c.format)}"></i>${fmtName(c.format)}${c.reliable ? '<span class="pill rel">10+ orders</span>' : ''}</small></span><span class="meter"><span class="v">${v == null ? (state.metric === 'cac' ? 'no orders' : '—') : m.fmt(v)}</span><span class="track"><span class="fill" data-n="${esc(c.creative)}" style="display:block;width:${prev.get(c.creative) || '0%'};background:${fcol(c.format)}" data-w="${v == null ? 0 : Math.max(2, v / max * 100)}"></span></span><span class="s">${esc(m.sub(c))}</span></span></button>`;
  }).join('') + '</div>';
  requestAnimationFrame(() => box.querySelectorAll('.fill').forEach((f) => { f.style.width = f.dataset.w + '%'; }));
}
function renderMap(box) {
  box.innerHTML = '<p class="note" style="margin-bottom:8px">Each bubble is one ad, sized by spend. Dashed lines = all-campaign averages. Bottom-left is where you want to be. Ads with no orders sit on the top line.</p><div class="chart" id="mapc"></div>';
  const el = $('#mapc'), list = shown(), W = el.clientWidth || 600, H = Math.max(340, Math.min(470, W * .78)), m = {t: 30, r: 16, b: 40, l: 64};
  const svg = svgIn(el, W, H, 'Each ad: cost per quiz against cost per customer');
  const x = d3.scaleLog().domain([10, d3.max(C, (c) => c.rs_per_quiz) * 1.2]).range([m.l, W - m.r]);
  const ytop = Math.ceil(d3.max(C, (c) => num(c.cac) || 0) * 1.08 / 2500) * 2500;
  const y = d3.scaleLinear().domain([0, ytop]).range([H - m.b, m.t]);
  const r = d3.scaleSqrt().domain([0, d3.max(C, (c) => c.spend)]).range([3, Math.min(30, W / 22)]);
  y.ticks(5).forEach((v) => { svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', 'var(--line)'); svg.append('text').attr('x', m.l - 8).attr('y', y(v)).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').text(inr(v)); });
  [10, 20, 50, 100, 200].filter((v) => v <= x.domain()[1]).forEach((v) => svg.append('text').attr('x', x(v)).attr('y', H - m.b + 18).attr('text-anchor', 'middle').attr('class', 'mono').text('₹' + v));
  svg.append('text').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end').text('₹ per quiz (log scale) →');
  svg.append('text').attr('x', m.l).attr('y', 10).text('↑ Cost per customer');
  const qx = x(T.cpl), qy = y(T.cac);
  svg.append('line').attr('x1', qx).attr('x2', qx).attr('y1', m.t - 10).attr('y2', H - m.b).style('stroke', 'var(--muted)').style('stroke-dasharray', '3 4');
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', qy).attr('y2', qy).style('stroke', 'var(--muted)').style('stroke-dasharray', '3 4');
  svg.append('text').attr('x', qx + 4).attr('y', H - m.b - 6).attr('class', 'mono').style('font-size', '10px').text(`avg ${inr2(T.cpl)}`);
  svg.append('text').attr('x', W - m.r).attr('y', qy - 6).attr('text-anchor', 'end').attr('class', 'mono').style('font-size', '10px').text(`avg ${inr(T.cac)}`);
  const corner = (tx, xx, yy, anchor, col) => svg.append('text').attr('x', xx).attr('y', yy).attr('text-anchor', anchor).style('font-size', '10.5px').style('font-weight', 600).style('fill', col).text(tx);
  corner('Cheap quiz, cheap customer', m.l + 6, H - m.b - 22, 'start', 'var(--good)');
  corner('Costly quiz, costly customer', W - m.r - 4, m.t + 12, 'end', 'var(--bad)');
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', m.t - 12).attr('y2', m.t - 12).style('stroke', 'var(--line)');
  svg.append('text').attr('x', W - m.r).attr('y', m.t - 16).attr('text-anchor', 'end').attr('class', 'mono').style('font-size', '10px').text('no orders');
  const pts = svg.append('g').selectAll('g').data([...list].sort((a, b) => b.spend - a.spend)).join('g').attr('data-id', (c) => c.creative).style('cursor', 'pointer');
  pts.append('circle').attr('cx', (c) => x(c.rs_per_quiz)).attr('cy', (c) => c.cac ? y(c.cac) : m.t - 12).attr('r', 0)
    .style('fill', (c) => c.cac ? fcol(c.format) : 'var(--surface)').style('fill-opacity', (c) => c.reliable ? .85 : .4).style('stroke', (c) => fcol(c.format)).style('stroke-width', 1.3)
    .call((s) => grow(s, 'r', (c) => c.cac ? r(c.spend) : 5));
  pts.filter((c) => c.cac && (c.reliable || c.creative === state.sel)).append('text').attr('x', (c) => x(c.rs_per_quiz) + (x(c.rs_per_quiz) > W * .7 ? -r(c.spend) - 5 : r(c.spend) + 5)).attr('y', (c) => y(c.cac)).attr('dy', '.35em')
    .attr('text-anchor', (c) => x(c.rs_per_quiz) > W * .7 ? 'end' : 'start').attr('class', 'ink b').style('pointer-events', 'none').text((c) => c.short);
  bindTip(pts, (c) => [c.name, adTip(c), c.reliable ? '10+ orders' : 'Under 10 orders: noisy']);
}
function renderFlip(box) {
  box.innerHTML = '<p class="note" style="margin-bottom:8px">Left: rank by ₹ per quiz. Right: rank by cost per customer. A line that rises sells better than its quiz cost suggests. Thick = 10+ orders.</p><div class="chart" id="flipc"></div>';
  const el = $('#flipc'), list = shown(), W = el.clientWidth || 600, rowH = 23, H = C.length * rowH + 26;
  const lw = Math.min(170, d3.max(C, (c) => measure(c.short + '  20', 12, 600)) + 8), x0 = lw, x1 = W - lw;
  const y = (k) => 22 + (k - .5) * rowH;
  const svg = svgIn(el, W, H, 'Rank by cost per quiz on the left, by cost per customer on the right');
  svg.append('text').attr('x', x0).attr('y', 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text('QUIZ COST');
  svg.append('text').attr('x', x1).attr('y', 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text('CUSTOMER COST');
  const gs = svg.selectAll('g.l').data([...list].sort((a, b) => a.reliable - b.reliable)).join('g').attr('class', 'l').attr('data-id', (c) => c.creative).style('cursor', 'pointer');
  const path = (c) => { const a = y(c.rank_rs_per_quiz), b = y(c.rank_cac), mx = (x0 + x1) / 2; return `M${x0},${a} C${mx},${a} ${mx},${b} ${x1},${b}`; };
  const p = gs.append('path').attr('d', path).style('fill', 'none').style('stroke', (c) => fcol(c.format)).style('stroke-width', (c) => c.reliable ? 3 : 1.2).style('stroke-opacity', (c) => c.reliable ? 1 : .5);
  if (!reduce) p.each(function () { const L = this.getTotalLength(); d3.select(this).attr('stroke-dasharray', L).attr('stroke-dashoffset', L).transition().duration(900).delay((d, i) => i * 25).attr('stroke-dashoffset', 0); });
  gs.append('path').attr('d', path).style('fill', 'none').style('stroke', 'transparent').style('stroke-width', 12);
  gs.append('circle').attr('cx', x0).attr('cy', (c) => y(c.rank_rs_per_quiz)).attr('r', (c) => c.reliable ? 4 : 2.5).style('fill', (c) => fcol(c.format));
  gs.append('circle').attr('cx', x1).attr('cy', (c) => y(c.rank_cac)).attr('r', (c) => c.reliable ? 4 : 2.5).style('fill', (c) => fcol(c.format));
  gs.append('text').attr('x', x0 - 8).attr('y', (c) => y(c.rank_rs_per_quiz)).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', (c) => c.reliable ? 'ink b' : '').text((c) => `${c.short}  ${c.rank_rs_per_quiz}`);
  gs.append('text').attr('x', x1 + 8).attr('y', (c) => y(c.rank_cac)).attr('dy', '.35em').attr('class', (c) => c.reliable ? 'ink b' : '').text((c) => `${c.rank_cac}  ${c.short}`);
  bindTip(gs, (c) => [c.name, [[`Quiz rank → customer rank`, `${c.rank_rs_per_quiz} → ${c.rank_cac}`], ...adTip(c)]]);
}

/* Detail panel */
/* POST-AUDIT public write-up text (same rule on both pages). Write-ups were written for different windows and definitions, so NO numbers
   from them are shown: sections with metrics (header, Meta numbers, retention, funnel, files, transcript, tags, notes) are dropped, and any other
   line carrying a metric (rates, reach, plays, spend, ₹, per quiz, orders, sessions, %, wpm, loudness, colour shares, medians, ranks) is dropped.
   Story, hook, timeline, structure, colour words and distinctness stay. The page's own tags (from the data) are shown elsewhere.
   "round-N X" becomes the ad's display name only for a CamelCase ad token that matches exactly one creative; anything else with a round is dropped. */
const WU_SEC_DROP = /^(header|meta\b|meta numbers|retention|funnel|derived|files?\b|file \(|transcript|tags|notes?\b|against round|open$|audio$)/i;
const WU_LINE_DROP = /BigQuery|export|pulled|\bround[ -]?\d|\bround\d\/|^\W*(Sources?|Files?( used)?|Notes?)\b|blended|video_scope|data\/processed|feature_matrix|creative_meta|ad-assets|downloads\.csv|instagram|yt-dlp|asset sheet|Source caveat|per_second|frames\/|sheet\.jpg|user-details|pending|tags\.json|repo as of|scripts\/|\bhook rate|\bhold rate|\breach\b|\bp(25|50|75|95|100)\b|thruplay|3[ -]?s(econd)? plays?|impressions|\bspend\b|₹|\bRs\.?\s?\d|per quiz|quiz_completed|\bCAC\b|ROAS|\bsessions?\b|\bCTR\b|\bCPM\b|\bwpm\b|words per min|LUFS|loudness|warm share|red\/pink|warm_share|\bmedian\b|tertile|\branks?\b|\branked\b|\bbatch\b|\b(lowest|highest|fastest|slowest|longest|shortest) (of|in)\b|frame_diff|my arithmetic|gloss mine|spearman|\borders?\b|\d+(\.\d+)?\s?%|\d+ doctor consultations|consult(s|ations)? booked|cuts? per|\d+ cuts\b|\b0\.\d{2,}|^\W*Labels:|analysed so far|Transcript quotes|transcript output|not validated|\bMCP\b|silent_seconds|\bsilences?\b/i;
const WU_INTERNAL = /BigQuery|export|pulled|\bround[ -]?\d|blended|video_scope|data\/processed|feature_matrix|ad-assets|instagram|yt-dlp|asset sheet|tags\.json|repo as of|scripts\/|my arithmetic|gloss mine|\bMCP\b/i;
const wuTok = (t, C) => { if (!/^[A-Z][a-z0-9]+[A-Z]/.test(t)) return null; const hit = C.filter((x) => x.creative.split(/[_\-.]+/).some((g) => g.toLowerCase() === t.toLowerCase())); return hit.length === 1 ? hit[0].name : null; };
const wuLine = (l, reel) => { let x = l.replace(/\s*\[(?:O|J|OBSERVED|JUDGED)\b[^\]]*\]/g, '').replace(/\s*\((?:OBSERVED|JUDGED)\b[^)]*\)/g, '')
  .replace(/\s*\([^()]*\b(?:Whisper|regex|contact sheet|CSV|gloss mine|my arithmetic)\b[^()]*\)/gi, '')
  .replace(/`[^`]*`/g, (m) => /[\/.]|_/.test(m) ? '' : m).replace(/[\w.\/<>*-]+\.(csv|txt|jpg|md|tsx|mp4|json|py)\b/g, '')
  .replace(/\bWhisper\b/gi, 'transcript').replace(/\b(codebook )?regex\b/gi, 'word match').replace(/\bcontact sheet\b/gi, 'frames').replace(/\bCSV\b/g, '')
  .replace(/\bdossier\b/gi, 'write-up').replace(/\bquiz_completed\b/g, 'quiz').replace(/\(from\s*,\s*/g, '(').replace(/\(\s*[,;:]?\s*\)/g, '').replace(/[ \t]{2,}/g, ' ')
  ; return docCons(reel ? x.replace(/\breels?\b/gi, 'video') : x); };
/* "consult" -> "doctor consultation" only in our own English prose: never inside quotes or non-Latin script, no "doctor doctor consultation" */
const docCons = (x) => String(x).split(/("[^"\n]*"|“[^”\n]*”)/).map((seg, i) => (i % 2 || /[ऀ-ॿ]/.test(seg)) ? seg : seg
  .replace(/\b([Cc])onsult(?= (?:a|an|the|with|your|our|their|her) )/g, (m, c0) => c0 === 'C' ? 'Speak to' : 'speak to')
  .replace(/\b([Dd]octor(?:'s)? |[Dd]octors )?([Cc])onsult(s)?\b(?!ation|ing|ed)/g, (m, dr, c0, pl) => `${dr ? dr.trim() + ' ' : (c0 === 'C' ? 'Doctor ' : 'doctor ')}consultation${pl || ''}`)).join('');
function wuPublic(md, c, C) {
  const reel = !!(c && c.asset_note);
  let s = String(md || '').replace(/\bround[- ]?\d\s+([A-Za-z][A-Za-z0-9]+)/gi, (m, t) => { const n = wuTok(t, C); return n || m; });
  const parts = s.split(/\n(?=## )/), out = [];
  parts.forEach((p, i) => {
    const head = (p.match(/^## (?:\d+\.\s*)?(.*)/) || [])[1];
    if (head != null && WU_SEC_DROP.test(head.trim())) return;
    const L = p.split('\n'), keep = [];
    L.forEach((l, j) => {
      if (/^# /.test(l)) return;                                                   // raw-name title: replaced below
      const tbl = /^\s*\|/.test(l), sep = /^\s*\|[\s:|-]+\|\s*$/.test(l), hdr = tbl && j + 1 < L.length && /^\s*\|[\s:|-]+\|\s*$/.test(L[j + 1]);
      if (sep || hdr || /^## /.test(l)) { keep.push(wuLine(l, reel)); return; }
      const story = /^\s*-\s*\**\s*(Hook|Narrative arc|Arc|Headline|CTA)\b/.test(l);  // story lines keep ad claims (e.g. a % the ad says); internal words still go
      if (story ? WU_INTERNAL.test(l) : WU_LINE_DROP.test(l)) return;
      keep.push(wuLine(l, reel));
    });
    out.push(keep.join('\n'));
  });
  /* drop tables left with a header only */
  const LL = out.join('\n').split('\n'), isT = (l) => /^\s*\|/.test(l || ''), isS = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l || '');
  const fin = LL.filter((l, k) => !((isT(l) && !isS(l) && isS(LL[k + 1]) && !isT(LL[k + 2])) || (isS(l) && isT(LL[k - 1]) && !isT(LL[k + 1]))));
  const txt = fin.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return `# ${c ? c.name : ''}\n\n` + txt;
}
const cleanTxt = (s) => s.replace(/\s*\[(?:O|J|OBSERVED|JUDGED)\b[^\]]*\]/g, '').replace(/\s*Hook type = [^.;]*[.;]?/g, '').replace(/\s*Type \*\*[^*]+\*\*[^.]*\./g, '').replace(/\*\*/g, '').replace(/`/g, '').trim();
const clip = (s, n = 300) => { const t = s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n)) + '…'; return t.charAt(0).toUpperCase() + t.slice(1); };
function storyOf(c) {
  const md = wuPublic(c.dossier, c, C);
  const sec = (md.match(/## \d+\. Story\n([\s\S]*?)(?=\n## )/) || [])[1];
  const out = [];
  if (sec) {
    const h = sec.match(/^- \*{0,2}Hook[^:]*:\*{0,2}\s*(.+)$/m), a = sec.match(/^- \*{0,2}(?:Narrative arc|Arc)[^:]*:\*{0,2}\s*(.+)$/m);
    if (h) out.push(['Hook', clip(cleanTxt(h[1]))]);
    if (a) out.push(['Story', clip(cleanTxt(a[1]), 360)]);
  } else {
    const h = md.match(/^- Headline:\s*(.+)$/m), cta = md.match(/^- CTA:\s*(.+)$/m);
    if (h) out.push(['Headline', clip(cleanTxt(h[1]))]);
    if (cta) out.push(['Ask', clip(cleanTxt(cta[1]))]);
  }
  return out;
}
const ADTYPE = {'Serious Seeker': 'costlier quizzes, but more of its quiz-takers buy', 'Cheap Crowd': 'cheap quizzes, few buyers', 'Self-Buyer': 'most buyers pay online themselves', 'Slow Burner': 'women first see it, then buy on a later visit', 'Wrong Promise': 'many doctor consultations, few sales', 'Clickbait': 'stops many people, few finish the quiz', 'None of the six': 'no clear pattern', 'Unclassified (<5 orders)': 'too few orders to group'};
const adTypeText = (t) => String(t || '').split(' + ').map((x) => ADTYPE[x] ? `${x.replace(' (<5 orders)', '')}: ${ADTYPE[x]}` : x).join(' · ');
const WIN = ['Start → ¼ way', '¼ → ½ way', '½ → ¾ way', '¾ → 95%', 'Last 5%'];
const PTS = ['3 s play', 'p25', 'p50', 'p75', 'p95', 'p100'];
const momentsOf = (c) => { const md = c.dossier || '', out = {}; PTS.forEach((k, i) => { const re = new RegExp('^\\| ' + k + ' \\| ([^|]+) \\|[^|]*\\|[^|]*\\| ([^|]+) \\|', 'm'); const m = md.match(re);
  const fallback = [3, .25, .5, .75, .95, 1][i] * (i ? (c.seconds || 0) : 1);
  if (m) { const sec = parseFloat(m[1].replace(/[^0-9.]/g, '')); let w = cleanTxt(m[2]).split(';')[0].trim(); w = w.length > 95 ? w.slice(0, w.lastIndexOf(' ', 95)) + '…' : w; out[k] = {sec: Number.isFinite(sec) ? sec : fallback, what: w}; }
  else out[k] = {sec: fallback, what: ''}; }); return out; };
const winOf = (c, i) => { const mo = momentsOf(c), a = mo[PTS[i]], b = mo[PTS[i + 1]]; return {a: Math.round(a.sec), b: Math.round(b.sec), what: b.what}; };
function renderDetail() {
  const c = byId.get(state.sel), el = $('#detail');
  const rq = c.rank_rs_per_quiz, rc = c.rank_cac, mv = rq - rc;
  const verdict = c.reliable
    ? `<b>#${rq}</b> on quiz cost → <b>#${rc}</b> on cost per customer${mv ? ` (${mv > 0 ? 'up' : 'down'} ${Math.abs(mv)})` : ''}. Turns <b>${pct(c.orders_per_lead, 2)}</b> of quizzes into orders, against ${pct(allOpl, 2)} for all ${pl(NC,'ad')}.`
    : `<b>Under 10 orders</b> (${c.orders}), so its cost per customer is too noisy to judge alone.`;
  const tags = [c.sales_campaign ? 'sales campaign' : null, c.format ? FMT[c.format] : 'not tagged yet', c.language, c.hook_type ? String(c.hook_type).replace(/_/g, ' ') + ' opening' : null, c.framing ? (c.framing === 'mixed' ? 'problem + way out' : c.framing + '-first') : null, c.seconds ? Math.round(c.seconds) + ' s' : (c.type === 'static' ? 'static' : 'no video file analysed')].filter((t) => t && !/^none|undefined/.test(t));
  const k = (l, v, e) => `<div><small>${l}</small><b>${v}</b>${e ? `<em>${e}</em>` : ''}</div>`;
  const story = storyOf(c);
  el.innerHTML = `
  <div class="dmedia"><div class="stage">${c.video ? `<video src="${encodeURI(c.video)}" poster="${encodeURI(c.poster || '')}" controls playsinline preload="none" aria-label="${esc(c.name)}"></video>` : c.thumb ? `<img class="contain" src="${encodeURI(c.thumb)}" alt="${esc(c.name)}">` : '<p class="note" style="padding:16px">No media file in this folder for this ad.</p>'}</div>
    <div class="dmeta"><span class="eyebrow" title="Ad group, computed for ${esc(D.window)}">${esc(adTypeText(c.ad_type))}</span><h3>${esc(c.name)}</h3><div class="tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div><div class="verdict">${verdict}</div></div></div>
  <div class="dk">${k('Spend', inr(c.spend), pct(c.spend / T.spend, 1) + ' of all')}${k('₹ per quiz', inr2(c.rs_per_quiz), int(c.quiz_completes) + ' quizzes')}${k('Orders', c.orders, `${c.web_orders} web · ${c.crm_orders} tele`)}${k('Per customer', c.cac ? inr(c.cac) : '—', c.cac ? `${inr(c.cac_lo)}–${c.cac_hi === 'inf' ? '∞' : inr(c.cac_hi)}` : 'no orders')}
    ${k('Revenue / ₹1', Number(c.roas).toFixed(2))}${k('Stop scrolling', c.hook_rate == null && c.type === 'video' ? '<span title="shared ad set">—</span>' : pct(c.hook_rate), c.hook_rate == null ? (c.type === 'video' ? 'shared ad set' : 'static image') : 'own ad set · all ' + pct(allHook))}${k('Watch 15 s+', c.hold_rate == null && c.type === 'video' ? '<span title="shared ad set">—</span>' : pct(c.hold_rate), c.hold_rate == null ? (c.type === 'video' ? 'shared ad set' : '') : 'of those who stopped')}${k('Doctor consultations', int(c.consults), pct(c.consult_rate) + ' of quizzes')}</div>
  ${story.length ? `<div class="dsec"><h4>What the ad does</h4><div class="story">${story.map(([a, b]) => `<div><span>${a}</span><p>${esc(b)}</p></div>`).join('')}</div><button class="linkbtn" type="button" id="openDossier">Read the full second-by-second breakdown →</button></div>` : ''}
  <div class="dsec"><h4>How far women get after seeing this ad</h4><p class="how">Each row is a step. The coloured bar is this ad, the black tick is all ${pl(NC,'ad')} together; the % is the share who made it from the step before. Green/red = 20%+ better/worse than all ads.</p><div class="legendE"><span><i class="dot" style="background:${fcol(c.format)}"></i>This ad</span><span><i class="dot" style="background:var(--ink);border-radius:1px;width:2px;height:12px"></i>All ${pl(NC,'ad')}</span><span>green/red = 20%+ better/worse</span></div><div class="chart" id="dFunnel"></div><p class="note">Ads started on different days inside ${esc(D.window)}.</p></div>
  ${c.drops && c.type === 'video' && c.seconds && c.drops.slice(1).every((v) => v != null) ? `<div class="dsec"><h4>Where viewers stop watching</h4><p class="how">Each bar is a stretch of the video (Meta only reports viewers at 25/50/75/95/100%). Bar height = share of viewers lost in that stretch. The first bar starts from the ad-set 3-second rate, which blends ads that share the ad set. The highlighted label is the biggest drop in the middle of the video.</p><div class="chart" id="dDrops"></div><p class="note">${c.quiz_second && c.quiz_second !== 'none' ? `Quiz first asked at ${Math.round(c.quiz_second)} s` : 'Quiz never spoken'}${c.brand_visual_second != null ? `; brand first on screen at ${Math.round(c.brand_visual_second)} s` : ''} of ${Math.round(c.seconds)} s.</p></div>` : ''}
  ${c.seconds_data ? `<div class="dsec"><h4>How warm the video looks</h4><p class="how">Each thin slice is one second of the video; darker = more of the screen is red or pink in that second. ▼ = when the quiz is first said. See the colour chart below for how this compares across videos.</p><div class="chart" id="dStrip"></div></div>` : ''}`;
  const od = $('#openDossier'); if (od) od.addEventListener('click', () => openModal(c));
  requestAnimationFrame(() => { detailFunnel(c); if ($('#dDrops')) detailDrops(c); if ($('#dStrip')) strip($('#dStrip'), c, true); });
}
function detailFunnel(c) {
  const el = $('#dFunnel'); const steps = [['Clicked the ad', 'outbound', 'impressions'], ['Reached the site', 'sessions', 'outbound'], ['Started the quiz', 'quiz_starts', 'sessions'], ['Finished the quiz', 'quiz_completes', 'quiz_starts'], ['Booked a doctor consultation', 'consults', 'quiz_completes'], ['Ordered (of quizzes)', 'orders', 'quiz_completes']];
  const rows = steps.map(([l, a, b]) => ({l, v: c[b] ? c[a] / c[b] : null, base: P[a] / P[b], a: c[a], b: c[b]}));
  const W = el.clientWidth || 360, lw = Math.min(W * .45, d3.max(rows, (r) => measure(r.l, 11.5, 400)) + 10), rw = 58, rowH = 26, H = rows.length * rowH;
  const svg = svgIn(el, W, H, `Funnel for ${c.name} against all ${pl(NC,'ad')}`);
  rows.forEach((r, i) => {
    const y = i * rowH, mx = Math.max(r.v || 0, r.base) * 1.25, x = d3.scaleLinear().domain([0, mx]).range([lw, W - rw]);
    const cls = r.v == null ? 'var(--muted)' : r.v >= r.base * 1.2 ? 'var(--good)' : r.v <= r.base * .8 ? 'var(--bad)' : 'var(--ink)';
    const gg = svg.append('g');
    gg.append('text').attr('x', 0).attr('y', y + 11).attr('dy', '.35em').attr('class', 'ink').style('font-size', '11.5px').text(r.l);
    gg.append('rect').attr('x', lw).attr('y', y + 5).attr('width', W - rw - lw).attr('height', 12).attr('rx', 6).style('fill', 'var(--sunk)');
    grow(gg.append('rect').attr('x', lw).attr('y', y + 5).attr('width', 0).attr('height', 12).attr('rx', 6).style('fill', fcol(c.format)), 'width', r.v == null ? 0 : x(r.v) - lw);
    gg.append('rect').attr('x', x(r.base) - 1).attr('y', y + 1).attr('width', 2.4).attr('height', 20).attr('rx', 1).style('fill', 'var(--ink)');
    gg.append('text').attr('x', W).attr('y', y + 11).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono b').style('fill', cls).text(r.v == null ? '—' : pct(r.v, r.v < .1 ? 2 : 1));
    gg.append('rect').attr('x', 0).attr('y', y).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, r.l, [['This ad', r.v == null ? '—' : pct(r.v, 2)], [`All ${pl(NC,'ad')}`, pct(r.base, 2)], ['Count', `${int(r.a)} of ${int(r.b)}`]])).on('mouseleave', hideTip);
  });
}
function detailDrops(c) {
  const el = $('#dDrops'), W = el.clientWidth || 360, H = 120, m = {t: 18, b: 30, l: 6, r: 6};
  const svg = svgIn(el, W, H, `Share of viewers lost in each part of ${c.name}`);
  const bw = (W - m.l - m.r) / 5, y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  const mid = c.drops.slice(1, 4), mi = 1 + mid.indexOf(d3.max(mid));
  c.drops.forEach((v, i) => {
    const xx = m.l + i * bw + 4;
    if (v == null) { svg.append('rect').attr('x', xx).attr('y', y(1)).attr('width', bw - 8).attr('height', y(0) - y(1)).attr('rx', 6).style('fill', 'var(--sunk)').append('title').text('shared ad set'); svg.append('text').attr('x', xx + (bw - 8) / 2).attr('y', y(.5)).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '11px').text('—').append('title').text('shared ad set'); svg.append('text').attr('x', xx + (bw - 8) / 2).attr('y', H - 10).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').text(`${winOf(c, i).a}–${winOf(c, i).b} s`); return; }
    svg.append('rect').attr('x', xx).attr('y', y(1)).attr('width', bw - 8).attr('height', y(0) - y(1)).attr('rx', 6).style('fill', 'var(--sunk)');
    const b = svg.append('rect').attr('x', xx).attr('y', y(0)).attr('width', bw - 8).attr('height', 0).attr('rx', 6).style('fill', `rgba(var(--heat),${.25 + v * .7})`);
    if (reduce) b.attr('y', y(v)).attr('height', y(0) - y(v)); else b.transition().duration(DUR).attr('y', y(v)).attr('height', y(0) - y(v));
    svg.append('text').attr('x', xx + (bw - 8) / 2).attr('y', y(v) - 5).attr('text-anchor', 'middle').attr('class', 'mono ink b').style('font-size', '11px').text(pct(v, 0));
    svg.append('text').attr('x', xx + (bw - 8) / 2).attr('y', H - 10).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').style('font-weight', i === mi ? 700 : 400).style('fill', i === mi ? 'var(--accent-ink)' : null).text(`${winOf(c, i).a}–${winOf(c, i).b} s`);
  });
  const rowsHtml = c.drops.map((v, i) => { const w = winOf(c, i); return w.what && v != null ? `<div><span>${w.a}–${w.b} s</span><p><b>${pct(v, 0)} of viewers lost.</b> At ${w.b} s: ${esc(w.what)}</p></div>` : ''; }).join('');
  if (rowsHtml) el.insertAdjacentHTML('beforeend', `<div class="story" style="margin-top:10px">${rowsHtml}</div>`);
}
function strip(el, c, compact) {
  if (!c.seconds_data || !c.seconds_data.length) return;  // statics have no per-second colour
  const sd = c.seconds_data, n = sd.length, W = el.clientWidth || 360, H = compact ? 44 : 30;
  const svg = svgIn(el, W, H + 14, `${c.name}: red and pink share each second`);
  const cw = W / n;
  svg.selectAll('rect.s').data(sd).join('rect').attr('class', 's').attr('x', (d) => d[0] * cw).attr('y', 6).attr('width', cw + .4).attr('height', H - 8).style('fill', (d) => `rgba(var(--heat),${Math.max(.05, d[1])})`)
    .on('mousemove', (ev, d) => showTip(ev, `${c.short} · ${d[0]} s`, [['Red/pink pixels', pct(d[1], 0)], ['Warm pixels', pct(d[2], 0)]], d[3] ? 'Cut at this second' : null)).on('mouseleave', hideTip);
  sd.filter((d) => d[3]).forEach((d) => svg.append('rect').attr('x', d[0] * cw - .5).attr('y', H - 2).attr('width', 1.2).attr('height', 5).style('fill', 'var(--muted)'));
  const qs = num(c.quiz_second); if (qs != null) svg.append('text').attr('x', qs * cw).attr('y', 6).attr('text-anchor', 'middle').attr('class', 'ink').style('font-size', '9px').text('▼');
  [0, n - 1].forEach((t, i) => svg.append('text').attr('x', i ? W : 0).attr('y', H + 12).attr('text-anchor', i ? 'end' : 'start').attr('class', 'mono').style('font-size', '9.5px').text(t + ' s'));
}
function openModal(c) {
  $('#modalBody').innerHTML = window.marked ? marked.parse(wuPublic(c.dossier, c, C)) : `<pre>${esc(wuPublic(c.dossier, c, C))}</pre>`;
  $('#modal').hidden = false; $('#modalX').focus();
}
$('#modalX').addEventListener('click', () => { $('#modal').hidden = true; });
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#modal').hidden = true; });

/* =================== 5. FUNNEL & SALES =================== */
$('#funnelLede').innerHTML = `Of <b>${int(T.quiz_completed)}</b> women who finished the quiz, <b>${int(T.consult_booked)}</b> booked a doctor consultation and <b>${int(T.orders)}</b> bought. <b>${T.crm_orders} of ${T.orders}</b> orders were closed by telesales and ${T.web_orders} paid on the website.`;
const fsteps = [['Impressions', T.impressions, 'impressions'], ['Clicked the ad', T.outbound_clicks, 'outbound'], ['Reached the site', T.sessions, 'sessions'], ['Started the quiz', T.quiz_start, 'quiz_starts'], ['Finished the quiz', T.quiz_completed, 'quiz_completes'], ['Booked a doctor consultation', T.consult_booked, 'consults'], ['Started a purchase', T.purchase_initiated], ['Started checkout', T.checkout_initiated], ['Paid online', T.payment_success], ['Orders (web + telesales)', T.orders, 'orders']];
function renderFunnel() {
  const el = $('#funnelChart'), W = el.clientWidth || 520, rowH = 40, H = fsteps.length * rowH + 4;
  const lw = Math.min(150, d3.max(fsteps, (s) => measure(s[0], 12.5, 500)) + 12), nw = 84, pw = 58, bx = lw, bw = Math.max(80, W - lw - nw - pw - 10);
  const svg = svgIn(el, W, H, 'Funnel from impressions to orders');
  const x = d3.scaleLinear().domain([0, T.sessions]).range([0, bw]);
  const c = byId.get(state.sel);
  fsteps.forEach(([l, v, key], i) => {
    const y = i * rowH + 4, prev = i ? fsteps[i - 1][1] : null, r = prev ? v / prev : null, low = r != null && r < .1, over = v > T.sessions;
    const gg = svg.append('g');
    gg.append('text').attr('x', 0).attr('y', y + 12).attr('dy', '.35em').attr('class', 'ink').style('font-weight', 500).text(l);
    const w = over ? bw : Math.max(3, x(v));
    gg.append('rect').attr('x', bx + (bw - w) / 2).attr('y', y).attr('height', 24).attr('rx', 6).attr('width', 0).style('fill', low ? 'var(--bad)' : 'var(--accent)').style('opacity', i < 2 ? .35 : .9)
      .call((s) => reduce ? s.attr('width', w) : s.transition().duration(DUR).delay(i * 60).attr('width', w));
    if (over) gg.append('text').attr('x', bx + bw / 2).attr('y', y + 12).attr('dy', '.35em').attr('text-anchor', 'middle').attr('class', 'mono ink').style('font-size', '10px').text('not to scale (Meta)');
    gg.append('text').attr('x', bx + bw + nw).attr('y', y + 12).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono ink b').text(int(v));
    gg.append('text').attr('x', W).attr('y', y + 12).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').style('fill', low ? 'var(--bad)' : null).style('font-weight', low ? 700 : 400).text(r == null ? '' : pct(r, r < .1 ? 2 : 1));
    const cr = key && i && fsteps[i - 1][2] && c[fsteps[i - 1][2]] ? c[key] / c[fsteps[i - 1][2]] : null;
    gg.append('rect').attr('x', 0).attr('y', y - 4).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, l, [['All campaigns', int(v)], ...(r != null ? [['Kept from step above', pct(r, 2)]] : []), ...(cr != null ? [[c.short, pct(cr, 2)]] : [])], key ? null : 'Website-only step; not tracked per ad')).on('mouseleave', hideTip);
  });
}
function renderOrders() {
  const el = $('#orderChart'), W = el.clientWidth || 420, H = 70;
  const ob = [['Website checkout', T.web_orders, 'var(--good)'], ['Telesales after a doctor consultation', T.crm_with_consult, 'var(--accent)'], ['Telesales, no doctor consultation', T.crm_no_consult, 'var(--warn)']];
  const svg = svgIn(el, W, H, ob.map(([l, v]) => `${l} ${v}`).join(', '));
  let x0 = 0; const s = W / T.orders;
  ob.forEach(([l, v, col]) => {
    const w = v * s, gg = svg.append('g');
    gg.append('rect').attr('x', x0 + 1).attr('y', 0).attr('width', Math.max(0, w - 2)).attr('height', 34).attr('rx', 8).style('fill', col);
    gg.append('text').attr('x', x0 + 10).attr('y', 17).attr('dy', '.35em').style('fill', '#fff').style('font-weight', 700).attr('class', 'mono').text(`${v} · ${pct(v / T.orders, 0)}`);
    gg.on('mousemove', (ev) => showTip(ev, l, [['Orders', v], ['Share of all orders', pct(v / T.orders, 0)]])).on('mouseleave', hideTip);
    x0 += w;
  });
  svg.attr('viewBox', `0 0 ${W} 38`).attr('height', 38);
  const lg = document.createElement('div'); lg.className = 'legendE'; lg.style.marginTop = '10px';
  lg.innerHTML = ob.map(([l, , col]) => `<span><i class="dot" style="background:${col}"></i>${esc(l)}</span>`).join('');
  el.appendChild(lg);
  $('#orderNote').textContent = `${T.crm_no_consult_checkout_started} of the ${T.crm_no_consult} telesales buyers without a doctor consultation had started a website checkout first.`;
}
const K = D.consult, kt = K.total, avg = kt.rate[0];
const nmC = (k) => k === '_other' ? 'All smaller ads' : (findC(k) || {short: k}).short;
const rateOf = (a) => a.reduce((s, d) => s + d.consults, 0) / a.reduce((s, d) => s + d.quiz, 0);
const dr = K.daily.map((d) => d.rate), drMin = Math.min(...dr), drMax = Math.max(...dr);
$('#consultLede').textContent = `A doctor consultation is a free call with a doctor that a woman books after the quiz. In ${fmtD(K.window_from)}–${fmtD(K.window_to)}, ${pct(rateOf(K.daily), 1)} of finished quizzes booked one (daily range ${pct(drMin, 1)}–${pct(drMax, 1)}): ${int(T.dc_booked)} booked and ${int(T.dc_consulted)} held. Of the bookings whose date has passed, ${pct(T.dc_consulted / (T.dc_consulted + T.dc_not_consulted), 0)} turned up (${int(T.dc_consulted)} of ${int(T.dc_consulted + T.dc_not_consulted)}).`;
function renderConsultDaily() {
  const el = $('#consultDaily'), W = el.clientWidth || 420, H = 200, m = {t: 18, r: 8, b: 26, l: 36};
  const svg = svgIn(el, W, H, 'Doctor consultations booked per quiz complete each day');
  const x = d3.scaleBand().domain(K.daily.map((d) => d.date)).range([m.l, W - m.r]).padding(.18);
  const y = d3.scaleLinear().domain([0, d3.max(K.daily, (d) => d.rate) * 1.1]).nice().range([H - m.b, m.t]);
  y.ticks(4).forEach((v) => { svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', 'var(--line)'); svg.append('text').attr('x', m.l - 6).attr('y', y(v)).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').style('font-size', '10px').text(Math.round(v * 100) + '%'); });
  const bars = svg.selectAll('rect.d').data(K.daily).join('rect').attr('class', 'd').attr('x', (d) => x(d.date)).attr('width', x.bandwidth()).attr('rx', 2)
    .style('fill', 'var(--accent)').attr('y', y(0)).attr('height', 0);
  (reduce ? bars : bars.transition().duration(DUR).delay((d, i) => i * 8)).attr('y', (d) => y(d.rate)).attr('height', (d) => y(0) - y(d.rate));
  bars.on('mousemove', (ev, d) => showTip(ev, fmtD(d.date), [['Doctor consultation rate', pct(d.rate, 1)], ['Doctor consultations', d.consults], ['Quiz completes', int(d.quiz)]])).on('mouseleave', hideTip);
  K.daily.filter((d, i) => i % 4 === 0).forEach((d) => svg.append('text').attr('x', x(d.date) + x.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(fmtD(d.date)));
}
function renderConsultBy() {
  const el = $('#consultBy'), rows = [...K.by_ad].sort((a, b) => b.rate[0] - a.rate[0]), W = el.clientWidth || 420, rowH = 24, H = rows.length * rowH + 22;
  const lw = Math.min(160, d3.max(rows, (r) => measure(nmC(r.creative), 12, 500)) + 10);
  const svg = svgIn(el, W, H, 'Doctor consultation rate by ad with intervals');
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.rate[2]) * 1.05]).range([lw, W - 52]);
  svg.append('line').attr('x1', x(avg)).attr('x2', x(avg)).attr('y1', 0).attr('y2', H - 18).style('stroke', 'var(--muted)').style('stroke-dasharray', '3 4');
  rows.forEach((r, i) => {
    const y = i * rowH + 10, hi = r.rate[1] > avg, lo = r.rate[2] < avg, col = hi ? 'var(--good)' : lo ? 'var(--bad)' : 'var(--ink)';
    const c = findC(r.creative), gg = svg.append('g').attr('data-id', c ? c.creative : null).style('cursor', c ? 'pointer' : 'default');
    gg.append('text').attr('x', 0).attr('y', y).attr('dy', '.35em').attr('class', 'ink').style('font-size', '11.5px').text(nmC(r.creative));
    gg.append('line').attr('x1', x(r.rate[1])).attr('x2', x(r.rate[2])).attr('y1', y).attr('y2', y).style('stroke', col).style('stroke-width', 3).style('stroke-linecap', 'round').style('opacity', .35);
    gg.append('circle').attr('cx', x(r.rate[0])).attr('cy', y).attr('r', 5).style('fill', col);
    gg.append('text').attr('x', W).attr('y', y).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').style('fill', col).style('font-weight', 600).text(pct(r.rate[0], 1));
    gg.append('rect').attr('x', 0).attr('y', y - rowH / 2).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, nmC(r.creative), [['Doctor consultations / quizzes', `${r.consults} / ${int(r.quiz)}`], ['Rate', `${pct(r.rate[0], 1)} [${pct(r.rate[1], 1)}–${pct(r.rate[2], 1)}]`], ['Telesales sales after a doctor consultation', r.closes], ['All orders', r.orders]])).on('mouseleave', hideTip);
  });
  svg.append('text').attr('x', x(avg)).attr('y', H - 4).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(`all ads ${pct(avg, 1)}`);
}
(function consultFindings() {
  const real = K.by_ad.filter((e) => e.creative !== '_other');
  const F = [];
  { const W = FD.nonadv_weeks, f = W[0], l = W[W.length - 1], ho = FD.held_order;
    F.push({t: 'Non-advisable women book most doctor consultations, and few of them buy', l: 'HIGH', big: `${pct(ho.adv[0] / ho.adv[1])} advisable vs ${pct(ho.nonadv[0] / ho.nonadv[1])} non-advisable order after a held doctor consultation`, p: `Since the week of ${fmtD(f.week)}, women the quiz marks non-advisable are sent to book a doctor consultation. Their share of bookings fell from ${pct(f.share)} to ${pct(l.share)} by the week of ${fmtD(l.week)}.`, n: `Held doctor consultations: ${ho.adv[0]} of ${ho.adv[1]} advisable and ${ho.nonadv[0]} of ${ho.nonadv[1]} non-advisable women ordered (visits up to 24 Nov).`}); }
  { const L = FD.lead, now = L.share3['23 Nov-13 Dec'];
    F.push({t: 'The longer the wait, the fewer women turn up', l: 'HIGH', big: L.rates.map((x) => pct(x.x / x.n)).join(' / ') + ' turn up (same day / 1–2 days / 3+ days)', p: `${pct(now[0] / now[1], 0)} of bookings are now made 3+ days out. Test T7 checks whether same-day slots bring more women in.`, n: `Non-advisable bookings from 2–22 Nov that have taken place or been missed.`}); }
  if (real.length) {
    const top = real.reduce((a, b) => (b.rate[0] > a.rate[0] ? b : a), real[0]);
    const clear = real.filter((e) => e.rate[1] > avg).map((e) => nmC(e.creative));
    F.push({t: `${nmC(top.creative)} has the highest doctor consultation rate`, l: 'EXPLORATORY', big: `${pct(top.rate[0], 1)} vs ${pct(avg, 1)} for all ads`, p: `${nmC(top.creative)} books a doctor consultation from ${pct(top.rate[0], 1)} [${pct(top.rate[1], 1)}–${pct(top.rate[2], 1)}] of its finished quizzes. ${clear.length ? `Clearly above average (interval above the all-ads rate): ${clear.join(', ')}.` : 'No ad is clearly above the all-ads rate (every interval overlaps it).'} Ads with fewer than 50 quizzes are left out.`, n: `${top.consults} doctor consultations from ${int(top.quiz)} quizzes; ${kt.consults} doctor consultations in total.`});
  }
  $('#consultFindings').innerHTML = F.map((x) => `<article class="truth" style="box-shadow:none;background:var(--raise)"><h3>${esc(x.t)}</h3><div><span class="lab ${x.l}">${x.l.toLowerCase()}</span></div><div class="big">${esc(x.big)}</div><p>${esc(x.p)}</p><p class="basis">Based on: ${esc(x.n)}</p></article>`).join('');
})();

/* =================== 6. META BUDGET =================== */
const SERIES = [...C].sort((a, b) => b.spend - a.spend).slice(0, 5).map((c, i) => [c, `var(--f${i + 1})`, 1]);   /* top 5 by spend (computed) */
const serKey = (k) => { const i = SERIES.findIndex(([c]) => k === c.creative); return i >= 0 ? i : SERIES.length; };   /* exact match: shared ad sets go to "other" */
$('#budgetLede').textContent = `The quiz campaigns optimise for finished quizzes; the sales campaign optimises for purchase starts. ${TOPC.short} took ${inr(TOPC.spend)} (${pct(TOPC.spend / T.spend, 0)} of all spend) and brought ${TOPC.orders} of ${pl(T.orders, 'order')} (${pct(TOPC.orders / T.orders, 0)}); the share of all spend going to its own ad sets ${shareTrend(topShare)}.`;
$('#budgetLegend').innerHTML = SERIES.map(([c, col, op]) => `<span data-id="${esc(c.creative)}"><i class="dot" style="background:${col};opacity:${op}"></i>${esc(c.short)}</span>`).join('') + '<span><i class="dot" style="background:var(--f6);opacity:.45"></i>All other ads and ad sets shared by several ads</span>';
$('#weeklyNote').textContent = `Each week: the left column is how Meta split spend, the right column is where that week's orders came from (an order counts in the week of the ad visit it is credited to; n = orders that week). Spend covers the ad sets of all in-scope ads (an ad set that holds several ads counts as "other"); orders cover all ${T.orders}. Weeks start ${fmtD(D.window_from)}; the last one is only ${fmtD([...new Set(D.delivery.map((d) => d.week_start))].sort().pop())}–${fmtD(D.window_to)}.`;
function renderWeekly() {
  const el = $('#weekly'), weeks = [...new Set(D.delivery.map((d) => d.week_start))].sort(), W = el.clientWidth || 900, H = 300, m = {t: 26, r: 8, b: 42, l: 40};
  const svg = svgIn(el, W, H, 'Weekly share of spend and of orders by ad');
  const xw = d3.scaleBand().domain(weeks).range([m.l, W - m.r]).paddingInner(.28).paddingOuter(.1);
  const bw = xw.bandwidth() / 2 - 3, y = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);
  [0, .25, .5, .75, 1].forEach((v) => { svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', 'var(--line)'); svg.append('text').attr('x', m.l - 6).attr('y', y(v)).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').style('font-size', '10px').text(v * 100 + '%'); });
  const nS = SERIES.length + 1;
  weeks.forEach((w, wi) => {
    const sp = new Array(nS).fill(0); D.delivery.filter((d) => d.week_start === w).forEach((d) => { sp[serKey(d.creative)] += d.share; });
    const ow = D.orders_weekly.filter((d) => d.week_start === w), tot = d3.sum(ow, (d) => d.orders), od = new Array(nS).fill(0);
    ow.forEach((d) => { od[serKey(d.creative)] += d.orders; });
    [[sp, 0, 'spend', null], [od.map((v) => tot ? v / tot : 0), 1, 'orders', od]].forEach(([arr, j, kind, raw]) => {
      let acc = 0; const x = xw(w) + j * (bw + 6);
      arr.forEach((v, si) => {
        if (!v) return;
        const ser = SERIES[si], col = ser ? ser[1] : 'var(--f6)', op = ser ? ser[2] : .45, y0 = y(acc + v), h = y(acc) - y(acc + v); acc += v;
        const r = svg.append('rect').attr('data-id', ser ? ser[0].creative : null).attr('x', x).attr('width', bw).attr('y', y(0)).attr('height', 0).style('fill', col).style('opacity', op).style('cursor', ser ? 'pointer' : 'default');
        (reduce ? r : r.transition().duration(DUR).delay(wi * 70)).attr('y', y0).attr('height', Math.max(0, h - 1));
        r.on('mousemove', (ev) => showTip(ev, `Week of ${fmtD(w)}`, [[ser ? ser[0].short : 'All other ads', ''], [kind === 'spend' ? 'Share of spend' : 'Share of orders', pct(v, 0)], ...(raw ? [['Orders', raw[si]]] : [])])).on('mouseleave', hideTip);
      });
      svg.append('text').attr('x', x + bw / 2).attr('y', H - m.b + 14).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').text(kind === 'spend' ? '₹' : 'orders');
      if (raw) svg.append('text').attr('x', x + bw / 2).attr('y', m.t - 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').text('n=' + tot);
    });
    svg.append('text').attr('x', xw(w) + xw.bandwidth() / 2).attr('y', H - 8).attr('text-anchor', 'middle').attr('class', 'ink').style('font-size', '11px').style('font-weight', 600).text(fmtD(w));
  });
}
function renderContrib() {
  const el = $('#contrib'), rows = [...C].sort((a, b) => b.spend - a.spend), W = el.clientWidth || 900, rowH = 24, H = rows.length * rowH + 30;
  const lw = Math.min(200, d3.max(rows, (c) => measure(c.name, 12, 500)) + 12);
  const svg = svgIn(el, W, H, 'Share of spend against share of orders per ad');
  const mx = d3.max(rows, (c) => Math.max(c.spend / T.spend, c.orders / T.orders)) * 1.08;
  const x = d3.scaleLinear().domain([0, mx]).range([lw, W - 70]);
  x.ticks(5).forEach((v) => { svg.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', 14).attr('y2', H - 4).style('stroke', 'var(--line)'); svg.append('text').attr('x', x(v)).attr('y', 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(Math.round(v * 100) + '%'); });
  svg.append('text').attr('x', 0).attr('y', 8).attr('class', 'mono').style('font-size', '10px').text('% OF ALL SPEND / ALL ORDERS →');
  rows.forEach((c, i) => {
    const y = 24 + i * rowH, ss = c.spend / T.spend, os = c.orders / T.orders, ix = ss ? os / ss : null;
    const col = ix == null ? 'var(--muted)' : ix >= 1.2 ? 'var(--good)' : ix < .8 ? 'var(--bad)' : 'var(--muted)';
    const gg = svg.append('g').attr('data-id', c.creative).style('cursor', 'pointer');
    gg.append('text').attr('x', 0).attr('y', y).attr('dy', '.35em').attr('class', 'ink').style('font-size', '11.5px').text(c.name);
    const ln = gg.append('line').attr('x1', x(ss)).attr('x2', x(ss)).attr('y1', y).attr('y2', y).style('stroke', col).style('stroke-width', 3).style('stroke-linecap', 'round').style('opacity', .6);
    (reduce ? ln : ln.transition().duration(DUR).delay(i * 25)).attr('x2', x(os));
    gg.append('circle').attr('cx', x(ss)).attr('cy', y).attr('r', 5).style('fill', 'var(--surface)').style('stroke', 'var(--muted)').style('stroke-width', 1.5);
    const dot = gg.append('circle').attr('cx', x(ss)).attr('cy', y).attr('r', 5.5).style('fill', col);
    (reduce ? dot : dot.transition().duration(DUR).delay(i * 25)).attr('cx', x(os));
    gg.append('text').attr('x', W).attr('y', y).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono b').style('fill', col).text(ix == null ? '—' : ix.toFixed(2) + '×');
    gg.append('rect').attr('x', 0).attr('y', y - rowH / 2).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, c.name, [['Share of spend', pct(ss)], ['Share of orders', pct(os)], ['Share of revenue', pct(c.revenue / T.revenue)], ['Orders ÷ spend share', ix == null ? '—' : ix.toFixed(2) + '×']])).on('mouseleave', hideTip);
  });
  const idx = (c) => (c.orders / T.orders) / (c.spend / T.spend);
  $('#contribSo').textContent = `Above 1× = the ad brings a bigger share of orders than of spend. ${QZ.short} took ${pct(QZ.spend / T.spend)} of spend and brought ${pct(QZ.orders / T.orders)} of orders (${idx(QZ).toFixed(2)}×)` + (CU && CU !== QZ ? `; ${CU.short} took ${pct(CU.spend / T.spend)} and brought ${pct(CU.orders / T.orders)} (${idx(CU).toFixed(2)}×).` : '.');
}
/* Campaign table (round 4): the sales campaign is its own row; the comparison window sits beside each campaign */
{ const cell = (m, f) => m ? f(m) : '<span class="muted">no spend</span>';
  const rows = [...CAMPS].sort((a, b) => ((b.main || {}).spend || 0) - ((a.main || {}).spend || 0));
  $('#campTable').innerHTML = `<table><thead><tr><th>Campaign</th><th>Status</th><th class="n">Spend</th><th class="n">Finished quizzes</th><th class="n">₹ per quiz</th><th class="n">Doctor consultations (held)</th><th class="n">Orders (web + tele)</th><th class="n">Cost per order</th><th class="n">${esc(D.compare_window)}: spend</th><th class="n">₹ per quiz</th><th class="n">Orders</th></tr></thead><tbody>${rows.map((c) => { const m = c.main, o = c.compare;
    return `<tr><td><b>${esc(c.name)}</b></td><td class="muted">${esc(String(c.status || '').toLowerCase())}</td><td class="n">${cell(m, (x) => inr(x.spend))}</td><td class="n">${cell(m, (x) => int(x.quiz_completed))}</td><td class="n">${cell(m, (x) => x.quiz_completed ? inr2(x.spend / x.quiz_completed) : '—')}</td><td class="n">${cell(m, (x) => `${int(x.dc_booked)} (${int(x.dc_consulted)})`)}</td><td class="n">${cell(m, (x) => `${int(x.orders)} (${int(x.web_orders)} + ${int(x.crm_orders)})`)}</td><td class="n">${cell(m, (x) => x.orders ? inr(x.spend / x.orders) : 'no orders')}</td><td class="n">${o ? inr(o.spend) : '<span class="muted">—</span>'}</td><td class="n">${o && o.quiz_completed ? inr2(o.spend / o.quiz_completed) : '—'}</td><td class="n">${o ? int(o.orders) : '—'}</td></tr>`; }).join('')}<tr><td><b>All</b></td><td></td><td class="n"><b>${inr(T.spend)}</b></td><td class="n"><b>${int(T.quiz_completed)}</b></td><td class="n"><b>${inr2(T.cpl)}</b></td><td class="n"><b>${int(T.dc_booked)} (${int(T.dc_consulted)})</b></td><td class="n"><b>${T.orders} (${T.web_orders} + ${T.crm_orders})</b></td><td class="n"><b>${inr(T.cac)}</b></td><td class="n"><b>${inr(TC.spend)}</b></td><td class="n"><b>${inr2(TC.cpl)}</b></td><td class="n"><b>${TC.orders}</b></td></tr></tbody></table>`;
  const top = rows[0], sc = salesC[0];
  $('#tCamp').textContent = `${top.name} took ${pct(top.main.spend / T.spend, 0)} of spend` + (sc ? `; the sales campaign spent ${inr(sc.main.spend)} from ${fmtD(bofFirst)} and has ${pl(sc.main.orders, 'order')}` : '');
  $('#hCamp').textContent = `One row per campaign. Quizzes, doctor consultations and orders are from our site, credited to the ad of the visit. The three right-hand columns are ${D.compare_window} on the same data date, so late telesales orders are counted the same way in both windows.`;
  if (sc) $('#campNote').textContent = `The sales campaign retargets women who started or finished the quiz or reached "buy now" without buying. Meta optimises it for purchase starts (${int(sc.main.purchase_initiated)} on our site), so it has no Meta quiz count. An order is credited to the visit that carries it, so a buyer this campaign reached whose order sits on an earlier quiz-ad visit counts for the quiz campaign.`; }
$('#fatigue').innerHTML = `<table><thead><tr><th>Ad set's main ad</th><th class="n">Days live</th><th class="n">First-week hook</th><th class="n">First-week frequency</th><th class="n">Fatigue day</th><th>Ran</th></tr></thead><tbody>${D.fatigue.map((f) => { const c = findC(f.creative); return `<tr><td>${esc(c ? c.name : (f.creative || '').includes(' / ') ? 'Shared ad set: ' + f.creative.split(' / ').map((k) => nmC(k)).join(', ') : f.creative === '_other' ? 'Smaller ads only' : f.creative)}</td><td class="n">${f.days_live}</td><td class="n">${pct(f.first7_hook)}</td><td class="n">${Number(f.first7_freq).toFixed(2)}</td><td class="n">${f.days_to_fatigue ?? '—'}</td><td>${f.first_day} → ${f.last_day}</td></tr>`; }).join('')}</tbody></table>`;

/* =================== 7. WHAT WORKS =================== */
const LAYERS = [['Story: opening', 'hook_type'], ['Story: emotion', 'framing'], ['Story: content', 'root_cause_named'], ['Story: "3 types"', 'three_types'], ['Offer: price spoken', 'price_mention'], ['Offer: kit named', 'kit_mention'], ['Visual: colour', 'warm_visual'], ['Visual: pace', 'pace'], ['Format', 'format'], ['Language: English mix', 'english_mix'], ['Persona', 'persona']];
const vlabG = (tag, v) => tag === 'format' ? (FMT[v] || v) : String(v).replace(/_/g, ' ');
const L = LAYERS.map(([nm, tag]) => {
  const gs = D.groups.filter((x) => x.tag === tag && x.cac != null);
  const none = D.groups.filter((x) => x.tag === tag && x.cac == null).map((x) => vlabG(tag, x.value));
  if (gs.length < 2) return [nm, '—', '—', `Not enough tagged ads with orders (${gs.length} group${gs.length === 1 ? '' : 's'}).`];
  const srt = [...gs].sort((a, b) => a.cac - b.cac), b0 = srt[0], w0 = srt[srt.length - 1];
  const t = (x) => `"${vlabG(tag, x.value)}": cost per customer ${inr(x.cac)} (${pl(x.n,'ad')}, ${pl(x.orders,'order')}, ${String(x.cac_label).toLowerCase()})`;
  return [nm, t(b0), t(w0), none.length ? `No orders yet: ${none.join(', ')}` : (srt.some((x) => x.orders < 10) ? 'Groups under 10 orders are noisy' : '')];
});
(() => { const un = C.filter((c) => !c.format).map((c) => c.short); const el = document.getElementById('worksTiming'); if (el) el.textContent = `These groups pool ${D.window}. They are exploratory: most groups are 1 to 4 ads.` + (un.length ? ` ${un.length} of ${pl(NC,'ad')} have no tags yet (${un.join(', ')}) and are left out of tag groups.` : ''); })();
$('#layers').innerHTML = '<div class="layer head"><div>Layer</div><div class="w">Works</div><div class="x">Doesn’t</div><div class="u">Unknown</div></div>' + L.map((r) => `<div class="layer"><div class="ln">${esc(r[0])}</div><div class="w">${esc(r[1])}</div><div class="x">${esc(r[2])}</div><div class="u">${esc(r[3])}</div></div>`).join('');

const TRAITS = {format: 'Format', hook_type: 'Opening (first 3 s)', framing: 'Pain vs way out', persona: 'Who carries the message', language: 'Language', english_mix: 'English mix (voiced videos)', production: 'AI, filmed or static', type: 'Video or static', price_mention: 'Price spoken', kit_mention: 'Kit named', doctor_mention: 'Doctor named', free_mention: '"Free" spoken', root_cause_named: 'Root cause named', three_types: '"3 types" said', timeline_promise: '3/12-month promise', proof_signal: 'Proof number spoken', warm_visual: 'Warm colour', pace: 'Edit pace', length: 'Length', message_match: 'Match with landing page'};
const TM = {cac: ['Cost per customer', (x) => [x.cac, x.cac_lo, x.cac_hi === 'inf' ? null : x.cac_hi], inr, allCac], opl: ['Orders per 100 quizzes', (x) => x.opl ? [x.opl[0], x.opl[1], x.opl[2]] : [null], (v) => (v * 100).toFixed(2), allOpl], rpq: ['₹ per quiz', (x) => [x.rs_per_quiz], inr2, allRpq], hook: ['Stop-scroll rate', (x) => [x.hook], (v) => pct(v), allHook]};
let traitMetric = 'cac';
$('#traitSel').innerHTML = Object.entries(TRAITS).filter(([k]) => D.groups.some((x) => x.tag === k)).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
$('#traitSel').addEventListener('change', renderTrait);
const renderTraitMetric = () => seg($('#traitMetric'), Object.fromEntries(Object.entries(TM).map(([k, v]) => [k, v[0]])), () => traitMetric, (k) => { traitMetric = k; renderTrait(); });
const same = (a, b) => { const na = Number(a), nb = Number(b); return (!isNaN(na) && !isNaN(nb) && a !== '' && b !== '') ? na === nb : String(a) === String(b); };
function renderTrait() {
  const tag = $('#traitSel').value, [ml, get, fmt, ref] = TM[traitMetric];
  const rows = D.groups.filter((x) => x.tag === tag).map((x) => { const [v, lo, hi] = get(x); return {x, v: num(v), lo: num(lo), hi: num(hi), ids: C.filter((c) => same(c[tag], x.value)).map((c) => c.creative)}; }).filter((r) => r.v != null).sort((a, b) => a.v - b.v);
  const el = $('#traitChart'), W = el.clientWidth || 900, rowH = 46, H = rows.length * rowH + 30;
  if (!rows.length) { el.innerHTML = '<p class="note">No values for this metric on this trait.</p>'; const tk0 = document.getElementById('traitTake'); if (tk0) tk0.textContent = `${TRAITS[tag]}: not enough data to compare on ${ml.toLowerCase()}.`; return; }
  const vlab = (v) => tag === 'format' ? (FMT[v] || v) : String(v).replace(/_/g, ' ');
  const lowGoodT = traitMetric === 'cac' || traitMetric === 'rpq', bestT = lowGoodT ? rows[0] : rows[rows.length - 1], worstT = lowGoodT ? rows[rows.length - 1] : rows[0];
  { const tk = document.getElementById('traitTake'); if (tk) tk.textContent = rows.length < 2 || bestT.v === worstT.v ? `${TRAITS[tag]}: not enough to compare on ${ml.toLowerCase()} (${rows.length < 2 ? `only "${vlab(rows[0].x.value)}" has a value` : 'all values are the same'}).` : `${TRAITS[tag]}: "${vlab(bestT.x.value)}" does best on ${ml.toLowerCase()} (${fmt(bestT.v)}, ${bestT.x.n} ad${bestT.x.n === 1 ? '' : 's'}), "${vlab(worstT.x.value)}" worst (${fmt(worstT.v)}, ${worstT.x.n} ad${worstT.x.n === 1 ? '' : 's'})`; }
  const lw = Math.min(220, d3.max(rows, (r) => measure(tag === 'format' ? (FMT[r.x.value] || r.x.value) : String(r.x.value).replace(/_/g, ' '), 13, 600)) + 16);
  const svg = svgIn(el, W, H, `${TRAITS[tag]}: ${ml} by value`);
  const mx = d3.max(rows, (r) => Math.max(r.hi ?? r.v, r.v, ref)) * 1.08;
  const x = d3.scaleLinear().domain([0, mx]).range([lw, W - 120]);
  x.ticks(5).forEach((v) => { svg.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', 14).attr('y2', H - 6).style('stroke', 'var(--line)'); svg.append('text').attr('x', x(v)).attr('y', 8).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(fmt(v)); });
  svg.append('line').attr('x1', x(ref)).attr('x2', x(ref)).attr('y1', 14).attr('y2', H - 6).style('stroke', 'var(--ink)').style('stroke-dasharray', '4 4').style('opacity', .6);
  svg.append('text').attr('x', x(ref) + 4).attr('y', H - 2).attr('class', 'mono').style('font-size', '10px').text(`all ${pl(NC,'ad')} ${fmt(ref)}`);
  const lowGood = traitMetric === 'cac' || traitMetric === 'rpq';
  const tone = (v) => { const r = v / ref; if (lowGood ? r <= .9 : r >= 1.1) return 'var(--good)'; if (lowGood ? r >= 1.1 : r <= .9) return 'var(--bad)'; return 'var(--muted)'; };
  const vl = (v) => tag === 'format' ? (FMT[v] || v) : String(v).replace(/_/g, ' ');
  rows.forEach((r, i) => {
    const y = 30 + i * rowH, col = tone(r.v);
    const gg = svg.append('g').style('cursor', 'pointer');
    gg.append('rect').attr('x', 0).attr('y', y - rowH / 2 + 3).attr('width', W).attr('height', rowH - 6).attr('rx', 10).style('fill', 'var(--raise)').style('opacity', 0).attr('class', 'bg');
    gg.append('text').attr('x', 8).attr('y', y - 5).attr('class', 'ink b').style('font-size', '13px').text(vl(r.x.value));
    gg.append('text').attr('x', 8).attr('y', y + 11).attr('class', 'mono').style('font-size', '10px').text(`${pl(r.x.n,'ad')} · ${pl(r.x.orders,'order')} · ${inr(r.x.spend)}`);
    if (r.lo != null && r.hi != null) gg.append('line').attr('x1', x(r.lo)).attr('x2', x(Math.min(r.hi, mx))).attr('y1', y).attr('y2', y).style('stroke', col).style('stroke-width', 8).style('stroke-linecap', 'round').style('opacity', .22);
    const dot = gg.append('circle').attr('cx', x(ref)).attr('cy', y).attr('r', 7).style('fill', col).style('stroke', 'var(--surface)').style('stroke-width', 2);
    (reduce ? dot : dot.transition().duration(DUR)).attr('cx', x(r.v));
    gg.append('text').attr('x', W - 112).attr('y', y).attr('dy', '.35em').attr('class', 'mono b').style('fill', col).text(fmt(r.v));
    if (traitMetric === 'cac' && r.x.cac_label) { const lab = r.x.cac_label; gg.append('text').attr('x', W).attr('y', y).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono').style('font-size', '9.5px').style('font-weight', 600).style('fill', lab === 'STRONG' ? 'var(--good)' : lab === 'DIRECTIONAL' ? 'var(--warn)' : 'var(--muted)').text(lab.toLowerCase()); }
    gg.on('mouseenter', function () { d3.select(this).select('.bg').style('opacity', 1); }).on('mouseleave', function () { d3.select(this).select('.bg').style('opacity', 0); hideTip(); })
      .on('mousemove', (ev) => showTip(ev, `${TRAITS[tag]}: ${vl(r.x.value)}`, [[ml, fmt(r.v)], ...(r.lo != null ? [['95% interval', `${fmt(r.lo)} to ${r.hi == null ? '∞' : fmt(r.hi)}`]] : []), ['Ads', r.x.n], ['Orders', `${r.x.orders} (${r.x.web} web, ${r.x.crm} tele)`]], `Click to highlight: ${r.ids.map((id) => byId.get(id).short).join(', ')}`))
      .on('click', () => setFocus(`${TRAITS[tag]}: ${vl(r.x.value)}`, r.ids));
  });
}

/* =================== 8. ATTENTION =================== */
const vids = C.filter((c) => c.type === 'video' && c.seconds && c.drops && c.drops.slice(1).every((v) => v != null) && c.format);  /* first box (3 s -> 25%) is blank when the ad set is shared */
$('#retLede').textContent = `Meta reports viewers only at 25/50/75/95/100% of each video, so these are windows, not exact seconds.`;
const HOOK = {body_voice: 'a body organ speaks', symptom_callout: 'names a symptom', question: 'asks a question', doctor_scene: 'doctor and patient scene', relationship_dialogue: 'family dialogue', reassurance: 'reassures her', text_only: 'text only', product_intro: 'introduces the product'};
const topicOf = (c) => { const m = c.name.match(/\(([^)]+)\)\s*$/); const about = m ? m[1] : (c.name.includes(':') ? c.name.split(':').slice(1).join(':').trim().replace(/^"|"$/g, '') : ''); return [about, HOOK[c.hook_type] ? 'opens: ' + HOOK[c.hook_type] : null].filter(Boolean).join(' · '); };
/* pooled by video type: of people who stopped scrolling (3-second views), share still watching at the halfway mark */
/* round 3: ad-level only (3 s plays are ad-set level and blended here): left = share of impressions reaching 25% of the video, right = of those, share still watching at 50% */
const retByType = () => FKEYS.map((f) => { const vs = vids.filter((c) => c.format === f && c.reach_p25 != null && c.reach_p50 != null); if (!vs.length) return null;
  const imp = d3.sum(vs, (c) => c.impressions), p25 = d3.sum(vs, (c) => c.reach_p25 * c.impressions), p50 = d3.sum(vs, (c) => c.reach_p50 * c.impressions);
  return {f, n: vs.length, hook: p25 / imp, half: p50 / p25, names: vs.map((c) => c.short)}; }).filter(Boolean);
function renderRetByType() {
  const el = $('#retByFormat'), rows = retByType().sort((a, b) => b.half - a.half), W = el.clientWidth || 900, rowH = 44, H = rows.length * rowH + 26;
  const lw = Math.min(230, d3.max(rows, (r) => measure(FMT[r.f], 13, 600)) + 16), gap = 24, cw = (W - lw - gap) / 2;
  const svg = svgIn(el, W, H, 'By type of video: share reaching 25% and share of those still watching at halfway');
  const x1 = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.hook) * 1.15]).range([0, cw - 56]);
  const x2 = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.half) * 1.15]).range([0, cw - 56]);
  svg.append('text').attr('x', lw).attr('y', 10).attr('class', 'mono').style('font-size', '10px').text('REACH 25% OF THE VIDEO (OF IMPRESSIONS)');
  svg.append('text').attr('x', lw + cw + gap).attr('y', 10).attr('class', 'mono').style('font-size', '10px').text('STILL WATCHING AT HALFWAY (OF THOSE AT 25%)');
  rows.forEach((r, k) => {
    const y = 24 + k * rowH, ids = vids.filter((c) => c.format === r.f).map((c) => c.creative);
    const gg = svg.append('g').style('cursor', 'pointer');
    gg.append('text').attr('x', 0).attr('y', y + 8).attr('class', 'ink b').style('font-size', '13px').text(FMT[r.f]);
    gg.append('text').attr('x', 0).attr('y', y + 24).attr('class', 'mono').style('font-size', '10px').text(`${r.n} video${r.n > 1 ? 's' : ''}`);
    [[x1, r.hook, lw], [x2, r.half, lw + cw + gap]].forEach(([xs, v, x0], q) => {
      gg.append('rect').attr('x', x0).attr('y', y).attr('width', cw - 56).attr('height', 18).attr('rx', 9).style('fill', 'var(--sunk)');
      grow(gg.append('rect').attr('x', x0).attr('y', y).attr('width', 0).attr('height', 18).attr('rx', 9).style('fill', fcol(r.f)).style('opacity', q ? 1 : .55), 'width', xs(v));
      gg.append('text').attr('x', x0 + cw - 50).attr('y', y + 9).attr('dy', '.35em').attr('class', 'mono ink b').text(pct(v, 1));
    });
    gg.append('rect').attr('x', 0).attr('y', y - 6).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, FMT[r.f], [['Reached 25%', pct(r.hook, 1)], ['Still watching at halfway (of 25%)', pct(r.half, 1)]], `Videos: ${r.names.join(', ')}. Click to highlight them.`)).on('mouseleave', hideTip)
      .on('click', () => setFocus(FMT[r.f] + ' videos', ids));
  });
}
function renderRet() {
  renderRetByType();
  const el = $('#retChart'), order = FKEYS;
  const rows = [...vids].sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format) || b.spend - a.spend);
  const W = el.clientWidth || 900, rowH = 60, headH = 26;
  const groups = order.filter((f) => rows.some((c) => c.format === f));
  const H = rows.length * rowH + groups.length * headH + 30;
  const lw = Math.min(380, W * .36), tlw = Math.min(220, W * .22), cw = (W - lw - tlw - 24) / 5;
  const svg = svgIn(el, W, H, 'Viewer loss per part of each video, grouped by type of video, with quiz and brand timing');
  WIN.forEach((w, i) => svg.append('text').attr('x', lw + i * cw + cw / 2).attr('y', 10).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(w));
  svg.append('text').attr('x', lw + 5 * cw + 24).attr('y', 10).attr('class', 'mono').style('font-size', '10px').text('TIMELINE (25/50/75% ticks)');
  let y = 22;
  groups.forEach((f) => {
    svg.append('rect').attr('x', 0).attr('y', y).attr('width', 4).attr('height', headH - 8).attr('rx', 2).style('fill', fcol(f));
    svg.append('text').attr('x', 10).attr('y', y + (headH - 8) / 2).attr('dy', '.35em').attr('class', 'ink b').style('font-size', '12px').text(FMT[f].toUpperCase());
    y += headH;
    rows.filter((c) => c.format === f).forEach((c) => {
      const gg = svg.append('g').attr('data-id', c.creative).style('cursor', 'pointer');
      gg.append('text').attr('x', 10).attr('y', y + 12).attr('class', 'ink').style('font-size', '12px').style('font-weight', 600).text(c.short);
      gg.append('text').attr('x', 10).attr('y', y + 28).style('font-size', '10.5px').text(topicOf(c));
      const mid = c.drops.slice(1, 4), mi = 1 + mid.indexOf(d3.max(mid)), bh = rowH - 16, wm = winOf(c, mi);
      { let t = `Biggest drop ${wm.a}–${wm.b} s${wm.what ? ': ' + wm.what : ''}`; while (t.length > 20 && measure(t, 10.5, 400) > lw - 16) t = t.slice(0, t.lastIndexOf(' ')) + '…'; gg.append('text').attr('x', 10).attr('y', y + 43).style('font-size', '10.5px').style('fill', 'var(--accent-ink)').text(t); }
      c.drops.forEach((v, i) => {
        gg.append('rect').attr('x', lw + i * cw + 2).attr('y', y).attr('width', cw - 4).attr('height', bh).attr('rx', 6).style('fill', `rgba(var(--heat),${.08 + v * .82})`).style('stroke', i === mi ? 'var(--ink)' : 'none').style('stroke-width', 1.5);
        gg.append('text').attr('x', lw + i * cw + cw / 2).attr('y', y + bh / 2).attr('dy', '.35em').attr('text-anchor', 'middle').attr('class', 'mono b').style('font-size', '11px').style('fill', v > .55 ? '#fff' : 'var(--ink)').text(pct(v, 0));
      });
      const tx = lw + 5 * cw + 24, tw = tlw - 8, sec = c.seconds, sx = (t) => tx + t / sec * tw, yy = y + bh / 2;
      gg.append('line').attr('x1', tx).attr('x2', tx + tw).attr('y1', yy).attr('y2', yy).style('stroke', 'var(--line)').style('stroke-width', 6).style('stroke-linecap', 'round');
      [.25, .5, .75].forEach((q) => gg.append('line').attr('x1', sx(q * sec)).attr('x2', sx(q * sec)).attr('y1', yy - 6).attr('y2', yy + 6).style('stroke', 'var(--muted)'));
      const qs = num(c.quiz_second), bs = num(c.brand_visual_second);
      if (bs != null) gg.append('rect').attr('x', sx(bs) - 4).attr('y', yy - 4).attr('width', 8).attr('height', 8).style('fill', 'var(--ob)');
      if (qs != null) gg.append('path').attr('d', `M${sx(qs)},${yy - 6} L${sx(qs) + 6},${yy} L${sx(qs)},${yy + 6} L${sx(qs) - 6},${yy} Z`).style('fill', 'var(--accent)');
      if (qs == null) gg.append('text').attr('x', tx + tw).attr('y', yy + 16).attr('text-anchor', 'end').style('font-size', '9.5px').text('quiz never spoken');
      gg.append('rect').attr('x', 0).attr('y', y - 4).attr('width', W).attr('height', rowH).style('fill', 'transparent')
        .on('mousemove', (ev) => showTip(ev, c.name, [['Length', Math.round(sec) + ' s'], ['Stop scrolling', pct(c.hook_rate)], ...c.drops.map((v, i) => { const w = winOf(c, i); return [`${w.a}–${w.b} s`, `${pct(v, 0)} of viewers lost`]; }), ['Quiz first asked', qs == null ? 'never spoken' : Math.round(qs) + ' s'], ['Brand first on screen', bs == null ? '—' : Math.round(bs) + ' s']], wm.what ? `Biggest drop ${wm.a}–${wm.b} s. At ${wm.b} s on screen: ${wm.what}` : topicOf(c))).on('mouseleave', hideTip);
      y += rowH;
    });
  });
}
function renderStrips() {
  const el = $('#strips'), rows = C.filter((c) => c.seconds_data).sort((a, b) => (num(a.cac) ?? 1e9) - (num(b.cac) ?? 1e9));
  const W = el.clientWidth || 500, rowH = 26, lw = Math.min(150, d3.max(rows, (c) => measure(c.short, 11.5, 500)) + 10), rw = 66, maxT = d3.max(rows, (c) => c.seconds_data.length);
  const cw = (W - lw - rw) / maxT, H = rows.length * rowH + 20;
  const svg = svgIn(el, W, H, 'Red and pink share per second for each video');
  rows.forEach((c, i) => {
    const y = i * rowH, gg = svg.append('g').attr('data-id', c.creative).style('cursor', 'pointer');
    gg.append('text').attr('x', 0).attr('y', y + rowH / 2).attr('dy', '.35em').attr('class', 'ink').style('font-size', '11.5px').text(c.short);
    gg.selectAll('rect.s').data(c.seconds_data).join('rect').attr('x', (d) => lw + d[0] * cw).attr('y', y + 5).attr('width', cw + .3).attr('height', rowH - 10).style('fill', (d) => `rgba(var(--heat),${Math.max(.05, d[1])})`)
      .on('mousemove', (ev, d) => showTip(ev, `${c.short} · ${d[0]} s`, [['Red/pink pixels', pct(d[1], 0)], ['Warm pixels', pct(d[2], 0)]], d[3] ? 'Cut at this second' : null)).on('mouseleave', hideTip);
    const qs = num(c.quiz_second); if (qs != null) gg.append('text').attr('x', lw + qs * cw).attr('y', y + 6).attr('text-anchor', 'middle').attr('class', 'ink').style('font-size', '9px').text('▼');
    gg.append('text').attr('x', W).attr('y', y + rowH / 2).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono ink').style('font-size', '11px').text(c.cac ? inr(c.cac) : 'no orders');
  });
  for (let t = 0; t <= maxT; t += 20) svg.append('text').attr('x', lw + t * cw).attr('y', H - 4).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '9.5px').text(t + ' s');
}
const allAge = D.ages.find((a) => a.creative === 'ALL');
const restAge = 1 - (allAge['share_25-34'] || 0) - (allAge['share_35-44'] || 0);
const ageRatios = D.ages.filter((a) => a.creative !== 'ALL' && a['rs_per_meta_quiz_25-34'] && a['rs_per_meta_quiz_35-44']).map((a) => a['rs_per_meta_quiz_35-44'] / a['rs_per_meta_quiz_25-34']);
$('#whoNote').textContent = `${pct(allAge.female_spend_share)} of spend reached women; ${pct(allAge['share_25-34'])} went to ages 25–34, ${pct(allAge['share_35-44'])} to 35–44 and ${pct(restAge, 2)} to other or unknown ages. Inside each quiz campaign, Meta's cost per quiz for 35–44 is ${ageRatios.length ? `${Math.min(...ageRatios).toFixed(2)}× to ${Math.max(...ageRatios).toFixed(2)}×` : '—'} the 25–34 cost (Meta pixel quizzes, not our backend). Quiz campaigns only; the sales campaign is not split by age here.`;
function renderAge() {
  const el = $('#ageChart'), rows = D.ages.filter((a) => a.creative !== 'ALL').map((a) => ({a, c: {creative: null, short: a.creative, name: a.creative, spend: a.spend}})).sort((x, y) => y.c.spend - x.c.spend);
  const W = el.clientWidth || 480, rowH = 20, lw = Math.min(150, d3.max(rows, (r) => measure(r.c.short, 11, 500)) + 10), H = rows.length * rowH + 6;
  const svg = svgIn(el, W, H, 'Share of spend by age band per ad');
  const x = d3.scaleLinear().domain([0, 1]).range([lw, W]);
  rows.forEach(({a, c}, i) => {
    const y = i * rowH, gg = svg.append('g');
    gg.append('text').attr('x', 0).attr('y', y + rowH / 2).attr('dy', '.35em').attr('class', 'ink').style('font-size', '11px').text(c.short);
    const s1 = a['share_25-34'] || 0, s2 = a['share_35-44'] || 0;
    gg.append('rect').attr('x', x(0)).attr('y', y + 4).attr('width', x(s1) - x(0)).attr('height', rowH - 8).attr('rx', 3).style('fill', 'var(--accent)');
    gg.append('rect').attr('x', x(s1) + 1).attr('y', y + 4).attr('width', Math.max(0, x(s1 + s2) - x(s1) - 1)).attr('height', rowH - 8).attr('rx', 3).style('fill', 'var(--ob)');
    gg.append('rect').attr('x', 0).attr('y', y).attr('width', W).attr('height', rowH).style('fill', 'transparent')
      .on('mousemove', (ev) => showTip(ev, c.name, [['Women', pct(a.female_spend_share)], ['25–34 share', pct(s1)], ['35–44 share', pct(s2)], ['Meta ₹/quiz 25–34', inr2(a['rs_per_meta_quiz_25-34'])], ['Meta ₹/quiz 35–44', inr2(a['rs_per_meta_quiz_35-44'])]])).on('mouseleave', hideTip);
  });
}

/* =================== 9. MAKE NEXT: removed for round 3 (the 10 rules and 3 concepts were written from 1 Oct–18 Nov results; see CONTEXT-dashboard-r3.md) */

/* =================== 10. TESTS + GAPS =================== */
$('#testLede').textContent = `At today's rates (${inr2(T.cpl)} per quiz complete, ${inr(T.cac)} per order), ${affordable.length} of ${D.ab.length} tests fit a ₹3,00,000 budget: ${affordable.map((a) => 'T' + (D.ab.indexOf(a) + 1)).join(', ')}. 80% power, 5% significance, 50/50 split (rates from ${D.window}). The test ideas come from the deep checks' recommendations, which are judgements.`;
function renderAB() {
  const el = $('#abChart'), rows = D.ab.map((a, i) => ({a, i, hyp: testHyp[i] || a.test})), W = el.clientWidth || 900, rowH = 58, H = rows.length * rowH + 30;
  const svg = svgIn(el, W, H, 'Budget needed per A/B test, log scale');
  const lw = Math.min(W * .48, 470), x = d3.scaleLog().domain([100, d3.max(rows, (r) => r.a.budget_rs) * 1.5]).range([lw + 10, W - 90]);
  [1e3, 1e4, 1e5, 1e6, 1e7].filter((v) => v <= x.domain()[1]).forEach((v) => { svg.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', 18).attr('y2', H - 4).style('stroke', 'var(--line)'); svg.append('text').attr('x', x(v)).attr('y', 10).attr('text-anchor', 'middle').attr('class', 'mono').style('font-size', '10px').text(v >= 1e5 ? '₹' + v / 1e5 + 'L' : '₹' + v / 1e3 + 'k'); });
  const cap = 300000; svg.append('line').attr('x1', x(cap)).attr('x2', x(cap)).attr('y1', 18).attr('y2', H - 4).style('stroke', 'var(--good)').style('stroke-dasharray', '4 3');
  svg.append('text').attr('x', x(cap) + 4).attr('y', H - 2).attr('class', 'mono').style('font-size', '10px').style('fill', 'var(--good)').text('₹3L budget line');
  rows.forEach((r, k) => {
    const y = 28 + k * rowH, ok = r.a.affordable === 'yes', col = ok ? 'var(--good)' : 'var(--muted)';
    const fo = svg.append('foreignObject').attr('x', 0).attr('y', y - 4).attr('width', lw).attr('height', rowH - 4);
    fo.append('xhtml:div').style('font-size', '12.5px').style('line-height', '1.35').style('color', 'var(--ink)').html(`<b style="font-family:var(--mono);color:${ok ? 'var(--good)' : 'var(--muted)'}">T${k + 1}</b> ${esc(r.hyp)}<div style="font-size:11px;color:var(--muted)">${esc(r.a.primary_metric)} · detects ${esc(r.a.mde)} · ${int(r.a.per_arm)} ${esc(r.a.unit)} per arm</div>`);
    const b = svg.append('rect').attr('x', x(100)).attr('y', y + 4).attr('height', 16).attr('rx', 8).attr('width', 0).style('fill', col).style('opacity', ok ? .9 : .35);
    (reduce ? b : b.transition().duration(DUR).delay(k * 60)).attr('width', Math.max(4, x(r.a.budget_rs) - x(100)));
    svg.append('text').attr('x', W).attr('y', y + 12).attr('dy', '.35em').attr('text-anchor', 'end').attr('class', 'mono b').style('fill', ok ? 'var(--good)' : 'var(--ink)').text(inr(r.a.budget_rs));
  });
}
if (D.hypotheses.length) $('#hyp').innerHTML = `<table><thead><tr><th>#</th><th>Hypothesis</th><th>Result</th></tr></thead><tbody>${D.hypotheses.map((h) => `<tr><td>${h.id}</td><td>${esc(h.hypothesis)}</td><td>${esc(h.result)}</td></tr>`).join('')}</tbody></table><p class="note" style="padding:10px">Written after seeing the per-ad summary but before any trait-level work, so not a clean pre-registration.</p>`;
const gaps = [['Quiz result (advisable or non-advisable) on every doctor consultation and order record', 'Ranks ads on buyers among advisable women, the metric the checks point to', 'Quiz service and bookings', 'Low'],
  ['Slot lead time: first slot offered vs slot chosen, plus reminder sends and reads', 'Shows whether sooner slots lift the share of women who turn up', 'Booking tool', 'Medium'],
  ['Order date and channel on every order, linked to its booking', 'Cost per order without waiting weeks for late telesales orders to appear', 'Orders table / CRM', 'Medium'],
  ['Visit time, device and landing-page version', 'Where the site leaks, and which page version a woman saw', 'Website events', 'Medium'],
  ['Checks on the quiz submit → result and result → report steps', 'Whether the drop at questions 13–14 is real or a tracking gap', 'Website events', 'Low'],
  ['Daily Meta spend per ad', 'Daily cost per ad instead of per ad set', 'Meta Ads reporting', 'Low'],
  ['Doctor consultation-booked and order events sent to Meta (Conversions API)', 'Lets Meta optimise for buyers instead of quiz takers', 'Events → Conversions API', 'Medium'],
  ['Repeat purchase at 60 and 90 days', 'Cost per customer vs lifetime value; the kit is a 3- to 12-month programme', 'Orders table', 'Low'],
  ['Ad name saved on the telesales order', 'Credit for telesales orders without relying on the visit link', 'CRM order form', 'Low (no history)'],
  ['Comment text per ad', 'Pain phrases, objections, hook ideas', 'Meta Business Suite comments: ad ID, comment, date, no names', 'Low'],
  ['Files for two ads over ₹5k spend (Chin Hair video; cash-on-delivery sales static)', 'Lets their write-ups, tags and previews be added', 'Creative team', 'Low'],
  ['Competitor ads running 30+ days', 'What the category keeps running', 'Meta Ad Library: search "PCOS", India, active; note advertiser, start date, format, hook, promise', 'Low']];
$('#gaps').innerHTML = `<table><thead><tr><th>#</th><th>Missing</th><th>Would unlock</th><th>Where it lives</th><th>Effort</th></tr></thead><tbody>${gaps.map((r, i) => `<tr><td class="n">${i + 1}</td><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td class="muted">${esc(r[2])}</td><td><span class="eff ${r[3].split(' ')[0]}">${esc(r[3])}</span></td></tr>`).join('')}</tbody></table>`;
const defs = [['Hook rate (stop scrolling)', '3-second video plays ÷ impressions (Meta). Counted only in ad sets where at least 95% of impressions come from this ad, and only when those ad sets carry at least half of its impressions; otherwise shown as "—" (shared ad set). Trait groups use the same rule.'], ['Hold rate', 'ThruPlays ÷ 3-second plays, same ad sets as the hook rate'], ['Outbound CTR', 'Outbound clicks ÷ impressions'], ['Session rate', 'Website sessions ÷ outbound clicks'], ['Quiz start rate', 'Quiz starts ÷ sessions'], ['Quiz complete rate', 'Quiz completes ÷ quiz starts'], ['Lead', 'A completed quiz (non-advisable included)'], ['Advisable / non-advisable', 'The quiz result. Since early November non-advisable women are also sent to book a doctor consultation'], ['₹ per quiz (CPL)', 'Spend ÷ finished quizzes on our site. "Meta ₹ per quiz" uses Meta\'s own quiz count instead'], ['Doctor consultation rate', 'Doctor consultations booked ÷ finished quizzes'], ['Turned up (show rate)', 'Doctor consultations that took place ÷ those that took place or were missed'], ['Close rate', 'Telesales orders ÷ doctor consultations (can exceed 100%, see note)'], ['Order', 'A unique final order ID: website (paid online) or telesales/CRM'], ['Revenue', 'Order value; ₹2,899 where the order has none recorded'], ['Cost per customer (cost per order)', 'Spend ÷ orders (north-star metric)'], ['Revenue per ₹1 (ROAS)', 'Revenue ÷ spend'], ['Sales campaign', 'A retargeting campaign for women who started or finished the quiz or reached "buy now" without buying; Meta optimises it for purchase starts, so it has no Meta quiz count'], ['Confidence labels', 'Findings carry the label of the check behind them: observed = a count from the data; high/medium confidence = the check\'s own rating (same direction in two periods, intervals and leave-one-out tests)'], ['Intervals', '95% Wilson interval for rates; 2,000-draw bootstrap for cost per customer']];
$('#defs').innerHTML = `<table><tbody>${defs.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td></tr>`).join('')}</tbody></table>`;
$('#recon').textContent = `Spend ${inr2(T.spend)} (Meta, ad level) · sessions ${int(T.sessions)} · leads ${int(T.quiz_completed)} · doctor consultations ${int(T.dc_booked)} (${int(T.dc_consulted)} held) · orders ${T.orders} (${T.web_orders} web / ${T.crm_orders} telesales) · revenue ${inr2(T.revenue)} all tie between the campaign, ad and visit-level tables. Meta reports ${int(T.meta_quiz_completed)} finished quizzes in the quiz campaigns, ${D.meta_vs_backend}× our backend's count there; our backend is the source of truth. Scope: ${CAMPS.filter((c) => c.kind === 'quiz').length} Meta quiz campaigns (${quizC.length} spent) plus the sales campaign, sessions dated ${D.window}; the ${pl(NC,'ad')} shown (more than ₹5,000 spend each) carry ${inr2(H.creatives_spend)} of spend and ${H.creatives_orders} of ${pl(T.orders,'order')}. Comparison: ${D.compare_window} recomputed on the same data date (${inr2(TC.spend)}, ${TC.orders} orders); the sales campaign did not exist then.`;

/* =================== takeaway titles + how to read (27 Nov) =================== */
(() => {
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const red = fsteps.map((f, i) => i && f[1] / fsteps[i - 1][1] < .1 ? f[0].toLowerCase() : null).filter(Boolean);
  set('tFunnel', `Women drop off most at ${red.length} points: ${red.slice(0, -1).join(', ')}${red.length > 1 ? ' and ' : ''}${red[red.length - 1]}`);
  set('hFunnel', `Each bar is how many people reached that step; the % on the right is the share who made it from the step above (red = fewer than 1 in 10). The first two rows are Meta numbers, too big to draw to scale. Steps after the quiz don't strictly follow each other: a woman can buy through telesales without paying online. Hover a step to compare the ad you picked.`);
  set('tOrders', `${pct(T.crm_orders / T.orders, 0)} of orders are closed by telesales, not on the website`);
  set('hOrders', `One bar = all ${pl(T.orders,'order')}, split by where the sale happened. Hover a part for the count.`);
  set('tDaily', `Each day ${pct(drMin, 1)}–${pct(drMax, 1)} of finished quizzes booked a doctor consultation`);
  set('hDaily', 'Each bar is one day: the share of women who finished the quiz that day and booked a doctor consultation.');
  const real = K.by_ad.filter((e) => e.creative !== '_other'), top = real.reduce((a, b) => b.rate[0] > a.rate[0] ? b : a, real[0]);
  set('consultByTitle', `${nmC(top.creative)} has the highest doctor consultation rate: ${pct(top.rate[0], 1)} of its quiz-takers book one (${top.consults} of ${int(top.quiz)}), against ${pct(avg, 1)} for all ads`);
  set('hBy', `Each dot is one ad with 50+ quizzes in ${fmtD(K.window_from)}–${fmtD(K.window_to)}. The line is the likely range; dashed line = all ads. Green = clearly above average, red = clearly below.`);
  if (egMax) { const weekOrders = D.orders_weekly.filter((d) => d.week_start === egMax.week_start), wTot = d3.sum(weekOrders, (d) => d.orders), wTop = d3.sum(weekOrders.filter((d) => d.creative === TOPC.creative), (d) => d.orders);
  set('tWeekly', `In the week of ${fmtD(egMax.week_start)}, ${TOPC.short}'s own ad sets took ${pct(egMax.share, 0)} of the budget; it brought ${wTot ? pct(wTop / wTot, 0) : '—'} of that week's orders (${wTop} of ${wTot})`); }
  set('hWeekly', 'Each week has two columns: left = how Meta split the budget across ads, right = which ads that week\'s orders came from. Same colour = same ad. If an ad\'s slice is much taller on the left than the right, it is getting money without bringing buyers.');
  const sh = (c) => [c.spend / T.spend, c.orders / T.orders];
  const [ks, ko] = sh(KIT), [es, eo] = sh(QZ);
  set('tContrib', `${KIT.short} brought ${pct(ko)} of orders on ${pct(ks)} of the budget; ${QZ.short} brought ${pct(eo)} on ${pct(es)}`);
  set('hContrib', `% = this ad's slice of the total. Share of spend = the ad's spend ÷ all Meta spend in the ${quizC.length + salesC.length} campaigns that spent (${inr(T.spend)}). Share of orders = the ad's orders ÷ all ${pl(T.orders,'order')}. Example: ${KIT.short} spent ${inr(KIT.spend)}, which is ${pct(KIT.spend / T.spend)} of all spend, and brought ${pl(KIT.orders,'order')}, which is ${pct(KIT.orders / T.orders)} of all orders. Each row is one ad: hollow dot = share of spend, filled dot = share of orders. Filled dot further right (green) = it brings more than its fair share of orders; further left (red) = less. The number on the right divides the two (${pct(KIT.orders / T.orders)} ÷ ${pct(KIT.spend / T.spend)} = ${((KIT.orders / T.orders) / (KIT.spend / T.spend)).toFixed(2)}× for ${KIT.short}); 1× = orders exactly in line with spend.`);
  { const rt = retByType().sort((a, b) => b.half - a.half), best = rt[0], worst = rt[rt.length - 1];
    const hk = [...rt].sort((a, b) => b.hook - a.hook)[0], nv = (r) => r.n + (r.n > 1 ? ' videos' : ' video');
    if (rt.length) set('tRet', `${FMT[hk.f]} videos get the most viewers to 25% (${pct(hk.hook, 0)}, ${nv(hk)}); ${FMT[best.f].toLowerCase()} keeps the most of them to halfway (${pct(best.half, 0)}, ${nv(best)}); ${FMT[worst.f].toLowerCase()} the fewest (${pct(worst.half, 0)}, ${nv(worst)})`);
    set('hRet', `Top chart: each type of video with a file analysed, pooled. Left bar = share of impressions that reached 25% of the video; right bar = of those, the share still watching at the halfway mark. Below: every video, grouped by type, with what it is about. Each box is a stretch of the video (Meta only reports viewers at 25/50/75/95/100%) and shows the share of viewers lost there; darker = more lost, outlined = the biggest drop in the middle. On the right, the video's timeline: ◆ quiz first asked, ■ brand first on screen. Videos without a file analysed yet are not shown.`); }
  const gw = G('warm_visual', 'warm'), gn = G('warm_visual', 'neutral');
  if (gw && gn) {
    set('tColour', `Warm vs cooler videos: cost per customer ${inr(gw.cac)} vs ${inr(gn.cac)}; ${pct(gw.opl[0], 2)} vs ${pct(gn.opl[0], 2)} of quiz-takers order`);
    set('hColour', `Across ${gw.n} warm and ${gn.n} cooler videos (warm = warm-pixel share at or above the median of the videos analysed; ${gw.cac_label.toLowerCase()} on cost per customer). Stop-scroll rates are not compared here. Each row below is one video; each thin slice is one second, darker = more of the screen is red or pink. ▼ = when the quiz is first said. Sorted from cheapest to most expensive customer.`);
  }
  set('tAge', `${pct(allAge.female_spend_share)} of spend reaches women; ${pct((allAge['share_25-34'] || 0) + (allAge['share_35-44'] || 0), 2)} goes to ages 25–44`);
  set('hAge', 'Each bar is one quiz campaign\'s spend split by age: rose = 25–34, blue = 35–44. Hover for Meta\'s cost per quiz in each age band.');
  set('tAB', `Only ${affordable.length} of ${D.ab.length} tests fit a ₹3 lakh budget`);
  set('hAB', 'Each bar is the budget a test needs to give a reliable answer (log scale: each grid line is 10× the last). Green = fits within ₹3 lakh (dashed line). Tests on orders cost far more because orders are rare.');
})();

/* =================== nav: scroll spy + progress =================== */
const links = [...document.querySelectorAll('#links a')];
const secs = links.map((a) => document.querySelector(a.getAttribute('href')));
const onScroll = () => {
  const y = scrollY + 120; let cur = 0; secs.forEach((s, i) => { if (s && s.offsetTop <= y) cur = i; });
  links.forEach((a, i) => a.classList.toggle('on', i === cur));
  const h = document.documentElement.scrollHeight - innerHeight; $('#prog').style.width = (h > 0 ? scrollY / h * 100 : 0) + '%';
};
addEventListener('scroll', onScroll, {passive: true});

/* =================== render =================== */
function renderAllCharts() { renderMinis(); renderExplorer(); renderFunnel(); renderOrders(); renderConsultDaily(); renderConsultBy(); renderWeekly(); renderContrib(); renderTrait(); renderRet(); renderStrips(); renderAge(); renderAB(); paint(); }
syncSegs(); renderTraitMetric(); renderDetail(); renderAllCharts(); onScroll();
let rt, lastW = innerWidth; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs(innerWidth - lastW) < 8) return; lastW = innerWidth; renderAllCharts(); renderDetail(); }, 150); });
})();
