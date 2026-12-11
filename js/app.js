/* Smart Roster Management System: UI layer */
let S, V; const UI = { page: 'dashboard', scope: 'company', sid: '', drawer: null, draft: null, sev: 'all', open: null, chg: null };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'smart-roster-v3';
const nm = id => (S.employees.find(e => e.id === id) || { name: '?' }).name;
const first = id => nm(id).split(' ')[0];
const brandOf = id => S.brands.find(b => b.id === id) || { name: '?' };
const procOf = id => S.processes.find(p => p.id === id);
const plabel = id => { const p = procOf(id); return p ? `${brandOf(p.brandId).name} · ${p.name}` : '?'; };
const podOf = id => S.pods.find(p => p.id === id) || { name: '–' };
const uid = pre => pre + Date.now().toString(36) + Math.floor(Math.random() * 99);
const dayOf = iso => V.c.dayBy[iso];

function load() { try { const j = localStorage.getItem(KEY); if (j) { S = JSON.parse(j); return; } } catch (e) {} reset(); }
function reset() { S = sampleData(); generate(S); R(S).status = 'draft'; S.log = [{ t: Date.now(), m: 'Sample data loaded and January 2027 roster generated.' }]; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
function recalc() { V = validate(S); save(); }
function log(m, notify) { S.log.unshift({ t: Date.now(), m, notify }); S.log = S.log.slice(0, 80); }
function commit(msg, affected) {
  const r = R(S);
  if (r.status === 'published' && msg) { r.revised = true; log(msg + (affected && affected.length ? ` Notification queued for ${[...new Set(affected)].map(nm).join(', ')}.` : ''), true); }
  else if (msg) log(msg);
  recalc(); render();
}
function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; $('toastHost').appendChild(t); setTimeout(() => t.remove(), 3800); }
function cloneS() { return clone(S); }
function sim(mut) { const t = cloneS(); mut(t); cleanCovers(t); const v2 = validate(t); return { t, v2, d: diffIssues(V, v2) }; }

/* ---------- shell ---------- */
const PAGES = [['dashboard', 'Dashboard'], ['roster', 'Roster'], ['issues', 'Issues & fixes'], ['changes', 'Handle a change'], ['_', 'Setup'], ['team', 'Team'], ['brands', 'Brands & processes'], ['pods', 'Pods'], ['calendar', 'Holidays & leaves'], ['_', 'Project'], ['about', 'Approach & README'], ['repo', 'Repo files (GitHub)']];
function render() {
  if (!V) recalc();
  const errs = V.issues.filter(i => i.sev === 'error').length, r = R(S);
  $('nav').innerHTML = `<div class="logo">Smart Roster<small>Operations planner</small></div>` + PAGES.map(([k, l]) => k === '_' ? `<div class="grp">${l}</div>` :
    `<button data-a="nav" data-p="${k}" class="${UI.page === k ? 'on' : ''}">${l}${k === 'issues' ? `<span class="badge ${errs ? '' : 'ok'}">${errs || '✓'}</span>` : ''}</button>`).join('');
  const titles = Object.fromEntries(PAGES.filter(p => p[0] !== '_'));
  const statusLabel = r.status === 'published' ? (r.revised ? 'Published · revised' : 'Published') : r.status === 'review' ? 'In pod-lead review' : 'Draft';
  $('main').innerHTML = `<header class="top"><h1>${titles[UI.page]}</h1>
    <label class="row sub">Month <input type="month" value="${S.month}" data-c="month"></label>
    <span class="chip ${r.status}">${statusLabel}</span>
    <button class="btn" data-a="gen">Generate roster</button><button class="btn pri" data-a="workflow">Review &amp; publish</button></header>
    <div id="page">${pages[UI.page]()}</div>`;
  renderDrawer();
}
function setMonth(m) { if (!m) return; S.month = m; const had = S.rosters[m]; R(S); recalc(); if (!had) { generate(S); log(`Generated roster for ${m}.`); recalc(); toast(`No roster existed for ${m}: generated one.`); } render(); }

/* ---------- grid + coverage matrix ---------- */
const CODE = { W: 'W', WO: 'WO', PH: 'PH', L: 'L', CO: 'CO' };
function monthLabel() { const [y, m] = S.month.split('-'); return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }); }
function headRow(label) {
  return `<thead><tr><th class="nm">${label}</th>${V.c.days.map(d => `<th class="${V.c.hol.has(d.iso) ? 'hol' : d.dow === 0 ? 'sun' : ''}" title="${V.c.hol.has(d.iso) ? S.holidays.find(h => h.date === d.iso).name : fmt(d.iso)}">${DOW[d.dow][0]}<br><b>${d.d}</b></th>`).join('')}</tr></thead>`;
}
function empCells(e, hl) {
  const c = V.c;
  return c.days.map(d => {
    const st = eff(c, e.id, d.iso), x = cell(c, e.id, d.iso) || {}, sev = V.empDay[e.id + '|' + d.iso];
    const cv = (x.cover || []).filter(p => c.proc[p]);
    const tip = `${e.name} · ${fmt(d.iso)} · ${st || 'unplanned'}${cv.length ? ' · covering ' + cv.map(plabel).join(', ') : ''}`;
    const dim = hl && cv.length && !cv.includes(hl) ? '' : '';
    return `<td class="c ${st || 'N'} ${sev === 'error' ? 'bad' : sev === 'warn' ? 'badw' : sev === 'pref' ? 'badp' : ''}" data-a="cell" data-e="${e.id}" data-d="${d.iso}" title="${esc(tip)}">${st || ''}${cv.length ? '<i>+' + cv.length + '</i>' : ''}${x.lock ? '<u></u>' : ''}</td>`;
  }).join('');
}
function scopeEmps() {
  const all = S.employees, c = V.c;
  const coverers = pid => all.filter(e => Object.values(c.cells[e.id] || {}).some(x => (x.cover || []).includes(pid)));
  const lead = e => S.pods.some(p => p.leadId === e.id) ? 0 : 1;
  switch (UI.scope) {
    case 'pod': return [{ title: podOf(UI.sid).name, list: all.filter(e => e.podId === UI.sid).sort((a, b) => lead(a) - lead(b)) }];
    case 'brand': { const ps = S.processes.filter(p => p.brandId === UI.sid).map(p => p.id); const set = new Set(all.filter(e => e.processIds.some(p => ps.includes(p))).map(e => e.id)); ps.forEach(p => coverers(p).forEach(e => set.add(e.id))); return [{ title: brandOf(UI.sid).name, list: all.filter(e => set.has(e.id)) }]; }
    case 'process': { const set = new Set(c.assigned[UI.sid] || []); coverers(UI.sid).forEach(e => set.add(e.id)); return [{ title: plabel(UI.sid), list: all.filter(e => set.has(e.id)) }]; }
    case 'employee': return [{ title: '', list: all.filter(e => e.id === UI.sid) }];
    default: return S.pods.map(p => ({ title: p.name + (p.leadId ? ` · lead ${nm(p.leadId)}` : ''), list: all.filter(e => e.podId === p.id).sort((a, b) => lead(a) - lead(b)) })).concat([{ title: 'No pod', list: all.filter(e => !S.pods.some(p => p.id === e.podId)) }]).filter(g => g.list.length);
  }
}
function scopeProcs() {
  const all = S.processes, groups = scopeEmps(), ids = new Set(groups.flatMap(g => g.list.flatMap(e => e.processIds)));
  if (UI.scope === 'company') return all;
  if (UI.scope === 'brand') return all.filter(p => p.brandId === UI.sid);
  if (UI.scope === 'process') return all.filter(p => p.id === UI.sid);
  return all.filter(p => ids.has(p.id));
}
function gridHTML() {
  const c = V.c, groups = scopeEmps(), hl = UI.scope === 'process' ? UI.sid : null;
  const rows = groups.map(g => (g.title ? `<tr class="podrow"><td colspan="${c.days.length + 1}">${esc(g.title)}</td></tr>` : '') + g.list.map(e => {
    const own = UI.scope === 'process' ? e.processIds.includes(UI.sid) : UI.scope === 'brand' ? e.processIds.some(p => procOf(p) && procOf(p).brandId === UI.sid) : true;
    return `<tr><td class="nm" title="${esc(e.name + ' · ' + e.processIds.map(plabel).join(', '))}"><b>${esc(e.name)}</b>${own ? '' : ' <span class="chip mute">backup</span>'}${S.pods.some(p => p.leadId === e.id) ? ' <span class="chip">lead</span>' : ''}</td>${empCells(e, hl)}</tr>`;
  }).join('')).join('');
  return `<div class="scroll"><table class="grid">${headRow('Employee')}<tbody>${rows}</tbody></table></div>`;
}
function matrixHTML() {
  const c = V.c, procs = scopeProcs(); if (!procs.length) return '';
  let last = '';
  const rows = procs.map(p => {
    const head = p.brandId !== last && UI.scope !== 'process' ? `<tr class="podrow"><td colspan="${c.days.length + 1}">${esc(brandOf(p.brandId).name)} · ${c.assigned[p.id].length === 1 ? 'single owner' : c.assigned[p.id].length + ' employees'}</td></tr>` : ''; last = p.brandId;
    return head + `<tr><td class="nm" title="${esc(CAL[p.calendar])}">${esc(p.name)} <span class="chip mute">${p.calendar === '365' ? '365' : p.calendar === 'EXH' ? 'ex-PH' : 'ex-Sun/PH'}</span> <span class="sub">min ${p.minCoverage}</span></td>${c.days.map(d => {
      const x = V.cov[p.id][d.iso], cls = x.req === 0 ? 'closed' : x.have < x.req ? 'gap' : x.covers.length ? 'bk' : 'ok';
      return `<td class="cv ${cls}" data-a="cov" data-p="${p.id}" data-d="${d.iso}" title="${esc(plabel(p.id) + ' · ' + fmt(d.iso) + ': ' + (x.req ? x.have + ' of ' + x.req + ' staffed' + (x.covers.length ? ' (incl. ' + x.covers.length + ' backup)' : '') : 'closed'))}">${x.req ? x.have + '/' + x.req : '–'}</td>`;
    }).join('')}</tr>`;
  }).join('');
  return `<div class="card"><h3>Daily coverage <span class="sub">· staffed / required, per process</span></h3>
  <div class="legend"><span style="--c:var(--w)">Covered</span><span style="--c:#cfe6f5">Covered using backup</span><span style="--c:var(--errbg)">Gap</span><span style="--c:#eef1ef">Process closed</span></div>
  <div class="scroll"><table class="grid">${headRow('Process')}<tbody>${rows}</tbody></table></div></div>`;
}
const legend = `<div class="legend"><span style="--c:var(--w)">W working</span><span style="--c:var(--wo)">WO weekly off</span><span style="--c:var(--ph)">PH public holiday</span><span style="--c:var(--l)">L leave</span><span style="--c:var(--co)">CO comp-off</span><span style="--c:#fff">Red outline = rule broken · amber = warning · blue = preference missed · <b>+n</b> = covering extra processes · dot = manual edit</span></div>`;

/* ---------- pages ---------- */
const pages = {};
pages.dashboard = () => {
  const m = metrics(S, V), c = V.c, r = R(S);
  const brandRows = S.brands.map(b => {
    const ps = S.processes.filter(p => p.brandId === b.id), emps = new Set(ps.flatMap(p => c.assigned[p.id]));
    let slots = 0, ok = 0, gaps = 0; ps.forEach(p => c.days.forEach(d => { const x = V.cov[p.id][d.iso]; if (x.req) { slots++; if (x.have >= x.req) ok++; else gaps++; } }));
    const risk = ps.some(p => p.calendar === '365' && c.assigned[p.id].length === 1);
    return { b, n: emps.size, ps, slots, ok, gaps, pct: slots ? Math.round(100 * ok / slots) : 100, risk };
  }).sort((a, b) => a.pct - b.pct || b.n - a.n);
  const single = S.brands.filter(b => new Set(S.processes.filter(p => p.brandId === b.id).flatMap(p => c.assigned[p.id])).size <= 1).length;
  const steps = ['draft', 'review', 'published'], si = steps.indexOf(r.status);
  return `<div class="kpis">
   <div class="kpi"><b>${S.employees.length}</b><span>employees in ${S.pods.length} pods</span></div>
   <div class="kpi"><b>${S.brands.length}</b><span>brands · ${single} single-owner (${Math.round(100 * single / S.brands.length)}%)</span></div>
   <div class="kpi"><b>${S.processes.length}</b><span>processes with their own calendars</span></div>
   <div class="kpi ${m.pct >= 99.9 ? 'good' : 'bad'}"><b>${m.pct}%</b><span>required day-slots staffed (${m.ok}/${m.slots})</span></div>
   <div class="kpi ${m.errors ? 'bad' : 'good'}"><b>${m.errors}</b><span>blocking errors</span></div>
   <div class="kpi"><b>${m.warns}</b><span>warnings · ${m.prefs} preferences missed</span></div>
   <div class="kpi"><b>${m.covers}</b><span>backup cover assignments</span></div></div>
  <div class="card"><div class="row"><h3 class="grow" style="margin:0">${monthLabel()} roster</h3><div class="steps">${steps.map((s, i) => `<span class="step ${i < si ? 'done' : i === si ? 'on' : ''}">${['Draft', 'Pod-lead review', 'Published'][i]}</span>`).join('')}</div></div>
   <p class="sub">${m.errors ? `<b style="color:var(--err)">${m.errors} blocking error${m.errors > 1 ? 's' : ''}</b> must be resolved before this roster can be published.` : 'No blocking errors: ready for review and publishing.'} Click any cell on the Roster page to inspect or edit it, and the system will show what the edit breaks or fixes.</p>
   <div class="row"><button class="btn pri" data-a="goto" data-p="roster">Open roster</button><button class="btn" data-a="goto" data-p="issues">See issues &amp; fixes</button><button class="btn" data-a="goto" data-p="changes">Try a change (leave, new requirement)</button><button class="btn" data-a="compare">Compare alternative plans</button><button class="btn" data-a="export">Export CSV</button></div></div>
  <div class="grid2"><div class="card"><h3>Brand coverage health <span class="sub">· lowest first</span></h3><div class="scroll" style="max-height:420px"><table class="t"><tr><th>Brand</th><th>Staff</th><th>Coverage</th><th></th></tr>${brandRows.map(x => `<tr><td><a href="#" data-a="brand" data-b="${x.b.id}"><b>${esc(x.b.name)}</b></a><div class="sub">${x.ps.map(p => p.name).join(' · ')}</div></td><td>${x.n === 1 ? '<span class="chip warn">sole owner</span>' : x.n + ' people'}${x.risk ? '<div class="sub">365-day, no backup</div>' : ''}</td><td style="min-width:110px"><div class="bar ${x.pct < 100 ? 'r' : ''}"><i style="width:${x.pct}%"></i></div><span class="sub">${x.pct}%${x.gaps ? ` · ${x.gaps} gap${x.gaps > 1 ? 's' : ''}` : ''}</span></td><td></td></tr>`).join('')}</table></div></div>
  <div class="card"><h3>Activity &amp; notifications</h3>${S.log.slice(0, 12).map(l => `<div class="sub" style="padding:5px 0;border-bottom:1px solid var(--line)">${l.notify ? '<span class="chip warn">notify</span> ' : ''}${esc(l.m)}<br><span style="font-size:11px">${new Date(l.t).toLocaleString('en-IN')}</span></div>`).join('')}</div></div>`;
};

pages.roster = () => {
  const opts = { pod: S.pods.map(p => [p.id, p.name]), brand: S.brands.map(b => [b.id, b.name]), process: S.processes.map(p => [p.id, plabel(p.id)]), employee: S.employees.map(e => [e.id, e.name]) }[UI.scope];
  if (opts && !opts.some(o => o[0] === UI.sid)) UI.sid = opts[0] ? opts[0][0] : '';
  const sel = opts ? `<select data-c="sid">${opts.map(([v, l]) => `<option value="${v}" ${v === UI.sid ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '';
  const labels = { company: 'Company', pod: 'Pod', brand: 'Brand', process: 'Process', employee: 'Employee' };
  const e = UI.scope === 'employee' ? S.employees.find(x => x.id === UI.sid) : null;
  return `<div class="row" style="margin-top:14px"><div class="tabs">${Object.entries(labels).map(([k, l]) => `<button data-a="scope" data-k="${k}" class="${UI.scope === k ? 'on' : ''}">${l}</button>`).join('')}</div>${sel}<span class="grow"></span><span class="sub">${monthLabel()}</span><button class="btn" data-a="export">Export CSV</button></div>
  ${legend}${e ? empView(e) : ''}${gridHTML()}${matrixHTML()}`;
};
function empView(e) {
  const c = V.c, cnt = {}; c.days.forEach(d => { const s = eff(c, e.id, d.iso) || 'none'; cnt[s] = (cnt[s] || 0) + 1; });
  const covers = c.days.reduce((a, d) => a + ((cell(c, e.id, d.iso) || {}).cover || []).length, 0), pod = podOf(e.podId);
  const lead = (S.pods.find(p => p.id === e.podId) || {}).leadId;
  return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(e.name)} <span class="sub">· ${esc(pod.name)}${lead ? ' · reports to ' + esc(nm(lead)) : ''}</span></h3><button class="btn sm" data-a="editEmp" data-e="${e.id}">Edit employee</button></div>
  <p>${e.processIds.map(p => `<span class="chip">${esc(plabel(p))}${c.assigned[p].length === 1 ? ' · sole owner' : ''}</span>`).join('') || '<span class="sub">No assignments</span>'}</p>
  <div class="row"><span class="chip">${cnt.W || 0} working</span><span class="chip mute">${cnt.WO || 0} weekly offs</span><span class="chip warn">${cnt.PH || 0} holidays</span><span class="chip err">${cnt.L || 0} leave</span><span class="chip pref">${cnt.CO || 0} comp-off</span><span class="chip">${covers} backup cover days</span>${(e.prefOff || []).length ? `<span class="sub">Prefers off: ${e.prefOff.map(x => DOW[x]).join(', ')}</span>` : ''}${(e.cannotWork || []).length ? `<span class="sub">Cannot work: ${e.cannotWork.map(x => DOW[x]).join(', ')}</span>` : ''}</div>
  <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin-top:12px;max-width:760px">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<div class="sub" style="text-align:center">${x}</div>`).join('')}
  ${Array((c.days[0].dow + 6) % 7).fill('<div></div>').join('')}${c.days.map(d => { const st = eff(c, e.id, d.iso), x = cell(c, e.id, d.iso) || {}, hol = S.holidays.find(h => h.date === d.iso); return `<div class="c ${st || 'N'}" data-a="cell" data-e="${e.id}" data-d="${d.iso}" style="border-radius:6px;padding:4px 6px;min-height:52px;border:1px solid #0001;font-family:inherit"><b>${d.d}</b> <span class="sub">${st || ''}</span>${hol ? `<div style="font-size:10px">${esc(hol.name)}</div>` : ''}${(x.cover || []).map(p => `<div style="font-size:10px;color:var(--acc)">covers ${esc(plabel(p))}</div>`).join('')}</div>`; }).join('')}</div></div>`;
}

/* ---------- issues ---------- */
pages.issues = () => {
  const m = metrics(S, V), all = V.issues, list = all.filter(i => UI.sev === 'all' || i.sev === UI.sev);
  const tabs = [['all', `All (${all.length})`], ['error', `Blocking (${m.errors})`], ['warn', `Warnings (${m.warns})`], ['pref', `Preferences (${m.prefs})`]];
  return `<div class="card"><div class="row"><div class="tabs">${tabs.map(([k, l]) => `<button data-a="sev" data-k="${k}" class="${UI.sev === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="grow"></span>
   <button class="btn pri" data-a="autofix" ${m.errors ? '' : 'disabled'}>Auto-resolve coverage gaps</button></div>
   <p class="sub"><b>Blocking</b> = mandatory rules (client coverage, weekly off, max consecutive days, availability). <b>Warnings</b> = rule risks that can be published with acknowledgement. <b>Preferences</b> = soft wishes that always lose to coverage.</p>
   ${list.length ? list.slice(0, 150).map(issueHTML).join('') : '<p>🎉 Nothing here. This roster is clean.</p>'}${list.length > 150 ? `<p class="sub">Showing the first 150 of ${list.length}. Fix the earliest ones first.</p>` : ''}</div>`;
};
function issueHTML(i) {
  const open = UI.open === i.id, label = { error: 'Blocking', warn: 'Warning', pref: 'Preference' }[i.sev];
  let sug = '';
  if (open && i.type === 'gap') {
    UI.sugs = suggestForGap(S, i.pid, i.date);
    sug = `<div class="acts">${UI.sugs.length ? UI.sugs.map((a, k) => `<div class="sug"><span>${esc(a.text)} <span class="sub">· fixes ${a.delta} blocking issue${a.delta > 1 ? 's' : ''}</span></span><button class="btn sm pri" data-a="applySug" data-i="${k}">Apply</button></div>`).join('') : '<div class="sug" style="background:var(--errbg)"><span>No safe automatic fix: every possible backup is off, on leave or at their cover limit. Needs a manager decision: approve extra cover, hire/assign another resource to this process, or relax the requirement.</span></div>'}</div>`;
  }
  return `<div class="issue ${i.sev}"><div class="row"><span class="chip ${i.sev}">${label}</span><span class="grow">${esc(i.msg)}</span><button class="btn sm" data-a="locate" data-id="${esc(i.id)}">Locate</button>${i.type === 'gap' ? `<button class="btn sm" data-a="toggleFix" data-id="${esc(i.id)}">${open ? 'Hide' : 'Fix options'}</button>` : ''}</div>${sug}</div>`;
}

/* ---------- handle a change ---------- */
function ensureChg() { UI.chg ||= { kind: 'leave' }; return UI.chg; }
pages.changes = () => {
  const ch = ensureChg(), eo = S.employees.map(e => `<option value="${e.id}" ${ch.emp === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('');
  const days = V.c.days, po = S.processes.map(p => `<option value="${p.id}" ${ch.pid === p.id ? 'selected' : ''}>${esc(plabel(p.id))}</option>`).join('');
  const pend = S.leaves.filter(l => l.status === 'pending');
  return `<div class="card"><h3>Roster is a living plan</h3><p class="sub">Change availability or a brand requirement and the system re-checks every brand, shows what breaks, and proposes fixes. Nothing is applied until you say so, and only the affected days are touched: the rest of the roster stays as it is.</p>
   <div class="row"><button class="btn" data-a="demo1">Demo 1 · Sole owner of a 365-day brand falls sick</button><button class="btn" data-a="demo2">Demo 2 · One of three agents is out (min 2 needed)</button><button class="btn" data-a="demo3">Demo 3 · Brand now needs 2 people on Saturdays</button></div></div>
  <div class="grid2"><div class="card"><h3>Employee leave / unavailability</h3>
   <div class="f"><label>Employee</label><select id="c_emp">${eo}</select></div>
   <div class="f two"><div class="f"><label>From</label><input type="date" id="c_from" value="${ch.from || days[0].iso}" min="${days[0].iso}" max="${days[days.length - 1].iso}"></div><div class="f"><label>To</label><input type="date" id="c_to" value="${ch.to || ch.from || days[0].iso}" min="${days[0].iso}" max="${days[days.length - 1].iso}"></div></div>
   <div class="f"><label>Type</label><select id="c_type"><option value="L" ${ch.type === 'L' ? 'selected' : ''}>Leave / sick / unavailable</option><option value="CO" ${ch.type === 'CO' ? 'selected' : ''}>Comp-off</option></select></div>
   <button class="btn pri" data-a="previewLeave">Preview impact</button></div>
  <div class="card"><h3>Brand requirement change</h3>
   <div class="f"><label>Process</label><select id="r_pid">${po}</select></div>
   <div class="f two"><div class="f"><label>Applies to</label><select id="r_dow"><option value="all">Every operating day</option>${DOW.map((d, i) => `<option value="${i}" ${ch.dow == i && ch.dow !== undefined && ch.dow !== 'all' ? 'selected' : ''}>${d}s only</option>`).join('')}</select></div><div class="f"><label>Minimum people</label><input type="number" min="0" max="9" id="r_min" value="${ch.min ?? 2}"></div></div>
   <div class="f"><label>Operating calendar</label><select id="r_cal"><option value="">(unchanged)</option>${Object.entries(CAL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
   <button class="btn pri" data-a="previewReq">Preview impact</button></div></div>
  ${ch.result ? `<div class="card" id="impact">${ch.result}</div>` : ''}
  ${pend.length ? `<div class="card"><h3>Pending leave requests</h3>${pend.map(l => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="grow"><b>${esc(nm(l.empId))}</b> · ${l.type === 'L' ? 'Leave' : 'Comp-off'} ${fmt(l.from)}${l.to !== l.from ? ' – ' + fmt(l.to) : ''} <span class="sub">${esc(l.note || '')}</span></span><button class="btn sm pri" data-a="approveLeave" data-id="${l.id}">Preview &amp; approve</button><button class="btn sm danger" data-a="rejectLeave" data-id="${l.id}">Reject</button></div>`).join('')}</div>` : ''}`;
};
function impact(title, res, applyMut, affected) {
  const errsNew = res.d.added.filter(i => i.sev === 'error'), gaps = errsNew.filter(i => i.type === 'gap');
  const warnsNew = res.d.added.filter(i => i.sev !== 'error');
  let h = `<h3>${esc(title)}</h3><div class="preview ${errsNew.length ? 'bad' : ''}"><b>${errsNew.length ? errsNew.length + ' new blocking issue' + (errsNew.length > 1 ? 's' : '') : 'No new blocking issues'}</b>${warnsNew.length ? ` · ${warnsNew.length} new warning${warnsNew.length > 1 ? 's' : ''}/preferences` : ''}${res.d.resolved.length ? ` · ${res.d.resolved.length} resolved` : ''}.</div>`;
  const byProc = {}; gaps.forEach(g => (byProc[g.pid] ||= []).push(g));
  const pids = Object.keys(byProc);
  if (pids.length) {
    h += `<table class="t"><tr><th>Process</th><th>Team</th><th>Days short</th><th>Best resolution</th></tr>${pids.map(pid => {
      const team = res.t.employees.filter(e => e.processIds.includes(pid)).length, g0 = byProc[pid][0];
      const sg = suggestForGap(res.t, pid, g0.date);
      return `<tr><td>${esc(plabel(pid))}</td><td>${team === 1 ? '<span class="chip warn">sole owner</span>' : team + ' people'}</td><td>${byProc[pid].map(g => fmt(g.date)).join(', ')}</td><td>${sg.length ? esc(sg[0].text) : '<b style="color:var(--err)">No automatic fix</b> · needs manager decision'}</td></tr>`;
    }).join('')}</table>`;
    const unfixable = pids.filter(pid => !suggestForGap(res.t, pid, byProc[pid][0].date).length).length;
    h += `<p class="sub">${unfixable ? `${unfixable} process${unfixable > 1 ? 'es' : ''} cannot be re-covered automatically. They will be flagged for you.` : 'Every affected process has at least one safe fix. Use “Apply &amp; auto-resolve” to take the lowest-disruption fix for each gap.'}</p>`;
  } else if (warnsNew.length) h += warnsNew.slice(0, 6).map(i => `<div class="sub">• ${esc(i.msg)}</div>`).join('');
  UI.chg.mut = applyMut; UI.chg.affected = affected;
  return h + `<div class="row" style="margin-top:12px"><button class="btn" data-a="applyChange">Apply change only</button><button class="btn pri" data-a="applyChangeFix">Apply &amp; auto-resolve</button><button class="btn" data-a="dismissChange">Discard</button></div>`;
}
function runPreview(title, mut, affected) { const res = sim(mut); const ch = ensureChg(); ch.result = impact(title, res, mut, affected); render(); setTimeout(() => $('impact') && $('impact').scrollIntoView({ behavior: 'smooth', block: 'center' }), 30); }
function leaveMut(empId, from, to, type, id, note) { return t => { if (id) { const l = t.leaves.find(x => x.id === id); if (l) l.status = 'approved'; } else t.leaves.push({ id: uid('lv'), empId, from, to, type, status: 'approved', note: note || 'Added via Handle a change' }); }; }
function reqMut(pid, dow, min, cal) { return t => { const p = t.processes.find(x => x.id === pid); if (cal) p.calendar = cal; if (dow === 'all') { p.minCoverage = min; p.dayOverrides = {}; } else (p.dayOverrides ||= {})[dow] = min; }; }
function demoLeave(empId, iso, to) { const ch = ensureChg(); Object.assign(ch, { kind: 'leave', emp: empId, from: iso, to: to || iso, type: 'L', result: '' }); runPreview(`${nm(empId)} unavailable ${fmt(iso)}${to && to !== iso ? ' – ' + fmt(to) : ''}`, leaveMut(empId, iso, to || iso, 'L', null, 'Sick leave (demo)'), [empId]); }

/* ---------- setup pages ---------- */
pages.team = () => `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${S.employees.length} employees</h3><button class="btn pri" data-a="editEmp">Add employee</button></div>
 <div class="scroll"><table class="t"><tr><th>Name</th><th>Pod</th><th>Brands · processes</th><th>Availability</th><th></th></tr>${S.employees.map(e => {
  const lead = S.pods.some(p => p.leadId === e.id), by = {}; e.processIds.forEach(p => { const pr = procOf(p); if (pr) (by[pr.brandId] ||= []).push(pr.name); });
  return `<tr><td><a href="#" data-a="empView" data-e="${e.id}"><b>${esc(e.name)}</b></a> ${lead ? '<span class="chip">pod lead</span>' : ''}</td><td>${esc(podOf(e.podId).name)}</td><td>${Object.entries(by).map(([b, ps]) => `<span class="chip">${esc(brandOf(b).name)}: ${ps.join(', ')}</span>`).join('') || '<span class="sub">none</span>'}</td><td class="sub">${(e.prefOff || []).length ? 'Prefers off ' + e.prefOff.map(x => DOW[x]).join('/') + '<br>' : ''}${(e.cannotWork || []).length ? 'Cannot work ' + e.cannotWork.map(x => DOW[x]).join('/') : ''}</td><td><button class="btn sm" data-a="editEmp" data-e="${e.id}">Edit</button> <button class="btn sm danger" data-a="rm" data-k="emp" data-id="${e.id}">Remove</button></td></tr>`;
}).join('')}</table></div></div>`;
pages.brands = () => `<div class="card"><h3>Global rules</h3><form data-form="rules" class="row"><label class="row">Max consecutive working days <input type="number" min="3" max="14" name="maxc" value="${S.settings.maxConsecutive}" style="width:70px"></label><label class="row">Max extra processes one person may cover per day <input type="number" min="0" max="5" name="maxcov" value="${S.settings.maxCovers}" style="width:70px"></label><button class="btn">Save</button></form></div>
 <div class="row" style="margin-top:16px"><span class="sub grow">Each process has its own operating calendar and coverage minimum, separate from any employee's personal schedule.</span><button class="btn pri" data-a="editBrand">Add brand</button></div>
 ${S.brands.map(b => { const ps = S.processes.filter(p => p.brandId === b.id); return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(b.name)}</h3><button class="btn sm" data-a="editProc" data-b="${b.id}">Add process</button><button class="btn sm" data-a="editBrand" data-b="${b.id}">Rename</button><button class="btn sm danger" data-a="rm" data-k="brand" data-id="${b.id}">Remove</button></div>
 <table class="t"><tr><th>Process</th><th>Operating calendar</th><th>Min staff</th><th>Assigned</th><th></th></tr>${ps.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${CAL[p.calendar]}</td><td>${p.minCoverage}${Object.entries(p.dayOverrides || {}).map(([d, n]) => ` <span class="chip warn">${DOW[d]}: ${n}</span>`).join('')}</td><td>${V.c.assigned[p.id].map(id => `<span class="chip">${esc(nm(id))}</span>`).join('') || '<span class="chip err">nobody</span>'}</td><td><button class="btn sm" data-a="editProc" data-p="${p.id}">Edit</button> <button class="btn sm danger" data-a="rm" data-k="proc" data-id="${p.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="5" class="sub">No processes yet.</td></tr>'}</table></div>`; }).join('')}`;
pages.pods = () => `<div class="row" style="margin-top:16px"><span class="sub grow">Pods group employees under a pod lead, who reviews that pod's roster before publishing.</span><button class="btn pri" data-a="editPod">Add pod</button></div><div class="grid2">${S.pods.map(p => { const m = S.employees.filter(e => e.podId === p.id); return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(p.name)}</h3><button class="btn sm" data-a="editPod" data-id="${p.id}">Edit</button><button class="btn sm danger" data-a="rm" data-k="pod" data-id="${p.id}">Remove</button></div><p class="sub">Lead: <b>${esc(p.leadId ? nm(p.leadId) : 'not set')}</b> · ${m.length} people</p>${m.map(e => `<span class="chip">${esc(e.name)}</span>`).join('')}<p><button class="btn sm" data-a="podView" data-id="${p.id}">View pod roster</button></p></div>`; }).join('')}</div>`;
pages.calendar = () => `<div class="grid2"><div class="card"><div class="row"><h3 class="grow" style="margin:0">Public holidays</h3><button class="btn sm pri" data-a="editHol">Add</button></div><p class="sub">Used by every process calendar. Illustrative dates, fully editable.</p>${[...S.holidays].sort((a, b) => a.date.localeCompare(b.date)).map(h => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="grow"><b>${fmt(h.date)} ${h.date.slice(0, 4)}</b> · ${esc(h.name)}</span><button class="btn sm danger" data-a="rm" data-k="hol" data-id="${h.date}">Remove</button></div>`).join('')}</div>
 <div class="card"><div class="row"><h3 class="grow" style="margin:0">Leaves &amp; comp-offs</h3><button class="btn sm pri" data-a="editLeave">Add</button></div><p class="sub">Approved entries are hard blocks in the roster. Pending ones are ignored until approved.</p>${[...S.leaves].sort((a, b) => a.from.localeCompare(b.from)).map(l => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="grow"><b>${esc(nm(l.empId))}</b> · ${l.type === 'L' ? 'Leave' : 'Comp-off'} ${fmt(l.from)}${l.to !== l.from ? ' – ' + fmt(l.to) : ''} <span class="chip ${l.status === 'approved' ? 'published' : 'warn'}">${l.status}</span></span><button class="btn sm danger" data-a="rm" data-k="leave" data-id="${l.id}">Remove</button></div>`).join('') || '<p class="sub">None.</p>'}</div></div>`;

/* ---------- about / README ---------- */
const QA = [
 ['How did you model employees, brands, processes, pods and their relationships?', 'A brand owns processes (CS, ACC, NDR, Retention…). A process carries its own operating calendar (365 days / daily except public holidays / except Sundays and holidays), a minimum staffing number and optional per-weekday overrides. An employee belongs to one pod and holds a list of process assignments, so one person can work several processes or brands, and one process can have several people. Pods have a lead. The brand calendar is kept separate from the personal schedule: the calendar says when a process needs people, the roster cell says what each person is doing (Working, Weekly off, Public holiday, Leave, Comp-off). Everything is plain data edited in the UI, so new brands, processes, pods and rules need no code change.'],
 ['How does your system generate a roster and determine that it satisfies the constraints?', 'Generation is deterministic and explainable, not a black box. Step 1: leave and comp-off are fixed blocks; days when all of a person\'s processes are closed (Sundays, holidays) and personal unavailable weekdays become automatic offs. Step 2: for each person and each full Mon–Sun week it needs one weekly off, so it scores every candidate day: +1000 for every extra coverage shortfall the off would create, minus a bonus for the person\'s preferred day, plus penalties for piling offs on the same day or giving the same person all the weekend offs. People with the least flexibility (sole owners first) pick first. Step 3: a safety net enforces the max-consecutive-days rule. Step 4: remaining gaps are filled with backup cover from people who are working that day (same brand, then same pod, lowest load first, within a per-person cover limit). A separate validator then recomputes everything from scratch for every process and day, so a roster is judged by the validator and never trusted just because the generator made it.'],
 ['How did you handle single-resource brands vs brands with multiple employees?', 'Same model, different consequences. For a sole owner the scheduler knows any off day on a required day creates a gap, so it places the off where the brand is closed, or the requirement is lowest, or otherwise on the preferred day, then schedules a named backup from the same pod. The dashboard tags these brands as sole owner / no backup. For multi-employee brands the scheduler staggers weekly offs so the minimum is met every day (for example 3 people with a minimum of 2 means offs on different days), and overlapping process assignments let one person back up another.'],
 ['What happens when an employee managing all processes of a brand is unavailable on a required day?', 'The validator raises a blocking “nobody available” gap for each process and day, naming who is out and why. “Fix options” then simulates every candidate remedy against the whole roster and lists only those that reduce the number of blocking issues without creating new ones: usually a named backup from the same brand or pod to cover for the day. If no safe backup exists, the system says so plainly and leaves the gap flagged for the manager. The “Handle a change” page demonstrates this end to end.'],
 ['How does it handle conflicting requirements or insufficient staffing?', 'Constraints are ranked. Mandatory: client coverage, availability, max consecutive days, weekly off, approved leave. Soft: preferred weekly-off days. Coverage always wins over preferences, and every missed preference is listed so the manager can see the trade-off. When requirements cannot all be met the app never hides it: it keeps the roster, marks the exact process and day, explains who is unavailable, and blocks publishing until the manager fixes it by hand or by an accepted suggestion.'],
 ['What did you automate and what did you leave under human control?', 'Automated: weekly-off placement, backup selection, validation, impact analysis and fix suggestions. Human-controlled: approving leave, every manual edit (edited cells are pinned and survive regeneration), accepting a suggested fix, pod-lead approval and final publishing. Scheduling affects people\'s lives and client SLAs, so the system proposes with evidence and the manager decides.'],
 ['If the company doubled its team and brand count, what would you change?', 'The current engine is a fast greedy planner with a full validator, which is fine for hundreds of employees. At 2–3× scale I would move data to a database with an API, run generation server-side, and replace the greedy step with a constraint solver (OR-Tools CP-SAT) that optimises coverage, fairness and preference as one objective, keeping the same validator as the referee. I would add skills/language tags, shifts within a day, and incremental re-solve of just the affected week.'],
 ['With one more week, what would you improve first?', 'A proper multi-month fairness ledger (weekend offs and holiday work balanced across months, with automatic comp-off accrual), real notifications (email/Slack) when a published roster changes, and a CP-SAT solver behind the same interface so alternative plans can be optimised rather than heuristically generated.']
];
const ASSUME = ['Weekly off: one per Monday–Sunday week for full weeks; partial weeks at month edges are protected by the max-consecutive-days rule (default 6).', 'Every employee works one day-shift; shift timing is not modelled (the brief asks for day coverage).', 'A day counts as covered when staffed people (assigned and working, or approved backup) ≥ the process minimum for that day.', 'Public holidays are illustrative and editable. A person is on automatic PH/WO when every process they own is closed that day.', 'Leaves and comp-offs are approved hard blocks; pending requests are ignored until approved.', 'A backup may cover at most 2 extra processes per day (configurable) and only on days they are working.', 'Working on a day all your processes are closed raises a warning (comp-off due).', 'Data is saved in the browser (localStorage). Use Reset sample data to start again.'];
function readme() {
  return `# Smart Roster Management System\n\nBrowser-based roster planner: central data for employees/brands/processes/pods, configurable calendars and coverage rules, monthly roster generation, full validation, coverage views and change handling.\n\n## Run\nOpen \`index.html\` (static, no build, no .env needed). Deploy to any static host.\n\n## Structure\n- \`js/engine.js\` scheduling + validation logic (pure, no DOM)\n- \`js/data.js\` sample dataset (33 employees, 25 brands, 4 pods)\n- \`js/app.js\` UI\n\n## Assumptions\n${ASSUME.map(a => '- ' + a).join('\n')}\n\n## Tell us how you think\n${QA.map((q, i) => `${i + 1}. **${q[0]}**\n${q[1]}`).join('\n\n')}\n`;
}
pages.about = () => `<div class="card qa"><h2>How it works</h2><p>${S.employees.length} employees · ${S.brands.length} brands · ${S.processes.length} processes. Generation proposes, validation judges, you decide.</p>
 <div class="row" style="margin-top:8px"><button class="btn pri" data-a="readme">View README text</button><button class="btn" data-a="exportData">Export all data (JSON)</button><button class="btn" data-a="importData">Import data (JSON)</button><button class="btn danger" data-a="resetAll">Reset sample data</button></div>
 <h3 style="margin-top:20px">Key assumptions</h3><ul>${ASSUME.map(a => `<li>${esc(a)}</li>`).join('')}</ul>
 ${QA.map((q, i) => `<h3>${i + 1}. ${esc(q[0])}</h3><p>${esc(q[1])}</p>`).join('')}</div>`;

/* ---------- helpers: leave edit ---------- */
function addDays(iso, n) { const [y, m, d] = iso.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d + n)); return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`; }
function removeLeaveDay(t, empId, iso) {
  const out = [];
  t.leaves.forEach(l => { if (l.empId !== empId || iso < l.from || iso > l.to || l.status !== 'approved') { out.push(l); return; } if (l.from < iso) out.push({ ...l, id: uid('lv'), to: addDays(iso, -1) }); if (l.to > iso) out.push({ ...l, id: uid('lv'), from: addDays(iso, 1) }); });
  t.leaves = out;
}
function applyDraft(t, e, iso, dr) {
  removeLeaveDay(t, e, iso);
  if (dr.s === 'L' || dr.s === 'CO') { t.leaves.push({ id: uid('lv'), empId: e, from: iso, to: iso, type: dr.s, status: 'approved', note: 'Manual edit' }); setCell(t, e, iso, 'WO'); }
  else setCell(t, e, iso, dr.s, dr.cover);
}

/* ---------- drawer ---------- */
function renderDrawer() {
  const h = $('drawerHost'), d = UI.drawer; if (!d) { h.innerHTML = ''; return; }
  if (d.t === 'cell') {
    const emp = S.employees.find(e => e.id === d.e), c = V.c; if (!emp) { UI.drawer = null; h.innerHTML = ''; return; }
    const dr = UI.draft, day = c.dayBy[d.d], cur = eff(c, emp.id, d.d), res = sim(t => applyDraft(t, emp.id, d.d, dr));
    const gapP = S.processes.filter(p => !emp.processIds.includes(p.id) && V.cov[p.id][d.d].req > 0 && V.cov[p.id][d.d].have < V.cov[p.id][d.d].req).map(p => p.id);
    const shown = [...new Set([...gapP, ...dr.cover])], others = S.processes.filter(p => !shown.includes(p.id) && !emp.processIds.includes(p.id) && V.cov[p.id][d.d].req > 0);
    const errs = res.d.added.filter(i => i.sev === 'error'), oth = res.d.added.filter(i => i.sev !== 'error');
    h.innerHTML = `<div class="drawer"><div class="row"><h3 class="grow" style="margin:0">${esc(emp.name)}</h3><button class="btn sm" data-a="closeDrawer">Close</button></div>
     <p class="sub">${fmt(d.d)} ${d.d.slice(0, 4)}${c.hol.has(d.d) ? ' · ' + esc(S.holidays.find(x => x.date === d.d).name) : ''} · ${esc(podOf(emp.podId).name)}<br>${emp.processIds.map(p => `<span class="chip">${esc(plabel(p))}${V.cov[p][d.d].req ? ' · needs ' + V.cov[p][d.d].req : ' · closed'}</span>`).join('')}</p>
     <div class="f"><label>Status for this day (currently ${cur || 'unplanned'})</label><div class="tabs">${[['W', 'Working'], ['WO', 'Weekly off'], ['L', 'Leave'], ['CO', 'Comp-off']].map(([k, l]) => `<button data-a="dstat" data-k="${k}" class="${dr.s === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
     ${dr.s === 'W' ? `<div class="f"><label>Also cover (backup for other processes)</label><div class="opts" style="flex-direction:column">${shown.map(p => `<label><input type="checkbox" data-c="dcover" value="${p}" ${dr.cover.includes(p) ? 'checked' : ''}> ${esc(plabel(p))} ${gapP.includes(p) ? '<span class="chip err">has a gap today</span>' : ''}</label>`).join('') || '<span class="sub">No process needs cover today.</span>'}</div>
      ${others.length ? `<select data-c="addcover"><option value="">+ Add cover for another process…</option>${others.map(p => `<option value="${p.id}">${esc(plabel(p.id))}</option>`).join('')}</select>` : ''}</div>` : ''}
     <div class="preview ${errs.length ? 'bad' : ''}"><b>Impact of this edit</b><br>${errs.length ? `<span style="color:var(--err)">Creates ${errs.length} blocking issue${errs.length > 1 ? 's' : ''}:</span>${errs.slice(0, 5).map(i => `<div>• ${esc(i.msg)}</div>`).join('')}` : 'No new blocking issues.'}${oth.length ? `<div class="sub">+ ${oth.length} warning/preference note${oth.length > 1 ? 's' : ''}: ${esc(oth[0].msg)}</div>` : ''}${res.d.resolved.length ? `<div style="color:var(--acc)">Resolves ${res.d.resolved.length} existing issue${res.d.resolved.length > 1 ? 's' : ''}.</div>` : ''}</div>
     <div class="row"><button class="btn pri" data-a="dapply">Apply edit</button><button class="btn" data-a="closeDrawer">Cancel</button>${(cell(c, emp.id, d.d) || {}).lock ? '<button class="btn" data-a="unpin">Unpin (let generator manage)</button>' : ''}</div>
     <p class="sub">Manual edits are pinned: regenerating the roster keeps them.</p></div>`;
  } else {
    const p = procOf(d.p), c = V.c, x = V.cov[d.p][d.d]; if (!p) { UI.drawer = null; h.innerHTML = ''; return; }
    UI.sugs = x.req && x.have < x.req ? suggestForGap(S, d.p, d.d) : [];
    h.innerHTML = `<div class="drawer"><div class="row"><h3 class="grow" style="margin:0">${esc(plabel(d.p))}</h3><button class="btn sm" data-a="closeDrawer">Close</button></div>
     <p class="sub">${fmt(d.d)} · ${CAL[p.calendar]}</p>
     <div class="preview ${x.req && x.have < x.req ? 'bad' : ''}"><b>${x.req ? `${x.have} of ${x.req} required staffed` : 'Process closed today'}</b>${x.req && x.have < x.req ? ' · coverage gap' : x.req ? ' · covered' : ''}</div>
     <h4>Assigned team</h4>${c.assigned[d.p].map(id => { const s = eff(c, id, d.d); return `<div class="row" style="padding:4px 0"><span class="grow">${esc(nm(id))}</span><span class="chip ${s === 'W' ? '' : 'mute'}">${s || 'unplanned'}</span><button class="btn sm" data-a="cell" data-e="${id}" data-d="${d.d}">Edit</button></div>`; }).join('') || '<p class="sub">Nobody assigned.</p>'}
     ${x.covers.length ? `<h4>Backup cover</h4>${x.covers.map(id => `<div class="row"><span class="grow">${esc(nm(id))}</span><span class="chip">${esc(podOf(c.emp[id].podId).name)}</span><button class="btn sm" data-a="cell" data-e="${id}" data-d="${d.d}">Edit</button></div>`).join('')}` : ''}
     ${x.req && x.have < x.req ? `<h4>Suggested fixes</h4>${UI.sugs.length ? UI.sugs.map((a, k) => `<div class="sug" style="margin-bottom:5px"><span>${esc(a.text)}</span><button class="btn sm pri" data-a="applySug" data-i="${k}">Apply</button></div>`).join('') : '<div class="sug" style="background:var(--errbg)"><span>No safe automatic fix. Needs a manager decision.</span></div>'}` : ''}</div>`;
  }
}
function openCell(e, d) { const c = V.c, x = cell(c, e, d) || {}, s = eff(c, e, d); UI.drawer = { t: 'cell', e, d }; UI.draft = { s: s && s !== 'PH' ? s : 'W', cover: [...(x.cover || [])] }; renderDrawer(); }

/* ---------- modals & forms ---------- */
function modal(html, wide) { $('modalHost').innerHTML = `<div class="modalbg" data-a="mbg"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`; }
function closeModal() { $('modalHost').innerHTML = ''; }
const procOpts = sel => S.brands.map(b => `<div><b style="font-size:12px">${esc(b.name)}</b> ${S.processes.filter(p => p.brandId === b.id).map(p => `<label style="display:inline-flex"><input type="checkbox" name="proc" value="${p.id}" ${sel.includes(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join(' ')}</div>`).join('');
const dowOpts = (name, sel) => DOW.map((d, i) => `<label><input type="checkbox" name="${name}" value="${i}" ${sel.includes(i) ? 'checked' : ''}> ${d}</label>`).join('');
const podSel = v => `<select name="pod">${S.pods.map(p => `<option value="${p.id}" ${p.id === v ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
const foot = '<div class="row" style="margin-top:12px"><button class="btn pri">Save</button><button type="button" class="btn" data-a="closeModal">Cancel</button></div>';
const forms = {
  emp(fd, ds) {
    const o = { name: fd.get('name').trim(), podId: fd.get('pod'), processIds: fd.getAll('proc'), prefOff: fd.getAll('pref').map(Number), cannotWork: fd.getAll('cant').map(Number) };
    if (!o.name) return;
    if (ds.id) Object.assign(S.employees.find(e => e.id === ds.id), o); else S.employees.push({ id: uid('e'), ...o });
    closeModal(); structure(`${ds.id ? 'Updated' : 'Added'} employee ${o.name}.`);
  },
  brand(fd, ds) { const n = fd.get('name').trim(); if (!n) return; if (ds.id) brandOf(ds.id).name = n; else S.brands.push({ id: uid('b'), name: n }); closeModal(); structure(`Saved brand ${n}.`); },
  proc(fd, ds) {
    const dayOverrides = {}; DOW.forEach((_, i) => { const v = fd.get('ov' + i); if (v !== '' && v != null) dayOverrides[i] = Number(v); });
    const o = { brandId: ds.b, name: fd.get('name').trim(), calendar: fd.get('cal'), minCoverage: Number(fd.get('min')), dayOverrides };
    if (!o.name) return; let pid = ds.id;
    if (pid) Object.assign(procOf(pid), o); else { pid = uid('p'); S.processes.push({ id: pid, ...o }); }
    const sel = fd.getAll('emp'); S.employees.forEach(e => { e.processIds = e.processIds.filter(x => x !== pid); if (sel.includes(e.id)) e.processIds.push(pid); });
    closeModal(); structure(`Saved process ${o.name}.`);
  },
  pod(fd, ds) { const n = fd.get('name').trim(); if (!n) return; if (ds.id) { const p = S.pods.find(x => x.id === ds.id); p.name = n; p.leadId = fd.get('lead'); } else S.pods.push({ id: uid('pod'), name: n, leadId: fd.get('lead') }); closeModal(); structure(`Saved pod ${n}.`); },
  hol(fd) { S.holidays.push({ date: fd.get('date'), name: fd.get('name').trim() || 'Holiday' }); closeModal(); structure('Holiday added: coverage re-checked.'); },
  leave(fd) { S.leaves.push({ id: uid('lv'), empId: fd.get('emp'), from: fd.get('from'), to: fd.get('to') < fd.get('from') ? fd.get('from') : fd.get('to'), type: fd.get('type'), status: fd.get('status'), note: '' }); closeModal(); structure('Leave entry added.', true); },
  rules(fd) { S.settings.maxConsecutive = Number(fd.get('maxc')); S.settings.maxCovers = Number(fd.get('maxcov')); structure('Rules updated.'); },
  importJson(fd) { try { const j = JSON.parse(fd.get('json')); if (!j.employees || !j.processes) throw 0; S = j; S.rosters ||= {}; S.log ||= []; closeModal(); R(S); recalc(); render(); toast('Data imported.'); } catch (e) { toast('That is not valid roster JSON.'); } }
};
function structure(msg, cleanup) {
  const k = R(S).cells; S.employees.forEach(e => { k[e.id] ||= {}; });
  Object.keys(k).forEach(id => { if (!S.employees.some(e => e.id === id)) delete k[id]; });
  const before = V ? V.issues.filter(i => i.sev === 'error').length : 0;
  generate(S, { onlyEmpty: true }); cleanCovers(S); recalc();
  const now = V.issues.filter(i => i.sev === 'error').length;
  commit(msg);
  if (now !== before) toast(`${msg} Blocking issues: ${before} → ${now}.`); else toast(msg);
}
function empForm(id) {
  const e = id ? S.employees.find(x => x.id === id) : { name: '', podId: S.pods[0] && S.pods[0].id, processIds: [], prefOff: [], cannotWork: [] };
  modal(`<h2>${id ? 'Edit' : 'Add'} employee</h2><form data-form="emp" data-id="${id || ''}"><div class="f two"><div class="f"><label>Name</label><input name="name" value="${esc(e.name)}" required></div><div class="f"><label>Pod</label>${podSel(e.podId)}</div></div>
   <div class="f"><label>Assigned brands · processes (pick several for shared or multi-brand work)</label><div class="opts" style="flex-direction:column">${procOpts(e.processIds)}</div></div>
   <div class="f two"><div class="f"><label>Preferred weekly-off days (soft)</label><div class="opts">${dowOpts('pref', e.prefOff || [])}</div></div><div class="f"><label>Cannot work these days (hard)</label><div class="opts">${dowOpts('cant', e.cannotWork || [])}</div></div></div>${foot}</form>`);
}
function procForm(ds) {
  const p = ds.p ? procOf(ds.p) : { name: '', calendar: '365', minCoverage: 1, dayOverrides: {}, brandId: ds.b };
  modal(`<h2>${ds.p ? 'Edit' : 'Add'} process · ${esc(brandOf(p.brandId).name)}</h2><form data-form="proc" data-id="${ds.p || ''}" data-b="${p.brandId}"><div class="f two"><div class="f"><label>Process name</label><input name="name" value="${esc(p.name)}" required placeholder="CS, ACC, NDR…"></div><div class="f"><label>Minimum people per operating day</label><input name="min" type="number" min="0" max="9" value="${p.minCoverage}"></div></div>
   <div class="f"><label>Operating calendar</label><select name="cal">${Object.entries(CAL).map(([k, v]) => `<option value="${k}" ${p.calendar === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
   <div class="f"><label>Different minimum on specific weekdays (leave blank to use the default)</label><div class="row">${DOW.map((d, i) => `<label class="sub">${d}<br><input name="ov${i}" type="number" min="0" max="9" style="width:54px" value="${(p.dayOverrides || {})[i] ?? ''}"></label>`).join('')}</div></div>
   <div class="f"><label>Assigned employees</label><div class="opts">${S.employees.map(e => `<label><input type="checkbox" name="emp" value="${e.id}" ${ds.p && e.processIds.includes(ds.p) ? 'checked' : ''}> ${esc(e.name)}</label>`).join('')}</div></div>${foot}</form>`, true);
}
function simpleForm(title, kind, inner, data = '') { modal(`<h2>${title}</h2><form data-form="${kind}" ${data}>${inner}${foot}</form>`); }
function removeThing(k, id) {
  if (k === 'emp') { S.employees = S.employees.filter(e => e.id !== id); S.leaves = S.leaves.filter(l => l.empId !== id); S.pods.forEach(p => { if (p.leadId === id) p.leadId = ''; }); }
  if (k === 'brand') { const ps = S.processes.filter(p => p.brandId === id).map(p => p.id); S.processes = S.processes.filter(p => p.brandId !== id); S.employees.forEach(e => e.processIds = e.processIds.filter(x => !ps.includes(x))); S.brands = S.brands.filter(b => b.id !== id); }
  if (k === 'proc') { S.processes = S.processes.filter(p => p.id !== id); S.employees.forEach(e => e.processIds = e.processIds.filter(x => x !== id)); }
  if (k === 'pod') { S.pods = S.pods.filter(p => p.id !== id); S.employees.forEach(e => { if (e.podId === id) e.podId = ''; }); }
  if (k === 'hol') S.holidays = S.holidays.filter(h => h.date !== id);
  if (k === 'leave') S.leaves = S.leaves.filter(l => l.id !== id);
  closeModal(); structure('Removed. Roster re-validated.');
}

/* ---------- workflow, compare, export ---------- */
function workflow() {
  const r = R(S), errs = V.issues.filter(i => i.sev === 'error'), allOk = S.pods.every(p => r.approvals[p.id]);
  modal(`<h2>Review &amp; publish · ${monthLabel()}</h2><div class="steps" style="margin-bottom:12px">${['draft', 'review', 'published'].map((s, i) => `<span class="step ${r.status === s ? 'on' : ''}">${['1 Draft', '2 Pod-lead review', '3 Published'][i]}</span>`).join('')}</div>
   ${errs.length ? `<div class="preview bad"><b>${errs.length} blocking issue${errs.length > 1 ? 's' : ''}</b> must be fixed before publishing.${errs.slice(0, 4).map(i => `<div>• ${esc(i.msg)}</div>`).join('')}<p><button class="btn sm" data-a="gotoIssues">Open issues</button></p></div>` : '<div class="preview"><b>No blocking issues.</b> This roster satisfies every mandatory rule.</div>'}
   <h4>Pod-lead approvals</h4>${S.pods.map(p => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="grow"><b>${esc(p.name)}</b> <span class="sub">lead ${esc(p.leadId ? nm(p.leadId) : 'not set')}</span></span>${r.approvals[p.id] ? '<span class="chip published">Approved</span>' : '<span class="chip warn">Waiting</span>'}<button class="btn sm" data-a="approvePod" data-id="${p.id}" ${r.status === 'draft' || r.status === 'published' ? 'disabled' : ''}>${r.approvals[p.id] ? 'Withdraw' : 'Approve'}</button></div>`).join('')}
   <div class="row" style="margin-top:14px">${r.status === 'draft' ? '<button class="btn pri" data-a="sendReview">Send to pod leads</button>' : ''}${r.status === 'review' ? `<button class="btn pri" data-a="publish" ${errs.length || !allOk ? 'disabled' : ''}>Publish roster</button>` : ''}${r.status !== 'draft' ? '<button class="btn" data-a="toDraft">Back to draft</button>' : ''}<button class="btn" data-a="closeModal">Close</button></div>
   <p class="sub">${r.status === 'published' ? 'Published rosters stay editable: any later change is logged and queues a notification to the affected employees.' : 'Publishing needs zero blocking issues and approval from every pod lead.'}</p>`);
}
function compare() {
  const rows = Object.entries(PLANS).map(([k, p]) => { const t = cloneS(); generate(t, { plan: k, seed: 7 }); const m = metrics(t); return { k, p, m }; });
  modal(`<h2>Compare alternative plans</h2><p class="sub">Each plan is generated from scratch (your pinned manual edits are kept) using different priorities. Pick the trade-off you prefer.</p><table class="t"><tr><th>Plan</th><th>Blocking</th><th>Warnings</th><th>Prefs missed</th><th>Backup covers</th><th>Weekend-off spread</th><th></th></tr>${rows.map(({ k, p, m }) => `<tr><td><b>${p.label}</b><div class="sub">${p.desc}</div></td><td>${m.errors}</td><td>${m.warns}</td><td>${m.prefs}</td><td>${m.covers}</td><td>${m.weekendSpread}</td><td><button class="btn sm pri" data-a="usePlan" data-k="${k}">Use this plan</button></td></tr>`).join('')}</table><p class="sub">Weekend-off spread = most minus fewest voluntary Sat/Sun offs given to one person: lower is fairer.</p><button class="btn" data-a="closeModal">Close</button>`, true);
}
function csvData() {
  const c = V.c, q = v => `"${String(v).replace(/"/g, '""')}"`, head = ['Employee', 'Pod', 'Assignments', ...c.days.map(d => fmt(d.iso))];
  const rows = S.employees.map(e => [e.name, podOf(e.podId).name, e.processIds.map(plabel).join('; '), ...c.days.map(d => { const x = cell(c, e.id, d.iso) || {}; return (eff(c, e.id, d.iso) || '') + ((x.cover || []).length ? ' (+cover: ' + x.cover.map(plabel).join('; ') + ')' : ''); })]);
  const cov = S.processes.map(p => [plabel(p.id), '', '', ...c.days.map(d => { const x = V.cov[p.id][d.iso]; return x.req ? `${x.have}/${x.req}` : 'closed'; })]);
  return [head, ...rows, [], ['COVERAGE (staffed/required)'], ...cov].map(r => r.map(q).join(',')).join('\n');
}
function textModal(title, text, note) { modal(`<h2>${title}</h2><p class="sub">${note || ''}</p><textarea id="tx" style="width:100%;height:340px;font:12px 'IBM Plex Mono',monospace" readonly>${esc(text)}</textarea><div class="row" style="margin-top:10px"><button class="btn pri" data-a="copyTx">Copy to clipboard</button><button class="btn" data-a="closeModal">Close</button></div>`, true); }

/* ---------- events ---------- */
const A = {
  nav: t => { UI.page = t.dataset.p; UI.drawer = null; render(); window.scrollTo(0, 0); },
  goto: t => A.nav(t), scope: t => { UI.scope = t.dataset.k; UI.sid = ''; render(); },
  cell: t => { openCell(t.dataset.e, t.dataset.d); }, cov: t => { UI.drawer = { t: 'cov', p: t.dataset.p, d: t.dataset.d }; renderDrawer(); },
  closeDrawer: () => { UI.drawer = null; renderDrawer(); }, closeModal, mbg: (t, e) => { if (e.target === t) closeModal(); },
  dstat: t => { UI.draft.s = t.dataset.k; if (UI.draft.s !== 'W') UI.draft.cover = []; renderDrawer(); },
  dapply: () => { const d = UI.drawer, dr = UI.draft; applyDraft(S, d.e, d.d, dr); cleanCovers(S); UI.drawer = null; commit(`Manual edit: ${nm(d.e)} set to ${dr.s} on ${fmt(d.d)}.`, [d.e, ...dr.cover.flatMap(p => V.c.assigned[p] || [])]); toast('Edit applied and re-validated.'); },
  unpin: () => { const d = UI.drawer, x = R(S).cells[d.e][d.d]; if (x) delete x.lock; UI.drawer = null; commit(); },
  applySug: t => { const a = UI.sugs[+t.dataset.i]; if (!a) return; applyAction(S, a); cleanCovers(S); UI.drawer = null; commit(a.text + '.', [a.empId]); toast('Fix applied: ' + a.text); },
  sev: t => { UI.sev = t.dataset.k; render(); }, toggleFix: t => { UI.open = UI.open === t.dataset.id ? null : t.dataset.id; render(); },
  locate: t => { const i = V.issues.find(x => x.id === t.dataset.id); if (!i) return; UI.page = 'roster'; if (i.type === 'gap' || (i.type === 'orphan')) { UI.scope = 'process'; UI.sid = i.pid; UI.drawer = i.date ? { t: 'cov', p: i.pid, d: i.date } : null; } else { UI.scope = 'employee'; UI.sid = i.empId; UI.drawer = null; } render(); if (i.empId && i.date) openCell(i.empId, i.date); window.scrollTo(0, 0); },
  autofix: () => { const n = V.issues.filter(i => i.sev === 'error').length, lg = autoRepair(S); const after = validate(S).issues.filter(i => i.sev === 'error').length; commit(`Auto-resolve applied ${lg.length} fix${lg.length === 1 ? '' : 'es'}.`, lg.map(() => '').filter(Boolean)); modal(`<h2>Auto-resolve result</h2><p>Blocking issues: <b>${n} → ${after}</b>.</p>${lg.length ? `<div class="scroll" style="max-height:280px;padding:8px">${lg.map(l => `<div class="sub">• ${esc(l)}</div>`).join('')}</div>` : ''}${after ? '<p>Remaining issues have no safe automatic fix and need a manager decision.</p>' : '<p>The roster has no blocking issues now.</p>'}<button class="btn pri" data-a="closeModal">Done</button>`); },
  gen: () => modal(`<h2>Generate ${monthLabel()} roster</h2><form data-form="gen"><div class="f"><label>Planning style</label><select name="plan">${Object.entries(PLANS).map(([k, p]) => `<option value="${k}">${p.label} · ${p.desc}</option>`).join('')}</select></div><label class="row"><input type="checkbox" name="keep" checked> Keep my manual edits (pinned cells)</label><label class="row" style="margin-top:6px"><input type="checkbox" name="cover" checked> Auto-assign backup cover where a process would be short</label><p class="sub">Approved leave, comp-offs and holidays are always respected.</p><div class="row"><button class="btn pri">Generate</button><button type="button" class="btn" data-a="closeModal">Cancel</button></div></form>`),
  compare, workflow, usePlan: t => { generate(S, { plan: t.dataset.k, seed: 7 }); closeModal(); commit(`Regenerated roster with the ${PLANS[t.dataset.k].label} plan.`); toast('Roster regenerated.'); },
  export: () => textModal('Export roster as CSV', csvData(), 'Paste into Excel or Google Sheets (Data → Split text to columns).'),
  exportData: () => textModal('All data (JSON)', JSON.stringify(S, null, 1), 'Back-up of everything: employees, rules, leaves and rosters.'),
  importData: () => modal(`<h2>Import data</h2><form data-form="importJson"><textarea name="json" style="width:100%;height:260px" placeholder="Paste exported JSON"></textarea>${foot}</form>`),
  resetAll: () => { reset(); recalc(); render(); toast('Sample data restored.'); }, readme: () => textModal('README.md', readme(), 'Copy this straight into your repository.'),
  copyTx: () => { const tx = $('tx'); tx.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} toast(ok ? 'Copied.' : 'Press Ctrl/Cmd+C to copy the selected text.'); },
  sendReview: () => { const r = R(S); r.status = 'review'; r.approvals = {}; commit('Roster sent to pod leads for review.'); workflow(); },
  approvePod: t => { const r = R(S); r.approvals[t.dataset.id] = !r.approvals[t.dataset.id]; recalc(); render(); workflow(); },
  toDraft: () => { const r = R(S); r.status = 'draft'; r.approvals = {}; r.revised = false; commit('Roster moved back to draft.'); workflow(); },
  publish: () => { const r = R(S); r.status = 'published'; r.revised = false; commit(`Roster for ${monthLabel()} published. ${S.employees.length} employees notified.`); closeModal(); toast('Roster published.'); },
  gotoIssues: () => { closeModal(); UI.page = 'issues'; UI.sev = 'error'; render(); },
  brand: t => { UI.page = 'roster'; UI.scope = 'brand'; UI.sid = t.dataset.b; render(); window.scrollTo(0, 0); },
  podView: t => { UI.page = 'roster'; UI.scope = 'pod'; UI.sid = t.dataset.id; render(); },
  empView: t => { UI.page = 'roster'; UI.scope = 'employee'; UI.sid = t.dataset.e; render(); },
  editEmp: t => empForm(t.dataset.e), editBrand: t => simpleForm(t.dataset.b ? 'Rename brand' : 'Add brand', 'brand', `<div class="f"><label>Brand name</label><input name="name" value="${t.dataset.b ? esc(brandOf(t.dataset.b).name) : ''}" required></div>`, `data-id="${t.dataset.b || ''}"`),
  editProc: t => procForm({ b: t.dataset.b, p: t.dataset.p }),
  editPod: t => { const p = t.dataset.id ? S.pods.find(x => x.id === t.dataset.id) : { name: '', leadId: '' }; simpleForm(t.dataset.id ? 'Edit pod' : 'Add pod', 'pod', `<div class="f"><label>Pod name</label><input name="name" value="${esc(p.name)}" required></div><div class="f"><label>Pod lead</label><select name="lead"><option value="">(none)</option>${S.employees.map(e => `<option value="${e.id}" ${e.id === p.leadId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select></div>`, `data-id="${t.dataset.id || ''}"`); },
  editHol: () => simpleForm('Add public holiday', 'hol', `<div class="f two"><div class="f"><label>Date</label><input type="date" name="date" required></div><div class="f"><label>Name</label><input name="name" required></div></div>`),
  editLeave: () => simpleForm('Add leave / comp-off', 'leave', `<div class="f"><label>Employee</label><select name="emp">${S.employees.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div><div class="f two"><div class="f"><label>From</label><input type="date" name="from" required value="${V.c.days[0].iso}"></div><div class="f"><label>To</label><input type="date" name="to" required value="${V.c.days[0].iso}"></div></div><div class="f two"><div class="f"><label>Type</label><select name="type"><option value="L">Leave</option><option value="CO">Comp-off</option></select></div><div class="f"><label>Status</label><select name="status"><option value="approved">Approved</option><option value="pending">Pending</option></select></div></div>`),
  rm: t => { const k = t.dataset.k, id = t.dataset.id, label = { emp: 'this employee', brand: 'this brand and all its processes', proc: 'this process', pod: 'this pod (members become unassigned)', hol: 'this holiday', leave: 'this entry' }[k]; modal(`<h2>Remove ${label}?</h2><p>The roster will be re-validated straight away, and any new gaps will be flagged.</p><div class="row"><button class="btn danger" data-a="rmgo" data-k="${k}" data-id="${id}">Remove</button><button class="btn" data-a="closeModal">Cancel</button></div>`); },
  rmgo: t => removeThing(t.dataset.k, t.dataset.id),
  previewLeave: () => { const ch = ensureChg(), e = $('c_emp').value, f = $('c_from').value, to = $('c_to').value || f, ty = $('c_type').value; if (!f) return toast('Pick a date.'); Object.assign(ch, { emp: e, from: f, to: to < f ? f : to, type: ty }); runPreview(`${nm(e)}: ${ty === 'L' ? 'leave' : 'comp-off'} ${fmt(f)}${to !== f ? ' – ' + fmt(to) : ''}`, leaveMut(e, f, ch.to, ty), [e]); },
  previewReq: () => { const ch = ensureChg(), pid = $('r_pid').value, dow = $('r_dow').value, min = Number($('r_min').value), cal = $('r_cal').value; Object.assign(ch, { pid, dow, min }); runPreview(`${plabel(pid)}: ${dow === 'all' ? 'minimum ' + min + ' every operating day' : 'minimum ' + min + ' on ' + DOW[dow] + 's'}${cal ? ' · calendar → ' + CAL[cal] : ''}`, reqMut(pid, dow === 'all' ? 'all' : Number(dow), min, cal), []); },
  applyChange: () => finishChange(false), applyChangeFix: () => finishChange(true), dismissChange: () => { UI.chg.result = ''; render(); },
  approveLeave: t => { const l = S.leaves.find(x => x.id === t.dataset.id); runPreview(`Approve ${nm(l.empId)}'s leave ${fmt(l.from)}`, leaveMut(null, null, null, null, l.id), [l.empId]); },
  rejectLeave: t => { S.leaves = S.leaves.filter(l => l.id !== t.dataset.id); commit('Leave request rejected.'); },
  demo1: () => { const c = V.c; const e = S.employees.find(e => S.processes.some(p => p.calendar === '365' && c.assigned[p.id].length === 1 && c.assigned[p.id][0] === e.id) && e.id !== 'e14') || S.employees[0]; const d = c.days.find(d => d.dow === 3 && eff(c, e.id, d.iso) === 'W' && !c.hol.has(d.iso)) || c.days[10]; UI.page = 'changes'; demoLeave(e.id, d.iso); },
  demo2: () => { const c = V.c, pid = S.processes.find(p => c.assigned[p.id].length === 3 && p.minCoverage === 2).id, e = c.assigned[pid][1], d = c.days.find(d => d.dow === 1 && eff(c, e, d.iso) === 'W'); UI.page = 'changes'; demoLeave(e, d.iso, addDays(d.iso, 2)); },
  demo3: () => { const pid = S.processes.find(p => p.brandId === 'b22' && p.name === 'CS').id; Object.assign(ensureChg(), { pid, dow: 6, min: 2 }); UI.page = 'changes'; runPreview(`${plabel(pid)}: minimum 2 on Saturdays`, reqMut(pid, 6, 2, ''), []); }
};
function finishChange(fix) {
  const ch = UI.chg; ch.mut(S); cleanCovers(S); let lg = [];
  if (fix) lg = autoRepair(S);
  const left = validate(S).issues.filter(i => i.sev === 'error').length; ch.result = '';
  commit(`Change applied${fix ? ` with ${lg.length} automatic fix${lg.length === 1 ? '' : 'es'}` : ''}. ${left ? left + ' blocking issue(s) remain.' : 'Roster is valid.'}`, ch.affected);
  modal(`<h2>Change applied</h2><p>${left ? `<b style="color:var(--err)">${left} blocking issue${left > 1 ? 's' : ''} still need${left > 1 ? '' : 's'} your decision.</b>` : '<b style="color:var(--acc)">Roster is valid again: every required day is covered.</b>'}</p>${lg.length ? `<div class="sub">What the system did:</div>${lg.map(l => `<div class="sub">• ${esc(l)}</div>`).join('')}` : ''}<p class="row" style="margin-top:12px"><button class="btn pri" data-a="${left ? 'gotoIssues' : 'closeModal'}">${left ? 'Review remaining issues' : 'Done'}</button></p>`);
}
document.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (!t) return; if (t.tagName === 'A') e.preventDefault(); const f = A[t.dataset.a]; if (f) f(t, e); });
document.addEventListener('change', e => {
  const t = e.target, c = t.dataset.c; if (!c) return;
  if (c === 'month') setMonth(t.value); else if (c === 'sid') { UI.sid = t.value; render(); }
  else if (c === 'dcover') { const l = UI.draft.cover; if (t.checked) l.push(t.value); else UI.draft.cover = l.filter(x => x !== t.value); renderDrawer(); }
  else if (c === 'addcover') { if (t.value) UI.draft.cover.push(t.value); renderDrawer(); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, k = f.dataset.form; if (!k) return; const fd = new FormData(f);
  if (k === 'gen') { generate(S, { plan: fd.get('plan'), keepLocked: !!fd.get('keep'), autoCover: !!fd.get('cover') }); closeModal(); commit(`Generated ${monthLabel()} roster (${PLANS[fd.get('plan')].label}).`); toast('Roster generated and validated.'); }
  else forms[k](fd, f.dataset);
});

/* ---------- repo kit ---------- */
const REPO_STATIC = {
 '.gitignore': '.DS_Store\nnode_modules/\n.env\n*.log\n',
 '.env.example': '# This app is fully static and needs no secrets or environment variables.\n# If you later add a backend (database, notifications), put the keys here, e.g.:\n# DATABASE_URL=\n# SMTP_URL=\n# SLACK_WEBHOOK_URL=\n',
 'LICENSE': 'MIT License\n\nCopyright (c) 2026 <Your Full Name>\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.\n'
};
const REPO_SRC = ['index.html', 'styles.css', 'js/engine.js', 'js/data.js', 'js/app.js'];
function repoReadme() {
  return `# Smart Roster Management System\n\nLive demo: <PASTE YOUR DEPLOYED URL>\n\nA browser-based roster planner for an operations team that runs support processes (CS, ACC, NDR, Retention…) for many D2C brands. It generates a monthly roster, validates it against client coverage rules, flags conflicts with plain-language explanations, and suggests fixes when something changes.\n\n## Features\n- Central data for employees, pods (with leads), brands, processes and assignments, all editable in the UI (no code changes)\n- Per-process operating calendars (365 days / daily except holidays / except Sundays and holidays), minimum staffing and per-weekday overrides\n- Leaves, comp-offs, public holidays, preferred and unavailable weekdays\n- Deterministic roster generation with 3 plan styles and a plan comparison\n- Validation: coverage gaps, missing weekly offs, max consecutive days, availability, overloaded backups, missed preferences (mandatory vs soft)\n- Company, pod, brand, process and employee views with a daily coverage matrix\n- Manual edits with live impact preview; edits are pinned across regeneration\n- Change handling: leave and requirement changes are simulated before applying, with ranked fix suggestions and auto-resolve\n- Pod-lead approval then publish; post-publish changes queue notifications\n- CSV export, JSON backup and import\n\n## Run locally\nNo build step and no dependencies:\n\n\`\`\`bash\ngit clone <your-repo-url>\ncd smart-roster\npython3 -m http.server 8000   # or just open index.html\n\`\`\`\nThen open http://localhost:8000. Data is stored in your browser (localStorage); use Approach & README > Reset sample data to start over.\n\n## Deploy\nAny static host works (Netlify Drop, Vercel, GitHub Pages). Publish the repo root.\n\n## Structure\n\`\`\`\nindex.html\nstyles.css\njs/engine.js   scheduling + validation (pure logic)\njs/data.js     sample dataset: 33 employees, 25 brands (80% single-owner), 4 pods\njs/app.js      UI\n\`\`\`\n\n## Assumptions\n${ASSUME.map(a => '- ' + a).join('\n')}\n\n## Tell us how you think\n${QA.map((q, i) => `**${i + 1}. ${q[0]}**\n\n${q[1]}`).join('\n\n')}\n`;
}
const repoCache = {};
async function repoFile(name) {
  if (name === 'README.md') return repoReadme();
  if (REPO_STATIC[name]) return REPO_STATIC[name];
  if (repoCache[name]) return repoCache[name];
  try { const r = await fetch(name); if (!r.ok) throw 0; return repoCache[name] = await r.text(); } catch (e) { return null; }
}
pages.repo = () => `<div class="card"><h2>Repo files for GitHub</h2><p class="sub">Create a new GitHub repository (e.g. <b>smart-roster</b>), then for each file below click <b>Open</b>, copy the text and use GitHub → Add file → Create new file with exactly that name (use <code>js/engine.js</code> etc. to create the folder).</p>
 <table class="t"><tr><th>File</th><th>Purpose</th><th></th></tr>${[['README.md', 'Setup, assumptions and your 8 answers'], ['.env.example', 'Required by the brief (none needed)'], ['.gitignore', 'Ignore list'], ['LICENSE', 'MIT, add your name'], ['index.html', 'App entry'], ['styles.css', 'Styling'], ['js/engine.js', 'Scheduling and validation'], ['js/data.js', 'Sample data'], ['js/app.js', 'User interface']].map(([f, d]) => `<tr><td><code>${f}</code></td><td class="sub">${d}</td><td><button class="btn sm pri" data-a="openRepo" data-f="${f}">Open &amp; copy</button></td></tr>`).join('')}</table></div>
 <div class="card"><h3>Publish steps</h3><ol><li>Create the repo on GitHub and add the files above.</li><li>Deploy for free: drag the repo folder onto <b>app.netlify.com/drop</b>, or enable GitHub Pages (Settings → Pages → main branch).</li><li>Paste the live URL into the README line "Live demo", and into your email.</li><li>Replace <code>&lt;Your Full Name&gt;</code> in LICENSE.</li></ol></div>`;
A.openRepo = async t => { const f = t.dataset.f, txt = await repoFile(f); if (txt == null) return toast('Could not load ' + f + ' here. Use the README / Export pages instead.'); textModal(f, txt, 'Select all and copy, then paste into a new file named exactly ' + f); };

load(); recalc(); render();
