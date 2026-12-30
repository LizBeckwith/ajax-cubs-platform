// The My kids week grid, worked out from the dated changes (migration 044/045). Plain functions with no page code in them, so they can be
// tested on their own (tests/enrollment-lib.test.mjs).
import { dateRange, ageFromMonths } from './time-lib.js';
//
//   enrollment_overview() gives: kids (each with entries [{field, value, starts_on, until}]), drop_ins, vacations, transitions, dens, settings.
//   Since migration 104 every den name comes with the den's ID beside it (classroom_id; current_ / future_classroom_id on a transition;
//   id on each den of the den list). "den" below is a den's ID, or its name where there is no ID.
//   weekGrid(overview, den, monday)   one den, one week: rows (with each child's age), day totals (enrolled, coming, open), the footnote of children on hold
//   monthSummary(overview, den, ym)   one den, one month: the totals of every school day
//   notesFor(overview, den, today)    the cards above the grid: transitions to confirm, holds from Family bills, age checks, holds ending
// Dates are 'YYYY-MM-DD' text. A child's den, days, schedule and status on a day are the latest entry that started on or before it
// (a hold's entry stops at its return day and the value before it comes back), the same rule as enrollment_value() in the database.

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
export const DAY_LABELS = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const PROGRAM_DAYS = { '5-Day': ['mon', 'tue', 'wed', 'thu', 'fri'], '4-Day': ['mon', 'tue', 'wed', 'thu'], '3-Day': ['mon', 'wed', 'fri'], '2-Day': ['tue', 'thu'] };

const iso = v => (v ? String(v).slice(0, 10) : '');
const utc = s => { const [y, m, d] = iso(s).split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUtc = t => new Date(t).toISOString().slice(0, 10);
export function addDays(s, n) { return fromUtc(utc(s) + n * 864e5); }
export function weekdayOf(s) { return WEEKDAYS[new Date(utc(s)).getUTCDay()]; }
export function mondayOf(s) { const w = new Date(utc(s)).getUTCDay(); return addDays(s, w === 0 ? -6 : 1 - w); }
export function weekDates(monday) { return DAYS.map((_, i) => addDays(monday, i)); }
export function prettyDate(s) { if (!iso(s)) return ''; const [, m, d] = iso(s).split('-').map(Number); return MONTHS[m - 1] + ' ' + d; }
export function prettyLong(s) { return iso(s) ? DAY_LABELS[weekdayOf(s)] + ' ' + prettyDate(s) : ''; }
export function weekLabel(monday) {
  const fri = addDays(monday, 4), [y, m1, d1] = monday.split('-').map(Number), [, m2, d2] = fri.split('-').map(Number);
  return 'Week of ' + dateRange(MONTHS[m1 - 1], d1, MONTHS[m2 - 1], d2) + ', ' + y;      // "Week of Nov 16–20, 2026"
}
export function shortWeek(monday) {
  const fri = addDays(monday, 4), [, m1, d1] = monday.split('-').map(Number), [, m2, d2] = fri.split('-').map(Number);
  return 'Week of ' + dateRange(MONTHS[m1 - 1], d1, MONTHS[m2 - 1], d2);
}

// ---------- names ----------
const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
export const denKey = s => { const k = norm(s).replace(/\s*den$/, '').replace(/['’]s$/, ''); return k.length > 4 ? k.replace(/s$/, '') : k; };
export function sameDen(a, b) { const x = denKey(a), y = denKey(b); return !!x && x === y; }
export function denShort(s) { return String(s || '').replace(/\s*Den$/i, ''); }

// ---------- dens, by their ID (den move step 4, part 4; plan docs/plan/den-ids-step-4-pages.md) ----------
// Two dens are the same den when their IDs are the same. The names are compared only when one side has no ID: a hand-over from
// before migration 104, or a row whose den is not on the classrooms list. The name shown is always the den list's name for the ID.
const findDen = (dens, den) => (den && ((dens || []).find(d => d.id && d.id === den) || (dens || []).find(d => sameDen(d.name, den)))) || null;
// the den of the den list for an ID (or a name); null when it is not on the list. Used by the week grid's page files too.
export function denOf(ov, den) { return findDen(ov && ov.dens, den); }
// the name to show for a den: the den list's name for its ID, else the name handed over with it
export function denName(ov, id, name) { const d = id ? ((ov && ov.dens) || []).find(x => x.id === id) : null; return d ? d.name : (name || ''); }
// one den to check rows against: { id, name, info (its row on the den list), is(rowDenId, rowDenName) }
function denCheck(ov, den) {
  const info = denOf(ov, den) || {}, id = info.id || '', name = info.name || den || '';
  return { id, name, info, is: (rowId, rowName) => (id && rowId ? rowId === id : sameDen(rowName, name)) };
}
// is a row (its den ID and den name, as handed over) in this den? Used by the notes waiting in Needs you (tools/enrollment/en-03d).
export function inDen(ov, den, rowId, rowName) { return denCheck(ov, den).is(rowId, rowName); }

// ---------- one child on one day ----------
// the entry that holds on a day (the latest that started on or before it); valueOn gives its value
function valueEntry(entries, field, on) {
  let best = null;
  for (const e of entries || []) {
    if (e.field !== field) continue;
    const s = iso(e.starts_on); if (!s || s > on) continue;
    if (e.until && on >= iso(e.until)) continue;
    if (!best || s > iso(best.starts_on) || (s === iso(best.starts_on) && String(e.entered_at || '') > String(best.entered_at || ''))) best = e;
  }
  return best;
}
export function valueOn(entries, field, on) { const e = valueEntry(entries, field, on); return e ? e.value : null; }
function entryOn(entries, field, on) {
  let best = null;
  for (const e of entries || []) {
    if (e.field !== field) continue;
    const s = iso(e.starts_on); if (!s || s > on) continue;
    if (e.until && on >= iso(e.until)) continue;
    if (!best || s >= iso(best.starts_on)) best = e;
  }
  return best;
}
export function daysList(text) { return String(text || '').split(',').map(x => x.trim()).filter(x => DAYS.includes(x)); }
export function programText(program, days) {
  if (program) return program;
  const n = days.length; return n ? n + '-Day' : '';
}
// the state of a child on a day: { status, den, denId, days, program } (null parts when nothing is recorded; denId '' with no den link)
export function stateOn(kid, on) {
  const e = kid.entries || [];
  const days = valueOn(e, 'days', on), den = valueEntry(e, 'den', on);
  return { status: valueOn(e, 'status', on), den: den ? den.value : null, denId: (den && den.classroom_id) || '', days: days === null ? null : daysList(days), program: valueOn(e, 'program', on) };
}
function firstEntry(kid, field) {
  let best = null;
  for (const e of kid.entries || []) if (e.field === field && (!best || iso(e.starts_on) < iso(best.starts_on))) best = e;
  return best;
}

// ---------- age ----------
export function ageMonths(birthday, on) {
  const b = iso(birthday); if (!b) return null;
  const [by, bm, bd] = b.split('-').map(Number), [y, m, d] = iso(on).split('-').map(Number);
  let n = (y - by) * 12 + (m - bm); if (d < bd) n--;
  return n;
}
// a child's age in words: "2y 10m" under 3, "4y" from 3 ('' with no birthday); site/time-lib.js, style pass step 4
export function ageWords(birthday, on) {
  const n = ageMonths(birthday, on); if (n === null || n < 0) return '';
  return ageFromMonths(n);
}
// the day a child reaches a number of months
export function dayAtMonths(birthday, months) {
  const [by, bm, bd] = iso(birthday).split('-').map(Number);
  const t = new Date(Date.UTC(by, bm - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(bd, last)));
}

// ---------- the week ----------
// how full a day is, from its open spaces: 'ok' any space, 'full' none, 'over' past the maximum ('' when the den has no maximum)
export function openLevel(open) { return open === null || open === undefined ? '' : open > 0 ? 'ok' : open === 0 ? 'full' : 'over'; }
// cells: { kind: 'here'|'vacation'|'dropin'|'moved'|'hold'|'none', label }
export function weekGrid(ov, den, monday) {
  const dates = weekDates(monday), vac = ov.vacations || [], drops = ov.drop_ins || [];
  const D = denCheck(ov, den), denInfo = D.info;
  const rows = [], holds = [];
  // A8: a vacation or drop-in with a child link (kid_id) belongs to that child by hidden ID; one with no link is found by its name
  const vacationOn = (kid, d) => vac.some(v => (v.kid_id ? v.kid_id === kid.id : norm(v.child_name) === norm(kid.name)) && iso(v.start_date) <= d && d <= iso(v.end_date));
  const weekStart = addDays(monday, -3);                       // a move or start over the weekend counts for this Monday
  for (const kid of ov.kids || []) {
    const states = dates.map(d => stateOn(kid, d));
    const inDen = states.map(s => s.status === 'active' && D.is(s.denId, s.den));
    const holdDays = states.map(s => s.status === 'on_hold' && D.is(s.denId, s.den));
    const inAny = inDen.some(Boolean), holdAny = holdDays.some(Boolean);
    if (!inAny && !holdAny) continue;
    if (holdAny) {
      const he = (kid.entries || []).filter(e => e.field === 'status' && e.value === 'on_hold').sort((a, b) => iso(b.starts_on).localeCompare(iso(a.starts_on)))[0];
      holds.push({ id: kid.id, name: kid.name, from: he ? iso(he.starts_on) : '', back: he && he.until ? iso(he.until) : (kid.hold_return ? iso(kid.hold_return) : '') });
    }
    if (!inAny) continue;
    let movedLabelShown = false, startLabel = '', schedule = '';
    const cells = dates.map((d, i) => {
      const st = states[i], dow = DAYS[i];
      if (inDen[i]) {
        const scheduled = (st.days || []).includes(dow);
        if (!scheduled) return { kind: 'none' };
        if (vacationOn(kid, d)) return { kind: 'vacation', label: 'Vacation' };
        let label = '';
        if (!startLabel) {                                       // the first day here this week: "New · Starts" or "From Panda"
          startLabel = 'x';
          const de = entryOn(kid.entries, 'den', d), first = firstEntry(kid, 'den');
          if (de && iso(de.starts_on) >= weekStart) {
            if (first && first.id === de.id) label = 'New · Starts';
            else { const before = valueEntry(kid.entries, 'den', addDays(iso(de.starts_on), -1)); if (before && before.value && !D.is(before.classroom_id, before.value)) label = 'From ' + denShort(denName(ov, before.classroom_id, before.value)); }
          }
        }
        if (!schedule) schedule = programText(st.program, st.days || []);
        return { kind: 'here', label };
      }
      if (holdDays[i]) return { kind: 'hold', label: '' };
      if (st.status === 'active' && st.den && !D.is(st.denId, st.den)) {                  // moved to another den this week
        if (inDen.slice(0, i).some(Boolean)) { const out = { kind: 'moved', label: movedLabelShown ? '' : '→ ' + denName(ov, st.denId, st.den) }; movedLabelShown = true; return out; }
        return { kind: 'none' };
      }
      return { kind: 'none' };
    });
    if (!schedule) { const st = states[inDen.indexOf(true)]; schedule = programText(st.program, st.days || []); }
    rows.push({ id: kid.id, kidId: kid.id, name: kid.name, schedule, cells, drop: false, estimate: !!kid.estimate, tried: !!kid.tried });      // estimate: a made-up child of the Enrollment card; tried: a child in its Try a Change (site/enrollment-forecast-lib.js)
  }
  // drop-ins: on the child's own row when they are on the grid and not there that day, else a row of their own
  const weekDrops = drops.filter(x => D.is(x.classroom_id, x.classroom) && dates.includes(iso(x.date)));
  const dropRows = new Map();
  for (const x of weekDrops) {
    const i = dates.indexOf(iso(x.date));
    const own = rows.find(r => !r.drop && (x.kid_id ? r.id === x.kid_id : norm(r.name) === norm(x.name)));
    if (own && own.cells[i].kind === 'none') { own.cells[i] = { kind: 'dropin', label: 'Drop-in' }; continue; }
    if (own && own.cells[i].kind === 'here') continue;           // already coming that day
    const key = x.kid_id ? 'kid:' + x.kid_id : norm(x.name);
    let r = dropRows.get(key);
    if (!r) { r = { id: 'drop:' + norm(x.name), kidId: x.kid_id || '', name: x.name, schedule: 'Drop-in', cells: DAYS.map(() => ({ kind: 'none' })), drop: true }; dropRows.set(key, r); }
    r.cells[i] = { kind: 'dropin', label: 'Drop-in' };
  }
  rows.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const all = rows.concat([...dropRows.values()].sort((a, b) => String(a.name).localeCompare(String(b.name))));
  // each child's age on the Monday shown, next to their name (a drop-in visitor's from their own record when they have one)
  for (const r of all) { const k = (ov.kids || []).find(x => x.id === r.id) || (ov.kids || []).find(x => norm(x.name) === norm(r.name)); r.age = k ? ageWords(k.birthday, monday) : ''; }
  const max = denInfo.daily_max == null ? null : Number(denInfo.daily_max);
  // The Total row (Liz, Dec 29, 2026; this replaces the Nov 9, 2026 rule that left drop-ins out for the admin team):
  //   enrolled (the admin team): children whose space it is that day, vacations counted (the space is still theirs), PLUS that day's
  //     drop-ins: a drop-in uses a space;
  //   coming (teachers): children who will be in the room, vacations left out, drop-ins counted.
  //   Open spaces (shown on the Enrollment card only since Dec 27, 2026) = the den's maximum minus enrolled. Its level (Liz, Dec 27, 2026):
  //   'ok' any space (green), 'full' none left (amber), 'over' more children than the maximum (red).
  //   estimates = the made-up children among enrolled; confirmed = enrolled without them.
  const totals = dates.map((d, i) => {
    let here = 0, vacations = 0, dropins = 0, estimates = 0;
    for (const r of all) { const k = r.cells[i].kind; if (k === 'here') { here++; if (r.estimate) estimates++; } else if (k === 'vacation') vacations++; else if (k === 'dropin') dropins++; }
    const enrolled = here + vacations + dropins, open = max === null ? null : max - enrolled;
    return { date: d, here, vacations, dropins, enrolled, estimates, confirmed: enrolled - estimates, coming: here + dropins, open, level: openLevel(open) };
  });
  return { den: D.name, denId: D.id, monday, dates, max, rows: all, totals, holds };      // den = the den list's name, to show
}

// one den, one month: the totals of every school day, in weeks
export function monthSummary(ov, den, ym) {
  const first = ym + '-01', mondays = [];
  const [y, m] = ym.split('-').map(Number), lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = ym + '-' + String(lastDay).padStart(2, '0');
  for (let mon = mondayOf(first); mon <= last; mon = addDays(mon, 7)) mondays.push(mon);
  const weeks = mondays.map(mon => {
    const g = weekGrid(ov, den, mon);
    return { monday: mon, label: shortWeek(mon), totals: g.totals.map(t => (t.date < first || t.date > last) ? null : t), max: g.max };
  });
  return { den, ym, weeks };
}
export function weeksOfMonth(ym) { return monthSummary({ kids: [], dens: [], vacations: [], drop_ins: [] }, '', ym).weeks.map(w => ({ monday: w.monday, label: w.label })); }

// ---------- the cards above the grid ----------
// ---------- the icon row of My kids (picture 99, section 30 item 3, migration 091) ----------
// What each icon lists today for the dens shown (one den, or every den on All Dens). An item shows from the Monday that is
// N weeks before its date's week (Settings: moveIconWeeks 3, vacationIconWeeks 1, dropInIconWeeks 0 = the week of) until its date
// (a vacation until its last day). newChildren = the page's New child list ({ id, name, birthday, classroom, startDate, days }).
// dens = the dens shown, each by its ID (or its name where there is none). Which den an item belongs to goes by the den ID handed
// over with it; the page's own New child list has only a den name, so its ID is looked up on the den list.
// Each item: { kind, id, name, den (the name to show), denId, date, end, age, schedule, toDen, source }.
export const ICON_KINDS = ['vacation', 'dropin', 'newchild', 'tin', 'tout'];
export function iconLists(ov, dens, today, newChildren) {
  const st = ov.settings || {}, wk = (v, d) => (v === null || v === undefined || isNaN(Number(v)) ? d : Number(v));
  const W = { move: wk(st.moveIconWeeks, 3), vacation: wk(st.vacationIconWeeks, 1), dropin: wk(st.dropInIconWeeks, 0) };
  const showing = (date, weeks, last) => !!iso(date) && addDays(mondayOf(iso(date)), -7 * weeks) <= today && today <= iso(last || date);
  const shown = (dens || []).map(d => denCheck(ov, d));
  const mine = (id, name) => shown.some(d => d.is(id, name));
  const nameOf = (id, name) => denName(ov, id, name);
  const kidNamed = name => (ov.kids || []).find(k => norm(k.name) === norm(name));
  const ageOf = (name, on, birthday, kidId) => { const k = birthday ? { birthday } : kidId ? (ov.kids || []).find(x => x.id === kidId) : kidNamed(name); return k ? ageWords(k.birthday, on) : ''; };
  const out = { vacation: [], dropin: [], newchild: [], tin: [], tout: [] };
  for (const v of ov.vacations || []) {
    if (!mine(v.classroom_id, v.classroom) || !showing(v.start_date, W.vacation, v.end_date)) continue;
    out.vacation.push({ kind: 'vacation', id: v.id, kidId: v.kid_id || '', name: v.child_name, den: nameOf(v.classroom_id, v.classroom), denId: v.classroom_id || '', date: iso(v.start_date), end: iso(v.end_date), age: ageOf(v.child_name, iso(v.start_date), '', v.kid_id), schedule: '' });
  }
  for (const x of ov.drop_ins || []) {
    if (!mine(x.classroom_id, x.classroom) || !showing(x.date, W.dropin)) continue;
    out.dropin.push({ kind: 'dropin', id: x.id, kidId: x.kid_id || '', name: x.name, den: nameOf(x.classroom_id, x.classroom), denId: x.classroom_id || '', date: iso(x.date), age: ageOf(x.name, iso(x.date), '', x.kid_id), schedule: '' });
  }
  // a new child: a child on the roster whose start date is still ahead, or one on the page's New child list (once each, by name)
  const seen = new Set();
  for (const k of ov.kids || []) {
    const s = iso(k.start_date); if (!s || s <= today || !mine(k.classroom_id, k.classroom) || !showing(s, W.move)) continue;
    seen.add(norm(k.name));
    out.newchild.push({ kind: 'newchild', id: k.id, name: k.name, den: nameOf(k.classroom_id, k.classroom), denId: k.classroom_id || '', date: s, age: ageWords(k.birthday, s), schedule: programText(k.program, k.days || []), days: k.days || [], source: 'kid' });
  }
  for (const n of newChildren || []) {
    const nd = denOf(ov, n.classroom) || {}, ndId = nd.id || '';      // the page's list has the den's name only
    const s = iso(n.startDate); if (!s || s < today || seen.has(norm(n.name)) || !mine(ndId, n.classroom) || !showing(s, W.move)) continue;
    seen.add(norm(n.name));
    out.newchild.push({ kind: 'newchild', id: n.id, name: n.name, den: nd.name || n.classroom, denId: ndId, date: s, age: ageWords(n.birthday, s), schedule: programText('', n.days || []), days: n.days || [], source: 'new' });
  }
  // transitions not cancelled: out of the den they leave, into the den they join (a withdrawal or graduation has only an out)
  for (const t of ov.transitions || []) {
    if (t.status === 'cancelled' || !showing(t.transition_date, W.move)) continue;
    const d = iso(t.transition_date), item = { id: t.id, name: t.child_name, date: d, age: ageOf(t.child_name, d, t.birthday), schedule: programText(t.future_program || '', t.future_days || []), toDen: nameOf(t.future_classroom_id, t.future_classroom), fromDen: nameOf(t.current_classroom_id, t.current_classroom) };
    if (mine(t.current_classroom_id, t.current_classroom)) out.tout.push(Object.assign({ kind: 'tout', den: item.fromDen, denId: t.current_classroom_id || '' }, item));
    if ((t.future_classroom_id || t.future_classroom) && mine(t.future_classroom_id, t.future_classroom)) out.tin.push(Object.assign({ kind: 'tin', den: item.toDen, denId: t.future_classroom_id || '' }, item));
  }
  for (const k of ICON_KINDS) out[k].sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
  return out;
}

// the den a child moves up to from this one (den = its ID, or its name)
// The next den up is picked by AGE, never by the order of the den list (the list runs A to Z; Liz, Dec 29, 2026): the den whose
// youngest age is the closest at or above this den's top age. Of two with the same ages, one that is open (isOpen(d), the page's
// own check: not hibernating or retired) comes before one that is not; then the order of the list.
export function nextDen(dens, den, isOpen) {
  const list = (dens || []).slice().sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const me = findDen(list, den); if (!me || me.age_max_months == null) return null;
  const top = Number(me.age_max_months), up = list.filter(d => d !== me && d.age_min_months != null && Number(d.age_min_months) >= top);
  if (!up.length) return null;
  const low = Math.min(...up.map(d => Number(d.age_min_months))), same = up.filter(d => Number(d.age_min_months) === low);
  return (typeof isOpen === 'function' && same.find(d => isOpen(d))) || same[0];
}
// opts.allPast (the Enrollment card's "Past age" list): a child already past the top of the den's ages is given however long ago
// that was, and also in the oldest den (no next den). My kids leaves it out: its red note goes after 60 days, as before.
export function notesFor(ov, den, today, opts) {
  const st = ov.settings || {}, weeks = Number(st.transitionConfirmWeeks) || 2, leadMonths = Number(st.ageCheckMonths) || 3;
  const out = [], dens = ov.dens || [];
  const D = denCheck(ov, den), me = D.info;
  // is this child in the den today? By the den link of the dated change that holds today (the child's own den link when there is none)
  const kidHere = k => { const e = valueEntry(k.entries, 'den', today); return e && e.value ? D.is(e.classroom_id, e.value) : D.is(k.classroom_id, k.classroom); };
  const live = (ov.transitions || []).filter(t => t.status !== 'cancelled' && iso(t.transition_date));
  // 1. transitions coming up that have not been confirmed
  for (const t of live) {
    if (!(D.is(t.current_classroom_id, t.current_classroom) || D.is(t.future_classroom_id, t.future_classroom))) continue;
    const d = iso(t.transition_date);
    if (t.status === 'confirmed' || d < today || d > addDays(today, weeks * 7)) continue;
    const sched = [t.future_program, (t.future_days || []).length ? '(' + t.future_days.map(x => DAY_LABELS[x]).join(', ') + ')' : ''].filter(Boolean).join(' ');
    out.push({ type: 'transition', id: t.id, child: t.child_name, date: d,
      title: 'Transition coming up: ' + t.child_name + ' moves to ' + denName(ov, t.future_classroom_id, t.future_classroom) + ' ' + prettyLong(d) + (sched ? ', ' + sched : ''), sub: 'Still happening this way?' });
  }
  // 2. a hold put on from Family bills that has not been seen
  for (const k of ov.kids || []) {
    if (!k.billing_at || !k.billing_note) continue;
    if (!kidHere(k)) continue;
    const he = (k.entries || []).filter(e => e.field === 'status' && e.value === 'on_hold' && e.source === 'family_bills').sort((a, b) => iso(b.starts_on).localeCompare(iso(a.starts_on)))[0];
    if (!he) continue;
    out.push({ type: 'hold', id: k.id, child: k.name, title: 'Put on hold from Family bills: ' + k.name + ', from ' + prettyDate(he.starts_on) + (he.until ? ', back about ' + prettyDate(he.until) : ''),
      sub: 'Not on the grid while on hold; comes back on the return date.' });
  }
  // 3. on hold with the return day come and gone: are they back?
  for (const k of ov.kids || []) {
    if (k.status !== 'on_hold') continue;
    if (!kidHere(k)) continue;
    const he = (k.entries || []).filter(e => e.field === 'status' && e.value === 'on_hold').sort((a, b) => iso(b.starts_on).localeCompare(iso(a.starts_on)))[0];
    if (he && he.until && iso(he.until) <= today) out.push({ type: 'back', id: k.id, child: k.name, title: 'Is ' + k.name + ' back? The hold was to end ' + prettyDate(he.until) + '.', sub: 'They are on the grid again; this brings them back on the Kids roster and Family bills too.' });
  }
  // 4. age checks: a child turning the top of this den's range (or a milestone) soon, with no transition scheduled
  const scheduled = new Set(live.filter(t => iso(t.transition_date) >= today).map(t => norm(t.child_name)));
  const horizon = (() => { const [y, m, d] = today.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + leadMonths, d)); return fromUtc(t.getTime()); })();
  const next = nextDen(dens, D.id || den, ov.denOpen), allPast = !!(opts && opts.allPast);
  for (const k of ov.kids || []) {
    if (k.status !== 'active' || !k.birthday) continue;
    if (!kidHere(k)) continue;
    const marks = [];
    const milestones = Array.isArray(me.milestones) ? me.milestones : [];
    for (const ms of milestones) marks.push({ months: Number(ms.months), label: ms.label || 'Milestone', kind: 'milestone' });
    if (me.age_max_months != null && !marks.some(x => x.months === Number(me.age_max_months))) marks.push({ months: Number(me.age_max_months), label: '', kind: 'top' });
    for (const mk of marks) {
      const day = dayAtMonths(k.birthday, mk.months);
      if (day > horizon) continue;
      const past = day <= today;
      if (mk.kind === 'top' && (scheduled.has(norm(k.name)) || (!next && !allPast))) continue;      // allPast (the Enrollment card) also lists the oldest den's children: no older den (Liz, Dec 29, 2026)
      if (day < addDays(today, -60) && !(allPast && mk.months === Number(me.age_max_months))) continue;      // allPast also keeps a milestone that sits on the top age (Fox Den's "Graduating")
      out.push({ type: 'age', id: k.id, child: k.name, den: D.name, date: day, kind: mk.kind, months: mk.months, label: mk.label || '',
        next: mk.kind === 'top' && next ? next.name : '', expectations: mk.kind === 'top' && next ? (next.expectations || '') : '',
        title: 'Age check: ' + k.name + (past ? ' turned ' : ' turns ') + mk.months + ' months on ' + prettyDate(day) + (mk.kind === 'milestone' ? ' — ' + mk.label : '. ' + denShort(D.name) + ' is ' + (me.age_min_months != null ? me.age_min_months + '–' : 'up to ') + me.age_max_months + ' months.'),
        sub: mk.kind === 'top' ? 'No transition scheduled yet.' + (next ? ' See what ' + next.name + ' looks for before moving.' : '') : 'Check what this means for ' + k.name + ' (field trips, financial aid, graduation).' });
    }
  }
  return out;
}

// ---------- words for changes ----------
export function describeChange(changes, den) {
  const bits = [];
  if (changes.den) bits.push('moves to ' + changes.den);
  if (changes.program) bits.push(changes.den ? changes.program : 'schedule now ' + changes.program);
  if (changes.days) bits.push(changes.den || changes.program ? '(' + changes.days.map(d => DAY_LABELS[d]).join(', ') + ')' : 'days now ' + changes.days.map(d => DAY_LABELS[d]).join(', '));
  return bits.join(' ');
}
