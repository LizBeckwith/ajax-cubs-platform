// BUILT from tools/people-lib/ by tools/build-tracker.mjs: edit the pieces there, not this file.
// ===== PEOPLE-LIB · people-lib-01 · logins, passwords, the welcome email, Settings › Roles, which tabs and pages a person may open =====
// Small, plain helpers for logins, passwords and the People screen's database calls.
// Kept free of page code so it can be tested on its own (tests/people-lib.test.mjs).

// People with no email sign in with a login name; this address never receives mail.
// (Must match LOGIN_DOMAIN in supabase/functions/manage-people/index.ts.)
export const LOGIN_DOMAIN = 'login.ajaxcubs.com';

export function loginNameFrom(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
}

// What to hand to the sign-in call: an email as typed, or a login name turned into its address.
export function loginFrom(typed) {
  const t = String(typed || '').trim();
  if (t.includes('@')) return t.toLowerCase();
  return loginNameFrom(t) + '@' + LOGIN_DOMAIN;
}

// What is shown for a login: just the name (rosa.beltran), never the made-up address behind it. A real email is shown as it is.
export function loginShow(login) {
  const t = String(login || '').trim();
  const tail = '@' + LOGIN_DOMAIN;
  return t.toLowerCase().endsWith(tail) ? t.slice(0, -tail.length) : t;
}

// null when the new password is fine, otherwise a sentence for the person.
export function passwordProblem(p1, p2) {
  if (!p1 || p1.length < 12) return 'Use at least 12 characters.';
  if (p1 !== p2) return 'The two passwords do not match.';
  if (/^(.)\1+$/.test(p1)) return 'Pick something less repetitive.';
  return null;
}

// Each area's level for a person: 0 Off, 1 View, 2 Edit. Admin always has Edit everywhere.
// defaults = the role's starting rows [{area_key, level}], own = the person's own rows (may say 0).
export function effectiveLevels(role, areaKeys, defaults, own) {
  const out = {};
  for (const k of areaKeys) out[k] = role === 'admin' ? 2 : 0;
  if (role === 'admin' || role === 'parent') return out;
  for (const r of defaults || []) if (r.area_key in out) out[r.area_key] = r.level;
  for (const r of own || []) if (r.area_key in out) out[r.area_key] = r.level;
  // A shared classroom login is not a person (no schedule, no information page) and a coach has no onboarding; the database says the same (migration 033).
  for (const k of NOT_FOR_ROLE[role] || []) if (k in out) out[k] = 0;
  return out;
}
export const NOT_FOR_ROLE = { classroom: ['my_schedule', 'my_information'], coach: ['my_information'] };

// ---- the welcome email (People plan step 7) ----
// True when a login is a real email address, so a welcome email can go to it (not a made-up login-name address).
export function hasEmailLogin(login) {
  const l = String(login || '').toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(l) && !l.endsWith('@' + LOGIN_DOMAIN);
}
// What the address bar says after someone opens the email's link: 'welcome' (a working set-your-password link),
// 'expired' (the link ran out or was used already), or null (they came some other way).
export function linkResult(hash) {
  const h = String(hash || '');
  if (/error_code=otp_expired|error=access_denied/.test(h)) return 'expired';
  if (/type=(recovery|invite)/.test(h)) return 'welcome';
  return null;
}

// ---- Settings › Roles (migration 065) ----
// The built-in roles that can be changed there, in the order of the tabs. Sub has a tab too, but follows Classroom login.
export const ROLE_TABS = ['staff', 'sub', 'coach', 'assistant', 'classroom'];
// One role's levels for every page: {area_key: 0 | 1 | 2} from the role_defaults rows (no row = 0, Hide).
export function roleLevels(role, areaKeys, defaults) {
  const out = {};
  for (const k of areaKeys) out[k] = 0;
  for (const r of defaults || []) if (r.role === role && r.area_key in out) out[r.area_key] = r.level;
  return out;
}
// The pages whose level was changed: {area_key: new level}. Empty when nothing changed.
export function roleChanges(before, after) {
  const out = {};
  for (const [k, v] of Object.entries(after || {})) if ((before || {})[k] !== undefined && v !== before[k]) out[k] = v;
  return out;
}
// A custom role's levels for every page: {area_key: 0 | 1 | 2} from the custom_role_pages rows (migration 066).
export function customLevels(roleId, areaKeys, pages) {
  return roleLevels('x', areaKeys, (pages || []).filter(r => r.role_id === roleId).map(r => ({ role: 'x', area_key: r.area_key, level: r.level })));
}
// The starting rows a person follows: their custom role's pages if they have one, otherwise their role's ([{area_key, level}]).
export function startRowsFor(profile, defaults, customPages) {
  if (profile && profile.custom_role_id) return (customPages || []).filter(r => r.role_id === profile.custom_role_id).map(r => ({ area_key: r.area_key, level: r.level }));
  return (defaults || []).filter(r => r.role === (profile && profile.role)).map(r => ({ area_key: r.area_key, level: r.level }));
}
// "Edit 4 · View 1" for a group of pages; "Hidden" when every page in it is on Hide.
export function levelSummary(levels, keys) {
  let e = 0, v = 0;
  for (const k of keys) { if (levels[k] === 2) e++; else if (levels[k] === 1) v++; }
  const parts = [];
  if (e) parts.push('Edit ' + e);
  if (v) parts.push('View ' + v);
  return parts.length ? parts.join(' · ') : 'Hidden';
}
// The people with this role who have their own setting for a changed page (those keep it): [{name, areas: [area_key]}].
// people = [{id, name}], own = person_access rows [{profile_id, area_key, level}].
export function keepOwn(people, own, changedKeys) {
  const out = [];
  for (const p of people || []) {
    const areas = (own || []).filter(r => r.profile_id === p.id && changedKeys.includes(r.area_key)).map(r => r.area_key);
    if (areas.length) out.push({ name: p.name, areas });
  }
  return out;
}

// What to save for a person's switches: only the ones that differ from the role's starting levels.
// Returns { set: [{area_key, level}], clear: [area_key] }  (clear = back to the starting level).
export function accessChanges(chosen, startLevels, existingOwnKeys) {
  const set = [], clear = [];
  for (const [key, level] of Object.entries(chosen)) {
    if (level !== (startLevels[key] || 0)) set.push({ area_key: key, level });
    else if ((existingOwnKeys || []).includes(key)) clear.push(key);
  }
  return { set, clear };
}

// The tabs of the page and the switches that open them (a tab shows if any of its areas is View or higher).
export const TAB_AREAS = {
  'Admin Tasks': ['daily_tasks', 'project_tracker', 'daily_flow', 'my_class'],   // Contact admin lives here too
  'Week Review': ['calendar'],
  'Staff Management': ['timecards', 'my_schedule', 'gear', 'my_class'],
  'Classroom Management': ['my_kids', 'my_class', 'daily_flow'],
  'Newsletter': ['newsletter', 'my_class'],
  'Settings': ['settings'],
  'People': ['people'],                     // admin assistants start at Edit (details only; roles, logins and access stay the admin's)
};
// The admin and admin-assistant layout (Daily Flow with its own pages, Timecards, Gear...). The same
// switches decide what shows, one tab or page at a time.
export const PAGE_AREAS = {
  'Tasks and projects': ['daily_tasks', 'project_tracker', 'daily_flow'],
  'Calendar': ['calendar'],
  'Timecards/Schedules': ['timecards', 'calendar', 'daily_flow'],
  'Playground, Gym and Laundry': ['playground_laundry', 'calendar'],
};
Object.assign(TAB_AREAS, {
  'Daily Flow': [].concat(...Object.values(PAGE_AREAS)),
  'Timecards': ['timecards'],
  'Gear': ['gear'],
  // the staff portal (staff and shared classroom logins): one tab per switch
  'My class': ['my_class', 'project_tracker', 'calendar', 'newsletter'],
  'My kids': ['my_kids', 'daily_flow'],      // the admin layout's My kids tab (admin assistants have Daily Flow); the database rules read both switches too
  'My schedule': ['my_schedule'],
  'My coaching': ['my_coaching'],
  'Coaching': ['coaching'],                 // the admin layout's tab (admin, admin assistant); coaches open My coaching
  'My information': ['my_information'],
});
// The pages inside My class.
export const STAFF_PAGE_AREAS = {
  'Class home': ['my_class', 'project_tracker'],
  'Requests': ['my_class'],
  'Class calendar': ['calendar', 'my_class'],
  'Playground and laundry': ['playground_laundry', 'my_class'],
  'Class newsletter': ['newsletter', 'my_class'],
};
export function tabAllowed(tabName, levels, role) {
  if (role === 'admin') return true;
  if (tabName === 'Staff records') return false;          // only the admin (People follows its own switch, since migration 029)
  const keys = TAB_AREAS[tabName];
  if (!keys) return true;
  return keys.some(k => (levels[k] || 0) >= 1);
}
export function pageAllowed(pageName, levels, role) {
  if (role === 'admin') return true;
  const keys = PAGE_AREAS[pageName] || STAFF_PAGE_AREAS[pageName];
  if (!keys) return true;
  return keys.some(k => (levels[k] || 0) >= 1);
}

// ===== PEOPLE-LIB · people-lib-02 · Partners, the two lists of children, role names, dens =====
// ---- Partners (migration 028): the items that can be tagged, and how each one is shown on the Partners page ----
// Each kind: the table it lives in, the columns to read, the words for its heading, where to open it (tab, page), and how to turn a row into
// { kind, id, title, date, status, who }. Adding a card to tagging later = one more entry here (and its kind in migration 028's list).
const words = s => { const t = String(s || '').replace(/_/g, ' ').trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''; };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
export const PARTNER_KINDS = {
  week_entry: {
    label: 'Calendar entries', table: 'week_entries', columns: 'id, entry_date, title, classroom, covered_by, notes', dateColumn: 'entry_date',
    open: ['Daily Flow', 'Calendar'],
    item: r => ({ title: r.title || r.classroom || 'Calendar entry', date: r.entry_date || '', status: '', who: r.covered_by || '' }),
  },
  project_task: {
    label: 'Project tracker tasks', table: 'project_tasks', columns: 'id, title, project, due_date, status', dateColumn: 'due_date',
    open: ['Daily Flow', 'Tasks and projects'],
    item: r => ({ title: r.title + (r.project ? ' (' + r.project + ')' : ''), date: r.due_date || '', status: words(r.status), who: '' }),
  },
  sub_request: {
    label: 'Dynamic Sub requests', table: 'sub_requests', columns: 'id, requested_by, request_date, classroom, status, notes', dateColumn: 'request_date',
    open: ['Timecards', null],
    item: r => ({ title: 'Sub for ' + (r.classroom || 'a classroom') + (r.notes ? ': ' + clip(r.notes, 50) : ''), date: r.request_date || '', status: words(r.status), who: r.requested_by || '' }),
  },
  work_order: {
    label: 'Work orders', table: 'work_orders', columns: 'id, person, classroom, order_date, status, notes', dateColumn: 'order_date',
    open: ['Gear', null],
    item: r => ({ title: (r.classroom ? r.classroom + ': ' : 'Work order: ') + (clip(r.notes, 60) || '(no description)'), date: r.order_date || '', status: words(r.status), who: r.person || '' }),
  },
  coaching_session: {
    label: 'Coaching sessions', table: 'coaching_sessions', columns: 'id, classroom, coach_pair, session_date, focus, follow_up_status', dateColumn: 'session_date',
    open: ['Coaching', null],
    item: r => ({ title: (r.classroom || 'Coaching') + (r.focus ? ': ' + clip(r.focus, 60) : ''), date: r.session_date || '', status: r.follow_up_status || '', who: r.coach_pair || '' }),
  },
};
export const PARTNER_KIND_ORDER = Object.keys(PARTNER_KINDS);
export function partnerItem(kind, row) {
  const k = PARTNER_KINDS[kind]; if (!k || !row) return null;
  return { kind, id: row.id, ...k.item(row) };
}
// Tagged items grouped by card in the order above; inside a card, soonest date first, undated last. `missing` = tags whose item the
// person cannot see (or that is gone): counted, not listed.
export function groupPartnerItems(tags, itemsByKind) {
  const groups = [];
  let missing = 0;
  for (const kind of PARTNER_KIND_ORDER) {
    const have = itemsByKind[kind] || {};
    const items = [];
    for (const t of tags.filter(t => t.item_kind === kind)) {
      const it = have[t.item_id];
      if (it) items.push({ ...it, tagId: t.id }); else missing++;
    }
    items.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title));
    if (items.length) groups.push({ kind, label: PARTNER_KINDS[kind].label, items });
  }
  return { groups, missing };
}

// The Kids First part of the Partners page (admin only): worked out from the Family bills children, never typed in.
// Children who are archived are left out; a child on hold is listed and marked.
export function kidsFirstLists(profiles, families) {
  const fam = {}; (families || []).forEach(f => { fam[f.id] = f; });
  const line = p => {
    const f = fam[p.family_id];
    return {
      id: p.id, name: ((p.child_first || '') + ' ' + (p.child_last || '')).trim() || '(no name)', parent: f ? ((f.parent_first || '') + ' ' + (f.parent_last || '')).trim() : '',
      room: p.room || '', program: p.program || '', onHold: p.status === 'on_hold',
      dailyRate: p.subsidy1_daily_rate == null ? null : Number(p.subsidy1_daily_rate),
      subsidy: [p.subsidy1_org, p.subsidy2_org].filter(Boolean).join(' + '),
    };
  };
  const live = (profiles || []).filter(p => p.status !== 'archived');
  const byName = (a, b) => a.name.localeCompare(b.name);
  return {
    kidsFirst: live.filter(p => p.subsidy1_org === 'Kids First').map(line).sort(byName),
    financialAid: live.filter(p => p.financial_aid).map(line).sort(byName),
  };
}

// The names roles go by on screen (People plan, picture 67; renamed 2026-11-06: "staff" is shown as Teacher, "admin" as Main admin).
export const ROLE_LABELS = {
  admin: 'Main admin', assistant: 'Admin assistant', staff: 'Teacher', sub: 'Sub', coach: 'Coach',
  classroom: 'Classroom login', parent: 'Parent (later)',
};

// ---- dens (migration 064): a person can work in more than one den ----
// Their dens as a list: the saved list, or their one den from before 064.
export function densOf(profile) {
  const list = (profile && Array.isArray(profile.dens) ? profile.dens : []).map(d => String(d || '').trim()).filter(Boolean);
  if (list.length) return list.filter((d, i) => list.indexOf(d) === i);
  const one = profile && String(profile.classroom || '').trim();
  return one ? [one] : [];
}
// Which den the page opens on: the one they picked this session if it is still theirs, otherwise their first den.
export function activeDen(dens, saved) {
  if (!dens || !dens.length) return '';
  return saved && dens.indexOf(saved) >= 0 ? saved : dens[0];
}

// A login's dens from its den rows (E1-1 of the People move, migration 181: one row per login per den in login_dens, linked to the dens
// list by ID, one row marked the main den). rows: [{ classroom_id, is_main }]; nameOf: the den's name by its ID (from the dens list).
// Returns { dens, denIds }: the names and their IDs side by side, the main den first, then the rest A to Z. A row whose den has no name
// to show (not on the list that was read) is left out.
export function densFromRows(rows, nameOf) {
  const seen = {};
  const list = (rows || []).filter(r => r && r.classroom_id && !seen[r.classroom_id] && (seen[r.classroom_id] = true))
    .map(r => ({ id: r.classroom_id, name: String(nameOf(r.classroom_id) || '').trim(), main: !!r.is_main })).filter(r => r.name)
    .sort((a, b) => (b.main - a.main) || a.name.localeCompare(b.name));
  return { dens: list.map(r => r.name), denIds: list.map(r => r.id) };
}

// What signing in tells the page about a person's dens (den move step 4, part 2, batch G; E1-1 of the People move). Since E1-1 a
// person's dens are their den rows (densFromRows above), and signing in hands this the names with their IDs beside them (dens, denIds).
// Which den the page opens on is worked out from the names exactly as before (densOf, activeDen). Without denIds, each den's ID is looked
// up on the shared den list. Nothing here decides access: the database does that.
//   profile  the person's dens: { dens, denIds } from their den rows
//   list     the shared den list (denList), or null when it could not be read: the names are then all there is, and signing in goes on
//   saved    the den picked on the den switcher this session: its ID (since batch G), or its name (a tab left open from before)
// Returns { den, dens, denId, denIds }: den and dens are the same names as before; denId and denIds are '' where a den is not on the list.
export function whoDens(profile, list, saved) {
  const dens = densOf(profile);
  const idOf = name => (list ? list.idOf(name) : '');
  const denIds = profile && Array.isArray(profile.denIds) && profile.denIds.length === dens.length ? profile.denIds.map(x => x || '') : dens.map(idOf);
  let pick = saved || '';
  if (pick && dens.indexOf(pick) < 0) { const i = denIds.indexOf(pick); pick = i >= 0 ? dens[i] : pick; }      // an ID becomes its den's name, if it is one of theirs
  const den = activeDen(dens, pick);
  return { den, dens, denId: den ? (denIds[dens.indexOf(den)] || idOf(den)) : '', denIds };
}

// ---- the one shared den list (den move step 4, part 0; plan docs/plan/den-ids-step-4-pages.md) ----
// Every card reads the classrooms list once (the `denList` call in people-lib-04) and asks this for everything about a den, so no card
// carries its own typed list of dens (skill rule 27). A den is known by its ID; its name is looked up here, so a rename shows everywhere.
//   rows:   [{ id, name, kind: 'den' | 'location', sort_order, state, face, color }]   (Float and Administration are locations, Liz Nov 29)
//   states: the fixed list of den states (den_states, migration 106): [{ key, label, shows_in_choices, takes_new_records, can_rename }].
//           What a state does is read from its columns, never from its name (DB 7). A row with no state, or a state not on the list, is open.
// A den that is closed (Hibernating or Retired; den move part 6) stays on old records and is left out of every choice:
//   every        every row, closed dens too, in the Settings order: only for Settings › Dens and for looking up an old record
//   all          the rows that show in choices, in the Settings order (what a card lists when it shows every den)
//   dens         the open dens, A to Z          locations   the locations, A to Z          closed   the closed dens, A to Z
//   nameOf(id)   the den's name, '' when there is none or it is not on the list (a closed den still has its name)
//   label(id)    the name as an old record shows it: "Otter Den (hibernating)", "Bear Den (retired)"; an open den is just its name
//   idOf(name)   the ID of the den with exactly that name (capitals and outside spaces don't matter), '' when there is none
//   isDen(id) / isLocation(id) / isOpen(id)
//   openOn(id, day) / openBetween(id, from, to)   whether the den was open on that day ('YYYY-MM-DD'), or on any day from…to: read from
//                the state history (den_state_history: one line per change, with its first day), so a past week draws as it was.
//                A den with no history line for that day has the state it has now; a den not on the list counts as open.
//   stateOf(id)  the den's state row ({ key, label, shows_in_choices, takes_new_records, can_rename }), or null
//   lookOf(nameOrId)  { face, color } from the den's own row, or null when it is not a den on the list (so a renamed den keeps its look)
//   options(o)   what a den picker offers (Style rule "Den lists"): the open dens A to Z, then the locations (never Float), then None.
//                o.locations === false leaves the locations out; o.none === false leaves None out. Each: { id, name, kind } (None: id '').
// Shared spaces (D3 part 1, migration 168): places staff work that are not a den (today one: Float). A row has a den link (classroom_id) OR a
// shared space link (shared_space_id). `spaces` is the shared_spaces list ([{ id, name, retired, classroom_id }]); classroom_id is the row
// of the dens list the shared space stands in for (Float stays on the dens list until D3 part 2).
//   spaces             the shared spaces that are not retired, in the Settings order
//   spaceNameOf(id)    the shared space's name ('' when there is none; a retired one still has its name)
//   placeName(row)     the name of the row's place: its den, or else its shared space ('' when it has neither)
//   linkOf(name)       what a place saves as: { classroom_id, shared_space_id }. A shared space saves its own link and no den link;
//                      a den or a location saves its den link; a name that is neither (or no name) saves both empty.
//   standsFor(id)      true when this row of the dens list is the one a shared space stands in for (Settings shows it once, as a shared space)
export function denList(rows, states, history, spaces) {
  const stateBy = {};
  (states || []).forEach(s => { if (s && s.key) stateBy[s.key] = s; });
  const every = (rows || []).filter(r => r && r.id && String(r.name || '').trim())
    .map(r => {
      const st = stateBy[r.state] || null;
      return { id: r.id, name: String(r.name).trim(), kind: r.kind === 'location' ? 'location' : 'den', sort_order: Number(r.sort_order) || 0,
        state: r.state || '', open: !st || st.shows_in_choices !== false, face: r.face || '', color: r.color || '' };
    });
  const byName = (a, b) => a.name.localeCompare(b.name);
  const byId = {}; const byLower = {};
  every.forEach(r => { byId[r.id] = r; byLower[r.name.toLowerCase()] = r; });
  const all = every.filter(r => r.open);
  const dens = all.filter(r => r.kind === 'den').sort(byName);
  const locations = all.filter(r => r.kind === 'location').sort(byName);
  const closed = every.filter(r => !r.open).sort(byName);
  const find = v => byId[v] || byLower[String(v == null ? '' : v).trim().toLowerCase()] || null;
  const spaceEvery = (spaces || []).filter(s => s && s.id && String(s.name || '').trim())
    .map(s => ({ id: s.id, name: String(s.name).trim(), sort_order: Number(s.sort_order) || 0, retired: !!s.retired, classroom_id: s.classroom_id || '' }))
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  const spaceById = {}; const spaceByLower = {}; const spaceDen = {};
  spaceEvery.forEach(s => { spaceById[s.id] = s; if (!s.retired) spaceByLower[s.name.toLowerCase()] = s; if (s.classroom_id) spaceDen[s.classroom_id] = s; });
  const lower = v => String(v == null ? '' : v).trim().toLowerCase();
  const nameOf = id => (id && byId[id] ? byId[id].name : '');
  const spaceNameOf = id => (id && spaceById[id] ? spaceById[id].name : '');
  // each den's state lines, oldest first (a line with no first day is "from the start"); a later line wins a tie on the same day
  const linesBy = {};
  (history || []).forEach((h, i) => { if (h && h.classroom_id) (linesBy[h.classroom_id] = linesBy[h.classroom_id] || []).push({ state: h.state, on: String(h.starts_on || '').slice(0, 10), n: i }); });
  Object.keys(linesBy).forEach(k => linesBy[k].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : a.n - b.n)));
  const opens = key => { const st = stateBy[key]; return !st || st.shows_in_choices !== false; };
  const openOn = (id, day) => {
    const r = id && byId[id]; if (!r) return true;
    const before = (linesBy[id] || []).filter(l => l.on <= String(day || ''));
    return before.length ? opens(before[before.length - 1].state) : r.open;
  };
  const openBetween = (id, from, to) => openOn(id, from) || (linesBy[id] || []).some(l => l.on > from && l.on <= to && opens(l.state));
  return {
    every, all, dens, locations, closed,
    nameOf,
    spaces: spaceEvery.filter(s => !s.retired), spaceNameOf,
    placeName: row => (row ? nameOf(row.classroom_id) || spaceNameOf(row.shared_space_id) : ''),
    linkOf: name => { const s = spaceByLower[lower(name)]; if (s) return { classroom_id: null, shared_space_id: s.id }; const r = byLower[lower(name)]; return { classroom_id: r ? r.id : null, shared_space_id: null }; },
    standsFor: id => !!(id && spaceDen[id]),
    label: id => { const r = id && byId[id]; if (!r) return ''; const st = stateBy[r.state]; return r.open || !st ? r.name : r.name + ' (' + String(st.label || '').toLowerCase() + ')'; },
    idOf: name => { const r = byLower[String(name == null ? '' : name).trim().toLowerCase()]; return r ? r.id : ''; },
    isDen: id => !!(id && byId[id] && byId[id].kind === 'den'),
    isLocation: id => !!(id && byId[id] && byId[id].kind === 'location'),
    isOpen: id => !!(id && byId[id] && byId[id].open),
    openOn, openBetween,
    stateOf: id => (id && byId[id] ? stateBy[byId[id].state] || null : null),
    lookOf: v => { const r = find(v); return r ? { face: r.face, color: r.color } : null; },
    options(o) {
      const opt = o || {};
      const out = dens.map(r => ({ id: r.id, name: r.name, kind: r.kind }));
      if (opt.locations !== false) locations.filter(r => !spaceDen[r.id] && r.name.toLowerCase() !== 'float').forEach(r => out.push({ id: r.id, name: r.name, kind: r.kind }));
      if (opt.none !== false) out.push({ id: '', name: 'None', kind: 'none' });
      return out;
    }
  };
}
// ===== PEOPLE-LIB · people-lib-03 · stored documents, Schedules, how a day off is paid, Gear budgets =====
// ---- the People screen's database calls (the page gets one of these as window.__peopleApi) ----
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// ---- stored documents (migration 016): what may be uploaded, and how a file is named in storage ----
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const FILE_TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
  txt: 'text/plain', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const NO_SLIDES = ['ppt', 'pptx'];       // the staff bucket takes the same files except slide decks
const extOf = name => { const m = /\.([A-Za-z0-9]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; };
// The type to store the file as (some computers report none for a .heic).
export function fileType(file) { return FILE_TYPES[extOf(file && file.name)] || (file && file.type) || 'application/octet-stream'; }
// null when the file is fine, otherwise a sentence for the person.
export function fileProblem(file, bucket) {
  if (!file || !file.name) return 'Choose a file first.';
  const ext = extOf(file.name);
  if (!FILE_TYPES[ext] || (bucket === 'staff-documents' && NO_SLIDES.includes(ext))) return 'That kind of file cannot be stored. Use a PDF, a picture (PNG, JPG, HEIC), or a Word or Excel file.';
  if (file.size > MAX_FILE_BYTES) return 'That file is bigger than 10 MB. Make it smaller (for a photo, lower its size) and try again.';
  if (file.size === 0) return 'That file is empty.';
  return null;
}
// A file name that is safe as part of a storage path: letters, numbers, dots, dashes; the ending kept; never empty.
export function storedName(name) {
  const base = String(name || '').split(/[\\/]/).pop().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const ext = extOf(base), stem = ext ? base.slice(0, -(ext.length + 1)) : base;
  const clean = stem.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file';
  return ext ? clean + '.' + ext : clean;
}
const newId = () => (globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

// ---- Schedules (migration 017): who works which shift where, and the AM / PM hours ----
// A shift row = one person, one room (a den, Office or Float), AM / PM / Custom hours, from a start date to an optional end date,
// repeating Monday to Friday. The hours of AM and PM live in shift_types so changing them changes every row.
export const SHIFT_EXTRA_ROOMS = ['Office', 'Float'];
export const DEFAULT_SHIFT_TYPES = [
  { shift: 'AM', start_time: '07:45', end_time: '16:30', lunch_minutes: 45 },
  { shift: 'PM', start_time: '08:45', end_time: '17:30', lunch_minutes: 45 },
];
export const hhmm = t => String(t || '').slice(0, 5);
// "07:45" -> "7:45 AM", and "7:45 AM–4:30 PM": the one time helper (site/time-lib.js, style pass step 3)
import { clock as timeClock, range as timeRange } from './time-lib.js';
export function clockText(t) { return timeClock(t); }
const weekdayOf = date => { const p = String(date).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).getDay(); };
// The hours of a row: AM and PM follow shift_types, Custom carries its own.
export function shiftHours(row, types) {
  if (row.shift === 'Custom') return { start: hhmm(row.start_time), end: hhmm(row.end_time), lunch: row.lunch_minutes == null ? 45 : row.lunch_minutes };
  const t = (types || DEFAULT_SHIFT_TYPES).find(x => x.shift === row.shift) || DEFAULT_SHIFT_TYPES.find(x => x.shift === row.shift);
  return t ? { start: hhmm(t.start_time), end: hhmm(t.end_time), lunch: t.lunch_minutes } : { start: '', end: '', lunch: 0 };
}
// "7:45 AM–4:30 PM"
export function hoursText(row, types) { const h = shiftHours(row, types); return h.start ? timeRange(h.start, h.end) : ''; }
// The week strip has an AM row and a PM row. A Custom shift counts as AM when it starts before the middle of the two (8:15 by default).
export function shiftSlot(row, types) {
  if (row.shift === 'AM' || row.shift === 'PM') return row.shift;
  const am = shiftHours({ shift: 'AM' }, types).start, pm = shiftHours({ shift: 'PM' }, types).start;
  const mins = t => { const m = /^(\d+):(\d+)/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : 0; };
  return mins(hhmm(row.start_time)) < (mins(am) + mins(pm)) / 2 ? 'AM' : 'PM';
}
// Is this row working on that day? (a weekday between its start and end dates)
export function shiftActiveOn(row, date) {
  const d = weekdayOf(date);
  if (d === 0 || d === 6) return false;
  return String(row.start_date) <= date && (!row.end_date || date <= String(row.end_date));
}
const sameName = (a, b) => { const n = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); return n(a) !== '' && n(a) === n(b); };
export { sameName as sameShiftName };
// Everyone working one day, with what they are doing: { person, room, shift, slot, hours, out, half, cover, ... }.
//   leaveOf(person, date) -> null | { kind: 'out' | 'half', cover: 'name' | 'not needed' | '' } (time off, sick days)
//   changes: that day's changes for one day only (migration 086, Timecards/Schedules › Change ▾), applied after the shifts:
//     move   their shift (shift_id, or every shift they have that day) is in another den: room changes, movedFrom = the den it was in
//     hours  their shift's hours that day: hours and slot change, hoursChanged = true
//     cover  someone covers a den's AM or PM that day: a row of its own, dayCover = true
//   A change's own id is on the row as changeId (to take it back).
export function dayRoster(rows, date, types, leaveOf, changes) {
  const out = rows.filter(r => shiftActiveOn(r, date)).map(r => {
    const lv = leaveOf ? leaveOf(r.person, date) : null;
    return { person: r.person, room: r.room, shift: r.shift, slot: shiftSlot(r, types), hours: hoursText(r, types), id: r.id,
      out: !!lv && lv.kind === 'out', half: !!lv && lv.kind === 'half', cover: lv ? String(lv.cover || '').trim() : '' };
  });
  (changes || []).filter(c => String(c.change_date).slice(0, 10) === date).forEach(c => {
    const mine = out.filter(r => !r.dayCover && sameName(r.person, c.person) && (!c.shift_id || r.id === c.shift_id));
    if (c.kind === 'move') mine.forEach(r => { r.movedFrom = r.room; r.room = c.room; if (c.slot) r.slot = c.slot; r.changeId = c.id; });
    else if (c.kind === 'hours') mine.forEach(r => {
      r.hours = timeRange(c.start_time, c.end_time);
      r.slot = shiftSlot({ shift: 'Custom', start_time: c.start_time }, types); r.hoursChanged = true; r.changeId = c.id;
    });
    else if (c.kind === 'cover') {
      const h = c.start_time && c.end_time ? timeRange(c.start_time, c.end_time) : '';
      out.push({ person: c.person, room: c.room, shift: 'Cover', slot: c.slot || 'AM', hours: h, id: null, out: false, half: false, cover: '', dayCover: true, changeId: c.id });
    }
  });
  return out.sort((a, b) => a.room.localeCompare(b.room) || (a.slot === b.slot ? 0 : a.slot === 'AM' ? -1 : 1) || a.person.localeCompare(b.person));
}
// Several people covering, each with their own time (migration 087): covers = [{ person, start, end }] ("HH:MM"; empty = the whole time).
// The parts of start–end that nobody covers: [{ start, end }] ([] = all of it is covered). With no times (a whole day) start/end are ''.
export function coverGaps(start, end, covers) {
  const m = t => { const x = /^(\d{1,2}):(\d{2})/.exec(t || ''); return x ? +x[1] * 60 + +x[2] : null; };
  const hm = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const list = (covers || []).filter(c => c && String(c.person || '').trim());
  if (!list.length) return [{ start: start || '', end: end || '' }];
  const s = m(start), e = m(end);
  if (s === null || e === null) return list.some(c => !c.start) ? [] : [{ start: '', end: '' }];      // a whole day: someone for the whole of it
  const parts = list.map(c => [m(c.start) === null ? s : m(c.start), m(c.end) === null ? e : m(c.end)]).sort((a, b) => a[0] - b[0]);
  const gaps = []; let at = s;
  parts.forEach(([a, b]) => { if (a > at) gaps.push({ start: hm(at), end: hm(Math.min(a, e)) }); at = Math.max(at, b); });
  if (at < e) gaps.push({ start: hm(at), end: hm(e) });
  return gaps.filter(g => g.start < g.end);
}
// "Ann 1:45 PM–2:00 PM, Bea 2:00 PM–2:30 PM" (or just "Ann, Bea" when they cover the whole time)
export function coverWords(covers) {
  return (covers || []).filter(c => c && String(c.person || '').trim()).map(c => c.person + (c.start ? ' ' + timeRange(c.start, c.end) : '')).join(', ');
}
// One room's AM or PM on one day: who is there, who is out (and who covers), and whether it needs flagging.
//   gap: 'nobody'  no one is on that shift at all
//        'out'     everyone on it is out and no cover is named (cover "not needed" counts as covered)
export function slotCoverage(roster, room, slot) {
  const here = roster.filter(r => r.room === room && r.slot === slot);
  const present = here.filter(r => !r.out), out = here.filter(r => r.out);
  const covers = out.map(r => r.cover).filter(c => c && !/^not needed$/i.test(c));
  const noNeed = out.some(r => /^not needed$/i.test(r.cover));
  let gap = null;
  if (!here.length) gap = 'nobody';
  else if (!present.length && !covers.length && !noNeed) gap = 'out';
  return { present, out, covers, gap };
}
// The Calendar's "Working: n ▸" for one day (picture 90): each den with who is there AM and PM, then Floating and Office (listed, not
// counted as rooms). count = people working that day (out for the whole day not counted); short = den slots with a gap.
//   { dens: [{ room, AM: { names, gap }, PM: { names, gap } }], floating: { AM, PM }, office: { AM, PM }, count, short }
// names: 'Name', or 'Name (out) · Covered: Cover' when out with a cover; gap 'out' = out and no cover, 'nobody' = no one on that shift.
export function workingDay(roster, dens) {
  const slot = (room, s) => {
    const c = slotCoverage(roster, room, s);
    const names = c.present.map(r => (r.dayCover || r.movedFrom ? '↻ ' : '') + r.person + (r.half ? ' (½ day off)' : ''))      // ↻ here for the day only (086)
      .concat(c.out.filter(r => r.cover && !/^not needed$/i.test(r.cover)).map(r => r.cover + ' (for ' + r.person + ')'));
    return { names, gap: c.gap };
  };
  const both = room => ({ AM: slot(room, 'AM'), PM: slot(room, 'PM') });
  const denRows = (dens || []).map(room => Object.assign({ room }, both(room)));
  const count = new Set(roster.filter(r => !r.out).map(r => sameNameKey(r.person))).size;
  const short = denRows.reduce((n, d) => n + (d.AM.gap === 'out' ? 1 : 0) + (d.PM.gap === 'out' ? 1 : 0), 0);
  return { dens: denRows, floating: both('Float'), office: both('Office'), count, short };
}
const sameNameKey = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
// Rows that overlap for the same person and room (to warn before saving): same person, same room, same slot, overlapping dates.
export function shiftOverlap(rows, row, types) {
  const slot = shiftSlot(row, types), a1 = row.start_date, a2 = row.end_date || '9999-12-31';
  return rows.find(r => r.id !== row.id && sameName(r.person, row.person) && r.room === row.room && shiftSlot(r, types) === slot
    && String(r.start_date) <= a2 && (r.end_date || '9999-12-31') >= a1) || null;
}

// ---- Time off: how a day is paid (migration 021) ----
// A time-off day is paid, half paid or unpaid. New approved time off starts unpaid and a sick day starts paid; a day with nothing
// chosen yet (older rows) counts as paid, so the numbers that were already there do not change.
export const PAY_LABELS = { paid: 'Paid', half: 'Half paid', unpaid: 'Unpaid' };
export const payDefault = dayType => (dayType === 'sick' ? 'paid' : 'unpaid');
export function payFraction(req) {
  const p = req && req.pay;
  return p === 'unpaid' ? 0 : p === 'half' ? 0.5 : 1;
}

// ---- Gear: budgets and the order log (migration 020) ----
// A budget has an amount per period (a month, or a year counted from the month it starts), may carry unused money into the next
// period, and is charged by orders (order.budget_id). Nothing here orders anything: it only adds up what was logged.
export const GEAR_DEN_BUDGET = 100;      // every den starts at $100 a month, no carry over
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dparts = d => String(d).slice(0, 10).split('-').map(Number);                 // [year, month, day]
const dstr = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();                    // days in month m (1-12)
const monthsBetween = (a, b) => { const x = dparts(a), z = dparts(b); return (z[0] - x[0]) * 12 + (z[1] - x[1]); };
const dayBefore = d => { const p = dparts(d), t = new Date(Date.UTC(p[0], p[1] - 1, p[2] - 1)); return dstr(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
const cents = n => Math.round((Number(n) || 0) * 100) / 100;

// The period a date falls in for a budget: its first and last day, a label, and how many whole periods came before it.
export function budgetPeriod(budget, date) {
  const [y, m] = dparts(date);
  if (budget.period !== 'year') {
    return { start: dstr(y, m, 1), end: dstr(y, m, dim(y, m)), label: MONTH_NAMES[m - 1] + ' ' + y, index: monthsBetween(budget.starts_on, date) };
  }
  const sm = dparts(budget.starts_on)[1], sy = m >= sm ? y : y - 1;
  const em = sm === 1 ? 12 : sm - 1, ey = sm === 1 ? sy : sy + 1;
  return {
    start: dstr(sy, sm, 1), end: dstr(ey, em, dim(ey, em)),
    label: sm === 1 ? String(sy) : MONTH_NAMES[sm - 1] + ' ' + sy + ' – ' + MONTH_NAMES[em - 1] + ' ' + ey,
    index: Math.floor(monthsBetween(budget.starts_on, date) / 12),
  };
}
// How a budget stands on a date: spent this period, carried in from earlier periods (if it carries), available, remaining.
export function budgetStatus(budget, orders, date) {
  const p = budgetPeriod(budget, date), mine = orders.filter(o => o.budget_id === budget.id);
  const sum = (from, to) => cents(mine.filter(o => String(o.order_date) >= from && String(o.order_date) <= to).reduce((s, o) => s + (Number(o.amount) || 0), 0));
  const amount = cents(budget.amount), spent = sum(p.start, p.end), before = Math.max(0, p.index);
  const earlier = before > 0 ? sum(String(budget.starts_on).slice(0, 10), dayBefore(p.start)) : 0;
  const carried = budget.carry_over && before > 0 ? cents(amount * before - earlier) : 0;
  const available = cents(amount + carried), remaining = cents(available - spent);
  return { amount, spent, carried, available, remaining, over: remaining < 0, label: p.label, start: p.start, end: p.end };
}
// A place's budget row by name (case and spacing do not matter), or null. A place's budget is one with a den link or a shared space
// link (D2, migration 170: the old type word is no longer read); a Retired budget is never the place's budget.
export function denBudget(den, budgets) {
  const k = String(den || '').trim().toLowerCase();
  return k ? budgets.find(b => (b.classroom_id || b.shared_space_id) && b.active !== false && String(b.name).trim().toLowerCase() === k) || null : null;
}
// A subscription is a budget with a charge day and no place (D2). It is charged by itself each month: the months since it started (the last few), how much was logged in each, and
// which are missing a charge (a month counts as due once its charge day has come, or the month is over).
export function subscriptionMonths(budget, orders, today, limit = 6) {
  const start = String(budget.starts_on).slice(0, 10), n = monthsBetween(start, today), mine = orders.filter(o => o.budget_id === budget.id);
  const [ty, tm, td] = dparts(today), sy = dparts(start)[0], sm = dparts(start)[1], out = [];
  for (let i = 0; i <= n; i++) {
    const y = sy + Math.floor((sm - 1 + i) / 12), m = ((sm - 1 + i) % 12) + 1, key = dstr(y, m, 1).slice(0, 7);
    const here = mine.filter(o => String(o.order_date).slice(0, 7) === key);
    const current = y === ty && m === tm, due = !current || td >= (budget.charge_day || 1);
    out.push({ month: key, label: MONTH_NAMES[m - 1] + ' ' + y, count: here.length, total: cents(here.reduce((s, o) => s + (Number(o.amount) || 0), 0)), due, missing: due && budget.active !== false && here.length === 0 });
  }
  return n < 0 ? [] : out.slice(-limit);
}

// ===== PEOPLE-LIB · people-lib-03b · bill lines as rows (B7b, migrations 148 and 149): reading a bill's line rows, and the one save door =====
// A bill made since B7b reads yes on lines_as_rows: its credits, added fees and rule fees are rows in billing_bill_lines, not lists on the bill.
// The bill calls in people-lib-07 use these helpers, so the page keeps working with a bill and its lines together. A bill that reads no (every
// bill made before B7b, open or Invoiced) never comes through here: it is read and saved exactly as before.
// B7c (migration 150): when a row bill is marked Invoiced, its worked-out lines (tuition, funding, the discounts, the card fee) are sent with
// its other lines and frozen as rows in the same step; they come back as lines whose kind reads frozen, each with its small detail words.
// The database is the judge: it refuses a plain save of a row bill (149), refuses a line on an old bill, and locks the lines with the bill (148).
const BILL_FROZEN = 'This bill is Invoiced and frozen, so it was not changed. Reload the month to see it as it is now. If it was wrong, make a correction: it goes on the child\'s next bill.';
const LINES_NOT_LOADED = 'This bill\'s lines were not loaded, so it was not saved. Reload the month, then make the change again.';
// B5b part 1 (migration 159): the four facts that belong to the family, by the names the pages use (people-lib-06 sends them through the family door)
const FAMILY_FACTS = ['payment_method', 'new_family', 'registration_fee_choice', 'recurring_payment'];
// B1 (Dec 17, 2026): the child's den, birthday and program (and when a new schedule starts) are changed on Kids; a Family Bills record that has a child never sends them
const CHILD_FACTS = ['dob', 'room', 'classroom_id', 'program', 'previous_program', 'program_from'];
// B6b part 1 (pick 6): what the card says when the children's own billing weekdays (the custom day rows) cannot be read. Nothing is worked out then.
const CUSTOM_DAYS_NOT_READ = 'The children\'s own billing weekdays could not be read, so nothing was worked out and nothing was changed. Reload the page. If it says this again, tell Claude Code.';
// B9b item 2 (Liz, Dec 17, 2026): what the card says when the CCCAP authorization rows (the home of a child's end date) cannot be read. Nothing is shown from the old copy then.
const CCCAP_END_NOT_READ = 'The CCCAP authorization end dates could not be read, so nothing was worked out and nothing was changed. Reload the page. If it says this again, tell Claude Code.';
const lineKindsHeld = new WeakMap();          // the Fixed list billing_line_kinds, read once for each connection
function rowBills(sb) {
  // each kind's key and its three yes/no answers (takes money off the bill; worked out by a rule; frozen at Invoiced): code reads the answers, never the name
  const kinds = () => { if (!lineKindsHeld.has(sb)) lineKindsHeld.set(sb, Promise.resolve(sb.from('billing_line_kinds').select('*')).then(must).catch(e => { lineKindsHeld.delete(sb); throw e; })); return lineKindsHeld.get(sb); };
  const shaped = (l, k) => ({ id: l.id, kind: k ? k.key : '', subtracts: !!(k && k.subtracts), from_rule: !!(k && k.from_rule), frozen: !!(k && k.frozen), amount: Number(l.amount) || 0, why: l.why || '', detail: l.detail || '', correction_id: l.correction_id || null, needs_time: !!l.needs_time, sort_order: Number(l.sort_order) || 0 });
  // the door's answer ({ bill, lines }) as one bill row with its lines beside it
  const fromDoor = async res => { const ks = await kinds(); return { ...res.bill, bill_lines: (res.lines || []).map(l => shaped(l, ks.find(k => k.key === l.kind))) }; };
  const door = async (id, row, lines, mark) => {
    try { return await fromDoor(must(await sb.rpc('billing_save_bill_lines', { p_bill: id, p_row: row || {}, p_lines: lines === undefined ? null : lines, p_mark_invoiced: !!mark }))); }
    catch (e) { throw new Error(/invoiced and locked/i.test(String(e && e.message)) ? BILL_FROZEN : String((e && e.message) || e)); }
  };
  return {
    // bill rows as read from billing_bills, each row bill with its live lines beside it (row.bill_lines, in their saved order); old bills are passed on untouched
    async withLines(rows) {
      const ids = (rows || []).filter(r => r && r.lines_as_rows).map(r => r.id);
      if (!ids.length) return rows;
      const ks = await kinds(), by = {};
      for (let i = 0; i < ids.length; i += 100) {
        must(await sb.from('billing_bill_lines').select('*').in('bill_id', ids.slice(i, i + 100)).is('retired_at', null).order('sort_order', { ascending: true }).order('created_at', { ascending: true }))
          .forEach(l => (by[l.bill_id] = by[l.bill_id] || []).push(shaped(l, ks.find(k => k.id === l.kind_id))));
      }
      return rows.map(r => (r && r.lines_as_rows ? { ...r, bill_lines: by[r.id] || [] } : r));
    },
    // saves a row bill and its lines together through the door (mark = also mark it Invoiced, in the same step). row is the bill as billToRow gives it.
    async save(id, row, mark) {
      const { bill_lines: lines, ...rest } = row;
      if (!Array.isArray(lines)) throw new Error(LINES_NOT_LOADED);
      return door(id, rest, lines, mark);
    },
    // saves only some of a row bill's own values and leaves its lines as they are
    values: (id, patch) => door(id, patch, undefined, false),
    // new bills: made the plain way (making a bill is not a save), then each new row bill's first lines go through the door.
    // If that second step fails the bill is still made, with no lines: opening the month works its rule fees out again and saves them.
    async insert(rows) {
      const made = must(await sb.from('billing_bills').insert(rows.map(({ bill_lines, ...r }) => r)).select('*')), out = [];
      for (const m of made) {
        if (!m.lines_as_rows) { out.push(m); continue; }
        const sent = rows.find(r => r.profile_id === m.profile_id && r.month_key === m.month_key), lines = sent && Array.isArray(sent.bill_lines) ? sent.bill_lines : [];
        let saved = null;
        if (lines.length) { try { saved = await door(m.id, {}, lines, false); } catch (e) { saved = null; } }
        out.push(saved || { ...m, bill_lines: [] });
      }
      return out;
    },
  };
}
// ===== PEOPLE-LIB · people-lib-03c · an open bill's words are saved as links (B9b part 1, migrations 176 and 177) =====
// Card: Family Bills · Plan: docs/plan/database-finish-draft-plans-2026-12-15.md, section B9b · Tables: bill_statuses, pays_by_methods, billing_modes, programs (read)
// Liz, Dec 17, 2026: an OPEN bill keeps its status, Pays By, Billing and program as LINKS to their Settings lists (the hidden IDs), and its typed
// words are no longer saved. At Mark Invoiced the words are written once, from the links, and frozen with the bill. An Invoiced bill keeps its
// typed words, never gets links and is never changed (DB 27).
// The pages and the billing math still work with the words, so this is the one place that turns one into the other. The bill calls in
// people-lib-07 (and the one in people-lib-06) use it:
//   shown          an open bill is handed to the page with each word READ from its link; an Invoiced bill is handed over exactly as it is stored
//   links          an open bill's save: each word is sent as its link, and the word itself is not sent
//   linksAndWords  Mark Invoiced: the links and the words together
//   beside         a Family Bills record's typed Pays By, or a rate's typed program, goes with the link that names it (the word stays: it is theirs)
// The month is not a word from a list: a bill's month (month_key) is its key, written once when the bill is made and never changed. The real
// date beside it (month_start, the 1st of that month) is sent with it, so no rule has to fill it in.
// [the word's column, the link's column, the Settings list, the list's column that holds the stored word, the list's name on screen]
const BILL_WORD_LINKS = [['billing_status', 'status_id', 'bill_statuses', 'key', 'Bill Statuses'], ['payment_method', 'pays_by_id', 'pays_by_methods', 'key', 'Pays By'],
  ['billing_mode', 'billing_mode_id', 'billing_modes', 'key', 'Billing'], ['program', 'program_id', 'programs', 'name', 'Programs']];
const billWordListsHeld = new WeakMap();          // the four Settings lists, read once for each connection
function billWords(sb) {
  const lists = () => {
    if (!billWordListsHeld.has(sb)) billWordListsHeld.set(sb, Promise.all(BILL_WORD_LINKS.map(([, , table]) => Promise.resolve(sb.from(table).select('*')).then(must))).catch(e => { billWordListsHeld.delete(sb); throw e; }));
    return billWordListsHeld.get(sb);
  };
  // one bill row as the page sees it: an open bill's words come from its links (no link = no word); an Invoiced bill is not touched
  const one = (ls, r) => {
    if (!r || r.invoiced) return r;
    BILL_WORD_LINKS.forEach(([word, link, , col], i) => { if (!(link in r)) return; const hit = r[link] ? ls[i].find(x => x.id === r[link]) : null; r[word] = hit ? hit[col] : ''; });
    return r;
  };
  // a row on its way to the database: every word it holds becomes its link (a blank word is no link; a word that is not on its list stops the save)
  const toLinks = (ls, row, keepWords) => {
    const out = { ...row };
    BILL_WORD_LINKS.forEach(([word, link, , col, label], i) => {
      if (!(word in out)) return;
      const w = String(out[word] ?? ''), hit = w ? ls[i].find(x => x[col] === w) : null;
      if (w && !hit) throw new Error('"' + w + '" is not on the ' + label + ' list (Settings), so the bill was not saved. Reload the page, then try again. If it says this again, tell Claude Code.');
      out[link] = hit ? hit.id : null;
      if (!keepWords) delete out[word];
    });
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(out.month_key || ''))) out.month_start = out.month_key + '-01';
    return out;
  };
  return {
    shown: async rows => { const ls = await lists(); return Array.isArray(rows) ? rows.map(r => one(ls, r)) : one(ls, rows); },
    links: async row => toLinks(await lists(), row || {}, false),
    linksAndWords: async row => toLinks(await lists(), row || {}, true),
    // a blank word, or one that is not on its list, has no link (as rule 122 always left it)
    beside: async (row, word) => {
      if (!row || !(word in row)) return row;
      const i = BILL_WORD_LINKS.findIndex(x => x[0] === word), [, link, , col] = BILL_WORD_LINKS[i], hit = (await lists())[i].find(x => x[col] === String(row[word] ?? ''));
      return { ...row, [link]: hit ? hit.id : null };
    },
  };
}
// ===== PEOPLE-LIB · people-lib-03d · the person links, the People list words and the small rows: links in the database, names on the page =====
// Sittings D and E of the People move (migrations 194 to 200). The pages still think in names and words ("who covers", a job title, a status).
// The database keeps links and rows only. This is the one place where that is turned around for the People calls:
//   on the way in   a row gets the name or word its link leads to (so a renamed person or list row shows its new name)
//   on the way out  a save sends the link only; a name or word that is on no list stops the save and says so, in plain words
// The two table names live here once: the staff records table and the logins table (they are renamed by migration 200).
export const PEOPLE_TABLES = { people: 'people', logins: 'logins' };
// The People lists: [the word the pages use, the link column, the Settings list].
const STAFF_LISTS = [['role', 'job_title_id', 'job_titles'], ['employment_status', 'staff_status_id', 'staff_statuses'], ['ft_pt', 'full_part_time_id', 'full_part_times']];
const TRAINING_LIST = [['credential_type', 'training_type_id', 'training_types']], CHECKLIST_LIST = [['status', 'checklist_status_id', 'checklist_statuses']], PAPER_LIST = [['kind', 'document_kind_id', 'document_kinds']];
const tidyName = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();

export function peopleLinks(sb) {
  const kept = keptFor(sb);      // the people names and the list rows are kept for the visit (people-lib-08): 10 minutes, cleared when this tab saves anything
  const asked = new Map();      // tidied name -> staff record ID, from the database's own name matching (person_for_name)
  const self = {
    // Everyone's shown name by person link, from the database's name door (people_names, migration 194): { nameOf, idOf }.
    // idOf holds a name only when exactly one person who is not archived has it.
    names(fresh) { return kept.get('names', async () => {
      const rows = must(await sb.rpc('people_names')) || [], nameOf = new Map(), idOf = new Map(), count = new Map();
      rows.forEach(r => { if (r.staff_id) nameOf.set(r.staff_id, r.name || ''); });
      rows.filter(r => r.staff_id && !r.archived && tidyName(r.name)).forEach(r => { const k = tidyName(r.name); count.set(k, (count.get(k) || 0) + 1); idOf.set(k, r.staff_id); });
      for (const [k, n] of count) if (n > 1) idOf.delete(k);
      return { nameOf, idOf };
    }, fresh); },
    // the name behind a person link ('' when there is none)
    async nameOf(id) {
      if (!id) return '';
      let v = await self.names();
      if (!v.nameOf.has(id)) v = await self.names(true);      // a person added a moment ago
      return v.nameOf.get(id) || '';
    },
    // rows with the person's name put in beside the link (col: where the page reads the name)
    async withNames(rows, col) {
      const list = Array.isArray(rows) ? rows : [rows];
      for (const r of list) if (r) r[col || 'person'] = await self.nameOf(r.staff_id);
      return rows;
    },
    // The person link for a name. The page's own list first, then the database's matching (it also knows a login's display name).
    // Nobody found: the save stops here and says so.
    async idFor(name) {
      const k = tidyName(name);
      if (!k) throw new Error('This needs a person. Nothing was saved.');
      const v = await self.names();
      if (v.idOf.has(k)) return v.idOf.get(k);
      if (asked.has(k)) return asked.get(k);
      const id = must(await sb.rpc('person_for_name', { p_name: String(name) }));
      if (typeof id === 'string' && id) { asked.set(k, id); return id; }
      throw new Error('"' + String(name).trim() + '" is not on the People list, so this could not be saved.');
    },
    // a row to save: the typed name taken out, the person link put in (col: where the page keeps the name)
    async linked(row, col) {
      const c = col || 'person', out = { ...row };
      if (c in out) { out.staff_id = await self.idFor(out[c]); delete out[c]; }
      return out;
    },

    // The six People lists, each as { nameOf, idOf } (training types also carry how often they repeat, in years).
    lists(fresh) { return kept.get('lists', async () => {
      const names = ['job_titles', 'staff_statuses', 'full_part_times', 'training_types', 'document_kinds', 'checklist_statuses'];
      const got = await Promise.all(names.map(n => sb.from(n).select('*')));
      const v = {};
      names.forEach((n, i) => {
        const nameOf = new Map(), idOf = new Map(), years = new Map();
        (must(got[i]) || []).forEach(r => { nameOf.set(r.id, r.name); idOf.set(tidyName(r.name), r.id); if ('repeat_years' in r) years.set(r.id, r.repeat_years == null ? null : Number(r.repeat_years)); });
        v[n] = { nameOf, idOf, years };
      });
      return v;
    }, fresh); },
    // rows with each list word put in beside its link; a training also gets its type's repeat years
    async withWords(rows, pairs) {
      const list = Array.isArray(rows) ? rows : [rows];
      if (!list.some(Boolean)) return rows;
      let v = await self.lists();
      if (list.some(r => r && pairs.some(p => r[p[1]] && !v[p[2]].nameOf.has(r[p[1]])))) v = await self.lists(true);      // a list row added a moment ago
      for (const r of list) {
        if (!r) continue;
        for (const [word, link, name] of pairs) {
          r[word] = (r[link] && v[name].nameOf.get(r[link])) || '';
          if (name === 'training_types') r.recurrence_years = r[link] && v[name].years.has(r[link]) ? v[name].years.get(r[link]) : null;
        }
      }
      return rows;
    },
    // A row to save: each list word taken out, its link put in. A word that is on no list is added by the database for the admin
    // (people_list_row); for anyone else the save stops and says so. ifMissing: the word a new row starts with when it gives none.
    async wordsToLinks(row, pairs, ifMissing) {
      const out = { ...row };
      for (const [word, link, name] of pairs) {
        const has = word in out, w = String(has ? (out[word] == null ? '' : out[word]) : (ifMissing || '')).trim();
        delete out[word];
        if (link in out || (!has && !ifMissing)) continue;
        if (!w) { out[link] = null; continue; }
        let v = await self.lists();
        if (!v[name].idOf.has(tidyName(w))) {
          const id = must(await sb.rpc('people_list_row', { p_list: name, p_word: w }));
          if (!(typeof id === 'string' && id)) throw new Error('"' + w + '" is not on its Settings list, so this could not be saved.');
          v = await self.lists(true);
          if (!v[name].idOf.has(tidyName(w))) v[name].idOf.set(tidyName(w), id);
        }
        out[link] = v[name].idOf.get(tidyName(w));
      }
      return out;
    },
    // A training's repeat years live once, on its training type. A save that gives other years changes the type (the admin's door).
    async trainingYears(typeId, years) {
      if (!typeId || years === undefined) return;
      const want = years === null || years === '' ? null : Number(years), v = await self.lists();
      const had = v.training_types.years.has(typeId) ? v.training_types.years.get(typeId) : null;
      if (want === had || (want !== null && isNaN(want))) return;
      must(await sb.rpc('training_type_set_years', { p_type: typeId, p_years: want }));
      kept.clear();
    },

    // The name a small row shows (a cover, an attendee, a person on an office event): the words kept on the row, or else its person's name.
    async rowName(r) { return String(r.old_words || '').trim() || await self.nameOf(r.staff_id); },
    // The small rows of some parents, grouped by parent: { parent ID: [rows in their order] }.
    async rowsOf(table, parentCol, ids) {
      const by = {};
      for (let i = 0; i < ids.length; i += 200) {
        const rows = must(await sb.from(table).select('*').in(parentCol, ids.slice(i, i + 200)).order('sort_order').order('created_at')) || [];
        rows.forEach(r => { (by[r[parentCol]] = by[r[parentCol]] || []).push(r); });
      }
      return by;
    },
    // the words of some parents' small rows: { parent ID: [names in their order] }
    async rowNames(table, parentCol, ids) {
      const by = await self.rowsOf(table, parentCol, ids), out = {};
      for (const id of Object.keys(by)) { out[id] = []; for (const r of by[id]) { const n = await self.rowName(r); if (n) out[id].push(n); } }
      return out;
    }
  };
  return self;
}
// ===== PEOPLE-LIB · people-lib-04 · makePeopleApi (the database calls) starts: people, roles, cards, My information, Staff records, Coaching =====
// Sittings D and E of the People move (migrations 194 to 200): a person, a list word and a small row are read and saved by their links; the names
// and words the pages show are put in here (people-lib-03d). No typed name or word is read or sent.
export function makePeopleApi(sb) {
  const kept = keptFor(sb);      // lists that rarely change are read once and kept for 10 minutes (people-lib-08; cleared when this tab saves anything)
  const who = peopleLinks(sb), T = PEOPLE_TABLES;
  const coverOf = new Map();      // a one-day cover's ID -> the old row it is the copy of, when it has one (see removeDayChange)
  return {
    links: who,
    // Everyone, each with their dens from their den rows (E1-1 of the People move, migration 181): dens = the names, the main den first;
    // classroom = the main den; denIds = the same dens by ID. The typed den list on the login is no longer read.
    profiles: () => kept.get('profiles', async () => {
      const got = await Promise.all([sb.from(T.logins).select('id, display_name, role, custom_role_id, scope, person_name, phone, contact_email, active, days_view, created_at').order('display_name'),
        sb.from('login_dens').select('login_id, classroom_id, is_main'), sb.from('classrooms').select('id, name')]);
      const people = must(got[0]), rows = must(got[1]), names = {};
      must(got[2]).forEach(c => { names[c.id] = c.name; });
      return people.map(p => { const d = densFromRows(rows.filter(r => r.login_id === p.id), id => names[id]); return { ...p, classroom: d.dens[0] || null, dens: d.dens, denIds: d.denIds }; });
    }, false, true),
    // The dens door (migration 181): the one way a person's dens are saved. denIds: every den they work in (none for someone who sees
    // every den); the first is the main den unless mainId names another. The database refuses a closed den in plain words.
    async setLoginDens(id, denIds, mainId) { must(await sb.rpc('login_set_dens', { p_login: id, p_dens: denIds || [], p_main: mainId || (denIds || [])[0] || null })); },
    areas: () => kept.get('areas', async () => must(await sb.from('access_areas').select('key, label, group_name, kind, status, sort_order').order('sort_order')), false, true),
    roleDefaults: () => kept.get('roleDefaults', async () => must(await sb.from('role_defaults').select('role, area_key, level')), false, true),
    personAccess: async id => must(await sb.from('person_access').select('area_key, level').eq('profile_id', id)),
    // Settings › Roles (migration 065): everyone's own switches for these people, saving a role's pages, and the role's recent changes
    accessOverrides: async ids => ids.length ? must(await sb.from('person_access').select('profile_id, area_key, level').in('profile_id', ids)) : [],
    saveRolePages: async (role, levels) => must(await sb.rpc('save_role_pages', { p_role: role, p_levels: levels })),
    // the recent changes of a built-in role, or of one custom role when customId is given (migration 066)
    roleChangeLog: async (role, limit, customId) => {
      let q = sb.from('role_change_log').select('changed_at, changed_by_name, area_key, old_level, new_level, people');
      q = customId ? q.eq('custom_role_id', customId) : q.eq('role', role);
      return must(await q.order('changed_at', { ascending: false }).limit(limit || 8));
    },
    // custom roles (migration 066): the roles, every role's pages, and making, changing and deleting one (main admin only)
    customRoles: async () => must(await sb.from('custom_roles').select('id, name, base_role, dens').order('name')),
    customRolePages: () => kept.get('customRolePages', async () => must(await sb.from('custom_role_pages').select('role_id, area_key, level')), false, true),
    createCustomRole: async (name, base, dens) => must(await sb.rpc('create_custom_role', { p_name: name, p_base: base, p_dens: dens })),
    saveCustomRole: async (id, name, dens, levels) => must(await sb.rpc('save_custom_role', { p_id: id, p_name: name, p_dens: dens, p_levels: levels })),
    async deleteCustomRole(id) { must(await sb.rpc('delete_custom_role', { p_id: id })); },
    dens: () => kept.get('dens', async () => must(await sb.from('classrooms').select('name').order('sort_order')).map(r => r.name), false, true),
    // the classrooms list with each den's ID and kind (migration 098), for the shared den list (denList in people-lib-02; den move step 4)
    classrooms: () => kept.get('classrooms', async () => must(await sb.from('classrooms').select('id, name, kind, sort_order').order('sort_order')), false, true),
    // The one shared den list every card asks (den move step 4, part 2): the classrooms list as denList (people-lib-02), read at most
    // once in 10 minutes for the whole page (kept for the visit, people-lib-08); denList(true) reads it again now (Settings › Dens does, after every den change). Its `all` is in
    // the Settings order and leaves out a closed den (den move part 6).
    denList: fresh => kept.get('denList', async () => {
      const got = await Promise.all([sb.from('classrooms').select('id, name, kind, sort_order, state, face, color').order('sort_order'), sb.from('den_states').select('*'),
        sb.from('den_state_history').select('classroom_id, state, starts_on, id').order('id'),
        sb.from('shared_spaces').select('id, name, sort_order, retired, classroom_id').order('sort_order')]);      // the shared spaces (Float; migration 168, D3 part 1)
      // the history is only for past weeks: if it can't be read, each den goes by its own state (Site Fix #44) instead of every den showing
      const list = denList(must(got[0]), must(got[1]), got[2] && !got[2].error ? got[2].data : [], must(got[3]));      // each den's state, face and color, and what each state does (migration 106)
      return list;
    }, fresh),
    // whose days a person may see: the names behind the person links
    dayViewers: async id => (await who.withNames(must(await sb.from('day_viewers').select('staff_id').eq('viewer_id', id)), 'shown')).map(r => r.shown).filter(Boolean),
    cards: async () => must(await sb.from('cards').select('key, assigned_to')),
    // who owns each card, with the owner's name (migration 012). Until 012 is run, falls back to the ids alone.
    cardOwners: async () => {
      const r = await sb.rpc('card_owners');
      if (!r.error) return r.data || [];
      return must(await sb.from('cards').select('key, assigned_to')).map(c => ({ key: c.key, assigned_to: c.assigned_to, owner_name: '' }));
    },

    // The signed-in person's own copy of their Staff Tracker information (migration 013), or null if none is linked to them.
    async myInformation() {
      const id = must(await sb.rpc('my_staff_id'));
      if (!id) return null;
      const [staff, tasks, progress, credentials, pdis] = await Promise.all([
        sb.from(T.people).select('*').eq('id', id),
        sb.from('onboarding_tasks').select('*').order('sort_order'),
        sb.from('onboarding_progress').select('*').eq('staff_id', id),
        sb.from('staff_credentials').select('*').eq('staff_id', id),
        sb.from('pdis_records').select('*').eq('staff_id', id),
      ]);
      const rec = must(staff)[0];
      if (!rec) return null;
      return { staff: await this.staffRoomsShown(await who.withWords(rec, STAFF_LISTS)), tasks: must(tasks), progress: await who.withWords(must(progress), CHECKLIST_LIST),
        credentials: await who.withWords(must(credentials), TRAINING_LIST), pdis: must(pdis)[0] || null };
    },
    // Mark one of my own checklist items In progress / Done (migration 014). The database allows only my own, non-admin-only items.
    async setMyTask(taskKey, status, completed) { must(await sb.rpc('set_my_task', { p_task: taskKey, p_status: status, p_completed: completed || null })); },
    // Admin only: checklist items staff marked that nobody has checked yet, with names.
    async staffChecks() {
      const [prog, staff, tasks] = await Promise.all([
        sb.from('onboarding_progress').select('staff_id, task_key, checklist_status_id, date_completed, staff_marked_at, reviewed_at').not('staff_marked_at', 'is', null),
        sb.from(T.people).select('id, first_name, last_name'), sb.from('onboarding_tasks').select('task_key, name')]);
      await this.links.withWords(must(prog), CHECKLIST_LIST);
      const who = {}, what = {};
      must(staff).forEach(s => { who[s.id] = (s.first_name.trim() + ' ' + s.last_name.trim()).trim(); });
      must(tasks).forEach(t => { what[t.task_key] = t.name; });
      const coaches = new Set(await this.coachStaffIds());       // coaches have no onboarding checklist
      return must(prog).filter(p => !coaches.has(p.staff_id) && (!p.reviewed_at || p.reviewed_at < p.staff_marked_at))
        .map(p => ({ staff_id: p.staff_id, name: who[p.staff_id] || '', task: what[p.task_key] || p.task_key, status: p.status, date_completed: p.date_completed, marked_at: p.staff_marked_at }))
        .sort((x, y) => String(y.marked_at).localeCompare(String(x.marked_at)));
    },
    // Admin only: every credential with the person's name and employment status (for the expiring flag on Home).
    async credentialAlerts() {
      const [staff, creds] = await Promise.all([
        sb.from(T.people).select('id, first_name, last_name, staff_status_id'),
        sb.from('staff_credentials').select('staff_id, training_type_id, expiration_date'),
      ]);
      await who.withWords(must(staff), STAFF_LISTS.slice(1, 2)); await who.withWords(must(creds), TRAINING_LIST);
      const coaches = new Set(await this.coachStaffIds());       // coaches have no credential tracking
      const by = {};
      must(staff).forEach(s => { by[s.id] = s; });
      return must(creds).filter(c => by[c.staff_id] && !coaches.has(c.staff_id)).map(c => ({
        name: (by[c.staff_id].first_name.trim() + ' ' + by[c.staff_id].last_name.trim()).trim(),
        employment_status: by[c.staff_id].employment_status, credential_type: c.credential_type, expiration_date: c.expiration_date,
      }));
    },

    // Admin only: the Staff Tracker roster, so a login can be linked to its record on the People tab (migration 013).
    // Throws the database's message if it cannot be read, so the form can say why the picker is missing.
    async staffRecords() {
      const r = await sb.from(T.people).select('id, legacy_id, first_name, last_name, job_title_id, staff_status_id, profile_id, archived');
      if (r.error) throw new Error(r.error.message);
      return (await this.staffShown(await who.withWords(r.data || [], STAFF_LISTS.slice(0, 2)))).slice().sort((a, b) =>
        (a.last_name || '').localeCompare(b.last_name || '') || (a.first_name || '').localeCompare(b.first_name || ''));
    },
    // One person, one record (sitting A of the People move, migrations 184 and 185): an archived person and a sub are staff records too, but they
    // are not on the Staff records screen or in the Edit Person picker. A sub is known by the sub's own link to its record, never by a word.
    async staffShown(rows) {
      let subs = []; try { subs = must(await sb.from('subs').select('staff_id')) || []; } catch (e) { /* the subs then show until the list can be read */ }
      const out = new Set(subs.map(s => s.staff_id).filter(Boolean));
      return rows.filter(r => !r.archived && !out.has(r.id));
    },
    // ---- the Staff records screen (admin only; migration 013's tables, where only the admin can write) ----
    // The database hands back at most 1000 rows a request, and the checklist alone is more than that, so read in pages (ordered by something unique, so no row is skipped or repeated).
    async staffAdminLoad() {
      const pages = async (table, order) => {
        let all = [];
        for (let from = 0; ; from += 1000) {
          let q = sb.from(table).select('*');
          [].concat(order || []).forEach(o => { q = q.order(o); });
          const rows = must(await q.range(from, from + 999)) || [];
          all = all.concat(rows);
          if (rows.length < 1000) return all;
        }
      };
      const [staff, tasks, progress, credentials, pdis] = await Promise.all([
        pages(T.people, 'legacy_id'), pages('onboarding_tasks', ['sort_order', 'task_key']), pages('onboarding_progress', ['staff_id', 'task_key']),
        pages('staff_credentials', 'id'), pages('pdis_records', 'staff_id')]);
      await who.withWords(staff, STAFF_LISTS); await who.withWords(progress, CHECKLIST_LIST); await who.withWords(credentials, TRAINING_LIST);
      const coachIds = await this.coachStaffIds();       // coaches: no checklist, credentials, PDIS or onboarding documents
      return { staff: await this.staffRoomsShown(await this.staffShown(staff)), tasks, progress, credentials, pdis, coachIds };
    },
    // H2 (Dec 8, 2026): a staff record keeps its room by den link only (migration 137 dropped the typed room). The page's "room" is the den's name:
    // shown from the dens list by the link, and saved as the link of the first den named (the schedule's "Office" is Administration).
    // D3 part 1 (migration 168): the room is the den link or the shared space link; Float saves as the shared space link, with no den link.
    async staffRoomsShown(rows) {
      let list = null; try { list = await this.denList(); } catch (e) { /* the room is then blank until the list can be read */ }
      const one = r => { if (r && list) r.room = list.placeName(r) || ''; return r; };
      return Array.isArray(rows) ? rows.map(one) : one(rows);
    },
    async staffRoomLink(obj) {
      if (!obj || !('room' in obj)) return obj;
      const out = { ...obj }, first = String(out.room || '').split(',')[0].trim(); delete out.room;
      if (!first) { out.classroom_id = null; out.shared_space_id = null; return out; }
      const list = await this.denList(), link = list ? list.linkOf(first.toLowerCase() === 'office' ? 'Administration' : first) : null;
      if (!link || (!link.classroom_id && !link.shared_space_id)) throw new Error('"' + first + '" is not on the dens list (Settings > Dens), so it cannot be saved as a room.');
      return Object.assign(out, link);
    },
    // The People lists: a saved word (job title, staff status, full or part time, training type, kind of paper, checklist status) is sent as the
    // link to its row in its Settings list, never as the word (people-lib-03d).
    async saveStaffRecord(id, patch) { must(await sb.from(T.people).update({ ...(await who.wordsToLinks(await this.staffRoomLink(patch), STAFF_LISTS)), updated_at: new Date().toISOString() }).eq('id', id)); },
    async addStaffRecord(rec) {
      const legacy = 'W' + Date.now().toString(36).toUpperCase();     // the Staff Tracker's ids look like S006; new people made here start with W
      const made = must(await sb.from(T.people).insert({ ...(await who.wordsToLinks(await this.staffRoomLink(rec), STAFF_LISTS)), legacy_id: legacy }).select().single());
      return this.staffRoomsShown(await who.withWords(made, STAFF_LISTS));
    },
    // a training: its type is a link; how often it repeats lives on the training type (a change here changes the type, for every training of it)
    async saveCredential(c) {
      const { id, recurrence_years: years, ...typed } = c, fields = await who.wordsToLinks(typed, TRAINING_LIST);
      const saved = id ? (must(await sb.from('staff_credentials').update(fields).eq('id', id)), { id, ...fields }) : must(await sb.from('staff_credentials').insert(fields).select().single());
      if ('recurrence_years' in c) await who.trainingYears(saved.training_type_id, years);
      return who.withWords(saved, TRAINING_LIST);
    },
    async deleteCredential(id) { must(await sb.from('staff_credentials').delete().eq('id', id)); },
    async saveProgress(row) { must(await sb.from('onboarding_progress').upsert(await who.wordsToLinks(row, CHECKLIST_LIST), { onConflict: 'staff_id,task_key' })); },
    // the master list of onboarding tasks (admin only)
    async saveTask(t) { must(await sb.from('onboarding_tasks').upsert(t, { onConflict: 'task_key' })); },
    async deleteTask(key) { must(await sb.from('onboarding_tasks').delete().eq('task_key', key)); },
    async setTaskOrder(pairs) { for (const p of pairs) must(await sb.from('onboarding_tasks').update({ sort_order: p.sort_order }).eq('task_key', p.task_key)); },
    // put tasks on people's checklists; ones they already have are left alone
    async addProgressRows(rows) {
      const made = []; for (const r of rows) made.push(await who.wordsToLinks(r, CHECKLIST_LIST, 'Not Started'));      // a new checklist item starts as Not Started
      rows = made;
      for (let i = 0; i < rows.length; i += 400) must(await sb.from('onboarding_progress').upsert(rows.slice(i, i + 400), { onConflict: 'staff_id,task_key', ignoreDuplicates: true }));
    },
    async deleteProgress(staffId, taskKey) { must(await sb.from('onboarding_progress').delete().eq('staff_id', staffId).eq('task_key', taskKey)); },
    async savePdis(row) { must(await sb.from('pdis_records').upsert(row, { onConflict: 'staff_id' })); },

    // ---- Coaching card / My coaching (migration 015). The database hands back only the dens this person may see. ----
    async coachingLoad() {
      const [goals, links, comments, sessions, meta, actions, items] = await Promise.all([
        sb.from('coaching_goals').select('*'),
        sb.from('coaching_links').select('*').order('created_at'),
        sb.from('coaching_comments').select('*').order('created_at'),
        sb.from('coaching_sessions').select('*').order('session_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }),
        sb.from('coaching_plan_meta').select('*'),
        sb.from('coaching_plan_actions').select('*').order('sort_order').order('created_at'),
        sb.from('coaching_plan_items').select('*').order('sort_order').order('created_at'),
      ]);
      // the Classroom checklist (migration 036); until that has been run these come back empty and the page says so
      const [cl, cs, cc] = await Promise.all([
        sb.from('coaching_checklist').select('*').order('created_at'),
        sb.from('coaching_checklist_subtasks').select('*').order('sort_order').order('created_at'),
        sb.from('coaching_checklist_comments').select('*').order('created_at'),
      ]);
      const checklistReady = !cl.error && !cs.error && !cc.error;
      // who came to each visit: the names behind its attendee rows, in their order
      const came = await who.rowNames('coaching_attendees', 'coaching_session_id', must(sessions).map(s => s.id));
      must(sessions).forEach(s => { s.attendees = (came[s.id] || []).join(', '); });
      return { goals: must(goals), links: must(links), comments: must(comments), sessions: must(sessions), meta: must(meta), actions: must(actions), items: must(items),
        checklist: checklistReady ? cl.data : [], checkSubs: checklistReady ? cs.data : [], checkComments: checklistReady ? cc.data : [], checklistReady };
    },
    // a den's goal and the work plan's top line: one row per den, saved "add or replace by den link" (migration 103; den move step 4,
    // part 4), so a renamed den keeps its one row. Only the link is sent (stop sending names, Dec 7, 2026). Only when the page has no link for the den
    // (the shared den list could not be read) is it saved by den name, as before.
    // H2 (Dec 8, 2026): a coaching goal and plan are kept by the den's link only (migration 137 dropped the typed name)
    async saveCoachingGoal(classroom, goal, classroomId) {
      if (!classroomId) throw new Error('"' + (classroom || 'This den') + '" has no den link, so its goal could not be saved.');
      must(await sb.from('coaching_goals').upsert({ classroom_id: classroomId, goal, updated_at: new Date().toISOString() }, { onConflict: 'classroom_id' }));
    },
    async saveCoachingPlanMeta(row) {
      if (!row || !row.classroom_id) throw new Error('This plan has no den link, so it could not be saved.');
      const { classroom, ...rest } = row;
      must(await sb.from('coaching_plan_meta').upsert({ ...rest, updated_at: new Date().toISOString() }, { onConflict: 'classroom_id' }));
    },
    // one call per kind of thing: no id = add it, an id = change it
    // a coaching visit's attendees are rows: the words go through the database's door (coaching_set_attendees), never into the visit itself
    async saveCoachingRow(table, row) {
      const { id, ...fields } = row, words = table === 'coaching_sessions' && 'attendees' in fields ? String(fields.attendees || '') : null;
      if (words !== null) delete fields.attendees;
      const saved = id ? ((Object.keys(fields).length ? must(await sb.from(table).update(fields).eq('id', id)) : null), { id, ...fields }) : must(await sb.from(table).insert(fields).select().single());
      if (words !== null) { must(await sb.rpc('coaching_set_attendees', { p_session: saved.id, p_words: words })); saved.attendees = words.trim(); }
      return saved;
    },
    async deleteCoachingRow(table, id) { must(await sb.from(table).delete().eq('id', id)); },

// ===== PEOPLE-LIB · people-lib-05 · database calls: documents, Schedules, shift requests, Gear, Partners, Delegation =====
    // ---- Stored documents (migration 016). Files go to private buckets and are opened through short-lived links. ----
    // A person's staff files (the database hands back only what this person may see; no id = everyone's, for the admin).
    async staffDocuments(staffId) {
      let q = sb.from('staff_documents').select('*').order('created_at', { ascending: false });
      if (staffId) q = q.eq('staff_id', staffId);
      return who.withWords(must(await q), PAPER_LIST);      // each paper's kind, from its link to the kinds list
    },
    // Upload a file and record whose it is. If the record cannot be saved, the file is taken out again.
    async addStaffDocument(d) {
      const bad = fileProblem(d.file, 'staff-documents'); if (bad) throw new Error(bad);
      const path = d.staffId + '/' + newId() + '-' + storedName(d.file.name);
      const up = await sb.storage.from('staff-documents').upload(path, d.file, { contentType: fileType(d.file), upsert: false });
      if (up.error) throw new Error(up.error.message);
      const row = { staff_id: d.staffId, kind: d.kind || 'other', title: String(d.title || '').trim() || d.file.name, credential_id: d.credentialId || null,
        task_key: d.taskKey || null, file_name: d.file.name, content_type: fileType(d.file), size_bytes: d.file.size, storage_path: path, uploaded_by_name: d.byName || '' };
      let ins;
      try { ins = await sb.from('staff_documents').insert(await who.wordsToLinks(row, PAPER_LIST)).select().single(); } catch (e) { ins = { error: e }; }
      if (ins.error) { try { await sb.storage.from('staff-documents').remove([path]); } catch (e) { /* nothing more to do */ } throw new Error(ins.error.message); }
      return who.withWords(ins.data, PAPER_LIST);
    },
    async saveStaffDocument(id, patch) { must(await sb.from('staff_documents').update(await who.wordsToLinks(patch, PAPER_LIST)).eq('id', id)); },
    async deleteStaffDocument(doc) {
      must(await sb.from('staff_documents').delete().eq('id', doc.id));
      try { await sb.storage.from('staff-documents').remove([doc.storage_path]); } catch (e) { /* the record is gone; a stray file is harmless */ }
    },
    // A link that opens a stored file for two minutes.
    async fileLink(bucket, path) {
      const r = await sb.storage.from(bucket).createSignedUrl(path, 120);
      if (r.error) throw new Error(r.error.message);
      return r.data.signedUrl;
    },
    // A file for a coaching session, kept in the den's folder: the folder is the den's ID (den move step 4, part 3; migration 102
    // lets a person reach only the folders of their own dens). Returns what to save on the session.
    async addCoachingFile(folder, file) {
      const bad = fileProblem(file, 'coaching-files'); if (bad) throw new Error(bad);
      const path = folder + '/' + newId() + '-' + storedName(file.name);
      const up = await sb.storage.from('coaching-files').upload(path, file, { contentType: fileType(file), upsert: false });
      if (up.error) throw new Error(up.error.message);
      return { attachment_path: path, attachment_name: file.name, attachment_url: '' };
    },
    async removeCoachingFile(path) { if (path) { try { await sb.storage.from('coaching-files').remove([path]); } catch (e) { /* a stray file is harmless */ } } },

    // ---- Schedules (migration 017) ----
    async shiftTypes() { return must(await sb.from('shift_types').select('shift, start_time, end_time, lunch_minutes').order('shift')); },
    async saveShiftType(shift, patch) { must(await sb.from('shift_types').update({ ...patch, updated_at: new Date().toISOString() }).eq('shift', shift)); },
    // A shift, a shift request and a one-day change keep their person by link (sittings D and E of the People move). The page's "person" is the
    // person's name: put in from the link when read, and turned back into the link when saved (a name that is nobody stops the save).
    async shifts() { return who.withNames(must(await sb.from('staff_shifts').select('*').order('start_date'))); },
    // no id = add it, an id = change it
    async saveShift(row) {
      const { id, ...rest } = row, fields = await who.linked(rest);
      const saved = id ? (must(await sb.from('staff_shifts').update(fields).eq('id', id)), { id, ...fields }) : must(await sb.from('staff_shifts').insert(fields).select().single());
      return who.withNames(saved);
    },
    async deleteShift(id) { must(await sb.from('staff_shifts').delete().eq('id', id)); },
    // ---- Changes for one day only (migration 086): move / hours / cover, from a date on (Timecards/Schedules › Change ▾) ----
    // A one-day move and one-day hours live in the one-day changes table. A one-day cover lives among the late and early changes, as the kind
    // "cover" (sitting B; the old copy goes with migration 198). The pages get both as one list, in the one-day change's shape.
    async dayChanges(from) {
      const [own, cov] = await Promise.all([sb.from('staff_day_changes').select('*').gte('change_date', from).order('change_date'),
        sb.from('schedule_changes').select('*').eq('change_type', 'cover').gte('change_date', from).order('change_date')]);
      const covers = must(cov).map(c => { if (c.day_change_id) coverOf.set(c.id, c.day_change_id); return { id: c.id, change_date: c.change_date, kind: 'cover', slot: c.slot || '', start_time: c.arrival_time, end_time: c.departure_time,
        shift_id: null, note: c.notes || '', created_by: c.created_by, created_at: c.created_at, classroom_id: c.classroom_id, shared_space_id: c.shared_space_id, staff_id: c.staff_id }; });
      const all = must(own).filter(d => d.kind !== 'cover').concat(covers).sort((x, y) => String(x.change_date).localeCompare(String(y.change_date)));
      return who.withNames(all);
    },
    async addDayChange(row) {
      const r = await who.linked(row);
      if (r.kind !== 'cover') return who.withNames(must(await sb.from('staff_day_changes').insert(r).select().single()));
      const c = must(await sb.from('schedule_changes').insert({ staff_id: r.staff_id, change_date: r.change_date, change_type: 'cover', slot: r.slot || '', arrival_time: r.start_time || null,
        departure_time: r.end_time || null, notes: r.note || '', classroom_id: r.classroom_id || null, shared_space_id: r.shared_space_id || null, approved: true }).select().single());
      return who.withNames({ id: c.id, change_date: c.change_date, kind: 'cover', slot: c.slot || '', start_time: c.arrival_time, end_time: c.departure_time, shift_id: null, note: c.notes || '',
        created_by: c.created_by, created_at: c.created_at, classroom_id: c.classroom_id, shared_space_id: c.shared_space_id, staff_id: c.staff_id });
    },
    // A one-day cover that is still the copy of an old row is removed through that row (its copy goes with it); any other cover is removed where
    // it lives, among the late and early changes; a move or hours in the one-day changes table.
    async removeDayChange(id) {
      if (coverOf.has(id)) { must(await sb.from('staff_day_changes').delete().eq('id', coverOf.get(id))); coverOf.delete(id); return; }
      const gone = must(await sb.from('staff_day_changes').delete().eq('id', id).select('id'));
      if (!gone || !gone.length) must(await sb.from('schedule_changes').delete().eq('id', id).eq('change_type', 'cover'));
    },
    // ---- Staff calendar requests (migration 088): entries waiting for an admin's OK, from a date on; Approve; tools/tracker-calendar-requests.js ----
    // a waiting entry's den is read through its den link (or its shared space link); an entry for several dens through its den rows, in their order
    async waitingEntries(from) {
      const rows = must(await sb.from('week_entries').select('id, task_id, entry_date, classroom_id, shared_space_id, title, notes').eq('waiting', true).gte('entry_date', from).order('entry_date'));
      let list = null; try { list = await this.denList(); } catch (e) { /* the den is then blank until the list can be read */ }
      const many = rows.filter(r => !r.classroom_id && !r.shared_space_id).map(r => r.id);
      const dens = list && many.length ? await who.rowsOf('week_entry_dens', 'week_entry_id', many) : {};
      return rows.map(r => ({ ...r, classroom: (list && (list.placeName(r) || (dens[r.id] || []).map(d => list.placeName(d)).filter(Boolean).join(', '))) || '' }));
    },
    async approveEntry(id) { must(await sb.from('week_entries').update({ waiting: false }).eq('id', id)); },
    // ---- Shift requests (migration 019) ----
    async shiftRequests() { return who.withNames(must(await sb.from('shift_requests').select('*').order('created_at', { ascending: false }))); },
    async requestShift(row) { return who.withNames(must(await sb.from('shift_requests').insert(await who.linked(row)).select().single())); },
    // status 'approved' (the database adds the shift to the schedule) or 'declined'
    async decideShiftRequest(id, status) { must(await sb.from('shift_requests').update({ status }).eq('id', id)); },
    async cancelShiftRequest(id) { must(await sb.from('shift_requests').delete().eq('id', id)); },
    // ---- Gear (migration 020) ----
    async gearBudgets() { return must(await sb.from('gear_budgets').select('*').order('name')); },
    // no id = add it, an id = change it. A budget is never deleted (DB 28): Retire saves active = false, Bring Back saves active = true.
    async saveGearBudget(row) {
      const { id, ...fields } = row;
      if (id) { must(await sb.from('gear_budgets').update(fields).eq('id', id)); return { id, ...fields }; }
      return must(await sb.from('gear_budgets').insert(fields).select().single());
    },
    async gearOrders() { return must(await sb.from('gear_orders').select('*').order('order_date', { ascending: false })); },
    async saveGearOrder(row) {
      const { id, ...fields } = row;
      if (id) { must(await sb.from('gear_orders').update(fields).eq('id', id)); return { id, ...fields }; }
      return must(await sb.from('gear_orders').insert(fields).select().single());
    },
    async deleteGearOrder(id) { must(await sb.from('gear_orders').delete().eq('id', id)); },
    // One person, one record (sitting A of the People move, migration 184): tie this login to another staff record, through the database's
    // door (person_set_login). A login always has one, so there is no "none": the record it had stays as a person with no login.
    async linkStaffRecord(profileId, staffId) {
      if (!staffId) throw new Error('A person always has a staff record. Pick one.');
      must(await sb.rpc('person_set_login', { p_staff: staffId, p_login: profileId }));
    },
    async updateProfile(id, patch) { must(await sb.from(T.logins).update(patch).eq('id', id)); },
    async saveAccess(id, changes) {
      if (changes.set.length) must(await sb.from('person_access').upsert(changes.set.map(r => ({ profile_id: id, ...r })), { onConflict: 'profile_id,area_key' }));
      if (changes.clear.length) must(await sb.from('person_access').delete().eq('profile_id', id).in('area_key', changes.clear));
    },
    async saveDayViewers(id, names) {
      const rows = []; for (const n of names) rows.push({ viewer_id: id, staff_id: await who.idFor(n) });      // found first, so nothing is removed when a name is nobody
      must(await sb.from('day_viewers').delete().eq('viewer_id', id));
      if (rows.length) must(await sb.from('day_viewers').insert(rows));
    },
    // Cards made from projects (migration 023): their rows in the list of switchable areas (key "pc_...") with the project's description
    projectCards: async () => {
      const [areas, cards] = await Promise.all([sb.from('access_areas').select('key, label, sort_order').like('key', 'pc_%').order('sort_order'), sb.from('cards').select('key, notes, assigned_to')]);
      const by = {}; must(cards).forEach(c => { by[c.key] = c; });
      return must(areas).filter(a => String(a.key).startsWith('pc_')).map(a => ({ key: a.key, label: a.label, notes: (by[a.key] && by[a.key].notes) || '', assigned_to: (by[a.key] && by[a.key].assigned_to) || null }));
    },
    // ---- Partners (migration 028) ----
    // false until migration 028 has been run
    partnersReady: async () => !(await sb.from('partners').select('id').limit(1)).error,
    partners: async () => must(await sb.from('partners').select('*').order('sort_order').order('name')),
    async addPartner(name, sortOrder) { return must(await sb.from('partners').insert({ name: String(name).trim(), sort_order: sortOrder || 0 }).select().single()); },
    async renamePartner(id, name) { must(await sb.from('partners').update({ name: String(name).trim() }).eq('id', id)); },
    async deletePartner(id) { must(await sb.from('partners').delete().eq('id', id)); },
    partnerTags: async () => must(await sb.from('partner_tags').select('*').order('tagged_at')),
    async tagItem(partnerId, kind, itemId) { return must(await sb.from('partner_tags').insert({ partner_id: partnerId, item_kind: kind, item_id: itemId }).select().single()); },
    async untagItem(tagId) { must(await sb.from('partner_tags').delete().eq('id', tagId)); },
    // The tagged items of each kind, read through the item's own table (so what a person may see is still decided there).
    // wanted = { kind: [ids] } -> { kind: { id: item } }
    async partnerItemsById(wanted) {
      const out = {};
      for (const kind of Object.keys(wanted)) {
        const ids = [...new Set(wanted[kind])]; out[kind] = {};
        if (!PARTNER_KINDS[kind] || !ids.length) continue;
        const rows = must(await sb.from(PARTNER_KINDS[kind].table).select(PARTNER_KINDS[kind].columns).in('id', ids));
        rows.forEach(r => { out[kind][r.id] = partnerItem(kind, r); });
      }
      return out;
    },
    // Recent items of one kind to pick from when tagging (newest first), optionally narrowed by a word in the shown text.
    async partnerPickList(kind, text) {
      const k = PARTNER_KINDS[kind]; if (!k) return [];
      const rows = must(await sb.from(k.table).select(k.columns).order(k.dateColumn, { ascending: false, nullsFirst: false }).limit(200));
      const want = String(text || '').trim().toLowerCase();
      return rows.map(r => partnerItem(kind, r)).filter(it => !want || [it.title, it.who, it.status, it.date].join(' ').toLowerCase().includes(want)).slice(0, 40);
    },
    // ---- Delegation (migration 031) ----
    // false until migration 031 has been run
    delegationsReady: async () => !(await sb.from('delegations').select('id').limit(1)).error,
    // every row this person may see (the giver and the main admin see what they handed out, the receiver sees what was handed to them)
    // who handed it over and who it went to are links to the two people; their names are put in here from the links
    async delegationNames(rows) {
      for (const r of Array.isArray(rows) ? rows : [rows]) if (r) { r.from_name = await who.nameOf(r.from_staff_id); r.to_name = await who.nameOf(r.to_staff_id); }
      return rows;
    },
    async delegations() { return this.delegationNames(must(await sb.from('delegations').select('*').order('created_at', { ascending: false }))); },
    // the main admin hands a piece of work to an admin assistant
    async handOver(w) {
      return this.delegationNames(must(await sb.from('delegations').insert({
        title: String(w.title || '').trim(), note: String(w.note || '').trim(), due_date: w.dueDate || null,
        link_kind: w.linkKind || '', link_name: w.linkKind ? String(w.linkName || '').trim() : '', to_id: w.toId,
      }).select().single()));
    },
    // status 'open' | 'done' | 'handed_back' (handing back needs a reason)
    async setDelegationStatus(id, status, reason) {
      must(await sb.from('delegations').update({ status, back_reason: status === 'handed_back' ? String(reason || '').trim() : '' }).eq('id', id));
    },
    // the giver hands the work to someone else: it re-opens
    async reassignDelegation(id, toId) { must(await sb.from('delegations').update({ to_id: toId }).eq('id', id)); },
    async takeBackDelegation(id) { must(await sb.from('delegations').delete().eq('id', id)); },
// ===== PEOPLE-LIB · people-lib-06 · database calls: Family bills (fees, tags, children, rates, CCCAP) =====
    // ---- Family bills (migration 024; admin only) ----
    // false until migration 024 (the family bills tables) has been run
    billingReady: async () => !(await sb.from('billing_profiles').select('id').limit(1)).error,
    // H2 (Dec 8, 2026): a billing record's den is the link only; its `room` is the den's name read from the dens list by that link
    async billingRoomsShown(rows) {
      let list = null; try { list = await this.denList(); } catch (e) { /* the room is then blank until the list can be read */ }
      // C5c (Dec 2026): the same for a record's CCCAP county: `cccap_county` is the county's name read from the Counties list by the record's link (county_id).
      // C5c part 2 (migration 158): only by the link. The typed county on the record is a frozen old copy and is never shown; no link means no county.
      let county = null; const cs = await sb.from('counties').select('id, name'); if (!cs.error && Array.isArray(cs.data)) { county = {}; cs.data.forEach(c => { county[c.id] = c.name; }); }
      const one = r => { if (r && list) r.room = list.nameOf(r.classroom_id) || ''; if (r && county) r.cccap_county = r.county_id ? (county[r.county_id] || '') : ''; return r; };
      return Array.isArray(rows) ? rows.map(one) : one(rows);
    },
    async billingProfiles() { return this.billingShown(must(await sb.from('billing_profiles').select('*').order('child_last').order('child_first'))); },
    // ---- B6b part 1 (migration 161): a child's own billing weekdays are read from their ROWS (billing_custom_days), always Monday to Friday in order ----
    // Every record is SHOWN with its live rows under the old name (custom_days), so the pages and the billing math read the rows in this one place.
    // The list on the record is an old copy, kept in step by the door until B9a, and is never shown. If the rows cannot be read, nothing is worked
    // out: the load stops and the card says why (Liz, Dec 14, 2026). There is no falling back to the old list.
    async billingCustomDaysShown(rows) {
      const list = (Array.isArray(rows) ? rows : [rows]).filter(Boolean); if (!list.length) return rows;
      let q = sb.from('billing_custom_days').select('profile_id, weekday').eq('retired', false); if (!Array.isArray(rows)) q = q.eq('profile_id', rows.id);
      const got = await q;
      if (got.error || !Array.isArray(got.data)) throw new Error(CUSTOM_DAYS_NOT_READ);
      const by = {}; got.data.forEach(d => { (by[d.profile_id] = by[d.profile_id] || []).push(Number(d.weekday)); });
      list.forEach(r => { r.custom_days = (by[r.id] || []).sort((a, b) => a - b); });
      return rows;
    },
    // the custom billing days door (admin only): the rows and the old list on the record are written in one step; no bill. Returns the days as saved.
    async customDaysDoor(profileId, days) { return must(await sb.rpc('billing_save_custom_days', { p_profile: profileId, p_days: (days || []).map(Number) })) || []; },
    // ---- B5b part 1 (migration 159): Pays By, Recurring payment, New family and the Registration Fee choice belong to the FAMILY ----
    // The family's row holds the four facts (migration 129). A Family Bills record that has a family SHOWS its family's facts under the record's
    // own names (payment_method, new_family, registration_fee_choice) plus recurring_payment, marked facts_from_family: the pages and the
    // billing math read the family in this one place. A record with no family keeps reading its own. The record's own columns and the
    // Recurring payment tag are old copies; the family door keeps them in step until B5b part 2 and B9.
    async billingFamilyFactsShown(rows) {
      const list = (Array.isArray(rows) ? rows : [rows]).filter(r => r && r.family_id); if (!list.length) return rows;
      const [fs, ms] = await Promise.all([sb.from('families').select('id, pays_by_id, recurring_payment, new_family, registration_fee_choice'), sb.from('pays_by_methods').select('id, key')]);
      if (fs.error || ms.error || !Array.isArray(fs.data) || !Array.isArray(ms.data)) return rows;          // the facts are then the record's own until the lists can be read
      const word = {}, fam = {}; ms.data.forEach(m => { word[m.id] = m.key; }); fs.data.forEach(f => { fam[f.id] = f; });
      list.forEach(r => {
        const f = fam[r.family_id]; if (!f || !('new_family' in f)) return;
        r.payment_method = f.pays_by_id ? (word[f.pays_by_id] || '') : ''; r.new_family = !!f.new_family; r.registration_fee_choice = f.registration_fee_choice || '';
        r.recurring_payment = !!f.recurring_payment; r.facts_from_family = true;
      });
      return rows;
    },
    // the family door (admin only): only the facts given are written, on the family and on the old copies of every record of the family, in one step; no bill
    async familyFactsDoor(familyId, facts) {
      const v = facts || {}, f = {};
      if ('payment_method' in v) {
        const w = String(v.payment_method || ''), m = w ? must(await sb.from('pays_by_methods').select('id, key')).find(x => x.key === w) : null;
        if (w && !m) throw new Error('"' + w + '" is not on the Pays By list (Settings), so it cannot be saved.');
        f.pays_by_id = m ? m.id : null;
      }
      if ('recurring_payment' in v) f.recurring_payment = !!v.recurring_payment;
      if ('new_family' in v) f.new_family = !!v.new_family;
      if ('registration_fee_choice' in v) f.registration_fee_choice = v.registration_fee_choice || '';
      return Object.keys(f).length ? must(await sb.rpc('family_save_billing_facts', { p_family: familyId, p_facts: f })) : null;
    },
    async saveFamilyFacts(familyId, facts) { await this.markBillingEdited(); return this.familyFactsDoor(familyId, facts); },
    // the four facts as a family shows them today (null when it cannot be read)
    async familyFactsOf(familyId) {
      const r = await this.billingFamilyFactsShown({ family_id: familyId });
      return r.facts_from_family ? { payment_method: r.payment_method, new_family: r.new_family, registration_fee_choice: r.registration_fee_choice, recurring_payment: r.recurring_payment } : null;
    },
    billingFamilies: async () => must(await sb.from('families').select('id, parent_first, parent_last')),
    // B8b part 1 (Dec 15, 2026): closed days are the School Calendar rows (Settings) that are not retired and whose kind "closes the center"
    // (the Calendar Kinds list's yes/no column, never the kind's name). The old list kept on Family Bills (billing_closures) is no longer read.
    billingRates: async () => {
      const [rateCards, counties, upk, settings, calKinds, cal, rules, rateRows, terms, rateTypes, ageGroups] = await Promise.all([
        sb.from('billing_rate_cards').select('*').order('sort_order'), sb.from('counties').select('*').order('sort_order').order('name'),
        sb.from('billing_upk_rates').select('*').order('org').order('tier').order('program'), sb.from('billing_settings').select('key, value').order('key'),
        sb.from('calendar_kinds').select('id, key, closes_center'),
        sb.from('special_days').select('day_date, title, kind_id').eq('retired', false).order('day_date'),
        sb.from('billing_rules').select('*').order('sort_order'),
        // C5c: a county's rates are read from the County Rates rows by the county's hidden ID (the old plans table and the first rates table are not read)
        sb.from('billing_cccap_county_rates').select('*').eq('retired', false).order('starts', { ascending: false }), sb.from('billing_cccap_terms').select('*'),
        sb.from('cccap_rate_types').select('*').order('sort_order'), sb.from('cccap_age_groups').select('*').order('sort_order')]);
      const hasRules = !rules.error, closing = {}; must(calKinds).forEach(k => { if (k.closes_center) closing[k.id] = k.key; });
      const items = must(cal).filter(r => closing[r.kind_id]).map(r => ({ date: String(r.day_date).slice(0, 10), title: r.title || '', type: closing[r.kind_id] }));
      const closures = [...new Set(items.map(i => i.date))].sort();
      const cs = must(counties), nameOf = {}, keyOf = {}; cs.forEach(c => { nameOf[c.id] = c.name; keyOf[c.id] = c.key; });
      const types = must(rateTypes), groups = must(ageGroups), typeOf = {}, groupOf = {}; types.forEach(t => { typeOf[t.id] = t; }); groups.forEach(g => { groupOf[g.id] = g; });
      // one plan = the four rows of one county, rate type, tier and start date, shown as the page's one line with four daily rates
      const byPlan = {};
      must(rateRows).forEach(x => {
        const starts = String(x.starts).slice(0, 10), id = [x.county_id, x.rate_type_id, x.tier, starts].join('|'), g = groupOf[x.age_group_id];
        const p = byPlan[id] = byPlan[id] || { id, county_id: x.county_id, county: nameOf[x.county_id] || '', rate_type_id: x.rate_type_id, rate_type: (typeOf[x.rate_type_id] || {}).name || '', tier: x.tier, starts, plan_url: x.plan_url || '' };
        if (g) p[g.key + '_rate'] = Number(x.daily_rate);
      });
      const cccapPlans = Object.values(byPlan).sort((a, b) => (a.county < b.county ? -1 : a.county > b.county ? 1 : a.starts < b.starts ? 1 : a.starts > b.starts ? -1 : 0));
      // what each county pays: the county's name and county_key (the Counties list's own stored word, the agreement reminder's key) are read from the list by the
      // row's link (C5c part 2, migration 158: the typed county beside the row is a frozen old copy and is not read)
      const cccapTerms = must(terms).map(t => ({ ...t, county_key: keyOf[t.county_id] || '', county: nameOf[t.county_id] || '' })).sort((a, b) => (a.county < b.county ? -1 : 1));
      return { rateCards: must(rateCards), counties: cs, cccapRateTypes: types, upk: must(upk), settings: must(settings), closures, closureItems: items, rules: hasRules ? rules.data : [], cccapPlans, cccapTerms };
    },
    // ---- Family bills, tags and rules (migration 038; admin only) ----
    billingTagDefs: async () => must(await sb.from('billing_tag_defs').select('*').order('sort_order').order('name')),
    billingProfileTags: async () => must(await sb.from('billing_profile_tags').select('*')),
    // a new tag (id null) or a changed one. Only a name, wording, colour and "how long" are free; a rule is chosen from the list
    async saveTagDef(id, v) {
      const row = { name: String(v.name || '').trim(), usually: v.usually || 'month', color: v.color === 'orange' ? 'orange' : 'blue', does_text: String(v.does_text || '').trim(),
        how_long: String(v.how_long || '').trim(), rule: v.rule || '' };
      if (!row.name) throw new Error('A tag needs a name.');
      return id ? must(await sb.from('billing_tag_defs').update(row).eq('id', id).select('*').single())
        : must(await sb.from('billing_tag_defs').insert({ ...row, added_by: v.added_by || 'You', manual: true, system: false }).select('*').single());
    },
    async retireTagDef(id, retired) { must(await sb.from('billing_tag_defs').update({ retired: retired !== false }).eq('id', id)); },
    // puts a tag on a child: scope 'month' (this month only; monthKey), 'every' (every month) or 'until' (untilDate)
    async addProfileTag(profileId, tagId, o) {
      const { scope, monthKey, untilDate, note, amount, staffName } = o || {};
      const row = { profile_id: profileId, tag_id: tagId, scope: scope || 'every', month_key: scope === 'month' ? monthKey : null, until_date: scope === 'until' ? untilDate || null : null, note: note || '', source: 'manual' };
      if (amount !== undefined && amount !== null) { row.amount = Number(amount); row.staff_name = String(staffName || ''); }          // the Staff child discount (migration 059)
      return must(await sb.from('billing_profile_tags').insert(row).select('*').single());
    },
    async removeProfileTag(id) { must(await sb.from('billing_profile_tags').delete().eq('id', id)); },
    // a tag that ends: the day it stops (Recurring payment stays until you give it an end date)
    async endProfileTag(id, untilDate) { must(await sb.from('billing_profile_tags').update({ scope: 'until', month_key: null, until_date: untilDate }).eq('id', id)); },
    async saveRule(key, patch) {
      const row = {}; if ('enabled' in patch) row.enabled = !!patch.enabled; if ('months' in patch) row.months = (patch.months || []).map(Number);
      must(await sb.from('billing_rules').update(row).eq('key', key));
    },
    // the late pick-ups (school year to date) and drop-ins logged on My kids, each with its child link (kid_id); the typed name only when there is no link (A8)
    async billingLogged(monthKey) {
      const y = Number(monthKey.slice(0, 4)), m = Number(monthKey.slice(5, 7)), sy = (m >= 9 ? y : y - 1) + '-09-01';
      const next = m === 12 ? (y + 1) + '-01-01' : y + '-' + String(m + 1).padStart(2, '0') + '-01', first = monthKey + '-01';
      const [late, drops] = await Promise.all([
        sb.from('late_pickups').select('*').gte('pickup_date', sy).lt('pickup_date', next),          // all columns: id, and waived once migration 060 has been run
        sb.from('drop_ins').select('name, kid_id, drop_date').gte('drop_date', first).lt('drop_date', next)]);
      return { late: must(late), drops: must(drops) };
    },
    // a late pick-up's fee is waived (or the waiver is taken back): it still counts toward the school year's number (migration 060)
    async setLatePickupWaived(id, waived) { must(await sb.from('late_pickups').update({ waived: !!waived }).eq('id', id)); },
    // every drop-in logged from a date on (a family on hold with one coming gets a bill that month)
    async billingDropInsFrom(date) { return must(await sb.from('drop_ins').select('name, kid_id, drop_date').gte('drop_date', date)); },
    // ---- the two lists of children: flags and confirming (migration 037) ----
    async ackKidFlag(kidId) { must(await sb.rpc('ack_kid_flag', { p_kid: kidId })); },
    async confirmChildRoster(kidId) { must(await sb.rpc('confirm_child_roster', { p_kid: kidId })); },
    // siblings: linked children share a group; the younger ones get the Sibling discount by themselves (migration 049)
    async linkSibling(profileId, otherId) { must(await sb.rpc('billing_link_sibling', { p_a: profileId, p_b: otherId })); },
    async unlinkSibling(profileId) { must(await sb.rpc('billing_unlink_sibling', { p_id: profileId })); },
    // the days picked on the Kids roster, confirmed on the Roster record (migration 048); days = ['mon'..'fri'], null = the ones the Kids roster has
    async confirmChildDays(profileId, days) { must(await sb.rpc('billing_confirm_days', { p_profile: profileId, p_days: days || null })); },
    // one child's Change History: the dated changes (den, days, schedule, status), the Update Procare tasks, and who made them (migrations 044, 045)
    async childHistory(kidId) {
      if (!kidId) return { changes: [], procare: [], names: {} };
      const [c, t, n] = await Promise.all([
        sb.from('child_enrollment_changes').select('id, field, value, starts_on, until, note, source, entered_by, entered_at').eq('kid_id', kidId).order('entered_at', { ascending: false }),
        sb.from('procare_tasks').select('id, what, starts_on, done_at, created_at').eq('kid_id', kidId),
        sb.from(T.logins).select('id, display_name, person_name')]);
      const names = {}; (n.data || []).forEach(x => { names[x.id] = x.person_name || x.display_name || ''; });
      return { changes: c.error ? [] : (c.data || []), procare: t.error ? [] : (t.data || []), names };
    },
    // archives the children whose Last month has passed; returns who was moved
    async runMonthlyRules() { return must(await sb.rpc('billing_run_monthly_rules')) || []; },
    // the children in My kids, for the match screen
    // The Kids roster's children for Family Bills. A child's den is read from the den link and shown by the shared den list's name (stop
    // sending names, Dec 7, 2026), so a renamed den shows its new name and nothing reads the typed name.
    async billingKids() {
      const rows = must(await sb.from('kids').select('id, name, classroom_id, birthday, days, program, start_date, status, confirm_roster, billing_changed_note, billing_changed_at').order('name'));
      let list = null; try { list = await this.denList(); } catch (e) { /* the den is then blank until the list can be read */ }
      rows.forEach(k => { k.classroom = (list && list.nameOf(k.classroom_id)) || ''; });
      return rows;
    },
    // pair a billing child with a My kids child (kidId null = unpair)
    async matchBillingProfile(profileId, kidId) {
      must(await sb.from('billing_profiles').update({ kid_id: kidId || null, updated_at: new Date().toISOString() }).eq('id', profileId));
      if (kidId) await this.childTakesRecordFamily(profileId);          // B9b part 2: the newly linked child takes the record's family
    },
    // add the billing child to My kids (name, birthday, den and the weekdays of the program) and pair them
    async addKidFromProfile(profile) {
      // the database makes the My kids side and links it (migrations 037 and 038)
      const D2 = { '5-Day': ['mon', 'tue', 'wed', 'thu', 'fri'], '4-Day': ['mon', 'tue', 'wed', 'thu'], '3-Day': ['mon', 'wed', 'fri'], '2-Day': ['tue', 'thu'] };
      const K2 = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      const days2 = (profile.custom_days || []).length ? (profile.custom_days || []).map(n => K2[n]).filter(k => k && k !== 'sun' && k !== 'sat') : (D2[profile.program] || []);
      const kid = must(await sb.rpc('billing_add_kid_from_profile', { p_profile: profile.id, p_days: days2 }));
      await this.childTakesRecordFamily(profile.id);          // B9b part 2: the new child takes the record's family
      return kid;
    },
    // H2 (Dec 8, 2026): a billing record keeps its den by link only (migration 137 dropped the typed room). A row with a `room` word is
    // turned into its den link here, so no page can send the name: the link it already carries, else the list's id for the word, else none
    // when the word is blank; a word that is not on the dens list stops the save.
    async withDenLink(row) {
      if (!row || !('room' in row)) return row;
      const out = { ...row }, name = String(out.room || '').trim(); delete out.room;
      if (out.classroom_id || out.classroom_id === null) return out;
      if (!name) { out.classroom_id = null; return out; }
      const list = await this.denList(), id = list && list.idOf(name);
      if (!id) throw new Error('"' + name + '" is not on the dens list (Settings > Dens), so it cannot be saved.');
      out.classroom_id = id; return out;
    },
    // change the details a My kids child and the matched billing child share (the Match children bar on My kids; admin only): only these four
    async updateBillingProfile(profileId, patch) {
      let row = { updated_at: new Date().toISOString() };
      for (const k of ['child_first', 'child_last', 'room', 'dob']) if (k in (patch || {})) row[k] = k === 'dob' ? (patch[k] || null) : String(patch[k] || '').trim();
      if ('room' in (patch || {}) && patch.classroom_id) row.classroom_id = patch.classroom_id;
      row = await this.nameThroughDoor(profileId, await this.withDenLink(row));          // B9b: a record that has a child sends its name through the name door
      must(await sb.from('billing_profiles').update(row).eq('id', profileId));
      // the HQ import must be told that the platform has been edited (migration 026); before that migration there is nothing to tell
      try { await sb.from('billing_meta').upsert({ key: 'edited_in_platform', value: 'yes', updated_at: new Date().toISOString() }, { onConflict: 'key' }); } catch (e) { /* migration 026 not run yet */ }
    },
    // ---- Family bills, editing the children and rates (migration 026; admin only) ----
    // false until migration 026 has been run (editing is switched off until then, because the HQ import must be told when the platform is edited)
    // billing_meta: small named notes (admin only)
    billingMetaGet: async key => { const rows = must(await sb.from('billing_meta').select('value').eq('key', key).limit(1)); return rows && rows[0] ? rows[0].value : null; },
    async billingMetaSet(key, value) { must(await sb.from('billing_meta').upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })); },
    // bill notes and the log of edits (migration 052): a note is its own row, saved when it is added
    billingNotes: async () => must(await sb.from('billing_notes').select('*').order('created_at', { ascending: false })),
    async addBillingNote(n) { return must(await sb.from('billing_notes').insert({ profile_id: n.profile_id, month_key: n.month_key || '', body: n.body, carry: !!n.carry, created_by_name: n.by || '' }).select('*').single()); },
    async saveBillingNote(id, patch, quiet) { return must(await sb.from('billing_notes').update(quiet ? patch : { ...patch, edited_at: new Date().toISOString() }).eq('id', id).select('*').single()); },
    // a note ticked "Show on next month's bill" sets that child's next open bill to Needs Review (if Liz had marked it Ready); returns the bill it changed, or null.
    // B9b part 1 (migration 176): an open bill's status is read from its link and saved as its link (people-lib-03c, billWords)
    async billingBillToReview(profileId, afterMonth) {
      const W = billWords(sb), rows = await W.shown(must(await sb.from('billing_bills').select('id, month_key, invoiced, status_id, lines_as_rows').eq('profile_id', profileId).eq('invoiced', false).gt('month_key', afterMonth).order('month_key', { ascending: true }).limit(1)));
      const r = rows && rows[0]; if (!r || r.billing_status !== 'Ready') return null;
      const patch = await W.links({ billing_status: 'Not Started' });
      if (r.lines_as_rows) return W.shown(await rowBills(sb).values(r.id, patch));          // B7b: a row bill is saved only through its door (149); its lines are left as they are
      return W.shown(must(await sb.from('billing_bills').update(patch).eq('id', r.id).select('*').single()));
    },
    async removeBillingNote(id) { must(await sb.from('billing_notes').delete().eq('id', id)); },
    // one line in the Change History: kind (credit, fee, note, drop-in ...), action (added | edited | removed), what, before and after
    async logBillingChange(e) { must(await sb.from('billing_edit_log').insert({ profile_id: e.profile_id || null, child_name: e.child_name || '', month_key: e.month_key || '', kind: e.kind || '', action: e.action, what: e.what || '', before_text: e.before || '', after_text: e.after || '', by_name: e.by || '' })); },
    billingEditLog: async () => must(await sb.from('billing_edit_log').select('*').order('created_at', { ascending: false }).limit(1000)),
    // corrections on invoiced bills (migration 053) and the CCCAP renewal tracker (migration 054)
    billingCorrections: async () => must(await sb.from('billing_corrections').select('*').order('made_at', { ascending: true })),
    async addBillingCorrection(c) { return must(await sb.from('billing_corrections').insert({ profile_id: c.profile_id, from_month: c.from_month, kind: c.kind, amount: c.amount, reason: c.reason, mode: c.mode || 'next_bill', made_by_name: c.by || '' }).select('*').single()); },
    async saveBillingCorrection(id, patch) { return must(await sb.from('billing_corrections').update(patch).eq('id', id).select('*').single()); },
    cccapRenewals: async () => must(await sb.from('cccap_renewals').select('*').order('auth_ends', { ascending: true })),
    // C3 (migration 143): the current authorization rows and their fee rows (admin only), the renewal door, and a typo fix of the current end date
    cccapAuthorizationRows: async () => ({ auths: must(await sb.from('cccap_authorizations').select('id, profile_id, starts, ends, retired, created_at').eq('retired', false)),
      fees: must(await sb.from('cccap_authorization_fees').select('id, authorization_id, parent_fee, from_date, retired, created_at').eq('retired', false)) }),
    async cccapMarkRenewed(renewalId, newEnd, newFee, pdfPending, by) { return must(await sb.rpc('cccap_mark_renewed', { p_renewal: renewalId, p_new_end: newEnd, p_new_fee: newFee, p_pdf_pending: !!pdfPending, p_by: by || '' })); },
    // C5a (migration 151): Fix Parent Fee, the door that corrects the amount of one fee row (admin only; it writes that fee row and nothing else)
    async cccapFixParentFee(feeRowId, fee) { return must(await sb.rpc('cccap_fix_parent_fee', { p_fee_row: feeRowId, p_fee: fee })); },
    // C5b part 1 (migration 154): Fix End Date, one door that writes the authorization row's end date and the record's in one step (admin only; no bill)
    async cccapFixEnd(profileId, ends) { return must(await sb.rpc('cccap_fix_end', { p_profile: profileId, p_end: ends })); },
    // C5b part 2 (migration 155): the Roster door saves a child's CCCAP block (the record's old copy and the authorization rows in one step; no bill),
    // and New Parent Fee adds one fee row that starts on the 1st of a month in the middle of an authorization (admin only; no bill)
    async cccapSaveBlock(profileId, block) { return must(await sb.rpc('cccap_save_block', { p_profile: profileId, p_block: block || {} })); },
    async cccapNewParentFee(profileId, fee, from) { return must(await sb.rpc('cccap_new_parent_fee', { p_profile: profileId, p_fee: fee, p_from: from })); },
    async saveCccapRenewal(r) { return must(await sb.from('cccap_renewals').upsert(r, { onConflict: 'profile_id,auth_ends' }).select('*').single()); },
    async addProcareTask(t) { must(await sb.rpc('add_procare_task', { p_kid: t.kid || null, p_name: t.name || '', p_what: t.what || '', p_starts: t.starts || null })); },
    // Notes that the platform has been edited, so the HQ import refuses to overwrite it
    async markBillingEdited() { must(await sb.from('billing_meta').upsert({ key: 'edited_in_platform', value: 'yes', updated_at: new Date().toISOString() }, { onConflict: 'key' })); },
    // A parent's name -> the family (an existing family with that name, or a new one: made says which); both blank -> no family
    async familyFor(first, last) {
      const f = String(first || '').trim(), l = String(last || '').trim();
      if (!f && !l) return { id: null, made: false };
      const all = must(await sb.from('families').select('id, parent_first, parent_last'));
      const hit = all.find(x => String(x.parent_first).trim().toLowerCase() === f.toLowerCase() && String(x.parent_last).trim().toLowerCase() === l.toLowerCase());
      if (hit) return { id: hit.id, made: false };
      return { id: must(await sb.from('families').insert({ parent_first: f, parent_last: l }).select('id').single()).id, made: true };
    },
    async familyIdFor(first, last) { return (await this.familyFor(first, last)).id; },
    // Adds a child (id null) or changes one; row = billing_profiles columns; parent = { first, last } to pair with a family.
    // B5b part 1: for a record with a family, the four family facts in the row are never written onto the record: they go through the family door.
    async saveBillingProfile(id, row, parent) {
      await this.markBillingEdited();
      const fam = parent ? await this.familyFor(parent.first, parent.last) : { id: row.family_id ?? null, made: false };
      let body = await this.nameThroughDoor(id, await this.withoutChildFacts(id, { ...row, family_id: fam.id, updated_at: new Date().toISOString() }));          // B1, B9b: a record that has a child sends no den, birthday or program, and its name goes through the name door
      const facts = {};
      FAMILY_FACTS.forEach(k => { if (!(k in body)) return; if (fam.id) facts[k] = body[k]; if (fam.id || k === 'recurring_payment') delete body[k]; });
      delete body.facts_from_family;
      const viaChild = await this.recordHasChild(id, row); if (viaChild) delete body.family_id;          // B1: a record that has a child saves its family through the family-link door, below
      body = await billWords(sb).beside(await this.withDenLink(body), 'payment_method');      // a den goes as its link only (H2, Dec 8, 2026); a record with no family sends its Pays By with its link (B9b)
      // B6b: a record's weekdays are saved through the door (the rows and the old list in one step), never by this plain save. Part 2 (migration
      // 162): a NEW record is made without days and its days then go through the door too. If the door refuses then, the record is there all the
      // same (never added twice) and the page is told on the row handed back: days_not_saved.
      const sendDays = 'custom_days' in body, days = sendDays ? (body.custom_days || []).map(Number).sort((a, b) => a - b) : null;
      delete body.custom_days; let daysErr = '';
      // where the record was before this save: its family, and its own facts (a record with no family reads its own)
      const was = id && fam.id ? must(await sb.from('billing_profiles').select('family_id, payment_method, new_family, registration_fee_choice').eq('id', id).single()) : null;
      let saved = id ? must(await sb.from('billing_profiles').update(body).eq('id', id).select('*').single()) : must(await sb.from('billing_profiles').insert(body).select('*').single());
      if (viaChild && saved && (saved.family_id || null) !== (fam.id || null)) {
        await this.childFamilyDoor(saved.id, fam.id);
        saved = must(await sb.from('billing_profiles').select('*').eq('id', saved.id).single());
      }
      if (sendDays && saved && (id || days.length)) {
        try { await this.customDaysDoor(saved.id, days); } catch (e) { if (id) throw e; daysErr = (e && e.message) || String(e); }
        saved = must(await sb.from('billing_profiles').select('*').eq('id', saved.id).single());
      }
      if (fam.id) await this.familyFactsAfterSave(fam, facts, was, saved && saved.id);
      const shown = await this.billingShown(saved);
      if (daysErr && shown) shown.days_not_saved = daysErr;
      return shown;
    },
    // After a record is saved into a family (B5b part 1):
    //  - a family that is new to billing (made in this save, or with no other child who is not Archived) starts with what the record showed
    //    (its old family's facts, or its own) and then what the card sent, New included;
    //  - a record that joins an enrolled family takes that family's facts: a new sibling is not "new" again and is not asked about the
    //    Registration Fee (Liz, Dec 14, 2026). Only a Pays By chosen on the card is passed on;
    //  - a record that stays in its family passes on just the facts the card sent.
    async familyFactsAfterSave(fam, facts, was, savedId) {
      const moved = !was || (was.family_id || null) !== fam.id;
      if (!moved) { if (Object.keys(facts).length) await this.familyFactsDoor(fam.id, facts); return; }
      let fresh = fam.made;
      if (!fresh) {
        const sibs = await sb.from('billing_profiles').select('id, status').eq('family_id', fam.id);
        fresh = !sibs.error && Array.isArray(sibs.data) && !sibs.data.some(s => s.id !== savedId && s.status !== 'archived');
      }
      if (fresh) {
        const base = was ? ((was.family_id && await this.familyFactsOf(was.family_id)) || { payment_method: was.payment_method || '', new_family: !!was.new_family, registration_fee_choice: was.registration_fee_choice || '' }) : {};
        await this.familyFactsDoor(fam.id, { ...base, ...facts });
      } else {
        const own = await this.familyFactsOf(fam.id);
        if (own) await this.familyFactsDoor(fam.id, { ...own, ...(facts.payment_method ? { payment_method: facts.payment_method } : {}) });
      }
    },
    // changes only the columns given (the Family bills Roster and a bill's Pays by use this); the flags are cleared with ackProfileFlag.
    // B5b part 1: a family fact in the patch goes through the family door when the record has a family; a record with no family saves it onto itself.
    async patchBillingProfile(id, patch) {
      await this.markBillingEdited();
      const rest = { ...patch }, facts = {}; delete rest.facts_from_family;
      FAMILY_FACTS.forEach(k => { if (k in rest) { facts[k] = rest[k]; delete rest[k]; } });
      if (Object.keys(facts).length) {
        const was = must(await sb.from('billing_profiles').select('family_id').eq('id', id).single());
        if (was && was.family_id) await this.familyFactsDoor(was.family_id, facts);
        else { delete facts.recurring_payment; Object.assign(rest, facts); }
      }
      // B6b part 1: the child's weekdays in a patch go through the custom billing days door, never onto the record by this save
      const days = 'custom_days' in rest ? rest.custom_days : undefined; delete rest.custom_days;
      let row = must(await sb.from('billing_profiles').update({ ...(await billWords(sb).beside(await this.withDenLink(await this.nameThroughDoor(id, await this.withoutChildFacts(id, rest))), 'payment_method')), updated_at: new Date().toISOString() }).eq('id', id).select('*').single());
      if (days !== undefined) { await this.customDaysDoor(id, days); row = must(await sb.from('billing_profiles').select('*').eq('id', id).single()); }
      return this.billingShown(row);
    },
    async ackProfileFlag(id) { must(await sb.from('billing_profiles').update({ kids_changed_note: '', kids_changed_at: null, kids_changed_by: null }).eq('id', id)); },
    async deleteBillingProfile(id) { await this.markBillingEdited(); must(await sb.from('billing_profiles').delete().eq('id', id)); },
    async saveBillingRateCard(row) {
      await this.markBillingEdited();
      must(await sb.from('billing_rate_cards').upsert(await billWords(sb).beside({ program: row.program, monthly_rate: row.monthly_rate, daily_rate: row.daily_rate, default_days: row.default_days, sort_order: row.sort_order || 0 }, 'program'), { onConflict: 'program' }));      // B9b: the program goes with its link
    },
    // ---- CCCAP county rates by start date, what each county pays, authorizations, the Drive updates (migration 042; admin only) ----
    // C5c part 1 (migration 157): the page never writes a rates table itself. Each save goes through its door, by the county's and the rate type's hidden IDs.
    // One rate plan = its four County Rates rows, saved together or not at all.
    async saveCccapPlan(row) {
      await this.markBillingEdited();
      if (!row.county_id || !row.starts) throw new Error('A rate plan needs a county and the date it starts.');
      const n = v => (v === '' || v == null) ? null : Number(v);
      return must(await sb.rpc('cccap_save_rate_plan', { p_county: row.county_id, p_rate_type: row.rate_type_id || null, p_tier: Number(row.tier) || 4, p_starts: String(row.starts).slice(0, 10), p_plan_url: String(row.plan_url || ''),
        p_infant: n(row.infant_rate), p_toddler: n(row.toddler_rate), p_preschool: n(row.preschool_rate), p_school_age: n(row.school_age_rate) }));
    },
    // a plan is retired, never deleted (DB 28)
    async retireCccapPlan(plan) {
      await this.markBillingEdited();
      return must(await sb.rpc('cccap_retire_rate_plan', { p_county: plan.county_id, p_rate_type: plan.rate_type_id, p_tier: Number(plan.tier) || 4, p_starts: String(plan.starts).slice(0, 10) }));
    },
    // what a county pays: only the parts that are sent are changed
    async saveCccapTerms(row) {
      await this.markBillingEdited();
      if (!row || !row.county_id) throw new Error('Choose the county first.');
      const n = v => (v === '' || v == null) ? null : Number(v), t = {};
      if ('absences_per_month' in row) t.absences_per_month = Number(row.absences_per_month) || 0;
      if ('paid_holidays' in row) t.paid_holidays = row.paid_holidays || [];
      ['drop_in_per_month', 'hold_slots', 'registration_fee_year', 'activity_fee_year'].forEach(k => { if (k in row) t[k] = n(row[k]); });
      if ('transportation' in row) t.transportation = !!row.transportation;
      if ('agreement_ends' in row) t.agreement_ends = row.agreement_ends ? String(row.agreement_ends).slice(0, 10) : null;
      return must(await sb.rpc('cccap_save_county_terms', { p_county: row.county_id, p_terms: t }));
    },
    // the Counties list (Rates and Settings, CCCAP): Add, Rename, Retire. A county is retired, never deleted.
    async countyAdd(name) { await this.markBillingEdited(); return must(await sb.rpc('county_add', { p_name: String(name || '') })); },
    async countyRename(id, name) { await this.markBillingEdited(); return must(await sb.rpc('county_rename', { p_county: id, p_name: String(name || '') })); },
    async countySetRetired(id, retired) { await this.markBillingEdited(); return must(await sb.rpc('county_set_retired', { p_county: id, p_retired: retired !== false })); },
    // "Remind me" on the CCCAP flags on Home (the Drive reader's updates, name links and fee requests were retired in C4, migration 145)
    cccapReminders: async () => must(await sb.from('cccap_reminders').select('*')),
    async saveCccapReminder(key, remindOn, done) { must(await sb.from('cccap_reminders').upsert({ key, remind_on: remindOn || null, done: !!done }, { onConflict: 'key' })); },
    async saveBillingUpk(rows) { await this.markBillingEdited(); const W = billWords(sb); must(await sb.from('billing_upk_rates').upsert(await Promise.all((rows || []).map(r => W.beside(r, 'program'))), { onConflict: 'org,tier,program' })); },      // B9b: each program goes with its link
    async saveBillingSettings(values) {
      await this.markBillingEdited();
      must(await sb.from('billing_settings').upsert(Object.keys(values).map(key => ({ key, value: Number(values[key]) })), { onConflict: 'key' }));
    },
// ===== PEOPLE-LIB · people-lib-06b · Family Bills reads a child's den, birthday, program and NAME from the CHILD (B1, migration 174; B9b, 179) =====
// Card: Family Bills · Plan: docs/plan/database-finish-draft-plans-2026-12-15.md, section B1 · Tables: kids (read), billing_profiles (read)
    // ---- B1 (Liz, Dec 17, 2026): the child's den, birthday and program are the CHILD'S (My Kids). Family Bills only SHOWS them ----
    // A Family Bills record that has a child SHOWS the child's den (as the link, so its name is read from the dens list), birthday and program
    // under the record's own names (classroom_id, dob, program), marked facts_from_child: the Roster, the child record, the bills and the
    // billing math read the child in this one place. The record's own copy is old: the two bridge rules keep it in step until migration 175, and a
    // record with no child (9 today) keeps showing its own. A change is made on Kids, never here (the child record shows a "Change on Kids" link).
    async billingChildFactsShown(rows) {
      const list = (Array.isArray(rows) ? rows : [rows]).filter(r => r && r.kid_id); if (!list.length) return rows;
      const ids = list.map(r => r.kid_id); let q = sb.from('kids').select('id, classroom_id, birthday, program, first_name, last_name'); if (ids.length <= 10) q = q.in('id', ids);
      const ks = await q;
      if (ks.error || !Array.isArray(ks.data)) return rows;          // the record's own copy (kept in step by the bridge rules) until the children can be read
      const kid = {}; ks.data.forEach(k => { kid[k.id] = k; });
      list.forEach(r => { const k = kid[r.kid_id]; if (!k) return; r.classroom_id = k.classroom_id || null; r.dob = k.birthday || null; r.program = k.program || ''; r.facts_from_child = true;
        if (k.first_name) { r.child_first = k.first_name; r.child_last = k.last_name || ''; } });          // B9b item 1: the name is the child's too (the record's copy is the mirror)
      return rows;
    },
    // every Family Bills record as the pages see it: weekdays from their rows, den, birthday and program from the child, the den's name, the family's facts,
    // and the CCCAP end date from the current authorization row (people-lib-06c)
    async billingShown(rows) { return this.billingCccapEndShown(await this.billingFamilyFactsShown(await this.billingRoomsShown(await this.billingChildFactsShown(await this.billingCustomDaysShown(rows))))); },
    // B1 (Liz's pick, Dec 17, 2026): the family of a record that HAS a child is saved through the family-link door (migration 174), which sets the
    // child's family link and the record's own copy in one step. A record with no child (9 today) saves its own family link, as before.
    async recordHasChild(id, row) {
      if (!id) return !!(row && row.kid_id);
      const r = must(await sb.from('billing_profiles').select('kid_id').eq('id', id).single()); return !!(r && r.kid_id);
    },
    async childFamilyDoor(recordId, familyId) { return must(await sb.rpc('child_set_family_link', { p_record: recordId, p_family: familyId || null })); },
    // B9b part 2 (Liz, Dec 17, 2026): a child linked to a record LATER (Match Children, Add to My Kids) takes the record's family, through the same door.
    // Rule 112 did this until migration 175. A record with no family, or no child, changes nothing; no bill is touched.
    async childTakesRecordFamily(recordId) {
      const r = must(await sb.from('billing_profiles').select('kid_id, family_id').eq('id', recordId).single());
      if (r && r.kid_id && r.family_id) await this.childFamilyDoor(recordId, r.family_id);
    },
    // B9b item 1, step 1 (Liz, Dec 17, 2026): a child's NAME is the child's. A save, a patch or the Match Children bar never sends a first or
    // last name onto a record that has a child: the name is taken out of the row here and, when it differs from what the record carries, goes
    // through the name door (migration 179), which sets the child's name on Kids and the record's copy in one step, before the rest is saved.
    // A record with no child (9 today), and a new record, keep saving their own name. The row comes back without the name for the plain save.
    async nameThroughDoor(id, row) {
      if (!id || !row || !('child_first' in row || 'child_last' in row)) return row;
      const r = must(await sb.from('billing_profiles').select('kid_id, child_first, child_last').eq('id', id).single());
      if (!r || !r.kid_id) return row;
      const clean = v => String(v || '').replace(/\s+/g, ' ').trim(), out = { ...row };
      const first = 'child_first' in row ? clean(row.child_first) : clean(r.child_first), last = 'child_last' in row ? clean(row.child_last) : clean(r.child_last);
      delete out.child_first; delete out.child_last;
      if (first !== clean(r.child_first) || last !== clean(r.child_last)) await this.childNameDoor(id, first, last);
      return out;
    },
    async childNameDoor(recordId, first, last) { return must(await sb.rpc('child_set_name', { p_record: recordId, p_first: first, p_last: last })); },
    // a save or patch never sends a child's den, birthday or program onto a record that has a child (they are changed on Kids); a record with no child keeps its own
    async withoutChildFacts(id, row) {
      const keys = CHILD_FACTS.filter(k => k in (row || {})); if (!id || !keys.length) return row;
      const r = must(await sb.from('billing_profiles').select('kid_id').eq('id', id).single());
      if (!r || !r.kid_id) return row;
      const out = { ...row }; keys.forEach(k => { delete out[k]; }); return out;
    },
// ===== PEOPLE-LIB · people-lib-06c · Family Bills reads a child's CCCAP end date from the AUTHORIZATION ROW (B9b item 2, migration 178) =====
// Card: Family Bills · Plan: docs/plan/database-finish-draft-plans-2026-12-15.md, section B9b, item 2 · Tables: cccap_authorizations (read)
    // ---- B9b item 2 (Liz's pick A, Dec 17, 2026): the home of a child's CCCAP end date is the authorization row (cccap_authorizations.ends) ----
    // Every Family Bills record is SHOWN with the end date of its current authorization row under the record's own name (cccap_expiration), marked
    // end_from_authorization: the Roster's ending-soon flag, the child record's "Authorization Ends" line, the bills' warning and the renewal tracker
    // read the row in this one place. The current row is the one the database's doors use: not retired, the latest end (a row with no end last), then
    // the newest. An Archived record has no current row: it shows the row its Archive retired (the same row comes back with the record). A record
    // with no such row shows no end date. The record's own cccap_expiration is an old copy: nothing reads it, and after migration 178 nothing
    // writes it. The end date changes in two ways only: Mark Renewed and Fix End Date (and a first end date typed on a new CCCAP child).
    // If the rows cannot be read the load stops with the reason, so an old copy is never shown as if it were the end date.
    async billingCccapEndShown(rows) {
      const list = (Array.isArray(rows) ? rows : [rows]).filter(r => r && r.id); if (!list.length) return rows;
      let q = sb.from('cccap_authorizations').select('profile_id, ends, created_at, retired, retired_by_archive'); if (!Array.isArray(rows)) q = q.eq('profile_id', rows.id);
      const got = await q;
      if (got.error || !Array.isArray(got.data)) throw new Error(CCCAP_END_NOT_READ);
      const day = v => (v ? String(v).slice(0, 10) : ''), live = {}, shelved = {};
      const later = (a, c) => !c || day(a.ends) > day(c.ends) || (day(a.ends) === day(c.ends) && String(a.created_at || '') > String(c.created_at || ''));
      got.data.forEach(a => {
        if (!a.retired) { if (later(a, live[a.profile_id])) live[a.profile_id] = a; }
        else if (a.retired_by_archive && later(a, shelved[a.profile_id])) shelved[a.profile_id] = a;
      });
      list.forEach(r => { const a = live[r.id] || (r.status === 'archived' ? shelved[r.id] : null); r.cccap_expiration = a ? (a.ends || null) : null; r.end_from_authorization = true; });
      return rows;
    },
// ===== PEOPLE-LIB · people-lib-06d · database calls: Office Events (who an event is for, as rows), and the tasks paired with an event =====
// Card: Daily Flow (Office Schedule) · Plan: docs/plan/people-sittings.md, "Sittings D and E as one build" · Tables: office_events, office_event_people (read; saved through the door office_event_set_people), office_event_tasks
    // Office Events (migration 055): read and written by the people on them and the admin team (the database decides who sees what)
    // Who an event is for are rows that link to the person (sittings D and E of the People move): the page's "people" is their names, put in from
    // the rows when read, and saved through the database's door (office_event_set_people) right after the event itself.
    async officeEventsOn(day) {
      const evs = must(await sb.from('office_events').select('*').eq('event_date', day).order('start_time', { ascending: true }));
      const on = await who.rowNames('office_event_people', 'office_event_id', evs.map(e => e.id));
      evs.forEach(e => { e.people = on[e.id] || []; });
      return evs;
    },
    async addOfficeEvent(e) {
      const id = (globalThis.crypto && globalThis.crypto.randomUUID) ? globalThis.crypto.randomUUID() : null;
      if (!id) throw new Error('This browser cannot make an ID for the event, so it was not saved.');
      must(await sb.from('office_events').insert({ id, title: e.title, event_date: e.event_date, all_day: !!e.all_day, start_time: e.start_time || '', end_time: e.end_time || '', notes: e.notes || '', created_by_name: e.by || '' }));
      try { must(await sb.rpc('office_event_set_people', { p_event: id, p_names: e.people || [] })); }
      catch (err) { try { await sb.from('office_events').delete().eq('id', id); } catch (x) { /* the admin can remove it */ } throw err; }      // an event with nobody on it is taken out again
      return id;
    },
    async saveOfficeEvent(id, e) {
      must(await sb.rpc('office_event_set_people', { p_event: id, p_names: e.people || [] }));
      must(await sb.from('office_events').update({ title: e.title, event_date: e.event_date, all_day: !!e.all_day, start_time: e.start_time || '', end_time: e.end_time || '', notes: e.notes || '', updated_at: new Date().toISOString() }).eq('id', id));
    },
    async deleteOfficeEvent(id) { must(await sb.from('office_events').delete().eq('id', id)); },
    // Office events paired with tasks (migration 089; tools/office-event/): the pairs of some blocks, the blocks from a date on that some
    // tasks are in (for My to-do's "In [block] · [day time]"), and setting a block's tasks
    async officeEventTasks(eventIds) { return eventIds.length ? must(await sb.from('office_event_tasks').select('event_id, task_id').in('event_id', eventIds)) : []; },
    async officeBlocksOfTasks(taskIds, from) {
      if (!taskIds.length) return [];
      const pairs = must(await sb.from('office_event_tasks').select('event_id, task_id').in('task_id', taskIds));
      const ids = [...new Set(pairs.map(p => p.event_id))];
      if (!ids.length) return [];
      const evs = must(await sb.from('office_events').select('id, title, event_date, start_time, all_day').in('id', ids).gte('event_date', from));
      return pairs.map(p => ({ task_id: p.task_id, ev: evs.find(e => e.id === p.event_id) })).filter(p => p.ev);
    },
    async setOfficeEventTasks(eventId, taskIds) {
      const had = must(await sb.from('office_event_tasks').select('task_id').eq('event_id', eventId)).map(r => r.task_id);
      const gone = had.filter(t => !taskIds.includes(t)), add = taskIds.filter(t => !had.includes(t));
      if (gone.length) must(await sb.from('office_event_tasks').delete().eq('event_id', eventId).in('task_id', gone));
      if (add.length) must(await sb.from('office_event_tasks').insert(add.map(t => ({ event_id: eventId, task_id: t }))));
    },
// ===== PEOPLE-LIB · people-lib-07 · database calls: monthly bills, My kids week grid, Google Calendar import, Subs, and the end =====
    // ---- Family bills, monthly bills (migration 025; admin only) ----
    // the months that have bills, newest first
    async billMonths() {
      const rows = must(await sb.from('billing_bills').select('month_key'));
      return [...new Set(rows.map(r => r.month_key))].sort().reverse();
    },
    // B7b: a bill whose lines are rows comes with its live lines beside it (row.bill_lines); an old bill comes exactly as before (people-lib-03b)
    // B9b part 1 (migration 176): an open bill's status, Pays By, Billing and program are read from its links and saved as links (people-lib-03c,
    // billWords); an Invoiced bill is handed over exactly as it is stored. The month a bill is found by (month_key) is its key and stays.
    billsForMonth: async monthKey => billWords(sb).shown(await rowBills(sb).withLines(must(await sb.from('billing_bills').select('*').eq('month_key', monthKey)))),
    // every earlier bill (the details a new month carries forward; read without line rows: these are never saved, and a save without its lines is refused)
    billsBefore: async monthKey => billWords(sb).shown(must(await sb.from('billing_bills').select('*').lt('month_key', monthKey))),
    // who has a bill in which month, from a month on (the "no bill yet" notice looks at every open month, not just the one on screen)
    billChildMonths: async fromMonth => must(await sb.from('billing_bills').select('month_key, profile_id, invoiced').gte('month_key', fromMonth)),
    // B7b: a new bill reads yes (its lines are rows); its first lines go through the save door right after it is made.
    // B9b part 1: a new bill is made with its links and its month date; its typed words are not sent.
    async billsInsert(rows0) {
      const W = billWords(sb), rows = []; for (const r of rows0) rows.push(await W.links(r));
      return W.shown(rows.some(r => r && r.lines_as_rows) ? await rowBills(sb).insert(rows) : must(await sb.from('billing_bills').insert(rows).select('*')));
    },
    // Saves an open bill, and never an Invoiced one, even with the database lock off (B10, Dec 2026): a row marked invoiced is refused before anything is sent,
    // and the save only matches a bill that is not Invoiced (checked by the database in the same step, so another tab cannot slip one through). Mark Invoiced and Undo Invoiced have their own calls.
    async billSave(id, row0) {
      const FROZEN = 'This bill is Invoiced and frozen, so it was not changed. Reload the month to see it as it is now. If it was wrong, make a correction: it goes on the child\'s next bill.';
      if (row0 && row0.invoiced === true) throw new Error(FROZEN);
      const W = billWords(sb), row = await W.links(row0);          // B9b part 1: the words go as their links
      if (row.lines_as_rows) return W.shown(await rowBills(sb).save(id, row, false));          // B7b: a row bill and its lines are saved together through the one door (149: the database refuses any other save)
      const rows = must(await sb.from('billing_bills').update(row).eq('id', id).eq('invoiced', false).select('*'));
      if (rows && rows.length) return W.shown(rows[0]);
      const now = must(await sb.from('billing_bills').select('invoiced').eq('id', id));
      throw new Error(now && now.length ? FROZEN : 'This bill could not be found, so it was not saved. Reload the month to see what is there now.');
    },
    // Invoiced: freezes the bill together with a copy of the child's details (the database then refuses any change)
    // B7b: a row bill's lines are saved and the bill is locked in the same step, through the door
    // B9b part 1 (Liz, Dec 17, 2026): this is the one moment a bill's typed words are written, from its links, and frozen with it
    async billInvoice(id, row0, snapshot) {
      const row = await billWords(sb).linksAndWords(row0);
      return row.lines_as_rows ? rowBills(sb).save(id, { ...row, roster_snapshot: snapshot }, true) : must(await sb.from('billing_bills').update({ ...row, invoiced: true, roster_snapshot: snapshot }).eq('id', id).select('*').single());
    },
    // Undo Invoiced (B11, migration 142): only an admin, only with a reason, only on the day the bill was marked (Mountain time); the database keeps who, when and why and refuses anything else in plain words
    billUninvoice: async (id, reason) => billWords(sb).shown((await rowBills(sb).withLines([must(await sb.rpc('billing_undo_invoiced', { p_bill: id, p_reason: reason }))]))[0]),
    // Settings › School Calendar (B8b part 1, migration 163): the retired days (kept, hidden everywhere else), and Bring Back.
    // The database lets only the main admin bring a day back, and says so in plain words.
    calendarRetired: async () => must(await sb.from('special_days').select('id, day_date, title, time_text, kind_id').eq('retired', true).order('day_date')),
    async calendarBringBack(id) {
      const rows = must(await sb.from('special_days').update({ retired: false }).eq('id', id).eq('retired', true).select('id'));
      if (!rows || !rows.length) throw new Error('That day could not be brought back. Only the main admin can bring a retired day back. Nothing was changed.');
    },
    // false until migration 023 (the tables that hold a card's tasks) has been run
    cardTasksReady: async () => !(await sb.from('card_tasks').select('id').limit(1)).error,
    // Admin only: a new card in the list of switchable areas, with its owner and the project's description
    async createProjectCard({ key, label, notes, ownerId, sortOrder }) {
      must(await sb.from('access_areas').insert({ key, label, group_name: 'Projects', kind: 'card', status: 'in_progress', sort_order: sortOrder || 500 }));
      must(await sb.from('cards').upsert({ key, notes: notes || '', assigned_to: ownerId || null }, { onConflict: 'key' }));
    },
    async assignCard(key, personId) { must(await sb.from('cards').update({ assigned_to: personId || null, updated_at: new Date().toISOString() }).eq('key', key)); },

    // What is on file for a person, as [{label, count}] (migration 033). Empty means they can be deleted; anything else means archive instead.
    async personHistory(id) { const h = must(await sb.rpc('person_history', { p_id: id })); return Array.isArray(h) ? h : []; },
    // The Staff Tracker records that belong to coaches (migration 033); they get no checklist, credentials or PDIS. Empty before 033 is run.
    async coachStaffIds() { try { const { data, error } = await sb.rpc('coach_staff_ids'); return error ? [] : (data || []).map(x => (x && typeof x === 'object') ? Object.values(x)[0] : x); } catch (e) { return []; } },
    // Every list of names (Your name, Covered by, Assigned to, the Daily Flow rows) reads People (migration 034): [{name, role}] for active admins,
    // admin assistants, staff and coaches with a "Name on the schedule". Returns null when it cannot be read (034 not run yet), so the page keeps its old list.
    async schedulePeople() {
      const { data, error } = await sb.rpc('schedule_people');
      if (error || !Array.isArray(data)) return null;
      return data.filter(r => r && String(r.name || '').trim()).map(r => ({ name: String(r.name).trim(), role: r.role }));
    },
    // ---- Settings › Dens (den move part 6, migration 106; tools/tracker-settings-dens.js). Every change is the main admin's: the database
    //      refuses anyone else. After a change the shared den list is read again, so every card follows at once. ----
    // The dens list for Settings: every den and location with its state, and since which day it has been in that state ('' = from the start).
    // spaces: the Shared spaces list (migration 168, D3 part 1), a Fixed list shown in the same box.
    async densSettings() {
      const r = await Promise.all([sb.from('classrooms').select('id, name, kind, sort_order, state, face, color, daily_max, age_min_months, age_max_months').order('sort_order'),
        sb.from('den_states').select('*').order('sort_order'), sb.from('den_state_history').select('classroom_id, state, starts_on, id').order('id'),
        sb.from('shared_spaces').select('id, name, sort_order, retired, classroom_id').order('sort_order')]);
      const since = {};
      must(r[2]).forEach(h => { since[h.classroom_id] = h; });      // the newest line for each den
      return { states: must(r[1]), spaces: must(r[3]).filter(s => !s.retired), dens: must(r[0]).map(d => ({ ...d, since: since[d.id] && since[d.id].state === d.state ? since[d.id].starts_on || '' : '' })) };
    },
    // what is still in a den: { blocks: { children: 2, … }, warns: { … }, block_total } (anything in blocks stops Hibernate and Retire)
    async denWhatsIn(id) { return must(await sb.rpc('den_whats_in', { p_den: id })); },
    // what a rename would rewrite: { ok, problem, old, new, counts, total, invoiced_bills_kept, not_changed: [{ kind, name }] }
    async denRenamePreview(id, name) { return must(await sb.rpc('den_rename_preview', { p_den: id, p_new_name: name })); },
    async denRename(id, name) { const r = must(await sb.rpc('den_rename', { p_den: id, p_new_name: name })); kept.clear(); return r; },
    // action: 'hibernate' | 'wake_up' | 'retire' | 'bring_back'; it takes effect today
    async denSetState(id, action) { const r = must(await sb.rpc('den_set_state', { p_den: id, p_action: action })); kept.clear(); return r; },
    async denAdd(v) { const r = must(await sb.rpc('den_add', { p_name: v.name, p_age_min_months: v.ageMin, p_age_max_months: v.ageMax, p_daily_max: v.dailyMax })); kept.clear(); return r; },
    async denSetDailyMax(id, n) { must(await sb.rpc('den_set_daily_max', { p_den: id, p_daily_max: n })); kept.clear(); },
    // ---- My kids week grid, dated changes and Update Procare tasks (migrations 044, 045) ----
    async enrollmentOverview() { return must(await sb.rpc('enrollment_overview')); },
    // brings the roster up to date: a change that has reached its day is put on the Kids roster
    async applyDueEnrollment() { try { const r = await sb.rpc('apply_due_enrollment'); return r.error ? 0 : (r.data || 0); } catch (e) { return 0; } },
    // changes: { den, days: ['mon'..], program, status: 'on_hold'|'active'|'archived' }; startsOn 'YYYY-MM-DD'; until = tentative return day of a hold; what = words for the Procare task ('' = no task)
    async saveEnrollmentChanges(kidId, changes, startsOn, opts) {
      const o = opts || {};
      // a den change is sent as the den's ID only (H2, Dec 8, 2026); a den that is not on the shared list stops the save
      if (changes && changes.den && !changes.den_id) {
        let id = ''; try { const list = await this.denList(); id = (list && list.idOf(changes.den)) || ''; } catch (e) { /* no id */ }
        if (!id) throw new Error('"' + changes.den + '" is not on the dens list (Settings > Dens), so the change could not be saved.');
        changes = { ...changes, den_id: id }; delete changes.den;
      }
      must(await sb.rpc('save_enrollment_changes', { p_kid: kidId, p_changes: changes, p_starts_on: startsOn || null, p_until: o.until || null, p_note: o.note || '', p_what: o.what || null, p_source: o.source || 'my_kids', p_transition: o.transition || null }));
    },
    async cancelEnrollmentChange(id) { must(await sb.rpc('cancel_enrollment_change', { p_id: id })); },
    async confirmTransition(id) { must(await sb.rpc('confirm_transition', { p_id: id })); },
    // A8: a task linked to a child shows that child's name, read through the link from the name door (migration 146); the typed name only when there is no link
    async procareTasks() {
      const r = await sb.from('procare_tasks').select('id, kid_id, child_name, what, starts_on, source, created_at, done_at').is('done_at', null).order('starts_on').order('created_at');
      if (r.error) return [];
      const rows = r.data || [];
      if (rows.some(t => t.kid_id)) {
        const n = await sb.rpc('logged_child_names'), by = new Map(((n && !n.error && n.data) || []).map(x => [x.kid_id, x.name]));
        rows.forEach(t => { if (t.kid_id && by.has(t.kid_id)) t.child_name = by.get(t.kid_id); });
      }
      return rows;
    },
    async markProcareDone(id) { must(await sb.rpc('mark_procare_done', { p_id: id })); },
    async setProcareOwner(profileId) { must(await sb.rpc('set_procare_owner', { p_id: profileId || null })); },
    // Settings: what a den's ages are and what the next den looks for
    async saveDenAges(id, v) {
      must(await sb.from('classrooms').update({ age_min_months: v.ageMin === '' || v.ageMin == null ? null : Number(v.ageMin), age_max_months: v.ageMax === '' || v.ageMax == null ? null : Number(v.ageMax),
        expectations: String(v.expectations || ''), milestones: Array.isArray(v.milestones) ? v.milestones : [] }).eq('id', id));
    },
    async denAges() { const r = await sb.from('classrooms').select('id, name, kind, state, sort_order, daily_max, age_min_months, age_max_months, expectations, milestones').order('sort_order'); return r.error ? [] : (r.data || []); },
    async saveEnrollmentLeadTimes(weeks, months) {
      must(await sb.from('app_settings').upsert([{ key: 'transitionConfirmWeeks', value: Number(weeks) || 2 }, { key: 'ageCheckMonths', value: Number(months) || 3 }], { onConflict: 'key' }));
    },
    // My kids notes and questions on a new child's start or a transition (migration 092): teachers add, the admin team replies and marks reviewed.
    // kind = 'new_child' | 'transition'; eventId = the child's or the transition's id. The database decides who sees and does what.
    async myKidsNotes() { const r = await sb.from('my_kids_event_notes').select('*').order('created_at'); if (r.error) throw r.error; return r.data || []; },
    // den = the den's name (words only, never sent), denId = its ID (migration 104). Only the ID is sent (H2, Dec 8, 2026); no ID stops the save
    async addMyKidsNote(kind, eventId, child, den, body, denId) {
      if (!denId) throw new Error('"' + (den || 'This den') + '" is not on the dens list (Settings > Dens), so the note could not be saved.');
      const args = { p_kind: kind, p_event_id: String(eventId), p_child: child || '', p_den: '', p_body: body, p_den_id: denId };
      const r = await sb.rpc('add_my_kids_note', args); if (r.error) throw r.error; return r.data;
    },
    async replyMyKidsNote(id, reply) { must(await sb.rpc('reply_my_kids_note', { p_id: id, p_reply: reply })); },
    async reviewMyKidsNote(id) { must(await sb.rpc('review_my_kids_note', { p_id: id })); },
    // Settings › Dens: how many weeks ahead each My kids icon shows (migration 091). 0 = the week of; blank keeps Liz's starting numbers.
    async saveMyKidsIconWeeks(move, vacation, dropIn) {
      const n = (v, d) => (v === '' || v == null || isNaN(Number(v)) ? d : Math.max(0, Math.round(Number(v))));
      must(await sb.from('app_settings').upsert([{ key: 'myKidsMoveIconWeeks', value: n(move, 3) }, { key: 'myKidsVacationIconWeeks', value: n(vacation, 1) }, { key: 'myKidsDropInIconWeeks', value: n(dropIn, 0) }], { onConflict: 'key' }));
    },
    // ----- Google Calendar import (migration 046; the Edge Function calendar-feeds) -----
    // Settings (admin only): the links are written and removed here, never read back. A calendar is listed by name only.
    async calendarFeeds() { const r = await sb.from('calendar_feeds').select('id, name, enabled, created_at').order('created_at'); return r.error ? null : (r.data || []); },      // null = 046 not run yet
    async addCalendarFeed(name, url) { must(await sb.from('calendar_feeds').insert({ name: String(name || '').trim(), url: String(url || '').trim() })); },
    async saveCalendarFeed(id, v) {
      const patch = {};
      if (v.name !== undefined) patch.name = String(v.name).trim();
      if (v.enabled !== undefined) patch.enabled = !!v.enabled;
      if (v.url) patch.url = String(v.url).trim();
      must(await sb.from('calendar_feeds').update(patch).eq('id', id));
    },
    async removeCalendarFeed(id) { must(await sb.from('calendar_feeds').delete().eq('id', id)); },
    // The review box: who may review, what was decided, the events themselves (through the Edge Function), and the decisions
    async calendarFeedNames() { const r = await sb.rpc('calendar_feed_names'); return r.error ? [] : (r.data || []); },
    async canReviewCalendar() { const { data, error } = await sb.rpc('can_review_calendar'); return !error && data === true; },
    async calendarDecisions() { const r = await sb.from('calendar_events').select('feed_id, event_key, status, entry_id, title, event_date, time_text, hash, changed, new_title, new_date, new_time, new_hash'); return r.error ? [] : (r.data || []); },
    async calendarEvents(from, to) {
      const { data, error } = await sb.functions.invoke('calendar-feeds', { body: { from, to } });
      if (error) {
        let msg = error.message;
        try { const j = await error.context.json(); if (j && j.error) msg = j.error; } catch (e) { /* no answer from the function */ }
        throw new Error(msg);
      }
      if (!data || data.ok === false) throw new Error((data && data.error) || 'The calendar service did not answer');
      return data.feeds || [];
    },
    async calendarDecide(feed, key, status, entryId, ev) {
      must(await sb.rpc('calendar_decide', { p_feed: feed, p_key: key, p_status: status, p_entry: entryId || null, p_title: ev.title || '', p_date: ev.date || null, p_time: ev.timeText || '', p_hash: ev.hash || '' }));
    },
    async calendarUnskip(feed, key) { must(await sb.rpc('calendar_unskip', { p_feed: feed, p_key: key })); },
    async calendarFlagChange(feed, key, ev) { must(await sb.rpc('calendar_flag_change', { p_feed: feed, p_key: key, p_hash: ev.hash, p_title: ev.title, p_date: ev.date, p_time: ev.timeText || '' })); },
    async calendarResolve(feed, key, action) { must(await sb.rpc('calendar_resolve', { p_feed: feed, p_key: key, p_action: action })); },
    async adminTeam() { const r = await sb.from(T.logins).select('id, display_name, person_name, role, active').in('role', ['admin', 'assistant']).eq('active', true).order('display_name'); return r.error ? [] : (r.data || []); },
    // Children with CCCAP who are scheduled to attend on a weekday (mon..fri), names and dens only (migration 036; admin and admin assistants only).
    // Returns null when it cannot be read (036 not run yet, or this person may not see it).
    async cccapToday(dayKey) {
      const { data, error } = await sb.rpc('cccap_children_today', { day_key: dayKey });
      if (error || !Array.isArray(data)) return null;
      return data.map(r => ({ name: String(r.child_name || '').trim(), den: String(r.den || '').trim(), unsure: !!r.days_unknown })).filter(r => r.name);
    },
    // The cards on a person's Home bookshelf (migration 035): an array of card names (up to 5, maybe none), or null when they have not chosen yet
    // (or 035 has not been run), so the page falls back to the first cards they hold.
    async homeShelf(id) {
      const { data, error } = await sb.from('home_shelf').select('cards').eq('profile_id', id).maybeSingle();
      if (error || !data || !Array.isArray(data.cards)) return null;
      return data.cards.map(String);
    },
    // the shelf with each book's colour (migration 095): { cards, colors }, colors in the same order as cards; null when nothing is saved
    async homeShelfFull(id) {
      const { data, error } = await sb.from('home_shelf').select('cards, colors').eq('profile_id', id).maybeSingle();
      if (error || !data || !Array.isArray(data.cards)) return null;
      return { cards: data.cards.map(String), colors: Array.isArray(data.colors) ? data.colors.map(String) : [] };
    },
    async saveHomeShelf(id, cards, colors) {
      const list = (cards || []).map(String).filter(Boolean).slice(0, 5);
      const row = { profile_id: id, cards: list, updated_at: new Date().toISOString() };
      if (Array.isArray(colors)) row.colors = colors.map(String).slice(0, list.length);
      must(await sb.from('home_shelf').upsert(row, { onConflict: 'profile_id' }));
      return list;
    },
    // Archive: the login is switched off and the person leaves the lists; everything stays and they can be brought back.
    async archivePerson(id) { must(await sb.from(T.logins).update({ active: false }).eq('id', id)); },
    async restorePerson(id) { must(await sb.from(T.logins).update({ active: true }).eq('id', id)); },
    // Delete for good: person and login (server function; it checks the history again and refuses if there is any).
    async deletePerson(id) { return this.manage('delete', { id }); },

    // ---- Subs (migration 063, People plan step 2): a name, a phone and the dens they usually cover; no login ----
    // Every sub, archived ones too (the People page; People on View).
    async subs() { return must(await sb.from('subs').select('id, name, phone, dens, active').order('name')); },
    // The names of active subs, for the Covered by drop-downs and the Your name box (everyone signed in).
    async subNames() {
      const { data, error } = await sb.rpc('sub_names');
      if (error || !Array.isArray(data)) return [];
      return data.map(r => String(r.name || '').trim()).filter(Boolean);
    },
    async addSub(s) { return must(await sb.from('subs').insert({ name: s.name, phone: s.phone || null, dens: s.dens || [] }).select('id').single()); },
    async updateSub(id, patch) { must(await sb.from('subs').update(patch).eq('id', id)); },
    async archiveSub(id) { must(await sb.from('subs').update({ active: false }).eq('id', id)); },
    async restoreSub(id) { must(await sb.from('subs').update({ active: true }).eq('id', id)); },
    async deleteSub(id) { must(await sb.from('subs').delete().eq('id', id)); },

    // Creating a login and resetting a password go through the server function (it holds the secret key).
    async manage(action, body) {
      keptFor(sb).clear();      // the server function can add or change a person: nothing kept for the visit outlives it (people-lib-08)
      const { data, error } = await sb.functions.invoke('manage-people', { body: { action, ...body } });
      if (error) {
        let msg = error.message, answered = false;
        try { const j = await error.context.json(); if (j && j.error) { msg = j.error; answered = true; } } catch (e) { /* no answer from the function */ }
        if (!answered) msg = 'The login service did not answer. Check that the manage-people function is switched on in Supabase. (' + msg + ')';
        throw new Error(msg);
      }
      if (data && data.error) throw new Error(data.error);
      return data;
    },
    // ★ Good to Know's text tabs (migration 093; tools/tracker-cardgtk.js): one row for each card or page and tab ('how', 'policies',
    // 'contact', 'links'); only the admin team can save (the database refuses anyone else), and every save is kept in the history.
    async goodToKnowPages(place) { const r = await sb.from('good_to_know_pages').select('*').eq('place', place); if (r.error) throw r.error; return r.data || []; },
    // "Last changed by" under each Settings box (migration 094; tools/tracker-settings-tabs.js): one row for each box. The database writes
    // it itself when a Settings change is saved (migration 219); the page only reads it.
    async settingsChanges() { const r = await sb.from('settings_changes').select('*'); if (r.error) throw r.error; return r.data || []; },
    // My kids › Saved Weeks (step G1b). Reads one week of the saved attendance rows (every row, so the latest one wins and the corrections show), the dens and the
    // people's names; and adds a correction, which is only ever a new row with a reason (a saved row is never changed; migration 138).
    async savedWeek(monday) {
      const [rows, dens, people] = await Promise.all([
        sb.from('attendance_snapshots').select('week_monday, classroom_id, day_key, child_name, present, reason, created_at, added_by, timing, taken_late, seq').eq('week_monday', monday).order('seq'),
        sb.from('classrooms').select('id, name, kind, sort_order').eq('kind', 'den').order('sort_order'),
        sb.from(T.logins).select('id, display_name, person_name')]);
      return { rows: must(rows) || [], dens: must(dens) || [], people: people.error ? [] : (people.data || []) };
    },
    // the first snapshot of a week (no rows yet): the rows are the originals; a week marker follows
    // A6 (Dec 10, 2026): a new row carries the child's hidden ID when the typed name matches exactly one child on My Kids (none or several: no link)
    async kidIdsByName() {
      const r = await sb.from('kids').select('id, name'); const count = new Map(), byName = new Map();
      if (r.error) return byName;    // a failed read never stops a save: the rows go in without the link
      for (const k of r.data || []) { const n = String(k.name || '').replace(/\s+/g, ' ').trim().toLowerCase(); if (n) { count.set(n, (count.get(n) || 0) + 1); byName.set(n, k.id); } }
      for (const [n, c] of count) if (c > 1) byName.delete(n);
      return byName;
    },
    async addAttendanceOriginals(monday, rows) {
      const ids = rows.length ? await this.kidIdsByName() : new Map(), kid = n => { const id = ids.get(String(n || '').replace(/\s+/g, ' ').trim().toLowerCase()); return id ? { kid_id: id } : {}; };
      if (rows.length) must(await sb.from('attendance_snapshots').insert(rows.filter(c => c.present).map(c => Object.assign({ week_monday: monday, classroom_id: c.classroom_id, day_key: c.day_key, child_name: c.child_name }, kid(c.child_name)))));
      must(await sb.from('attendance_snapshot_weeks').upsert([{ week_monday: monday }], { onConflict: 'week_monday', ignoreDuplicates: true }));
    },
    async addAttendanceCorrections(monday, changes, reason) {
      const why = String(reason || '').trim(); if (!why) throw new Error('A correction needs a reason.');
      const ids = changes.length ? await this.kidIdsByName() : new Map(), kid = n => { const id = ids.get(String(n || '').replace(/\s+/g, ' ').trim().toLowerCase()); return id ? { kid_id: id } : {}; };
      if (changes.length) must(await sb.from('attendance_snapshots').insert(changes.map(c => Object.assign({ week_monday: monday, classroom_id: c.classroom_id, day_key: c.day_key, child_name: c.child_name, present: c.present, reason: why }, kid(c.child_name)))));
      must(await sb.from('attendance_snapshot_weeks').upsert([{ week_monday: monday }], { onConflict: 'week_monday', ignoreDuplicates: true }));
    },
    async saveGoodToKnowPage(place, tab, body) { const r = await sb.rpc('save_good_to_know_page', { p_place: place, p_tab: tab, p_body: body }); if (r.error) throw r.error; return r.data; },
  };
}
// ===== PEOPLE-LIB · people-lib-08 · kept for the visit: lists that rarely change are read once and kept for 10 minutes (site speed, sitting 2 step D) =====
// Every card used to read the den list, the people list and the access lists for itself, so opening the site asked for the same facts
// again and again. Now the first card that asks reads the database, and the others get the same answer without a request.
//   - Kept for 10 minutes: only the reads named with kept.get(...) in people-lib-04 and people-lib-03d (dens, people, names, list words, access).
//   - Cleared at once when THIS tab saves, so the person who made a change always sees it: a database function that is not on the read-only
//     list below clears everything; a row saved to a table clears the kept answers read from that table (TABLES below; an answer with no
//     tables named is cleared by any save). A reload or signing out clears everything too.
//   - Someone else's change shows within 10 minutes or on a reload (Liz, Dec 11, 2026).
//   - Never kept: money and rates (Family Bills), the "Last changed by" lines, the Automations lists, anything a person types in.
export const KEPT_FOR = 10 * 60 * 1000;
const QUIET_AFTER_SAVE = 3000;      // an answer read in the first seconds after a save is kept only for those seconds, so a read that raced the save is soon read again
// Database functions that only read. Any other function counts as a save and clears what is kept (the safe side: a new function clears).
export const READ_ONLY_FUNCTIONS = new Set(['calendar_feed_names', 'can_review_calendar', 'card_owners', 'cccap_children_today', 'coach_staff_ids',
  'data_health_task_places', 'den_rename_preview', 'den_whats_in', 'enrollment_overview', 'logged_child_names', 'my_staff_id',
  'people_names', 'person_for_name', 'person_history', 'schedule_people', 'sub_names', 'task_people']);
// The tables each kept answer is read from. A kept answer not named here is cleared by every save (the people list and names: many tables feed them).
export const KEPT_TABLES = {
  areas: ['access_areas'], roleDefaults: ['role_defaults'], customRolePages: ['custom_role_pages'],
  dens: ['classrooms'], classrooms: ['classrooms'], denList: ['classrooms', 'den_states', 'den_state_history', 'shared_spaces'],
  lists: ['job_titles', 'staff_statuses', 'full_part_times', 'training_types', 'document_kinds', 'checklist_statuses'],
};
const keptBy = new WeakMap();      // one set of kept answers per database connection

export function keptFor(sb) {
  let kept = keptBy.get(sb); if (kept) return kept;
  const held = new Map(); let quietUntil = 0;
  kept = {
    // the kept answer for `name`, or read() now. fresh: read again now. copy: hand each asker its own copy (for plain rows a card may sort or change).
    get(name, read, fresh, copy) {
      const now = Date.now(), h = held.get(name);
      let p;
      if (h && !fresh && now < h.until) p = h.p;
      else {
        p = Promise.resolve().then(read);
        held.set(name, { until: now < quietUntil ? quietUntil : now + KEPT_FOR, p });
        p.catch(() => { const x = held.get(name); if (x && x.p === p) held.delete(name); });
      }
      return copy ? p.then(v => JSON.parse(JSON.stringify(v))) : p;
    },
    // table: a row was saved to this table. No table: clear everything.
    clear(table) {
      for (const name of [...held.keys()]) { const t = KEPT_TABLES[name]; if (!table || !t || t.includes(table)) held.delete(name); }
      quietUntil = Date.now() + QUIET_AFTER_SAVE;
    },
    names() { return [...held.keys()]; },
  };
  keptBy.set(sb, kept);
  // Watch the connection: anything this tab saves clears what is kept.
  try {
    const from = sb.from, rpc = sb.rpc;
    if (typeof from === 'function') sb.from = function (...a) {
      const b = from.apply(sb, a);
      try { for (const m of ['insert', 'update', 'upsert', 'delete']) { const o = b && b[m]; if (typeof o === 'function') b[m] = function (...x) { kept.clear(String(a[0] || '')); return o.apply(b, x); }; } } catch (e) { /* a builder that cannot be watched (a test stand-in) */ }
      return b;
    };
    if (typeof rpc === 'function') sb.rpc = function (fn, ...a) { if (!READ_ONLY_FUNCTIONS.has(fn)) kept.clear(); return rpc.call(sb, fn, ...a); };
  } catch (e) { /* a frozen stand-in connection in a test */ }
  return kept;
}
// ===== PEOPLE-LIB · people-lib-09 · at most 6 requests in flight at once (site speed, sitting 3) =====
// The pages now ask for their lists at the same moment instead of one after another. So that a slow phone or the database is never flooded,
// every request the site sends goes through this one gate (site/platform.js hands it to the database connection): `limit` are sent, the
// rest wait their turn in the order they were asked, and each starts as soon as one before it answers.
//   - Nothing is dropped, re-ordered or answered from a copy: a request only waits.
//   - A request that never answers gives its place back after `giveBackAfter` ms, so six stuck requests cannot stop the site.
export const AT_ONCE = 6;
export function atMostAtOnce(limit, send, giveBackAfter = 30000) {
  let flying = 0;
  const waiting = [];
  const next = () => { while (flying < limit && waiting.length) waiting.shift()(); };
  const gate = function (...args) {
    return new Promise((resolve, reject) => {
      const go = () => {
        flying++;
        let freed = false;
        const free = () => { if (freed) return; freed = true; clearTimeout(timer); flying--; next(); };
        const timer = setTimeout(free, giveBackAfter);
        let sent;
        try { sent = Promise.resolve(send(...args)); } catch (e) { sent = Promise.reject(e); }
        sent.then(v => { free(); resolve(v); }, e => { free(); reject(e); });
      };
      if (flying < limit) go(); else waiting.push(go);
    });
  };
  gate.flying = () => flying;
  gate.waiting = () => waiting.length;
  return gate;
}
