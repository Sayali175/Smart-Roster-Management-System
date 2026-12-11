/* Roster engine: pure logic, no DOM. Data in -> roster + issues out. */
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const CAL = { '365': '365 days (incl. Sundays & holidays)', 'EXH': 'Daily, public holidays off', 'EXSH': 'Sundays & public holidays off' };
const pad = n => String(n).padStart(2, '0');
const R = s => (s.rosters[s.month] ||= { cells: {}, status: 'draft', approvals: {} });

function monthDays(ym) {
  const [y, m] = ym.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), out = [];
  for (let d = 1; d <= n; d++) out.push({ iso: `${y}-${pad(m)}-${pad(d)}`, dow: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), d });
  return out;
}
const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0); };
const clone = o => JSON.parse(JSON.stringify(o));

function buildCtx(s) {
  const c = { days: monthDays(s.month), hol: new Set(s.holidays.map(h => h.date)) };
  c.dayBy = Object.fromEntries(c.days.map(d => [d.iso, d]));
  c.proc = Object.fromEntries(s.processes.map(p => [p.id, p]));
  c.emp = Object.fromEntries(s.employees.map(e => [e.id, e]));
  c.brand = Object.fromEntries(s.brands.map(b => [b.id, b]));
  c.assigned = {}; s.processes.forEach(p => c.assigned[p.id] = []);
  s.employees.forEach(e => e.processIds.forEach(pid => c.assigned[pid] && c.assigned[pid].push(e.id)));
  c.leave = {};
  s.leaves.filter(l => l.status === 'approved').forEach(l => c.days.forEach(d => { if (d.iso >= l.from && d.iso <= l.to) c.leave[l.empId + '|' + d.iso] = l.type; }));
  c.weeks = []; let cur = [];
  c.days.forEach(d => { if (d.dow === 1 && cur.length) { c.weeks.push(cur); cur = []; } cur.push(d); });
  if (cur.length) c.weeks.push(cur);
  c.cells = R(s).cells; c.s = s;
  return c;
}
function operating(p, day, c) {
  const ph = c.hol.has(day.iso);
  if (p.calendar === '365') return true;
  if (p.calendar === 'EXH') return !ph;
  return !ph && day.dow !== 0;
}
function required(p, day, c) {
  if (!operating(p, day, c)) return 0;
  const o = p.dateOverrides && p.dateOverrides[day.iso]; if (o != null) return o;
  const w = p.dayOverrides && p.dayOverrides[day.dow]; return w != null ? w : p.minCoverage;
}
const cell = (c, e, iso) => (c.cells[e] || {})[iso];
const eff = (c, e, iso) => c.leave[e + '|' + iso] || (cell(c, e, iso) || {}).s || null;
function empClosed(emp, day, c) {
  if (!emp.processIds.length) return day.dow === 0 || c.hol.has(day.iso);
  return emp.processIds.every(pid => c.proc[pid] && !operating(c.proc[pid], day, c));
}
function staffing(c, pid, iso) {
  const working = c.assigned[pid].filter(e => eff(c, e, iso) === 'W');
  const covers = [];
  for (const e in c.cells) { const x = c.cells[e][iso]; if (x && x.cover && x.cover.includes(pid) && eff(c, e, iso) === 'W' && !c.assigned[pid].includes(e)) covers.push(e); }
  return { working, covers, have: working.length + covers.length };
}

/* ---------- validation ---------- */
function validate(s) {
  const c = buildCtx(s), issues = [], cov = {}, empDay = {};
  const brandName = id => (c.brand[id] || {}).name, plabel = p => `${brandName(p.brandId)} · ${p.name}`;
  const push = (sev, type, msg, o = {}) => { issues.push({ id: `${type}|${o.empId || o.pid || ''}|${o.date || ''}`, sev, type, msg, ...o }); if (o.empId && o.date) { const k = o.empId + '|' + o.date; if (sev === 'error' || !empDay[k]) empDay[k] = sev; } };
  const max = s.settings.maxConsecutive;
  s.processes.forEach(p => {
    cov[p.id] = {};
    if (!c.assigned[p.id].length) push('error', 'orphan', `${plabel(p)} has no employee assigned.`, { pid: p.id });
    c.days.forEach(d => {
      const req = required(p, d, c), st = staffing(c, p.id, d.iso);
      cov[p.id][d.iso] = { req, ...st };
      if (req > 0 && st.have < req) {
        const off = c.assigned[p.id].filter(e => eff(c, e, d.iso) !== 'W').map(e => `${c.emp[e].name} (${eff(c, e, d.iso) || 'unplanned'})`);
        const none = st.have === 0;
        push('error', 'gap', `${plabel(p)}: ${none ? 'nobody available' : st.have + ' of ' + req + ' staffed'} on ${fmt(d.iso)}.` + (off.length ? ` Unavailable: ${off.join(', ')}.` : ''), { pid: p.id, date: d.iso, brandId: p.brandId, have: st.have, req });
      }
    });
  });
  s.employees.forEach(e => {
    if (!e.processIds.length) push('warn', 'noassign', `${e.name} has no brand/process assignment.`, { empId: e.id });
    let run = 0, unplanned = 0;
    c.days.forEach(d => {
      const st = eff(c, e.id, d.iso), x = cell(c, e.id, d.iso) || {}, covers = (x.cover || []);
      if (!st) unplanned++;
      run = st === 'W' ? run + 1 : 0;
      if (run === max + 1) push('error', 'run', `${e.name} works more than ${max} days in a row (up to ${fmt(d.iso)}).`, { empId: e.id, date: d.iso });
      if (st === 'W' && (e.cannotWork || []).includes(d.dow)) push('error', 'avail', `${e.name} is scheduled on ${fmt(d.iso)} but is not available on ${DOW[d.dow]}s.`, { empId: e.id, date: d.iso });
      if (covers.length && st !== 'W') push('error', 'coverinvalid', `${e.name} is set to cover ${covers.map(p => c.proc[p] ? plabel(c.proc[p]) : p).join(', ')} on ${fmt(d.iso)} but is not working.`, { empId: e.id, date: d.iso });
      if (covers.length && st === 'W') {
        covers.forEach(pid => { const p = c.proc[pid]; if (p && !required(p, d, c)) push('warn', 'covernoneed', `${e.name} is covering ${plabel(p)} on ${fmt(d.iso)} when it is closed.`, { empId: e.id, date: d.iso, pid }); });
        if (covers.length > s.settings.maxCovers) push('warn', 'overload', `${e.name} covers ${covers.length} extra processes on ${fmt(d.iso)} (limit ${s.settings.maxCovers}): overlapping responsibilities.`, { empId: e.id, date: d.iso });
      }
      if (st === 'W' && e.processIds.length && empClosed(e, d, c) && !covers.length) push('warn', 'closedwork', `${e.name} works on ${fmt(d.iso)} when all their processes are closed (comp-off due).`, { empId: e.id, date: d.iso });
      if (st === 'WO' && (e.prefOff || []).length && !(e.prefOff.includes(d.dow)) && !empClosed(e, d, c) && !(e.cannotWork || []).includes(d.dow))
        push('pref', 'pref', `${e.name}: weekly off on ${DOW[d.dow]} ${fmt(d.iso)}; prefers ${e.prefOff.map(x => DOW[x]).join('/')}.`, { empId: e.id, date: d.iso });
    });
    c.weeks.forEach(w => {
      if (w.length < 7) return;
      const sts = w.map(d => eff(c, e.id, d.iso));
      if (sts.includes(null)) return;
      if (!sts.includes('WO') && sts.filter(x => x === 'L' || x === 'CO').length < 3) push('error', 'weekoff', `${e.name} has no weekly off in the week of ${fmt(w[0].iso)}.`, { empId: e.id, date: w[0].iso });
    });
    if (unplanned) push('warn', 'unplanned', `${e.name} has ${unplanned} unplanned day${unplanned > 1 ? 's' : ''}. Generate or fill the roster.`, { empId: e.id, date: c.days.find(d => !eff(c, e.id, d.iso)).iso });
  });
  const rank = { error: 0, warn: 1, pref: 2 };
  issues.sort((a, b) => rank[a.sev] - rank[b.sev] || (a.date || '').localeCompare(b.date || ''));
  return { issues, cov, empDay, c };
}
function fmt(iso) { const [y, m, d] = iso.split('-').map(Number); return `${DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m - 1]}`; }
const errCount = s => validate(s).issues.filter(i => i.sev === 'error').length;
function diffIssues(a, b) {
  const ia = new Set(a.issues.map(i => i.id)), ib = new Set(b.issues.map(i => i.id));
  return { added: b.issues.filter(i => !ia.has(i.id)), resolved: a.issues.filter(i => !ib.has(i.id)) };
}
function metrics(s, v) {
  v = v || validate(s); let slots = 0, ok = 0;
  Object.values(v.cov).forEach(days => Object.values(days).forEach(x => { if (x.req > 0) { slots++; if (x.have >= x.req) ok++; } }));
  const cnt = k => v.issues.filter(i => i.sev === k).length, c = v.c;
  const wk = s.employees.map(e => c.days.filter(d => (d.dow === 0 || d.dow === 6) && (cell(c, e.id, d.iso) || {}).s === 'WO' && !(cell(c, e.id, d.iso) || {}).auto).length);
  let covers = 0; Object.values(c.cells).forEach(r => Object.values(r).forEach(x => covers += (x.cover || []).length));
  return { slots, ok, pct: slots ? Math.round(1000 * ok / slots) / 10 : 100, errors: cnt('error'), warns: cnt('warn'), prefs: cnt('pref'), weekendSpread: wk.length ? Math.max(...wk) - Math.min(...wk) : 0, covers };
}

/* ---------- generation ---------- */
const PLANS = {
  balanced: { label: 'Balanced', desc: 'Coverage first, then fair spread of offs and weekends.', wPref: 25, wSpread: 8, wFair: 18 },
  preference: { label: 'Preference-first', desc: 'Honours preferred weekly-off days wherever coverage allows.', wPref: 90, wSpread: 3, wFair: 5 },
  spread: { label: 'Even coverage', desc: 'Spreads offs evenly across the week to keep every day equally staffed.', wPref: 8, wSpread: 25, wFair: 10 }
};
function generate(s, opts = {}) {
  const o = { plan: 'balanced', seed: 1, autoCover: true, keepLocked: true, ...opts }, W = PLANS[o.plan] || PLANS.balanced;
  const r = R(s), c = buildCtx(s);
  s.employees.forEach(e => {
    r.cells[e.id] ||= {};
    c.days.forEach(d => { const x = r.cells[e.id][d.iso]; if (!o.onlyEmpty && !(o.keepLocked && x && x.lock)) delete r.cells[e.id][d.iso]; });
  });
  if (!o.onlyEmpty) { r.status = 'draft'; r.approvals = {}; }
  // natural offs: closed days and personal unavailability
  s.employees.forEach(e => c.days.forEach(d => {
    if (r.cells[e.id][d.iso] || c.leave[e.id + '|' + d.iso]) return;
    if (empClosed(e, d, c)) r.cells[e.id][d.iso] = { s: c.hol.has(d.iso) ? 'PH' : 'WO', auto: 1 };
    else if ((e.cannotWork || []).includes(d.dow)) r.cells[e.id][d.iso] = { s: 'WO', auto: 1 };
  }));
  const off = {}, wkend = {};
  const flex = e => Math.min(99, ...e.processIds.map(p => (c.assigned[p] || []).length));
  const order = [...s.employees].sort((a, b) => flex(a) - flex(b) || a.id.localeCompare(b.id));
  const cost = (e, d) => {
    let k = 0;
    e.processIds.forEach(pid => {
      const p = c.proc[pid], req = required(p, d, c); if (!req) return;
      const staff = c.assigned[pid].filter(x => { const t = eff(c, x, d.iso); return t == null || t === 'W'; }).length;
      k += (Math.max(0, req - (staff - 1)) - Math.max(0, req - staff)) * 1000;
    });
    if ((e.prefOff || []).includes(d.dow)) k -= W.wPref;
    k += W.wSpread * (off[d.iso] || 0);
    if (d.dow === 0 || d.dow === 6) k += W.wFair * (wkend[e.id] || 0);
    return k + (hash(o.seed + e.id + d.iso) % 7);
  };
  const place = (e, d) => { r.cells[e.id][d.iso] = { s: 'WO' }; off[d.iso] = (off[d.iso] || 0) + 1; if (d.dow === 0 || d.dow === 6) wkend[e.id] = (wkend[e.id] || 0) + 1; };
  order.forEach(e => {
    c.weeks.forEach(w => {
      if (w.length < 7) return;
      const st = w.map(d => eff(c, e.id, d.iso));
      if (st.includes('WO') || st.filter(x => x === 'L' || x === 'CO').length >= 3) return;
      const cand = w.filter(d => !eff(c, e.id, d.iso)); if (!cand.length) return;
      place(e, cand.map(d => [cost(e, d), d]).sort((a, b) => a[0] - b[0])[0][1]);
    });
    // consecutive-day safety net
    let run = [];
    c.days.forEach(d => {
      if (eff(c, e.id, d.iso) == null || eff(c, e.id, d.iso) === 'W') run.push(d); else run = [];
      if (run.length > s.settings.maxConsecutive) {
        // choose an off day near the middle of the run so both halves stay within the limit
        const mid = run.length / 2, cand = run.map((x, i) => [x, i]).filter(([x]) => !eff(c, e.id, x.iso));
        if (cand.length) { const [x] = cand.map(([x, i]) => [cost(e, x) + Math.abs(i - mid) * 4, x]).sort((a, b) => a[0] - b[0])[0].slice(1).concat(0); place(e, x); run = run.filter(y => y.iso > x.iso); }
      }
    });
  });
  s.employees.forEach(e => c.days.forEach(d => { if (!eff(c, e.id, d.iso)) r.cells[e.id][d.iso] = { s: 'W' }; }));
  if (o.autoCover) autoCover(s);
  return r;
}
function coverCandidates(s, c, pid, iso, limit = true) {
  const p = c.proc[pid], d = c.dayBy[iso], out = [];
  s.employees.forEach(e => {
    if (e.processIds.includes(pid) || eff(c, e.id, iso) !== 'W' || (e.cannotWork || []).includes(d.dow)) return;
    const x = cell(c, e.id, iso) || {}, n = (x.cover || []).length;
    if (limit && n >= s.settings.maxCovers) return;
    if ((x.cover || []).includes(pid)) return;
    const ownBrand = e.processIds.some(q => c.proc[q] && c.proc[q].brandId === p.brandId), me = c.emp[c.assigned[pid][0]];
    const samePod = me && me.podId === e.podId;
    let load = 0; c.days.forEach(dd => load += ((cell(c, e.id, dd.iso) || {}).cover || []).length);
    // prefer people whose own processes are lightly loaded that day
    const busy = e.processIds.reduce((a, q) => a + (c.proc[q] ? required(c.proc[q], d, c) : 0), 0);
    out.push({ empId: e.id, kind: 'cover', pid, date: iso, cost: (ownBrand ? 1 : samePod ? 4 : 12) + load * 1.5 + busy * 0.5 + n * 6, scope: ownBrand ? 'same brand' : samePod ? 'same pod' : 'other pod' });
  });
  return out.sort((a, b) => a.cost - b.cost);
}
function autoCover(s) {
  const c = buildCtx(s);
  c.days.forEach(d => s.processes.forEach(p => {
    let gap = required(p, d, c) - staffing(c, p.id, d.iso).have;
    while (gap > 0) {
      const cand = coverCandidates(s, c, p.id, d.iso)[0]; if (!cand) break;
      const x = c.cells[cand.empId][d.iso]; x.cover = [...(x.cover || []), p.id]; gap--;
    }
  }));
}

/* ---------- editing, suggestions, repair ---------- */
function cloneState(s) { const r = R(s); return { ...s, rosters: { ...s.rosters, [s.month]: { ...r, cells: clone(r.cells) } } }; }
function applyAction(s, a) {
  const c = R(s).cells; c[a.empId] ||= {};
  if (a.kind === 'cover') { const x = c[a.empId][a.date] ||= { s: 'W' }; x.cover = [...(x.cover || []), a.pid]; x.lock = true; }
  if (a.kind === 'moveWO') { c[a.empId][a.from] = { s: 'W', lock: true }; c[a.empId][a.to] = { s: 'WO', lock: true }; }
}
function cleanCovers(s) {
  const c = buildCtx(s); let n = 0;
  for (const e in c.cells) for (const iso in c.cells[e]) { const x = c.cells[e][iso]; if (x.cover && x.cover.length && eff(c, e, iso) !== 'W') { delete x.cover; n++; } }
  return n;
}
function describe(s, a) {
  const c = buildCtx(s), e = c.emp[a.empId];
  if (a.kind === 'cover') return `Ask ${e.name} (${a.scope}) to cover on ${fmt(a.date)}`;
  return `Move ${e.name}'s weekly off from ${fmt(a.from)} to ${fmt(a.to)}`;
}
function suggestForGap(s, pid, iso, base) {
  base = base ?? errCount(s);
  const c = buildCtx(s), d = c.dayBy[iso], acts = coverCandidates(s, c, pid, iso);
  const wk = c.weeks.find(w => w.some(x => x.iso === iso));
  c.assigned[pid].forEach(eid => {
    const x = cell(c, eid, iso);
    if (x && x.s === 'WO' && !c.leave[eid + '|' + iso] && !(x.auto)) wk.forEach(w2 => {
      if (w2.iso === iso) return; const y = cell(c, eid, w2.iso);
      if (y && y.s === 'W' && !c.leave[eid + '|' + w2.iso] && !(c.emp[eid].cannotWork || []).includes(w2.dow))
        acts.push({ kind: 'moveWO', empId: eid, from: iso, to: w2.iso, pid, date: iso, cost: 5 + ((c.emp[eid].prefOff || []).includes(w2.dow) ? 0 : 6) });
    });
  });
  const res = [];
  acts.slice(0, 24).forEach(a => {
    const t = cloneState(s); applyAction(t, a); const after = errCount(t);
    if (after < base) res.push({ ...a, delta: base - after, text: describe(s, a) });
  });
  return res.sort((a, b) => b.delta - a.delta || a.cost - b.cost).slice(0, 5);
}
function autoRepair(s) {
  const log = []; let guard = 0;
  cleanCovers(s);
  while (guard++ < 400) {
    const v = validate(s), base = v.issues.filter(i => i.sev === 'error').length;
    const gaps = v.issues.filter(i => i.type === 'gap'); let done = false;
    for (const g of gaps) {
      const sug = suggestForGap(s, g.pid, g.date, base);
      if (sug.length) { applyAction(s, sug[0]); log.push(sug[0].text + ' for ' + g.msg.split(':')[0]); done = true; break; }
    }
    if (!done) break;
  }
  return log;
}
function setCell(s, empId, iso, st, cover) {
  const r = R(s); r.cells[empId] ||= {};
  r.cells[empId][iso] = { s: st, lock: true, ...(cover && cover.length && st === 'W' ? { cover } : {}) };
}
