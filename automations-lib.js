// ===== SHARED · automations-lib.js · Automations: database calls and plain-words helpers (section 32, plan/automations.md; migration 077) =====
// The calls are joined into window.__peopleApi by site/platform.js; the helpers are window.__automationsLib.
// Used by: Settings › Automations, the My automations tile, + New automation and opening one, and the notices on
// Home (tools/automations/). Next: the Automation tab on a card.

import { BUILT_IN_AUTOMATIONS } from './automations-built-in.js';

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

const DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "A, B and C"
export function andList(words) {
  const w = (words || []).filter(Boolean);
  return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : (w[0] || '');
}
// 1 → "1st", 16 → "16th", 22 → "22nd"
export function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
  return n + s;
}
// '01-31' → "Jan 31"; '2026-12-01' → "Dec 1, 2026"
export function dateWords(s) {
  const m = /^(?:(\d{4})-)?(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return '';
  return MONTHS[+m[2] - 1] + ' ' + (+m[3]) + (m[1] ? ', ' + m[1] : '');
}

// When a date automation happens, in plain words (picture 84 / 87): "Every 1st and 16th", "Every Fri", "Every 2 weeks on Mon",
// "Every Jan 31", "Once, on Dec 1, 2026". An event automation: its event's label.
export function whenWords(a, events) {
  if (a.trigger === 'event') { const e = (events || []).find(x => x.key === a.event_key); return e ? e.label : 'An event'; }
  const days = (a.repeat_days || []).map(d => (DAYS.find(x => x[0] === d) || [d, d])[1]);
  if (a.repeat_kind === 'week_days') return days.length === 7 ? 'Every day' : 'Every ' + andList(days);
  if (a.repeat_kind === 'every_weeks') return (a.every_weeks === 1 ? 'Every week' : 'Every ' + a.every_weeks + ' weeks') + ' on ' + andList(days);
  if (a.repeat_kind === 'month_dates') return 'Every ' + andList((a.month_days || []).slice().sort((x, y) => x - y).map(ordinal));
  if (a.repeat_kind === 'yearly') return 'Every ' + andList((a.year_dates || []).slice().sort().map(dateWords));
  if (a.repeat_kind === 'once') return 'Once, on ' + dateWords(a.start_date);
  return '';
}
// The weekend-or-holiday rule and how early it shows: "the weekday before if it's a weekend or holiday, 2 days ahead".
export function whenExtras(a) {
  if (a.trigger !== 'date') return '';
  const bits = [];
  if (a.weekend_rule === 'before') bits.push('the weekday before if it\'s a weekend or holiday');
  if (a.weekend_rule === 'after') bits.push('the weekday after if it\'s a weekend or holiday');
  const n = a.show_days_before || 0;
  if (n) bits.push(n % 7 === 0 ? (n / 7 === 1 ? '1 week ahead' : n / 7 + ' weeks ahead') : (n === 1 ? '1 day ahead' : n + ' days ahead'));
  return bits.join(', ');
}

// The switched-on actions, in order.
export const liveActions = a => (a.automation_actions || []).filter(x => x.switched_on).sort((x, y) => x.sort_order - y.sort_order);

// A deadline's steps (step_order set; migration 080), in order.
export const stepsOf = a => liveActions(a).filter(x => x.step_order).sort((x, y) => x.step_order - y.step_order);
// "2 business days before", "on the day"
export const daysBeforeWords = n => !n ? 'on the day' : n === 1 ? '1 business day before' : n + ' business days before';

// What happens, short (picture 84's Then column): "Task: Process payroll in ADP", "Tasks: confirm timecards, process payroll",
// "Tell on Home, email, pin to Home".
export function thenWords(a) {
  const steps = stepsOf(a);
  if (steps.length) return 'Steps: ' + steps.map((x, i) => (i + 1) + '. ' + x.title).join(', ');
  const acts = liveActions(a);
  if (!acts.length) return 'Nothing switched on';
  const tasks = acts.filter(x => x.kind === 'make_task');
  if (tasks.length === acts.length) return (tasks.length === 1 ? 'Task: ' : 'Tasks: ') + tasks.map(x => x.title).join(', ');
  const words = [];
  acts.forEach(x => {
    if (x.kind === 'make_task') words.push('task: ' + x.title);
    if (x.kind === 'tell') { if (x.on_home) words.push('tell on Home'); if (x.by_email) words.push(x.email_ok ? 'email' : 'email (waiting for the OK)'); }
    if (x.kind === 'pin_home') words.push('pin to Home');
    if (x.kind === 'tell_main_admin') words.push('tell the main admin');
    if (x.kind === 'share') words.push('share it');
  });
  const uniq = words.filter((w, i) => words.indexOf(w) === i);
  return uniq.join(', ').replace(/^./, c => c.toUpperCase());
}

// Where the actions land (picture 84's Lands on): "Home", "Payroll", or "Home, Payroll". labels: { key: label }.
export function landsOnWords(a, labels) {
  const where = liveActions(a).map(x => x.lands_on === 'home' ? 'Home' : ((labels || {})[x.lands_on] || x.lands_on));
  return where.filter((w, i) => where.indexOf(w) === i).join(', ') || 'Home';
}

// ---- levels (redesign #6, Liz 2026-11-13 and 2026-11-16): how much of an automation can be changed, and by whom ----
// Liz sets each built automation's level in docs/plan/automations.md ("Automations by card", the Level column); this is a copy of that
// column, so the site can sort and lock by it. npm run check:automations fails if the two differ: change both in the same change.
// A date automation someone makes on the site is Fully Editable.
export const LEVELS = [
  { key: 'locked', name: 'Fully Locked', means: 'The site needs these. They can\'t be paused or changed.' },
  { key: 'protected', name: 'Partial Protection', means: 'Only the main admin and the card\'s owner can change these.' },
  { key: 'editable', name: 'Fully Editable', means: 'Anyone who can open these can change or pause them.' }
];
export const AUTOMATION_LEVELS = {
  'builtin-daily-tasks': 'editable',
  'builtin-cccap-task': 'protected',
  'builtin-time-off-check': 'protected',
  'builtin-classroom-check-in': 'editable',
  'builtin-review-calendar-events': 'editable',
  'builtin-time-off-added': 'protected',
  'builtin-staff-calendar-request': 'editable',
  'builtin-needs-a-cover': 'protected',
  'builtin-cccap-renewals': 'protected',
  'builtin-end-date-check': 'protected',
  'builtin-data-health-check': 'protected',
  'event:task_assigned': 'editable',
  'event:project_assigned': 'editable',
  'event:step_ready': 'editable',
  'builtin-coverage-flags': 'protected',
  'builtin-welcome-email': 'editable',
  'event:person_leaves': 'editable',
  'builtin-update-procare': 'protected',
  'builtin-new-child': 'protected',
  'builtin-hold': 'protected',
  'builtin-back-from-hold': 'protected',
  'builtin-transition-soon': 'protected',
  'builtin-age-check': 'protected',
  'builtin-transition-program': 'protected',
  'builtin-teacher-note': 'editable',
  'builtin-list-links-follow': 'locked',
  'builtin-person-record-follows': 'locked',
  'builtin-small-areas-people-follow': 'locked',
  'builtin-cccap-authorization-retires': 'locked',
  'builtin-cccap-fee-flag': 'protected',
  'builtin-holidays-follow-calendar': 'locked',
  'builtin-settings-last-changed': 'locked',
  'builtin-kids-starting-entries': 'locked',
  'builtin-monday-attendance-snapshot': 'locked'
};
// an automation's level: a built-in row by its id, a built-in event by 'event:' + its key, anything else Fully Editable
export function levelOf(a) {
  if (!a) return 'editable';
  if (a.fixed) return AUTOMATION_LEVELS[a.id] || 'editable';
  if (a.trigger === 'event' && a.event_key) return AUTOMATION_LEVELS['event:' + a.event_key] || 'editable';
  return 'editable';
}
// [{ level: { key, name, means }, rows }] in the order Fully Locked, Partial Protection, Fully Editable; a level with nothing is left out
export function levelGroups(list) {
  return LEVELS.map(l => ({ level: l, rows: (list || []).filter(a => levelOf(a) === l.key) })).filter(g => g.rows.length);
}
// What an automation does, one row for each result (the RESULT square; several make the numbered RESULTS box):
// [{ text, lands (the card's label, 'Home' or 'Email'), ask (an email still waiting for the main admin's OK) }]
export function resultRows(a, labels) {
  const where = x => x.lands_on === 'home' || !x.lands_on ? 'Home' : ((labels || {})[x.lands_on] || x.lands_on);
  if (a.fixed) return [{ text: a.then.charAt(0).toUpperCase() + a.then.slice(1), lands: (a.lands || []).join(', '), ask: false }];
  const steps = stepsOf(a);
  if (steps.length) return steps.map(x => ({ text: 'Make a task: ' + x.title, lands: where(x), ask: false }));
  const out = [];
  liveActions(a).forEach(x => {
    if (x.kind === 'make_task') out.push({ text: 'Make a task: ' + x.title, lands: where(x), ask: false });
    if (x.kind === 'tell') { if (x.on_home) out.push({ text: 'Tell them on Home', lands: 'Home', ask: false }); if (x.by_email) out.push({ text: 'Email them', lands: 'Email', ask: !x.email_ok }); }
    if (x.kind === 'pin_home') out.push({ text: 'Pin it to their Home', lands: 'Home', ask: false });
    if (x.kind === 'tell_main_admin') out.push({ text: 'Tell the main admin', lands: 'Home', ask: false });
    if (x.kind === 'share') out.push({ text: 'Share it', lands: where(x), ask: false });
  });
  return out.length ? out : [{ text: 'Nothing switched on', lands: '', ask: false }];
}

// Who gets it (picture 84's Who): the people named, "whoever it's about" for an event, "main admin". names: { id: name } of the people
// who can be given a task now (task_people, migration 069).
export function whoWords(a, names) {
  const who = [];
  liveActions(a).forEach(x => {
    if (x.for_kind === 'them') who.push(a.event_key === 'step_ready' ? 'whoever\'s next' : 'whoever gets it');
    else if (x.for_kind === 'main_admin' || x.kind === 'tell_main_admin') who.push('main admin');
    else if (x.for_person) who.push((names || {})[x.for_person] || 'Someone who has left');
  });
  return andList(who.filter((w, i) => who.indexOf(w) === i));
}

// True when someone it's for has left (archived in People), or the person who made a no-card one has: it "Needs a new person"
// (section 32 part 2). names: as above (only people still here are in it).
export function needsNewPerson(a, names) {
  const here = id => !!(names || {})[id];
  if (liveActions(a).some(x => x.for_kind === 'person' && x.for_person && !here(x.for_person))) return true;
  return !a.place_key && !a.built_in && !!a.created_by && !here(a.created_by);
}

// Groups for Settings › Automations (picture 84): one per card (in the order of places), then "Not on a card yet" (areas such as People),
// then "None (dates only)". places: [{ key, label, kind }] in order; isCard(key): the place has its own card on the site.
// Returns [{ key, label, rows }] without empty groups; key is the card's key, 'areas' or 'none'.
export function automationGroups(list, places, isCard) {
  const label = k => ((places || []).find(p => p.key === k) || {}).label || k;
  const cards = [], byKey = {};
  const areas = { key: 'areas', label: 'Not on a card yet', rows: [] }, none = { key: 'none', label: 'None (dates only)', rows: [] };
  const order = k => { const i = (places || []).findIndex(p => p.key === k); return i < 0 ? 9999 : i; };
  (list || []).slice().sort((x, y) => order(x.place_key) - order(y.place_key) || String(x.name).localeCompare(String(y.name))).forEach(a => {
    if (!a.place_key) { (a.fixed ? areas : none).rows.push(a); return; }      // a built-in one with no card is "Not on a card yet"
    if (!isCard(a.place_key)) { areas.rows.push(a); return; }
    if (!byKey[a.place_key]) { byKey[a.place_key] = { key: a.place_key, label: label(a.place_key), rows: [] }; cards.push(byKey[a.place_key]); }
    byKey[a.place_key].rows.push(a);
  });
  return cards.concat([areas, none]).filter(g => g.rows.length);
}

// What the site already does by itself, written into its cards before Automations existed: the rows are in site/automations-built-in.js.
export { BUILT_IN_AUTOMATIONS };
// The built-in rows, ready for the Settings table (fixed: view only).
export const builtInRows = () => BUILT_IN_AUTOMATIONS.map(b => ({ ...b, lands: b.lands.slice(), fixed: true, built_in: true, trigger: 'built_in' }));

// A person's own automations with no card (the My automations tile on My responsibilities).
export const myAutomations = (list, me) => (list || []).filter(a => !a.place_key && a.created_by === me);

// ===== + New automation and opening one (pictures 86 and 87; build step 4) =====

// What a date automation's repeat still needs, or null (the "How often?" question).
export function repeatProblem(a) {
  const k = a.repeat_kind;
  if (!k) return 'Pick how often.';
  if ((k === 'week_days' || k === 'every_weeks') && !(a.repeat_days || []).length) return 'Tick the days.';
  if (k === 'every_weeks' && !(a.every_weeks >= 1 && a.every_weeks <= 52)) return 'Say every how many weeks (1 to 52).';
  if (k === 'every_weeks' && !/^\d{4}-\d{2}-\d{2}$/.test(String(a.start_date || ''))) return 'Pick the first date it happens.';
  if (k === 'month_dates' && !(a.month_days || []).length) return 'Tick the dates of the month.';
  if (k === 'yearly' && !((a.year_dates || []).length && a.year_dates.every(d => /^\d\d-\d\d$/.test(d)))) return 'Pick the dates.';
  if (k === 'once' && !/^\d{4}-\d{2}-\d{2}$/.test(String(a.start_date || ''))) return 'Pick the date.';
  return null;
}
// What an action still needs, or null.
export function actionProblem(x) {
  if ((x.kind === 'make_task' || x.kind === 'tell') && !String(x.title || '').trim()) return x.kind === 'make_task' ? 'Say what the task is.' : 'Say what to tell them.';
  if (x.for_kind === 'person' && !x.for_person && x.kind !== 'tell_main_admin') return 'Pick who it\'s for.';
  if (!x.on_home && !x.by_email) return 'Tick Home or Email.';
  return null;
}

// The name a new automation gets: the event's name, or the first action's words (picture 84 shows it in the Automation column).
export function automationName(a, events) {
  if (stepsOf(a).length && String(a.name || '').trim()) return a.name.trim();     // a deadline is named by the person ("Payday")
  if (a.trigger === 'event') { const e = (events || []).find(x => x.key === a.event_key); return e ? e.label : 'An event'; }
  const first = (a.automation_actions || []).find(x => String(x.title || '').trim());
  return first ? first.title.trim() : 'A reminder';
}

// Who an action is for, in a sentence: a name, "whoever it's about" ("whoever's next" for a step opening up), "the main admin".
function forWords(a, x, names) {
  if (x.kind === 'tell_main_admin' || x.for_kind === 'main_admin') return 'the main admin';
  if (x.for_kind === 'them') return a.event_key === 'step_ready' ? 'whoever\'s next' : 'whoever it\'s about';
  return (names || {})[x.for_person] || 'someone';
}
// "on Home", "by email", "on Home and by email", plus "(Payroll card)" when it lands on a card.
function whereWords(x, labels) {
  const how = [x.on_home ? 'on Home' : '', x.by_email ? 'by email' : ''].filter(Boolean).join(' and ');
  return how + (x.lands_on && x.lands_on !== 'home' ? ' (' + ((labels || {})[x.lands_on] || x.lands_on) + ' card)' : '');
}
// The plain "What will happen" sentence (picture 87, panel 5): "Every 1st and 16th (the weekday before if it's a weekend or holiday),
// 3 days ahead: Example Director gets “Process payroll in ADP” on Home (Payroll card)." o: { events, names, labels }.
export function happenSentence(a, o) {
  o = o || {};
  let when;
  if (a.trigger === 'event') {
    const e = (o.events || []).find(x => x.key === a.event_key);
    when = 'When ' + (e ? e.description || e.label.toLowerCase() : 'it happens');
  } else {
    const rule = a.weekend_rule === 'before' ? 'the weekday before if it\'s a weekend or holiday' : a.weekend_rule === 'after' ? 'the weekday after if it\'s a weekend or holiday' : '';
    const n = a.show_days_before || 0;
    const early = !n ? '' : n % 7 === 0 ? (n === 7 ? '1 week ahead' : n / 7 + ' weeks ahead') : (n === 1 ? '1 day ahead' : n + ' days ahead');
    when = whenWords(a) + (rule ? ' (' + rule + ')' : '') + (early ? ', ' + early : '');
  }
  const steps = stepsOf(a);
  if (steps.length) {
    const list = steps.map((x, i) => (i + 1) + '. ' + forWords(a, x, o.names) + ' gets "' + x.title.trim() + '" (' + daysBeforeWords(x.days_before) + ')');
    return when + ': "' + String(a.name || 'The deadline').trim() + '" is made with its steps in order: ' + list.join('; ') + '. Each step waits for the one before it.';
  }
  const acts = liveActions(a).map(x => {
    const who = forWords(a, x, o.names), where = whereWords(x, o.labels);
    if (x.kind === 'make_task') return who + ' gets "' + x.title.trim() + '" ' + where;
    if (x.kind === 'tell') return who + ' is told "' + x.title.trim() + '" ' + where;
    if (x.kind === 'pin_home') return 'it is pinned to ' + (who === 'whoever it\'s about' ? 'their' : who + '\'s') + ' Home';
    if (x.kind === 'tell_main_admin') return 'the main admin is told' + (x.title ? ' "' + x.title.trim() + '"' : '') + ' ' + where;
    if (x.kind === 'share') return 'it is shared with ' + who;
    return '';
  }).filter(Boolean);
  return when + ': ' + (acts.length ? andList(acts) : 'nothing happens (every action is switched off)') + '.';
}

// The columns an action keeps (what the database stores).
const ACTION_FIELDS = ['sort_order', 'kind', 'title', 'for_kind', 'for_person', 'lands_on', 'on_home', 'by_email', 'email_ok', 'switched_on', 'step_order', 'days_before'];
const actionRow = x => { const r = {}; ACTION_FIELDS.forEach(k => { if (x[k] !== undefined) r[k] = x[k]; }); return r; };
// What changed between the actions an automation had and the ones it has now: { add: [...], change: [{ id, patch }], remove: [ids] }.
export function diffActions(before, after) {
  const was = {}; (before || []).forEach(x => { was[x.id] = x; });
  const add = [], change = [], keep = {};
  (after || []).forEach(x => {
    if (!x.id || !was[x.id]) { add.push(actionRow(x)); return; }
    keep[x.id] = true;
    const patch = {}; ACTION_FIELDS.forEach(k => { if (x[k] !== undefined && x[k] !== was[x.id][k]) patch[k] = x[k]; });
    if (Object.keys(patch).length) change.push({ id: x.id, patch });
  });
  return { add, change, remove: (before || []).filter(x => !keep[x.id]).map(x => x.id) };
}

// The database calls (migration 077; the database shows each person only the automations they may see).
export function makeAutomationsApi(sb) {
  return {
    // + New automation: the automation, then its actions; hands back its id.
    async addAutomation(a) {
      const row = {}; ['name', 'place_key', 'trigger', 'event_key', 'repeat_kind', 'repeat_days', 'every_weeks', 'month_days', 'year_dates', 'start_date', 'weekend_rule', 'show_days_before']
        .forEach(k => { if (a[k] !== undefined) row[k] = a[k]; });
      const made = must(await sb.from('automations').insert(row).select('id').single());
      const acts = (a.automation_actions || []).map((x, i) => ({ ...actionRow(x), sort_order: (i + 1) * 10, automation_id: made.id }));
      if (acts.length) must(await sb.from('automation_actions').insert(acts));
      return made;
    },
    async saveAutomation(id, patch) { must(await sb.from('automations').update(patch).eq('id', id)); },
    // Saves the actions as they are now: new ones added, changed ones changed, removed ones taken off (each kept in the history).
    async saveAutomationActions(id, before, after) {
      const d = diffActions(before, after);
      for (const x of d.remove) must(await sb.from('automation_actions').delete().eq('id', x));
      for (const c of d.change) must(await sb.from('automation_actions').update(c.patch).eq('id', c.id));
      if (d.add.length) must(await sb.from('automation_actions').insert(d.add.map(x => ({ ...x, automation_id: id }))));
    },
    async automations() {
      return must(await sb.from('automations').select('*, automation_actions(*)').order('name')) || [];
    },
// what was changed on one automation, newest first (automation_history, migration 077; only someone who may change it can read it)
    async automationHistory(id) { return must(await sb.from('automation_history').select('change, changed_by, changed_at').eq('automation_id', id).order('changed_at', { ascending: false }).limit(50)) || []; },
    async automationEvents() { return must(await sb.from('automation_events').select('key, label, description, place_key, sort_order').order('sort_order')) || []; },
    // the switch on a row: paused or on (kept in its history by the database)
    async setAutomationPaused(id, paused) { must(await sb.from('automations').update({ paused: !!paused }).eq('id', id)); },
    // Home notices (migration 078): this person's own that aren't ticked off yet, newest first; ticking one off.
    async myNotices() { return must(await sb.from('home_notices').select('id, body, task_id, project_id, created_at').is('read_at', null).order('created_at', { ascending: false }).limit(50)) || []; },
    async tickNotice(id) { must(await sb.from('home_notices').update({ read_at: new Date().toISOString() }).eq('id', id)); },
    // The data-health check (migrations 212, 213, 215, 216; au-02c, au-02d): everything its opened row shows, in one read. The database lets only
    // an admin read these tables and use these doors. jobs: every scheduled job with when it last woke and last ran. people: the People list's hidden IDs beside each login, for "Tasks go to".
    async dataHealth() {
      const [s, c, r, f, o, p, j] = await Promise.all([sb.from('data_health_settings').select('*').limit(1),
        sb.from('data_health_checks').select('key, number, sort_order, listed_on, kind, wording_en, is_on, fixing_on, priority, off_why, updated_at').order('sort_order'),
        sb.from('data_health_runs').select('*').order('started_at', { ascending: false }).limit(10),
        sb.from('data_health_findings').select('id, check_key, about, about_date, n, detail, first_seen, last_seen, outcome, gone_at, task_id').order('last_seen', { ascending: false }).limit(300),
        sb.from('data_health_copies').select('*').order('name'), sb.from('people').select('id, profile_id').not('profile_id', 'is', null), sb.from('scheduled_jobs').select('*').order('sort_order')]);
      return { settings: (must(s) || [])[0] || null, checks: must(c) || [], runs: must(r) || [], findings: must(f) || [], copies: must(o) || [], people: must(p) || [], jobs: must(j) || [] };
    },
    async dataHealthHistory() { return must(await sb.from('data_health_changes').select('changed_at, changed_by, list_name, row_key, field, old_value, new_value').order('changed_at', { ascending: false }).limit(100)) || []; },
    async dataHealthRunNow() { return must(await sb.rpc('data_health_run_now')); },
    async saveDataHealthSettings(e, seen) { return must(await sb.rpc('data_health_save_settings', { p_days: e.run_days, p_hour: e.run_hour, p_tasks_to: e.tasks_to || null, p_end_date_tasks_to: e.end_date_tasks_to || null, p_seen: seen || null })); },
    async saveDataHealthCheck(key, on, seen) { return must(await sb.rpc('data_health_save_check', { p_key: key, p_on: !!on, p_wording_en: null, p_wording_es: null, p_priority: null, p_seen: seen || null })); },
    async saveDataHealthFixing(on, seen) { return must(await sb.rpc('data_health_save_fixing', { p_on: !!on, p_seen: seen || null })); },
    async saveDataHealthFixSwitch(key, on, seen) { return must(await sb.rpc('data_health_save_fix_switch', { p_key: key, p_on: !!on, p_seen: seen || null })); },
    async markDataHealthExported(name, rows) { return must(await sb.rpc('data_health_mark_exported', { p_name: name, p_rows: rows })); },
    // step G1: the Monday attendance job's latest try (admins only; the job log is theirs to read)
    async lastAttendanceSnapshotRun() { const r = must(await sb.from('attendance_snapshot_job_log').select('tried_at, week_monday, try_number, result, rows_added, taken_late, message').order('tried_at', { ascending: false }).limit(1)) || []; return r[0] || null; },
  };
}
