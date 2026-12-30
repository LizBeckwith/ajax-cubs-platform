// The Enrollment card's maths (plan docs/plan/kids-and-enrollment.md, "The Enrollment build", sitting B; Liz, Dec 27, 2026).
// Plain functions with no page code in them, tested on their own (tests/enrollment-forecast-lib.test.mjs).
// Everything is counted by the My kids week grid (site/enrollment-lib.js: weekGrid, monthSummary), day by day, so the
// Forecast and My kids always agree. Nothing here saves anything.
//
//   monthBox(ov, den, ym)          one den, one month: its fullest day, the open spaces that day, the level, the week to open
//   estimateKid(ov, e, n)          a made-up child (birthday, days, start date) who moves up the dens by age
//   withEstimates(ov, list)        the overview with the made-up children added (the overview itself is not changed)
//   tryKid(ov, c) · withChanges(ov, list) · changeEffect(before, after, c)   Try a Change: an enrolled child with new days, den and start date
//   transitionPlan(ov, today)      children coming up to the top of their den's ages, with the next den's space; then what is scheduled
//   programChange(...)             "5-Day → 4-Day" when a move changes the program (tuition goes by program), '' when it does not
import { weekGrid, monthSummary, nextDen, denOf, denName, notesFor, stateOn, programText, dayAtMonths, ageMonths, ageWords, addDays, mondayOf, DAYS, openLevel } from './enrollment-lib.js';

const iso = v => (v ? String(v).slice(0, 10) : '');
const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();

// ---------- months ----------
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.getUTCFullYear() + '-' + String(t.getUTCMonth() + 1).padStart(2, '0');
}
export function monthsFrom(ym, n) { const out = []; for (let i = 0; i < n; i++) out.push(addMonths(ym, i)); return out; }

// ---------- one box of the Forecast ----------
// The fullest school day of the month decides the box: enrolled that day, the open spaces left, and the level
// ('ok' any space, 'full' none, 'over' past the maximum). openAt = the Monday of the first week with a day over, or else of the fullest day.
export function monthBox(ov, den, ym) {
  const m = monthSummary(ov, den, ym);
  let peak = null, fullest = '', over = '';
  for (const w of m.weeks) for (const t of w.totals) {
    if (!t) continue;
    if (!peak || t.enrolled > peak.enrolled) { peak = t; fullest = w.monday; }
    if (!over && t.open !== null && t.open < 0) over = w.monday;
  }
  const max = m.weeks.length ? m.weeks[0].max : null;
  const enrolled = peak ? peak.enrolled : 0, open = max === null ? null : max - enrolled;
  return { ym, max, enrolled, open, level: openLevel(open), day: peak ? peak.date : '', openAt: over || fullest || (m.weeks.length ? m.weeks[0].monday : '') };
}

// ---------- made-up children ----------
// the den whose ages fit a number of months (the den list's own order); null when none does
export function denForAge(dens, months) {
  if (months === null || months === undefined) return null;
  return (dens || []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    .find(d => d.age_min_months != null && d.age_max_months != null && Number(d.age_min_months) <= months && months < Number(d.age_max_months)) || null;
}
// e = { id, name, birthday, days: ['mon', …], start, den (its ID or name; left out = by age on the start date) }.
// The child starts in that den on the start date, moves to the next den on the day they reach the top of each den's ages,
// and leaves on the day they reach the top of the last one. null when no den fits.
export function estimateKid(ov, e, n) {
  const dens = (ov && ov.dens) || [], start = iso(e.start), days = (e.days || []).filter(d => DAYS.includes(d));
  if (!start || !iso(e.birthday) || !days.length) return null;
  const first = e.den ? denOf(ov, e.den) : denForAge(dens, ageMonths(e.birthday, start));
  if (!first) return null;
  const id = e.id || 'est:' + n, entries = [
    { id: id + ':status', field: 'status', value: 'active', starts_on: start },
    { id: id + ':days', field: 'days', value: days.join(','), starts_on: start },
    { id: id + ':den0', field: 'den', value: first.name, classroom_id: first.id || '', starts_on: start }];
  let cur = first;
  for (let i = 1; i < 12 && cur && cur.age_max_months != null; i++) {
    const day = dayAtMonths(e.birthday, Number(cur.age_max_months)), nx = nextDen(dens, cur.id || cur.name);
    if (day <= start) break;                                  // already past this den's ages on the start date: they stay where they were put
    if (!nx) { entries.push({ id: id + ':out', field: 'status', value: 'withdrawn', starts_on: day }); break; }
    entries.push({ id: id + ':den' + i, field: 'den', value: nx.name, classroom_id: nx.id || '', starts_on: day });
    cur = nx;
  }
  return { id, name: e.name || 'Estimate ' + n, birthday: iso(e.birthday), start_date: start, days, status: 'active', classroom: first.name, classroom_id: first.id || '', entries, estimate: true };
}
export function withEstimates(ov, list) {
  const made = (list || []).map((e, i) => estimateKid(ov, e, i + 1)).filter(Boolean);
  return Object.assign({}, ov, { kids: ((ov && ov.kids) || []).concat(made) });
}

// ---------- Try a Change (Liz, Dec 29, 2026) ----------
// c = { id, kid (the enrolled child's ID), days: ['mon', …], den (its ID or name; '' = the same den), start }.
// The child as they would be: the same child with the new days (and den) from the start date. Nothing is saved; the overview's
// own child is not changed. null when the child is not found, no day is ticked or there is no start date.
const N_DAY = /^[1-5]-Day$/;
export function tryKid(ov, c) {
  const kid = ((ov && ov.kids) || []).find(k => k.id === c.kid), start = iso(c.start), days = DAYS.filter(d => (c.days || []).includes(d));
  if (!kid || !start || !days.length) return null;
  const now = stateOn(kid, start), den = c.den ? denOf(ov, c.den) : null, id = c.id || 'try:' + kid.id;
  // a tried entry wins over a real one that starts the same day (entered_at decides between entries of one day)
  const add = [{ id: id + ':days', field: 'days', value: days.join(','), starts_on: start, entered_at: '9999' }];
  if (den) add.push({ id: id + ':den', field: 'den', value: den.name, classroom_id: den.id || '', starts_on: start, entered_at: '9999' });
  if ((!now.program || N_DAY.test(now.program)) && programText(now.program || '', now.days || []) !== days.length + '-Day') add.push({ id: id + ':program', field: 'program', value: days.length + '-Day', starts_on: start, entered_at: '9999' });
  return Object.assign({}, kid, { entries: (kid.entries || []).concat(add), tried: true });
}
export function withChanges(ov, list) {
  const made = new Map();
  for (const c of list || []) { const k = tryKid(Object.assign({}, ov, { kids: ((ov && ov.kids) || []).map(x => made.get(x.id) || x) }), c); if (k) made.set(k.id, k); }
  return made.size ? Object.assign({}, ov, { kids: ((ov && ov.kids) || []).map(x => made.get(x.id) || x) }) : ov;
}
// What one tried change does. before = the overview without it, after = with it (and with everything else being tried).
// { child, from, to (den names), denChanged, daysChanged, days, start, program ('5-Day → 3-Day' or ''), max,
//   levels: one per ticked day { day, level 'ok' | 'full' | 'over' | '' (the den has no maximum), first (the first date it is full or over) } }
// It looks at the child's den-to-be on their days-to-be, week by week from the start date (26 weeks unless told otherwise).
export function changeEffect(before, after, c, weeks) {
  const kid = ((before && before.kids) || []).find(k => k.id === c.kid), start = iso(c.start), days = DAYS.filter(d => (c.days || []).includes(d));
  if (!kid || !start || !days.length) return null;
  const now = stateOn(kid, start), den = c.den ? denOf(before, c.den) : null;
  const from = denName(before, now.denId, now.den || kid.classroom || ''), toDen = den || denOf(before, now.denId || now.den || kid.classroom) || null, to = toDen ? toDen.name : from;
  const levels = days.map(d => ({ day: d, level: '', first: '' })), rank = { '': 0, ok: 1, full: 2, over: 3 };
  let max = null;
  for (let w = 0, monday = mondayOf(start); toDen && w < (weeks || 26); w++, monday = addDays(monday, 7)) {
    const g = weekGrid(after, toDen.id || toDen.name, monday); max = g.max;
    if (g.max === null || g.max === undefined) break;
    for (const l of levels) {
      const i = DAYS.indexOf(l.day), t = g.totals[i]; if (!t || g.dates[i] < start || t.open === null || t.open === undefined) continue;
      const lv = openLevel(t.open); if (rank[lv] > rank[l.level]) { l.level = lv; l.first = lv === 'ok' ? '' : g.dates[i]; }
    }
  }
  return { child: kid.name, from, to, denChanged: !!den && to !== from, daysChanged: days.join() !== DAYS.filter(d => (now.days || []).includes(d)).join(), days, start, max,
    program: !now.program || N_DAY.test(now.program) ? programChange(now.program, now.days || [], '', days) : '', levels };      // a program that is not a count of days (Drop-in) is kept
}

// ---------- transitions ----------
// "5-Day → 4-Day" when the schedule after a move is a different program from the one before it (tuition goes by program,
// so this is the billing flag); '' when the move names no new schedule or keeps the program.
export function programChange(nowProgram, nowDays, nextProgram, nextDays) {
  const a = programText(nowProgram || '', nowDays || []), b = programText(nextProgram || '', nextDays || []);
  return b && a !== b ? (a || 'No schedule') + ' → ' + b : '';
}
// flagged: each child who reaches the top of their den's ages within the months set in Settings (3) and has no move scheduled
//   (the same age check as My kids › Needs you, notesFor), with the next den's open spaces on the child's own days in the
//   first full week from that day. past: the same, for each child ALREADY past the top of their den's ages, however long ago
//   (Liz, Dec 29, 2026: "Past age"); in the oldest den there is no next den (next ''). scheduled: every move not cancelled
//   and still ahead, with its billing flag.
export function transitionPlan(ov, today) {
  const kids = (ov && ov.kids) || [], dens = (ov && ov.dens) || [], flagged = [], past = [], scheduled = [];
  for (const d of dens) {
    if (d.age_max_months == null) continue;
    const nx = nextDen(dens, d.id || d.name, ov.denOpen);
    for (const n of notesFor(ov, d.id || d.name, today, { allPast: true })) {
      // the top of the den's ages: its own mark, or a milestone saved on that same age (Fox Den's "Graduating" at 60 months)
      if (n.type !== 'age' || !(n.kind === 'top' || n.months === Number(d.age_max_months))) continue;
      const isPast = n.date <= today;      // the oldest den's children are listed too, with no next den ("No older den · Graduating"; Liz, Dec 29, 2026)
      const kid = kids.find(k => k.id === n.id) || {}, from = n.date > today ? n.date : today;
      const st = stateOn(kid, from), days = (st.days && st.days.length ? st.days : kid.days) || [];
      const week = mondayOf(addDays(from, 6)), g = nx ? weekGrid(ov, nx.id || nx.name, week) : null;
      const room = g ? days.filter(x => DAYS.includes(x)).map(x => ({ day: x, open: g.totals[DAYS.indexOf(x)].open })) : [];
      (isPast ? past : flagged).push({ id: n.id, child: n.child, age: ageWords(kid.birthday, today), den: n.den, denId: d.id || '', date: n.date, months: n.months, label: n.label || '',
        next: nx ? nx.name : '', nextId: nx ? nx.id || '' : '', days, week, room, full: room.filter(r => r.open !== null && r.open <= 0).map(r => r.day), expectations: n.expectations || '', note: n });
    }
  }
  for (const l of [flagged, past]) l.sort((a, b) => a.date.localeCompare(b.date) || String(a.child).localeCompare(String(b.child)));
  for (const t of (ov && ov.transitions) || []) {
    const d = iso(t.transition_date); if (t.status === 'cancelled' || !d || d < today) continue;
    const kid = kids.find(k => norm(k.name) === norm(t.child_name)), st = kid ? stateOn(kid, addDays(d, -1)) : null;
    scheduled.push({ id: t.id, child: t.child_name, age: ageWords(t.birthday || (kid && kid.birthday), today), date: d, status: t.status || '',
      from: denName(ov, t.current_classroom_id, t.current_classroom), to: denName(ov, t.future_classroom_id, t.future_classroom),
      schedule: programText(t.future_program || '', t.future_days || []),
      billing: st ? programChange(st.program, st.days, t.future_program, t.future_days) : '' });
  }
  scheduled.sort((a, b) => a.date.localeCompare(b.date) || String(a.child).localeCompare(String(b.child)));
  return { flagged, past, scheduled };
}
