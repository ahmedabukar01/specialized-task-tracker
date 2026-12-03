/* =====================================================================
   Focus Tracker: the code that runs in your browser.
   Sections:  1 Helpers · 2 Login · 3 Tabs · 4 Focus tab · 5 Report tab
              6 Account tab · 7 Users tab · 8 Start
   ===================================================================== */

/* ---------- 1. HELPERS ---------- */
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const PALETTE = ['#2457ff', '#d9480f', '#0b8f6a', '#9333ea', '#c2860a', '#0e7490', '#be185d'];

// Makes text safe to put inside HTML (stops "<script>" tricks in task names).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 4500 seconds -> "1h 15m"
const hm = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
// 75 seconds -> "01:15"
const mmss = (sec) => `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
// Date -> "2026-11-08" (in YOUR time zone)
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const tz = () => new Date().getTimezoneOffset(); // sent to the server so "today" is YOUR today

// Talks to the backend. Shows an alert if something goes wrong.
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && path !== '/auth/login') { showLogin(); throw new Error('Not logged in'); }
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    alert(e.error || 'Something went wrong');
    throw new Error(e.error || res.status);
  }
  return res.status === 204 ? null : res.json();
}

// Small HTML builders used by more than one tab.
const barRows = (rows, total) => rows.map((r) => `
  <div class="row between"><span><span class="dot" style="background:${esc(r.color)}"></span>${esc(r.name)}</span><span class="mut">${hm(r.seconds)}</span></div>
  <div class="bar"><i style="width:${total ? (r.seconds / total) * 100 : 0}%;background:${esc(r.color)}"></i></div>`).join('');

function dayChart(byDay, targetSec, labelOf, showTime) {
  const max = Math.max(targetSec, ...byDay.map((d) => d.seconds), 1);
  return byDay.map((d) => `
    <div class="${d.seconds >= targetSec ? '' : 'low'}" title="${d.day}: ${hm(d.seconds)}">
      ${showTime ? `<span>${hm(d.seconds)}</span>` : ''}<i style="height:${(d.seconds / max) * 90}px"></i><span>${labelOf(d)}</span>
    </div>`).join('');
}

/* ---------- 2. LOGIN / LOGOUT ---------- */
let me = null; // the logged-in user: { id, username, role, dailyTargetMin }

function showLogin() { $('appView').hidden = true; $('loginView').hidden = false; }
function showApp() {
  $('loginView').hidden = true;
  $('appView').hidden = false;
  $('who').textContent = `${me.username} (${me.role.toLowerCase()})`;
  $('tabUsersBtn').hidden = me.role !== 'ADMIN';
  showTab('focus');
}

$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  me = await api('/auth/login', { method: 'POST', body: { username: $('loginUser').value, password: $('loginPass').value } });
  $('loginPass').value = '';
  showApp();
};
$('logout').onclick = async () => {
  discardTimer();
  await api('/auth/logout', { method: 'POST' });
  me = null;
  showLogin();
};

/* ---------- 3. TABS ---------- */
function showTab(name) {
  for (const t of ['focus', 'report', 'account', 'users']) $('tab-' + t).hidden = t !== name;
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('sel', b.dataset.tab === name));
  if (name === 'focus') loadFocus();
  if (name === 'report') initReport();
  if (name === 'users') loadUsers();
}
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

/* ---------- 4. FOCUS TAB ---------- */
let D = { cats: [], tasks: [], today: null, week: null }; // data from the server
// The timer. startedAt = when the current run began, before = seconds from earlier runs (before a pause).
let T = { running: false, dur: 25 * 60, startedAt: 0, before: 0, taskId: null, first: null, timer: null };

const elapsed = () => T.before + (T.running ? Math.floor((Date.now() - T.startedAt) / 1000) : 0);
const timerActive = () => T.running || T.before > 0;
const catOf = (id) => D.cats.find((c) => c.id === id) || { name: 'Other', color: '#64748b' };

async function loadFocus() {
  const today = dateStr(new Date());
  const weekStart = dateStr(addDays(new Date(), -6));
  const [cats, tasks, todayRep, weekRep] = await Promise.all([
    api('/categories'),
    api('/tasks'),
    api(`/reports?from=${today}&to=${today}&offset=${tz()}`),
    api(`/reports?from=${weekStart}&to=${today}&offset=${tz()}`),
  ]);
  D = { cats, tasks, today: todayRep, week: weekRep };
  renderFocus();
}

// Runs twice a second while the timer runs: updates the clock and the ring.
function tick() {
  if (!D.today) return;
  const e = elapsed(), left = Math.max(0, T.dur - e);
  $('clock').textContent = mmss(left);
  document.title = (T.running ? mmss(left) + ' · ' : '') + 'Focus Tracker';
  const todaySec = D.today.totalSeconds + (timerActive() ? e : 0);
  $('prog').style.strokeDashoffset = 326.7 * (1 - Math.min(1, todaySec / (me.dailyTargetMin * 60)));
  if (T.running && left <= 0) finishTimer(true); // time is up
}

function beep() {
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
    o.connect(g); g.connect(a.destination); g.gain.value = 0.15; o.frequency.value = 880; o.start(); o.stop(a.currentTime + 0.6);
  } catch (e) { /* no sound available: ignore */ }
}

function startOrPause() {
  const id = +$('taskSel').value;
  if (!id) { $('newTask').focus(); return; }
  if (!T.running) {
    if (!timerActive()) { T.taskId = id; T.first = new Date(); } // brand new session
    T.startedAt = Date.now();
    T.running = true;
    T.timer = setInterval(tick, 500);
  } else {
    T.before = elapsed(); // pause: remember what we have so far
    T.running = false;
    clearInterval(T.timer);
  }
  renderFocus();
}

async function finishTimer(auto) {
  const seconds = elapsed(), startedAt = T.first, taskId = T.taskId;
  clearInterval(T.timer); T.running = false; T.before = 0;
  if (auto) beep();
  if (seconds >= 10) await api('/sessions', { method: 'POST', body: { taskId, seconds, startedAt: startedAt.toISOString() } });
  await loadFocus();
}
function discardTimer() { clearInterval(T.timer); T.running = false; T.before = 0; if (D.today) renderFocus(); }

function renderFocus() {
  const active = timerActive();
  const target = me.dailyTargetMin * 60;

  // --- timer card ---
  $('go').textContent = T.running ? 'Pause' : (T.before > 0 ? 'Resume' : 'Start focus');
  $('fin').hidden = !active; $('rst').hidden = !active; $('taskSel').disabled = active;
  const open = D.tasks.filter((t) => !t.done), keep = $('taskSel').value;
  $('taskSel').innerHTML = open.length
    ? open.map((t) => `<option value="${t.id}">${esc(t.title)} (${esc(catOf(t.categoryId).name)})</option>`).join('')
    : '<option value="">Add a task first</option>';
  if (active) $('taskSel').value = T.taskId; else if (open.some((t) => String(t.id) === keep)) $('taskSel').value = keep;
  $('ringlbl').textContent = active ? 'focusing' : 'daily target';
  $('durs').innerHTML = [15, 25, 50, 90].map((m) => `<button data-m="${m}" class="${T.dur === m * 60 ? 'sel' : ''}" ${active ? 'disabled' : ''}>${m} min</button>`).join('')
    + `<input id="custom" type="number" min="1" max="240" placeholder="Custom min" style="width:110px" ${active ? 'disabled' : ''} aria-label="Custom minutes">`;
  document.querySelectorAll('#durs button').forEach((b) => (b.onclick = () => { T.dur = +b.dataset.m * 60; renderFocus(); }));
  $('custom').onchange = (e) => { T.dur = Math.max(1, Math.min(240, +e.target.value || 25)) * 60; renderFocus(); };

  // --- today card ---
  const total = D.today.totalSeconds;
  $('todayHrs').textContent = hm(total);
  $('target').value = +(me.dailyTargetMin / 60).toFixed(2);
  $('todayBar').style.width = Math.min(100, (total / target) * 100) + '%';
  $('remain').textContent = total >= target ? 'Target reached. Anything more is a bonus.' : `${hm(target - total)} left to reach ${hm(target)}.`;
  // Every current category, plus any deleted category that still has time logged today.
  const rows = D.cats.map((c) => ({ name: c.name, color: c.color, seconds: (D.today.byCategory.find((b) => b.name === c.name) || {}).seconds || 0 }));
  for (const b of D.today.byCategory) if (!D.cats.some((c) => c.name === b.name)) rows.push(b);
  $('cats').innerHTML = barRows(rows, total);

  // --- tasks card ---
  $('newCat').innerHTML = D.cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('tasks').innerHTML = D.tasks.length
    ? D.tasks.map((t) => `<li class="item ${t.done ? 'done' : ''}">
        <input type="checkbox" data-done="${t.id}" ${t.done ? 'checked' : ''} aria-label="Mark done">
        <span class="dot" style="background:${esc(catOf(t.categoryId).color)}"></span><span class="t">${esc(t.title)}</span>
        <span class="mut">${hm(t.totalSeconds)}</span><button class="x" data-deltask="${t.id}" aria-label="Delete task">✕</button></li>`).join('')
    : '<li class="mut">No tasks yet. Add one above, then start a focus session.</li>';
  document.querySelectorAll('[data-done]').forEach((b) => (b.onchange = async () => { await api('/tasks/' + b.dataset.done, { method: 'PATCH', body: { done: b.checked } }); loadFocus(); }));
  document.querySelectorAll('[data-deltask]').forEach((b) => (b.onclick = async () => {
    if (active && T.taskId === +b.dataset.deltask) return alert('Finish or discard the timer first.');
    await api('/tasks/' + b.dataset.deltask, { method: 'DELETE' }); loadFocus();
  }));

  // --- categories card ---
  $('catChips').innerHTML = D.cats.map((c) => `<span class="row" style="gap:4px;border:1px solid var(--line);border-radius:20px;padding:2px 4px 2px 10px"><span class="dot" style="background:${esc(c.color)}"></span>${esc(c.name)}<button class="x" data-delcat="${c.id}" aria-label="Delete ${esc(c.name)}">✕</button></span>`).join('');
  document.querySelectorAll('[data-delcat]').forEach((b) => (b.onclick = () => deleteCategory(+b.dataset.delcat)));

  // --- today's sessions ---
  $('sess').innerHTML = D.today.sessions.length
    ? D.today.sessions.map((s) => `<li class="item"><span class="dot" style="background:${esc(s.categoryColor)}"></span><span class="t">${esc(s.taskTitle)}</span>
        <span class="mut">${hm(s.seconds)} · ${new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        <button class="x" data-delsess="${s.id}" aria-label="Delete session">✕</button></li>`).join('')
    : '<li class="mut">No sessions logged today.</li>';
  document.querySelectorAll('[data-delsess]').forEach((b) => (b.onclick = async () => { await api('/sessions/' + b.dataset.delsess, { method: 'DELETE' }); loadFocus(); }));

  // --- last 7 days ---
  $('weekChart').innerHTML = dayChart(D.week.byDay, target, (d) => new Date(d.day + 'T12:00:00').toLocaleDateString([], { weekday: 'short' }), true);
  tick();
}

async function deleteCategory(id) {
  const cat = catOf(id), taskCount = D.tasks.filter((t) => t.categoryId === id).length;
  const current = D.tasks.find((t) => t.id === T.taskId);
  if (timerActive() && current && current.categoryId === id) return alert('Finish or discard the timer first.');
  const msg = `Delete "${cat.name}"?` + (taskCount ? ` Its ${taskCount} task(s) will be deleted too.` : '') + ' Time you already logged stays in your reports.';
  if (!confirm(msg)) return;
  await api('/categories/' + id, { method: 'DELETE' });
  loadFocus();
}

$('go').onclick = startOrPause;
$('fin').onclick = () => finishTimer(false);
$('rst').onclick = discardTimer;
$('target').onchange = async (e) => {
  const hours = Math.max(0.5, Math.min(16, +e.target.value || 6));
  me = await api('/settings', { method: 'PUT', body: { dailyTargetMin: Math.round(hours * 60) } });
  renderFocus();
};
async function addTask() {
  const title = $('newTask').value.trim();
  if (!title || !$('newCat').value) return alert('Type a task and make sure you have a category.');
  await api('/tasks', { method: 'POST', body: { title, categoryId: +$('newCat').value } });
  $('newTask').value = ''; loadFocus();
}
$('addTask').onclick = addTask;
$('newTask').onkeydown = (e) => { if (e.key === 'Enter') addTask(); };
async function addCategory() {
  const name = $('newCatName').value.trim();
  if (!name) return;
  await api('/categories', { method: 'POST', body: { name, color: PALETTE[D.cats.length % PALETTE.length] } });
  $('newCatName').value = ''; loadFocus();
}
$('addCat').onclick = addCategory;
$('newCatName').onkeydown = (e) => { if (e.key === 'Enter') addCategory(); };

/* ---------- 5. REPORT TAB ---------- */
// Quick date ranges for the buttons. Returns [from, to].
function presetRange(p) {
  const t = new Date(), today = dateStr(t);
  if (p === 'today') return [today, today];
  if (p === '7') return [dateStr(addDays(t, -6)), today];
  if (p === '30') return [dateStr(addDays(t, -29)), today];
  if (p === 'month') return [dateStr(new Date(t.getFullYear(), t.getMonth(), 1)), today];
  return [dateStr(new Date(t.getFullYear(), t.getMonth() - 1, 1)), dateStr(new Date(t.getFullYear(), t.getMonth(), 0))]; // last month
}
function initReport() {
  if (!$('repFrom').value) { [$('repFrom').value, $('repTo').value] = presetRange('7'); }
  loadReport();
}
async function loadReport() {
  const from = $('repFrom').value, to = $('repTo').value;
  if (!from || !to || from > to) return alert('Pick a valid date range (From must be before To).');
  renderReport(await api(`/reports?from=${from}&to=${to}&offset=${tz()}`));
}
function renderReport(r) {
  const tile = (label, value) => `<div class="tile"><span class="mut">${label}</span><b>${value}</b></div>`;
  $('repTiles').innerHTML = tile('Total focus', hm(r.totalSeconds)) + tile('Daily average', hm(r.totalSeconds / r.days))
    + tile('Sessions', r.sessionCount) + tile('Target met', `${r.daysTargetMet} of ${r.days} days`);
  $('repCats').innerHTML = r.byCategory.length ? barRows(r.byCategory, r.totalSeconds) : '<p class="mut">No sessions in this range.</p>';
  $('repTasks').innerHTML = r.byTask.map((t) => `<tr><td>${esc(t.title)}</td><td><span class="dot" style="background:${esc(t.categoryColor)}"></span>${esc(t.categoryName)}</td><td>${hm(t.seconds)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">Nothing yet.</td></tr>';
  // Long ranges are too crowded for labels, so we only label up to 31 days.
  $('repChart').innerHTML = dayChart(r.byDay, r.dailyTargetMin * 60, (d) => (r.days <= 31 ? +d.day.slice(8) : ''), r.days <= 7);
  $('repSessions').innerHTML = r.sessions.map((s) => `<tr><td>${new Date(s.startedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</td><td>${esc(s.taskTitle)}</td><td><span class="dot" style="background:${esc(s.categoryColor)}"></span>${esc(s.categoryName)}</td><td>${hm(s.seconds)}</td></tr>`).join('') || '<tr><td colspan="4" class="mut">No sessions in this range.</td></tr>';
}
$('repGo').onclick = loadReport;
document.querySelectorAll('#presets button').forEach((b) => (b.onclick = () => { [$('repFrom').value, $('repTo').value] = presetRange(b.dataset.p); loadReport(); }));

/* ---------- 6. ACCOUNT TAB ---------- */
$('pwForm').onsubmit = async (e) => {
  e.preventDefault();
  await api('/auth/password', { method: 'POST', body: { currentPassword: $('pwOld').value, newPassword: $('pwNew').value } });
  $('pwForm').reset();
  alert('Password changed.');
};

/* ---------- 7. USERS TAB (admins only) ---------- */
async function loadUsers() {
  const users = await api('/users');
  $('userRows').innerHTML = users.map((u) => `<tr><td>${esc(u.username)}</td><td>${u.role}</td><td>${new Date(u.createdAt).toLocaleDateString()}</td>
    <td><button data-pw="${u.id}" data-name="${esc(u.username)}">Reset password</button>
    ${u.id === me.id ? '' : `<button data-deluser="${u.id}" data-name="${esc(u.username)}">Delete</button>`}</td></tr>`).join('');
  document.querySelectorAll('[data-pw]').forEach((b) => (b.onclick = async () => {
    const password = prompt(`New password for ${b.dataset.name} (8+ characters):`);
    if (!password) return;
    await api(`/users/${b.dataset.pw}/password`, { method: 'PATCH', body: { password } });
    alert('Password changed.');
  }));
  document.querySelectorAll('[data-deluser]').forEach((b) => (b.onclick = async () => {
    if (!confirm(`Delete ${b.dataset.name} and ALL their tasks and sessions? This cannot be undone.`)) return;
    await api('/users/' + b.dataset.deluser, { method: 'DELETE' });
    loadUsers();
  }));
}
$('userForm').onsubmit = async (e) => {
  e.preventDefault();
  await api('/users', { method: 'POST', body: { username: $('uName').value, password: $('uPass').value, role: $('uRole').value } });
  $('userForm').reset();
  loadUsers();
};

/* ---------- 8. START ---------- */
(async () => {
  try { me = await api('/auth/me'); showApp(); } catch (e) { showLogin(); }
})();
