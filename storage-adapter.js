// BUILT from tools/storage-adapter/ by tools/build-tracker.mjs: edit the pieces there, not this file.
// ===== STORAGE-ADAPTER · storage-adapter-01 · what this file is, field conversions, the den helpers (link in, name out), the list codec and the plain name list =====
// Lets the existing tracker page keep calling window.storage.get('pto') / set('pto', json) while
// the data lives in real database tables.
//
//   get(key)  reads the rows and rebuilds the same JSON the old Google Sheet held.
//   set(key)  compares what the page now holds with what it last read, and sends ONLY the rows
//             that were added, changed, or removed.
//
// That second part is the whole point: the old design saved the entire list every time, so a
// stale or failed read could overwrite everyone's data with an empty list. Here a page can never
// touch a row it did not itself change.
//
// All database access goes through the small `db` object (select/insert/update/remove/upsert),
// so the same code runs against Supabase in the browser and an in-memory fake in tests.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = v => typeof v === 'string' && UUID_RE.test(v);

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri'];
const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Same look as the page's own stamp(): "Sep 9 09:44 AM", in the viewer's local time.
export function stampText(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ---------- field conversions (old JSON field <-> database column) ----------
const TYPES = {
  s: { from: v => (v == null ? '' : v), to: v => (v == null ? '' : String(v)) },
  d: { from: v => (v == null ? '' : v), to: v => (v ? String(v) : null) },
  t: { from: v => (v ? String(v).slice(0, 5) : ''), to: v => (v ? String(v) : null) },
  b: { from: v => !!v, to: v => v === true },
  n: { from: v => (v == null ? '' : Number(v)), to: v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? null : n; } },
  a: { from: v => (Array.isArray(v) ? v : []), to: v => (Array.isArray(v) ? v : []) },
  // a list of objects kept as jsonb (covers, migration 087); an empty list is not sent on insert, so it saves before 087 is run
  j: { from: v => (Array.isArray(v) ? v : []), to: v => (Array.isArray(v) ? v : []) },
  // a hidden ID that links to another list (a child, A6): empty when not linked; anything that is not an ID is sent as no link
  u: { from: v => (v ? String(v) : ''), to: v => (isUuid(v) ? v : null) },
  ts: { from: v => v || '', to: v => undefined },  // read-only timestamp (or read-only text)
  rb: { from: v => !!v, to: v => undefined },      // read-only yes / no
  bo: { from: v => !!v, to: v => (v === true ? true : null) }   // a yes that is only sent when yes (staff_can_add, migration 088), so it saves before the migration is run
};
// fields: [[jsonName, column, type], ...]; a den field is [jsonName, typed-name column, 'den', den-link column] (see "dens" below).
// H2 (Dec 8, 2026): the typed-name column is gone from the database (migration 137), so a den field sends only its link. The three tables that
// kept their typed column (calendar entries, work orders, Good to Know) add a fifth word, 'typed', and still send it for a value that is not one den.
// D3 part 1 (migration 168): the three tables that can hold Float (time off, late and early changes, calendar entries) add a sixth word, the
// shared space link column ('shared_space_id'). Such a field saves a den link OR a shared space link, and reads its name from whichever it has.
const toRow = (fields, item, dens = NO_DENS, lenient = false) => {
  const row = {};
  for (const [f, c, ty, link, typed, space] of fields) {
    if (ty === 'den') { Object.assign(row, denToRow(c, link, item[f], dens, typed, lenient, space)); continue; }
    const v = TYPES[ty].to(item[f]); if (v !== undefined) row[c] = v;
  }
  return row;
};
const fromRow = (fields, row, dens = NO_DENS) => {
  const item = {};
  for (const [f, c, ty, link, , space] of fields) item[f] = ty === 'den' ? denShown(row[c], row[link], dens, space ? row[space] : null) : TYPES[ty].from(row[c]);
  return item;
};

// ---------- dens: the link in the database, the name on the page (den move step 4, part 1; plan: docs/plan/den-ids-step-4-pages.md) ----------
// The old tracker page still thinks in den names. This is the one door where that is turned around:
//   on the way in   the name comes from the classrooms list, by the row's den link (so a renamed den shows its new name)
//   on the way out  a save sends the den link only; there is no typed name any more (migration 137 dropped it, H2, Dec 8, 2026)
// Left by name, as before, only for the three tables that kept a typed column (calendar entries, work orders, Good to Know): a value that
// is not one den on the classrooms list (several dens joined with commas on a calendar entry, or an old typed value), and everything
// when the classrooms list is empty or could not be read. Every other table stops and says so instead.
// Site speed, sitting 3: lists are now read at the same moment, so several of them can want one of the shared lists below (dens, children,
// people names) before the first answer is back. They share that one read instead of each asking. A "read it fresh" ask shares only with
// another fresh ask, never with a read that started before it.
const readingNow = new WeakMap();   // db -> Map of name -> the read in flight
export function sharedRead(db, name, work) {
  let m = readingNow.get(db); if (!m) readingNow.set(db, m = new Map());
  if (m.has(name)) return m.get(name);
  const p = Promise.resolve().then(work).finally(() => { if (m.get(name) === p) m.delete(name); });
  m.set(name, p);
  return p;
}
const NO_DENS = { nameOf: new Map(), idOf: new Map(), spaceName: new Map(), spaceId: new Map() };
const DEN_LIST_AGE = 60000;         // how long (ms) a page keeps the classrooms list before reading it again
const denLists = new WeakMap();     // db -> { at, dens }
// Reads the classrooms list (id and name) and the shared spaces list (Float; migration 168) for this database, at most once a minute; used by
// every codec with a den field.
async function denListFor(db, fresh) {
  const had = denLists.get(db);
  if (had && !fresh && Date.now() - had.at < DEN_LIST_AGE) return had.dens;
  return sharedRead(db, fresh ? 'dens fresh' : 'dens', async () => { try {
    const [rows, spaces] = await Promise.all([db.select('classrooms', { order: 'sort_order', pk: 'name' }), db.select('shared_spaces', { order: 'sort_order' })]);
    const dens = { nameOf: new Map(), idOf: new Map(), spaceName: new Map(), spaceId: new Map() };
    for (const r of rows) if (r.id && r.name) { dens.nameOf.set(r.id, r.name); dens.idOf.set(String(r.name).trim(), r.id); }
    for (const s of spaces) if (s.id && s.name) { dens.spaceName.set(s.id, s.name); if (!s.retired) dens.spaceId.set(String(s.name).trim(), s.id); }
    denLists.set(db, { at: Date.now(), dens });
    return dens;
  } catch (e) {
    console.warn('The classrooms list could not be read; dens are read and saved by name for now.', e);
    return had ? had.dens : NO_DENS;
  } });
}
// The den list for these rows; read again when a row carries a den link the list does not know yet (a den added a moment ago).
async function densForRows(db, rows, links) {
  const dens = await denListFor(db);
  const unknown = dens.nameOf.size && rows.some(r => links.some(l => r[l] && !dens.nameOf.has(r[l])));
  return unknown ? denListFor(db, true) : dens;
}
// The den name the page shows for a row: the list's name for its link (its den link, or else its shared space link), or the typed text
// when there is no link or it holds several dens.
const denShown = (typed, linkId, dens, spaceId) => {
  const t = typed == null ? '' : String(typed);
  if (t.includes(',')) return t;
  if (linkId && dens.nameOf.has(linkId)) return dens.nameOf.get(linkId);
  return spaceId && dens.spaceName.has(spaceId) ? dens.spaceName.get(spaceId) : t;
};
// What a den field is compared and saved as: its link for one den on the list (null for no den). A name that is not on the list is never
// sent as text: the save stops and says so (H2). Only the three tables that kept a typed column ('typed') still send the text for a value
// that is not one den (several dens joined with commas, an old typed value) and when the list could not be read.
// A field with a shared space link ('space') sends both links, one of them empty: a shared space (Float) is its own link and no den link.
const denToRow = (col, link, value, dens, typed, lenient, space) => {
  const t = value == null ? '' : String(value);
  const both = (denId, spaceId) => (space ? { [link]: denId, [space]: spaceId } : { [link]: denId });
  if (typed && !dens.nameOf.size) return { [col]: t };
  if (!t.trim()) return both(null, null);
  if (space && dens.spaceId.has(t.trim())) return both(null, dens.spaceId.get(t.trim()));
  const id = dens.idOf.get(t.trim());
  if (id) return both(id, null);
  if (typed) return { [col]: t };
  if (lenient) return both(null, null);      // only when a list is first read, so reading never stops on an old value
  throw new Error('The den "' + t.trim() + '" is not on the dens list (Settings > Dens), so this could not be saved.');
};
// Makes sure every den link about to be sent is in `sent` (the new row or the changed columns); `row` is the whole row, `before` what the
// page last read. The den's name is never added (H2). Only a table that kept its typed column ('typed') sends an empty name for a new row
// with no den, because that column cannot be left out of an insert.
// A field with a shared space link sends its two links together, so a row never keeps the one it had beside the one it gets.
const denNames = (fields, sent, row, dens, before) => {
  for (const [, c, ty, link, typed, space] of fields) {
    if (ty !== 'den' || !(link in row)) continue;
    if (link in sent || (space && space in sent) || (typed && before && c in before)) {
      sent[link] = row[link]; if (space && space in row) sent[space] = row[space];
      if (typed && !row[link] && !before) sent[c] = '';
    }
  }
  return sent;
};
const denLinks = fields => fields.filter(f => f[2] === 'den').map(f => f[3]);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const changedCols = (before, after) => {
  const patch = {};
  for (const c of Object.keys(after)) if (!same(before[c], after[c])) patch[c] = after[c];
  return patch;
};

// ---------- the child link (A6, Dec 10, 2026): a typed child name matched to My Kids, by hidden ID ----------
// A new row, or a row whose typed name was changed, is linked to the child ONLY when the name matches exactly one child on My Kids (capitals and
// extra spaces ignored; Archived children count). None or more than one: no link (never a guess), and the name is saved as typed.
// A8 (Dec 10, 2026): a linked row no longer saves the typed name beside the link (a child link or a typed name, never both, never neither).
export const nameKey = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase();
const KID_LIST_AGE = 60000;         // how long (ms) a page keeps the children list before reading it again
const kidLists = new WeakMap();     // db -> { at, byName }
// A Map of tidied name -> child ID, for names shared by exactly one child. An empty Map when the list could not be read, so a save never stops for it.
export async function kidMatches(db, fresh) {
  const had = kidLists.get(db);
  if (had && !fresh && Date.now() - had.at < KID_LIST_AGE) return had.byName;
  return sharedRead(db, fresh ? 'kid matches fresh' : 'kid matches', async () => { try {
    const rows = await db.select('kids', { order: 'name', pk: 'id' });
    const count = new Map(), byName = new Map();
    for (const r of rows) { const k = nameKey(r.name); if (r.id && k) { count.set(k, (count.get(k) || 0) + 1); byName.set(k, r.id); } }
    for (const [k, n] of count) if (n > 1) byName.delete(k);
    kidLists.set(db, { at: Date.now(), byName });
    return byName;
  } catch (e) {
    console.warn('The children list could not be read; a new row is saved without a child link this time.', e);
    return had ? had.byName : new Map();
  } });
}

// A8 (Dec 10, 2026): the name the page SHOWS for a linked row comes through the link, from the database's name door (logged_child_names,
// migration 146): a person can read the children list only for their own dens, and a drop-in can be in one den while its child is in another.
// A Map of child ID -> name. If the door cannot be asked, the children this person can read are used; a row with no name found shows its typed name.
const kidNameLists = new WeakMap(); // db -> { at, nameOf }
export async function kidNames(db, fresh) {
  const had = kidNameLists.get(db);
  if (had && !fresh && Date.now() - had.at < KID_LIST_AGE) return had.nameOf;
  return sharedRead(db, fresh ? 'kid names fresh' : 'kid names', async () => {
  const nameOf = new Map();
  try {
    const rows = db.rpc ? await db.rpc('logged_child_names') : await db.select('kids', { order: 'name', pk: 'id' });
    for (const r of rows || []) { const id = r.kid_id || r.id; if (id && r.name) nameOf.set(id, r.name); }
  } catch (e) {
    console.warn('The names behind the child links could not be read; linked rows show their typed name this time.', e);
    return had ? had.nameOf : nameOf;
  }
  kidNameLists.set(db, { at: Date.now(), nameOf });
  return nameOf;
  });
}

// The staff record a name leads to, asked from the database (person_for_name, migration 185) and remembered for this visit. Nothing when it
// cannot be asked or nobody has the name (storage-adapter-01b then stops the save and says so).
const personLists = new WeakMap(); // db -> Map of tidied name -> staff record ID
export async function personLink(db, name) {
  const k = nameKey(name);
  if (!k || !db.rpc) return null;
  let had = personLists.get(db);
  if (!had) personLists.set(db, had = new Map());
  if (had.has(k)) return had.get(k);
  try {
    const id = await db.rpc('person_for_name', { p_name: String(name) });
    if (typeof id === 'string' && id) { had.set(k, id); return id; }
  } catch (e) { console.warn('The person behind a name could not be looked up.', e); }
  return null;
}

// ---------- list codec: one table, rows <-> array of items, optional child tables ----------
// children: [{ prop, table, parentCol, fields, order }] e.g. a project's subtasks and comments.
// neverRemove: { flag, set } (the children list, A8b, Dec 11, 2026): this list NEVER sends a delete. An item missing from a saved list is left alone
// (a den login holds a shorter list). A row leaves only when its item carries the flag (the Archive button sets it): the row is then changed with `set`.
// skip: a row the pages must not see in this list (sitting B of the People move: a schedule change of the kind "cover" is the copy of a one-day cover,
// which Timecards shows from the one-day changes). A skipped row is never read, so it is never changed or removed by a save of the list.
// person: where the item keeps its person's name (sittings D and E of the People move). The row keeps the person by link (staff_id) only: the name is
// put in from the link when read, and a new row, or a row whose name changed, is sent with the link of that name (storage-adapter-01b).
// covers: { fk, owner, words, list }: who covers is one cover row per cover. The item's words and list are built from the rows when read, and a
// change is saved through the database's door (covers_set), never into the row itself.
// changes: { table, fk } (E2, migrations 202 and 203): the rows are never edited. A changed or removed item adds a row to the change table, and a row is
// shown as its newest change row says (storage-adapter-01c).
function listCodec({ table, fields, where, order = 'created_at', children = [], archiveOnDelete = false, extraLoad, omitEmptyOnInsert = [], constants = {}, kidFrom, kidKeepName = false, person = '', covers = null, neverRemove = null, skip = null, changes = null }) {
  const links = denLinks(fields);      // this list's den link columns (none for most lists)
  const nameCol = kidFrom ? fields.find(f => f[0] === kidFrom)[1] : '';      // the typed child-name column of a list with a child link
  return {
    async load(db, key, st) {
      // the list, its newest changes, its sub-lists (a task's sub-tasks and comments) and its covers are asked for at the same moment (site speed, sitting 3)
      const [read, newest, crows, cov] = await Promise.all([db.select(table, { eq: where || {}, order }), changes ? newestChanges(db, changes) : null,
        Promise.all(children.map(ch => db.select(ch.table, { order: ch.order || 'created_at' }))), covers ? coversFor(db, covers.fk) : null]);
      const all = changes ? withNewestChange(read, newest, changes) : read, rows = skip ? all.filter(r => !skip(r)) : all;
      const dens = links.length ? await densForRows(db, rows, links) : NO_DENS;
      const kids = {};
      for (const [i, ch] of children.entries()) {
        let crow = crows[i];
        // a stable sort on the order column keeps rows with the same number in the order they were added
        if (ch.sortCol) crow = crow.slice().sort((x, y) => (Number(x[ch.sortCol]) || 0) - (Number(y[ch.sortCol]) || 0));
        kids[ch.prop] = crow;
      }
      st.rows = new Map(); st.kids = {}; st.dens = dens; st.names = new Map(); st.people = new Map(); st.cov = new Map();
      const who = person ? await peopleForRows(db, rows) : null;
      children.forEach(ch => { st.kids[ch.prop] = new Map(); });
      // the names behind the child links (A8); asked again when a row carries a link the list does not know yet
      let shown = kidFrom && !kidKeepName && rows.some(r => r.kid_id) ? await kidNames(db) : new Map();
      if (kidFrom && !kidKeepName && rows.some(r => r.kid_id && !shown.has(r.kid_id))) shown = await kidNames(db, true);
      const items = rows.map(r => {
        const item = Object.assign({ id: r.id }, fromRow(fields, r, dens));
        st.rows.set(r.id, toRow(fields, item, dens, true));      // what the database holds: the typed name as saved (empty on a linked row after 147)
        if (person) { item[person] = who.nameOf.get(r.staff_id) || ''; st.rows.get(r.id).staff_id = r.staff_id || null; st.people.set(r.id, nameKey(item[person])); }
        if (covers) { const c = cov.get(r.id) || NO_COVER; item[covers.words] = c.words; item[covers.list] = c.list; st.cov.set(r.id, coverSig(c.words, c.list)); }
        if (kidFrom && !kidKeepName && r.kid_id && shown.has(r.kid_id)) item[kidFrom] = shown.get(r.kid_id);      // the page shows the linked child's name
        if (kidFrom) st.names.set(r.id, nameKey(item[kidFrom]));
        if (extraLoad) extraLoad(item, r);
        for (const ch of children) {
          item[ch.prop] = kids[ch.prop].filter(c => c[ch.parentCol] === r.id).map(c => {
            const ci = Object.assign({ id: c.id }, fromRow(ch.fields, c));
            const crowSnap = toRow(ch.fields, ci);
            if (ch.sortCol) crowSnap[ch.sortCol] = Number(c[ch.sortCol]) || 0;   // what the database holds now
            st.kids[ch.prop].set(c.id, { parent: r.id, row: crowSnap });
            return ci;
          });
        }
        return item;
      });
      return items;
    },
    async save(db, key, st, list) {
      if (!Array.isArray(list)) throw new Error('Expected a list for ' + key);
      const seen = new Set(), kept = [];
      const inserts = [], updates = [], leaving = [];
      const dens = st.dens || NO_DENS;      // the den list this list was read with, so what is compared and what is sent agree
      for (const item of list) {
        if (!item || !isUuid(item.id)) { console.warn('Skipping an item without a database id in', key, item && item.id); continue; }
        seen.add(item.id);
        if (neverRemove && item[neverRemove.flag] === true) { if (st.rows.has(item.id)) leaving.push(item.id); continue; }      // archived by its button: nothing else about it is sent
        const row = toRow(fields, item, dens);
        kept.push(item);
        if (person) {   // the person link: looked up for a new row or a changed name; otherwise the link the page last read is kept
          const nk = nameKey(item[person]), was = st.rows.get(item.id);
          row.staff_id = was && nk === st.people.get(item.id) ? was.staff_id : await personIdFor(db, item[person]);
          st.people.set(item.id, nk);
        }
        if (kidFrom) {   // the child link (A6): looked up for a new row or a changed name; otherwise the link the page last read is kept
          // A8: a row has a child link OR a typed name, never both. A linked row sends an empty typed name; an unlinked row sends the name as typed.
          const nk = nameKey(item[kidFrom]), isNew = !st.rows.has(item.id);
          // kidKeepName (child transitions, migration 223): the link is added and the name stays filled, because the database's own jobs still read the name there
          if (isNew || nk !== st.names.get(item.id)) { row.kid_id = (await kidMatches(db)).get(nk) || null; if (row.kid_id && !kidKeepName) row[nameCol] = ''; }
          else { const was = st.rows.get(item.id); row.kid_id = was.kid_id || null; if (!kidKeepName) row[nameCol] = was[nameCol]; }      // nothing about the child changed: both stay as saved
          st.names.set(item.id, nk);
        }
        if (!st.rows.has(item.id)) inserts.push(Object.assign({ id: item.id }, row));
        else { const before = st.rows.get(item.id), patch = denNames(fields, changedCols(before, row), row, dens, before); if (Object.keys(patch).length) updates.push([item.id, patch, row]); }
      }
      if (inserts.length) {
        // optional columns left blank are not sent, so a table that has not been given the column yet still works
        const toSend = inserts.map(r => { const c = denNames(fields, Object.assign({}, r, constants), r, dens); omitEmptyOnInsert.forEach(col => { if (c[col] === '' || c[col] === null) delete c[col]; }); return c; });
        await db.insert(table, toSend);
        inserts.forEach(r => { const { id, ...rest } = r; st.rows.set(id, rest); });
      }
      for (const [id, patch, row] of updates) {
        if (changes) { sameOwner(st.rows.get(id), row); await addChange(db, changes, id, row, false); } else await db.update(table, { id }, patch);
        st.rows.set(id, row);
      }
      for (const id of leaving) { await db.update(table, { id }, neverRemove.set); st.rows.delete(id); }
      if (covers) await saveCovers(db, covers, st.cov, kept);      // who covers, after the rows they belong to are saved

      // children of items that still exist
      for (const ch of children) {
        const known = st.kids[ch.prop];
        const cIns = [], cUpd = [], cSeen = new Set();
        for (const item of list) {
          if (!item || !isUuid(item.id)) continue;
          const kidList = Array.isArray(item[ch.prop]) ? item[ch.prop] : [];
          for (let pos = 0; pos < kidList.length; pos++) {
            const ci = kidList[pos];
            if (!ci || !isUuid(ci.id)) { console.warn('Skipping a', ch.prop, 'entry without a database id'); continue; }
            cSeen.add(ci.id);
            const row = toRow(ch.fields, ci);
            if (ch.sortCol) row[ch.sortCol] = pos;          // position in the list, so moving one up or down sticks
            if (!known.has(ci.id)) cIns.push(Object.assign({ id: ci.id, [ch.parentCol]: item.id }, row));
            else { const patch = changedCols(known.get(ci.id).row, row); if (Object.keys(patch).length) cUpd.push([ci.id, patch, row]); }
          }
        }
        if (cIns.length) {
          const toSend = cIns.map(r => { const c = Object.assign({}, r); (ch.omitEmptyOnInsert || []).forEach(col => { if (c[col] === '' || c[col] === null) delete c[col]; }); return c; });
          await db.insert(ch.table, toSend);
          cIns.forEach(r => { const { id, [ch.parentCol]: parent, ...rest } = r; known.set(id, { parent, row: rest }); });
        }
        for (const [id, patch, row] of cUpd) { await db.update(ch.table, { id }, patch); known.set(id, { parent: known.get(id).parent, row }); }
        for (const [id, info] of [...known]) {
          if (seen.has(info.parent) && !cSeen.has(id)) { await db.remove(ch.table, { id }); known.delete(id); }
        }
      }

      // removed items (their children go with them in the database)
      for (const id of [...st.rows.keys()]) {
        if (seen.has(id) || neverRemove) continue;      // a list that never removes: a missing item is left exactly as it is
        if (changes) await addChange(db, changes, id, st.rows.get(id), true);
        else if (archiveOnDelete) await db.update(table, { id }, { archived: true });
        else await db.remove(table, { id });
        st.rows.delete(id);
        for (const ch of children) for (const [cid, info] of [...st.kids[ch.prop]]) if (info.parent === id) st.kids[ch.prop].delete(cid);
      }
    }
  };
}

// ===== STORAGE-ADAPTER · storage-adapter-01b · the person link and the cover rows: links and rows in the database, names and words on the page =====
// Sittings D and E of the People move (migrations 194 to 200). The old tracker page still thinks in names ("who is off", "who covers"). The
// database keeps a person link on the row and one cover row per cover. This is the one place where that is turned around for the lists:
//   on the way in   a row's person is the name its link leads to; "who covers" is built from the row's cover rows
//   on the way out  a save sends the person link only, and who covers goes through the database's door (covers_set); a name that is
//                   nobody on the People list stops the save and says so
const PEOPLE_AGE = 60000;            // how long (ms) a page keeps the people names before asking again
const peopleLists = new WeakMap();   // db -> { at, v: { nameOf, idOf } }
// Everyone's shown name by person link, from the database's name door (people_names). idOf holds a name only when exactly one person who is
// not archived has it.
async function peopleFor(db, fresh) {
  const had = peopleLists.get(db);
  if (had && !fresh && Date.now() - had.at < PEOPLE_AGE) return had.v;
  return sharedRead(db, fresh ? 'people fresh' : 'people', async () => {
  const rows = await db.rpc('people_names'), nameOf = new Map(), idOf = new Map(), count = new Map();
  for (const r of rows || []) if (r.staff_id) nameOf.set(r.staff_id, r.name || '');
  for (const r of rows || []) { const k = nameKey(r.name); if (r.staff_id && !r.archived && k) { count.set(k, (count.get(k) || 0) + 1); idOf.set(k, r.staff_id); } }
  for (const [k, n] of count) if (n > 1) idOf.delete(k);
  const v = { nameOf, idOf };
  peopleLists.set(db, { at: Date.now(), v });
  return v;
  });
}
// the people names for these rows; asked again when a row carries a person link the list does not know yet (a person added a moment ago)
async function peopleForRows(db, rows) {
  const v = await peopleFor(db);
  return rows.some(r => r.staff_id && !v.nameOf.has(r.staff_id)) ? peopleFor(db, true) : v;
}
// The person link for a name: the page's own list first, then the database's matching (it also knows a login's display name). Nobody found:
// the save stops here.
async function personIdFor(db, name) {
  const k = nameKey(name);
  if (!k) throw new Error('This needs a person, so it could not be saved.');
  const v = await peopleFor(db);
  if (v.idOf.has(k)) return v.idOf.get(k);
  const id = await personLink(db, name);
  if (id) return id;
  throw new Error('"' + String(name).trim() + '" is not on the People list, so this could not be saved.');
}

// ---------- who covers: one cover row per cover (the covers table), read into the page's words and list ----------
const NO_COVER = { words: '', list: [] };
const hhmm = v => (v ? String(v).slice(0, 5) : '');
const coverSig = (words, list) => JSON.stringify([String(words == null ? '' : words), Array.isArray(list) ? list : []]);
// { parent ID: { words, list } } for one kind of parent (fk: the cover row's link to it). A cover shows the words kept on its row, or else its
// person's name. One cover with no time of its own is the words and an empty list, as the pages have always held it.
async function coversFor(db, fk) {
  const rows = (await db.select('covers', { order: 'sort_order' })).filter(r => r[fk]);
  const who = rows.some(r => r.staff_id) ? await peopleForRows(db, rows) : { nameOf: new Map() };
  const by = new Map();
  for (const r of rows) { if (!by.has(r[fk])) by.set(r[fk], []); by.get(r[fk]).push(r); }
  const out = new Map();
  for (const [id, list] of by) {
    const named = list.map(r => ({ person: String(r.old_words || '').trim() || who.nameOf.get(r.staff_id) || '', start: hhmm(r.start_time), end: hhmm(r.end_time) })).filter(c => c.person);
    const timed = named.some(c => c.start || c.end);
    out.set(id, { words: named.map(c => c.person).join(', '), list: named.length <= 1 && !timed ? [] : named });
  }
  return out;
}
// Saves who covers for the items whose words or list changed since they were read (or that are new and have some), through the door.
// cfg: { fk, owner, words, list }; held: Map of parent ID -> what the page last read, as coverSig.
async function saveCovers(db, cfg, held, items) {
  for (const item of items) {
    const sig = coverSig(item[cfg.words], item[cfg.list]);
    if (sig === (held.get(item.id) || coverSig('', []))) continue;
    await db.rpc('covers_set', { p_owner: cfg.owner, p_id: item.id, p_list: Array.isArray(item[cfg.list]) ? item[cfg.list] : [], p_words: String(item[cfg.words] == null ? '' : item[cfg.words]) });
    held.set(item.id, sig);
  }
}
// ===== STORAGE-ADAPTER · storage-adapter-01c · a list whose rows are never edited: a change is a new row beside them =====
// E2 (migrations 202 and 203; plan docs/plan/payroll.md, "E2 and E3 as built"; DB 30: a required record is never edited). A Timecard fix
// stays one row for good. Mark Corrected, Mark Not Corrected, Edit and Remove each ADD a row to the list's change table: what the fix says
// from then on, and "removed" yes or no. The old tracker page still thinks in a plain list, so this is the one place where that is turned
// around:
//   on the way in   each row is shown as its newest change row says; a row whose newest change says removed is left out
//   on the way out  a changed item adds a change row (never a change to the row itself); a removed item adds a change row that says removed
// changes: { table, fk } on a list codec switches it on (storage-adapter-01, the list codec).

// The newest change row of each row, by the row's ID (the change rows are read in the order they were added).
async function newestChanges(db, changes) {
  const newest = new Map();
  for (const c of await db.select(changes.table, { order: 'seq' })) newest.set(c[changes.fk], c);
  return newest;
}
// The rows as the pages show them: the newest change laid over each row; removed rows left out.
function withNewestChange(rows, newest, changes) {
  const out = [];
  for (const r of rows) {
    const c = newest.get(r.id);
    if (!c) { out.push(r); continue; }
    if (c.retired) continue;
    const shown = Object.assign({}, r);
    for (const k of Object.keys(c)) if (!CHANGE_OWN.includes(k) && k !== changes.fk) shown[k] = c[k];
    out.push(shown);
  }
  return out;
}
const CHANGE_OWN = ['id', 'seq', 'retired', 'created_at', 'created_by'];      // the change row's own facts, not the fix's
// Adds one change row: everything the row says now (never its person: a fix stays with its person), and removed yes or no.
async function addChange(db, changes, id, row, removed) {
  const now = Object.assign({}, row);
  delete now.staff_id;
  await db.insert(changes.table, [Object.assign({ [changes.fk]: id }, now, removed ? { retired: true } : {})]);
}
// A fix is never moved to another person: the page removes it and adds a new one (daily-15). Anything else that tries is stopped here.
function sameOwner(before, row) {
  if (before && 'staff_id' in before && 'staff_id' in row && before.staff_id !== row.staff_id) {
    throw new Error('A Timecard fix stays with its person. Remove it and add a new one for the other person.');
  }
}
// ===== STORAGE-ADAPTER · storage-adapter-02 · one codec per list (time off, drop-ins, the Kids roster ...), playground entries, the newsletter, small settings =====
// ---------- the codecs, one per storage key ----------
// ---------- the School Calendar (B8b part 1, Dec 15, 2026; migration 163) ----------
// A calendar row's kind is a link to the Calendar Kinds list (Closure, Event, Holiday: migration 133). The kind is the home; the typed type
// beside it is written by the database and never sent from here. The old page still thinks in the kind's key ('closure', 'event',
// 'holiday'), so this is the one door where that is turned around: on the way in each item gets `type` = its kind's key, on the way out
// the item's `type` is sent as the kind link.
// A calendar row is NEVER deleted (the database refuses it). Retired rows are not loaded, so a save can never touch one. A row leaves the
// list only when its item carries `retired: true` (the Retire button): the row is kept and flagged. An item missing from a saved list is left alone.
const CAL_ROWS = listCodec({ table: 'special_days', where: { retired: false }, neverRemove: { flag: 'retired', set: { retired: true } },
  fields: [['kindId', 'kind_id', 'u'], ['date', 'day_date', 'd'], ['title', 'title', 's'], ['time', 'time_text', 's'], ['notes', 'notes', 's']] });
const calendarKindRows = db => db.select('calendar_kinds', { order: 'sort_order', pk: 'key' });
const SPECIAL_DAYS = {
  async load(db, key, st) {
    const kinds = await calendarKindRows(db), keyOf = new Map(kinds.map(k => [k.id, k.key]));
    const items = await CAL_ROWS.load(db, key, st);
    st.kindOf = new Map(kinds.map(k => [k.key, k.id]));
    items.forEach(i => { i.type = keyOf.get(i.kindId) || ''; });
    return items;
  },
  async save(db, key, st, list) {
    if (!Array.isArray(list)) throw new Error('Expected a list for ' + key);
    const kindOf = st.kindOf || new Map();
    const out = list.map(i => {
      if (!i || i.retired === true) return i;
      if (!kindOf.has(i.type)) throw new Error('The kind "' + (i.type || '') + '" is not on the Calendar Kinds list, so this could not be saved.');
      return Object.assign({}, i, { kindId: kindOf.get(i.type) });
    });
    await CAL_ROWS.save(db, key, st, out);
  }
};
// The Calendar Kinds list, for the Kind drop-down and the 🔒 Fixed list on Settings › School Calendar. Read only: it is changed by a migration.
// mainAdmin: a kind that closes the center or moves due dates changes bill amounts, so only the main admin adds or changes its rows (the database enforces it).
const CALENDAR_KINDS = {
  async load(db) {
    return (await calendarKindRows(db)).filter(k => !k.retired).map(k => ({ id: k.id, key: k.key, name: k.name, closesCenter: !!k.closes_center, movesDueDates: !!k.moves_due_dates, mainAdmin: !!(k.closes_center || k.moves_due_dates) }));
  },
  async save() { throw new Error('The Calendar Kinds list is a fixed list.'); }
};

const LISTS = {
  tasks: listCodec({ table: 'tasks', where: { archived: false }, archiveOnDelete: true, omitEmptyOnInsert: ['description', 'link', 'howTo', 'staff_can_add'],
    // days: Repeat on (migration 075; empty = every day)
    fields: [['name', 'name', 's'], ['description', 'description', 's'], ['howTo', 'how_to', 's'], ['link', 'link', 's'], ['category', 'category', 's'], ['time', 'time_text', 's'], ['days', 'repeat_days', 'a'], ['staffCanAdd', 'staff_can_add', 'bo']] }),
  // pay (paid / half / unpaid, migration 021) stays blank until someone decides, so a blank is not sent on insert
  // dayPart ('' whole day | am | pm | time, with startTime / endTime) and notes: migration 084 (+ Add time off); not sent when empty, so a
  // whole day still saves before 084 is run
  // the person (person) is a link, and who covers (coverage, covers) are cover rows: sittings D and E of the People move (storage-adapter-01b)
  pto: listCodec({ table: 'pto_requests', person: 'person', covers: { fk: 'pto_request_id', owner: 'pto_requests', words: 'coverage', list: 'covers' }, omitEmptyOnInsert: ['pay', 'day_part', 'start_time', 'end_time', 'notes'],
    fields: [['date', 'request_date', 'd'], ['dayType', 'day_type', 's'], ['classroom', 'classroom', 'den', 'classroom_id', '', 'shared_space_id'], ['approved', 'approved', 'b'], ['pay', 'pay', 's'],
      ['dayPart', 'day_part', 's'], ['startTime', 'start_time', 't'], ['endTime', 'end_time', 't'], ['notes', 'notes', 's']] }),
  subrequests: listCodec({ table: 'sub_requests', person: 'requestedBy',
    fields: [['date', 'request_date', 'd'], ['classroom', 'classroom', 'den', 'classroom_id'], ['status', 'status', 's'], ['notes', 'notes', 's']] }),
  // correctedBy / correctedAt are stamped by the database (migration 018) when someone marks it corrected; read only here
  // E2 (migrations 202 and 203): a fix is never edited or deleted; Mark Corrected, Edit and Remove add a change row (storage-adapter-01c)
  timecardcorrections: listCodec({ table: 'timecard_corrections', person: 'person', changes: { table: 'timecard_correction_changes', fk: 'correction_id' },
    extraLoad: (item, r) => { item.correctedBy = r.corrected_by_name || ''; item.correctedAt = r.corrected_at || ''; },
    fields: [['date', 'correction_date', 'd'], ['correctionType', 'correction_type', 's'], ['time', 'time_value', 't'], ['notes', 'notes', 's'], ['corrected', 'corrected', 'b']] }),
  latepickups: listCodec({ table: 'late_pickups', omitEmptyOnInsert: ['kid_id'], kidFrom: 'child',
    fields: [['kidId', 'kid_id', 'u'], ['child', 'child', 's'], ['date', 'pickup_date', 'd'], ['time', 'pickup_time', 't'], ['notes', 'notes', 's'], ['noCall', 'no_call', 'b'], ['police', 'police', 'b']] }),
  dropins: listCodec({ table: 'drop_ins', omitEmptyOnInsert: ['kid_id'], kidFrom: 'name',
    fields: [['kidId', 'kid_id', 'u'], ['name', 'name', 's'], ['date', 'drop_date', 'd'], ['classroom', 'classroom', 'den', 'classroom_id']] }),
  vacations: listCodec({ table: 'vacations', omitEmptyOnInsert: ['kid_id'], kidFrom: 'childName',
    fields: [['kidId', 'kid_id', 'u'], ['childName', 'child_name', 's'], ['classroom', 'classroom', 'den', 'classroom_id'], ['startDate', 'start_date', 'd'], ['endDate', 'end_date', 'd']] }),
  snackrequests: listCodec({ table: 'snack_requests',
    fields: [['person', 'person', 's'], ['text', 'request_text', 's'], ['date', 'request_date', 'd'], ['ordered', 'ordered', 'b']] }),
  workorders: listCodec({ table: 'work_orders',
    fields: [['person', 'person', 's'], ['classroom', 'classroom', 'den', 'classroom_id', 'typed'], ['date', 'order_date', 'd'], ['status', 'status', 's'], ['notes', 'notes', 's']] }),
  contactrequests: listCodec({ table: 'contact_requests',
    fields: [['type', 'type', 's'], ['person', 'person', 's'], ['date', 'request_date', 'd'], ['message', 'message', 's'], ['handled', 'handled', 'b'], ['submittedAt', 'created_at', 'ts']] }),
  schedulechanges: listCodec({ table: 'schedule_changes', person: 'person', covers: { fk: 'schedule_change_id', owner: 'schedule_changes', words: 'coveredBy', list: 'covers' }, skip: r => r.change_type === 'cover',
    fields: [['classroom', 'classroom', 'den', 'classroom_id', '', 'shared_space_id'], ['date', 'change_date', 'd'], ['type', 'change_type', 's'],
      ['arrivalTime', 'arrival_time', 't'], ['departureTime', 'departure_time', 't'], ['returnTime', 'return_time', 't'],
      ['notes', 'notes', 's'], ['approved', 'approved', 'b']] }),
  specialdays: SPECIAL_DAYS,
  calendarkinds: CALENDAR_KINDS,
  // only the children who are Active are loaded (On hold and Archived children are kept by the database, not shown in the daily pages); the program, start date and
  // status are shared with Family bills (migration 037), and the flags are read-only here (the Got it / Confirm roster buttons go through the database)
  // A8b (Dec 11, 2026): a child's name is saved as first and last name; the full name is worked out by the database and only read here.
  // A child is never deleted: Archive sets the status, and a child missing from a saved list is left alone.
  kids: listCodec({ table: 'kids', where: { status: 'active' }, neverRemove: { flag: 'archived', set: { status: 'archived' } },
    fields: [['name', 'name', 'ts'], ['firstName', 'first_name', 's'], ['lastName', 'last_name', 's'], ['birthday', 'birthday', 'd'], ['classroom', 'classroom', 'den', 'classroom_id'], ['days', 'days', 'a'], ['program', 'program', 's'], ['startDate', 'start_date', 'd'],
      ['billingNote', 'billing_changed_note', 'ts'], ['billingAt', 'billing_changed_at', 'ts'], ['confirmRoster', 'confirm_roster', 'rb']] }),
  newchildren: listCodec({ table: 'new_children',
    fields: [['name', 'name', 's'], ['birthday', 'birthday', 'd'], ['classroom', 'classroom', 'den', 'classroom_id'], ['startDate', 'start_date', 'd'], ['notes', 'notes', 's'], ['days', 'days', 'a']] }),
  // the link to the child (migration 223, Liz, Dec 29, 2026): filled from the Roster name picked on the form; the name stays filled too (kidKeepName)
  childtransitions: listCodec({ table: 'child_transitions', omitEmptyOnInsert: ['kid_id'], kidFrom: 'childName', kidKeepName: true,
    fields: [['kidId', 'kid_id', 'u'], ['childName', 'child_name', 's'], ['birthday', 'birthday', 'd'], ['category', 'category', 's'], ['currentClassroom', 'current_classroom', 'den', 'current_classroom_id'],
      ['futureClassroom', 'future_classroom', 'den', 'future_classroom_id'], ['transitionType', 'transition_type', 's'], ['transitionDate', 'transition_date', 'd'], ['notes', 'notes', 's'], ['status', 'status', 's'],
      ['futureProgram', 'future_program', 's'], ['futureDays', 'future_days', 'a']],
    children: [{ prop: 'thread', table: 'child_transition_comments', parentCol: 'transition_id',
      fields: [['name', 'author', 's'], ['text', 'body', 's']] }] }),
  goodtoknownotes: listCodec({ table: 'good_to_know',
    fields: [['classroom', 'classroom', 'den', 'classroom_id', 'typed'], ['date', 'note_date', 'd'], ['text', 'note', 's'], ['addedBy', 'added_by', 's'], ['retiredOn', 'retired_on', 'd'], ['retiredBy', 'retired_by', 's'], ['card', 'card', 's'], ['addedAt', 'created_at', 'ts']] }),
  classroomrequests: listCodec({ table: 'classroom_requests',
    fields: [['person', 'person', 's'], ['month', 'month', 's'], ['classroom', 'classroom', 'den', 'classroom_id'], ['date', 'request_date', 'd'], ['price', 'price', 'n'], ['url', 'url', 's'], ['notes', 'notes', 's']] }),
  projecttasks: listCodec({ table: 'project_tasks', omitEmptyOnInsert: ['owner', 'urgency', 'added_by'],
    fields: [['title', 'title', 's'], ['project', 'project', 's'], ['owner', 'owner', 's'], ['startDate', 'start_date', 'd'], ['dueDate', 'due_date', 'd'], ['status', 'status', 's'],
      ['repeat', 'repeat', 's'], ['notes', 'notes', 's'], ['howTo', 'how_to', 's'], ['urgency', 'urgency', 's'], ['addedBy', 'added_by', 's']],
    children: [
      { prop: 'subtasks', table: 'project_subtasks', parentCol: 'project_task_id', sortCol: 'sort_order', omitEmptyOnInsert: ['due_date'],
        fields: [['text', 'note', 's'], ['done', 'done', 'b'], ['assignee', 'assignee', 's'], ['howTo', 'how_to', 's'], ['dueDate', 'due_date', 'd']] },
      { prop: 'thread', table: 'project_comments', parentCol: 'project_task_id',
        fields: [['name', 'author', 's'], ['text', 'body', 's']] }] })
};

// Playground/gym entries keep their whole object in one JSON column.
const pgCodec = {
  async load(db, key, st) {
    const rows = await db.select('pg_entries', { order: 'created_at' });
    const clean = d => { const { id, ...rest } = d || {}; return rest; };   // an old sheet id may still sit inside the data
    st.rows = new Map(rows.map(r => [r.id, clean(r.data)]));
    return rows.map(r => Object.assign({}, clean(r.data), { id: r.id }));
  },
  async save(db, key, st, list) {
    const seen = new Set();
    for (const item of (Array.isArray(list) ? list : [])) {
      if (!item || !isUuid(item.id)) continue;
      seen.add(item.id);
      const { id, ...data } = item;
      if (!st.rows.has(id)) { await db.insert('pg_entries', [{ id, data }]); st.rows.set(id, data); }
      else if (!same(st.rows.get(id), data)) { await db.update('pg_entries', { id }, { data }); st.rows.set(id, data); }
    }
    for (const id of [...st.rows.keys()]) if (!seen.has(id)) { await db.remove('pg_entries', { id }); st.rows.delete(id); }
  }
};

// Newsletter: five lists in one table, told apart by `kind`.
const NEWS_KINDS = { overall: 'overall', dates: 'dates', coaching: 'coaching', classroomUpdates: 'classroom_updates', flyers: 'flyers' };
const NEWS_DEN = [['classroom', 'classroom', 'den', 'classroom_id']];      // a den update's den (only the classroom_updates kind has one)
const newsletterCodec = {
  async load(db, key, st) {
    const rows = await db.select('newsletter_items', { order: 'created_at' });
    const dens = st.dens = await densForRows(db, rows, denLinks(NEWS_DEN));
    st.rows = new Map();
    const out = { overall: [], dates: [], coaching: [], classroomUpdates: [], flyers: [] };
    for (const r of rows) {
      const prop = Object.keys(NEWS_KINDS).find(p => NEWS_KINDS[p] === r.kind);
      if (!prop) continue;
      const item = { id: r.id, text: r.note, issue: r.issue || '', archived: !!r.archived };
      if (prop === 'dates') item.date = r.item_date || '';
      if (prop === 'classroomUpdates') item.classroom = denShown(r.classroom, r.classroom_id, dens);
      out[prop].push(item);
      st.rows.set(r.id, Object.assign({ kind: r.kind, note: r.note, issue: r.issue || '', archived: !!r.archived, item_date: r.item_date || null },
        prop === 'classroomUpdates' ? toRow(NEWS_DEN, item, dens, true) : {}));
    }
    return out;
  },
  async save(db, key, st, obj) {
    const seen = new Set();
    const dens = st.dens || NO_DENS;
    for (const [prop, kind] of Object.entries(NEWS_KINDS)) {
      for (const item of ((obj && obj[prop]) || [])) {
        if (!item || !isUuid(item.id)) { console.warn('Skipping a newsletter item without a database id'); continue; }
        seen.add(item.id);
        const row = Object.assign({ kind, note: String(item.text || ''), issue: String(item.issue == null ? '' : item.issue), archived: item.archived === true,
          item_date: kind === 'dates' && item.date ? item.date : null }, kind === 'classroom_updates' ? toRow(NEWS_DEN, item, dens) : {});
        if (!st.rows.has(item.id)) { await db.insert('newsletter_items', [denNames(NEWS_DEN, Object.assign({ id: item.id }, row), row, dens)]); st.rows.set(item.id, row); }
        else { const before = st.rows.get(item.id), patch = denNames(NEWS_DEN, changedCols(before, row), row, dens, before); if (Object.keys(patch).length) { await db.update('newsletter_items', { id: item.id }, patch); st.rows.set(item.id, row); } }
      }
    }
    for (const id of [...st.rows.keys()]) if (!seen.has(id)) { await db.remove('newsletter_items', { id }); st.rows.delete(id); }
  }
};

// Small admin-only documents (laundry grid, category blurbs, ...).
function settingsCodec(settingKey, fallback) {
  return {
    async load(db, key, st) {
      const rows = await db.select('app_settings', { eq: { key: settingKey }, pk: 'key' });
      st.value = rows.length ? rows[0].value : undefined;
      return rows.length ? rows[0].value : fallback();
    },
    async save(db, key, st, value) {
      if (same(st.value, value)) return;
      await db.upsert('app_settings', [{ key: settingKey, value, updated_at: new Date().toISOString() }], 'key');
      st.value = value;
    }
  };
}

// The old shared passwords are gone (real logins replace them): reads see "nothing configured",
// writes are ignored.
const accessConfigCodec = {
  async load() { return { adminPassword: '', classroomPasswords: {} }; },
  async save() {}
};

// ===== STORAGE-ADAPTER · storage-adapter-03 · one day of check-offs and comments, one week of calendar entries, attendance snapshots =====
// ---------- one day of check-offs and comments: entries:YYYY-MM-DD ----------
const entriesCodec = {
  async load(db, key, st) {
    const day = key.slice('entries:'.length);
    const log = await db.select('task_log', { eq: { log_date: day }, pk: 'task_id' });
    const comments = await db.select('task_comments', { eq: { log_date: day }, order: 'created_at' });
    st.log = new Map(log.map(r => [r.task_id, !!r.done]));
    st.comments = new Map(comments.map(c => [c.id, true]));
    const out = {};
    log.forEach(r => { out[r.task_id] = { done: !!r.done, at: r.done ? stampText(r.done_at) : '', thread: [] }; });
    comments.forEach(c => {
      out[c.task_id] = out[c.task_id] || { thread: [] };
      out[c.task_id].thread = out[c.task_id].thread || [];
      out[c.task_id].thread.push({ id: c.id, name: c.author, text: c.body, at: stampText(c.created_at) });
    });
    return out;
  },
  async save(db, key, st, obj) {
    const day = key.slice('entries:'.length);
    const seenComments = new Set(), newComments = [];
    for (const [taskId, e] of Object.entries(obj || {})) {
      if (!e || typeof e !== 'object') continue;
      if (!isUuid(taskId)) { console.warn('Skipping check-off for a task without a database id', taskId); continue; }
      const done = typeof e.done === 'boolean' ? e.done : !!((e.lb && e.lb.done) || (e.pt && e.pt.done));
      if (done !== (st.log.get(taskId) || false)) {
        await db.upsert('task_log', [{ task_id: taskId, log_date: day, done, done_at: done ? new Date().toISOString() : null }], 'task_id,log_date');
        st.log.set(taskId, done);
      }
      for (const m of (Array.isArray(e.thread) ? e.thread : [])) {
        if (!m || !isUuid(m.id)) { console.warn('Skipping a comment without a database id'); continue; }
        seenComments.add(m.id);
        if (!st.comments.has(m.id)) newComments.push({ id: m.id, task_id: taskId, log_date: day, author: String(m.name || m.author || ''), body: String(m.text || '') });
      }
    }
    if (newComments.length) { await db.insert('task_comments', newComments); newComments.forEach(c => st.comments.set(c.id, true)); }
    for (const id of [...st.comments.keys()]) if (!seenComments.has(id)) { await db.remove('task_comments', { id }); st.comments.delete(id); }
  }
};

// ---------- one week of Week Review: week:<monday> ----------
// Sittings D and E of the People move: an entry's den is its den link (or its shared space link); an entry for several dens ("Fox Den, Lion Den")
// has no link of its own and one den row per den (week_entry_dens), saved through the database's door (week_entry_set_dens). Who covers an entry
// are cover rows (storage-adapter-01b). No typed den text and no typed cover words are read or sent.
const WEEK_FIELDS = [['title', 'title', 's'], ['classroom', 'classroom', 'den', 'classroom_id', '', 'shared_space_id'], ['dayType', 'day_type', 's'], ['time', 'time_text', 's'], ['notes', 'notes', 's'], ['extraSupport', 'extra_support', 's'], ['workTime', 'work_time', 'b'], ['waiting', 'waiting', 'b']];
const WEEK_COVERS = { fk: 'week_entry_id', owner: 'week_entries', words: 'coveredBy', list: 'covers' };
const manyDens = v => String(v == null ? '' : v).includes(',');
// the dens of an entry for several dens, as the door takes them: [{ classroom_id } or { shared_space_id }], in the order typed
const weekPlaces = (text, dens) => String(text).split(',').map(p => p.trim()).filter(Boolean).map(p => {
  if (dens.spaceId.has(p)) return { shared_space_id: dens.spaceId.get(p) };
  if (dens.idOf.has(p)) return { classroom_id: dens.idOf.get(p) };
  throw new Error('The den "' + p + '" is not on the dens list (Settings > Dens), so this could not be saved.');
});
const weekCodec = {
  async load(db, key, st) {
    const monday = key.slice('week:'.length);
    const rows = await db.select('week_entries', { between: ['entry_date', monday, addDays(monday, 6)], order: 'created_at' });
    // an entry for one den reads its den link; an entry for several dens reads its den rows, in their order
    const dens = st.dens = await densForRows(db, rows, denLinks(WEEK_FIELDS));
    const ids = new Set(rows.map(r => r.id)), denRows = new Map();
    if (rows.some(r => !r.classroom_id && !r.shared_space_id)) for (const d of await db.select('week_entry_dens', { order: 'sort_order' })) {
      if (!ids.has(d.week_entry_id)) continue;
      const name = d.classroom_id ? dens.nameOf.get(d.classroom_id) : dens.spaceName.get(d.shared_space_id);
      if (name) { if (!denRows.has(d.week_entry_id)) denRows.set(d.week_entry_id, []); denRows.get(d.week_entry_id).push(name); }
    }
    const cov = rows.length ? await coversFor(db, WEEK_COVERS.fk) : new Map();
    st.rows = new Map(); st.cov = new Map(); st.places = new Map();
    const out = {};
    for (const r of rows) {
      const idx = Math.round((new Date(r.entry_date + 'T00:00:00Z') - new Date(monday + 'T00:00:00Z')) / 86400000);
      const dayKey = DAY_KEYS[idx];
      if (!dayKey) continue;
      const entry = Object.assign({ id: r.id }, fromRow(WEEK_FIELDS, r, dens));
      if (!r.classroom_id && !r.shared_space_id && denRows.has(r.id)) entry.classroom = denRows.get(r.id).join(', ');
      const c = cov.get(r.id) || NO_COVER; entry.coveredBy = c.words; entry.covers = c.list; st.cov.set(r.id, coverSig(c.words, c.list));
      st.places.set(r.id, String(entry.classroom || ''));
      out[dayKey] = out[dayKey] || {};
      (out[dayKey][r.task_id] = out[dayKey][r.task_id] || []).push(entry);
      st.rows.set(r.id, Object.assign({ task_id: r.task_id, entry_date: r.entry_date }, toRow(WEEK_FIELDS, manyDens(entry.classroom) ? Object.assign({}, entry, { classroom: '' }) : entry, dens, true)));
    }
    return out;
  },
  async save(db, key, st, obj) {
    const monday = key.slice('week:'.length);
    const seen = new Set(), inserts = [], updates = [], kept = [], places = [];
    const dens = st.dens || NO_DENS;
    for (const [dayKey, byTask] of Object.entries(obj || {})) {
      const idx = DAY_KEYS.indexOf(dayKey);
      if (idx < 0) continue;
      for (const [taskId, val] of Object.entries(byTask || {})) {
        if (!isUuid(taskId)) { console.warn('Skipping Week Review entries for a task without a database id', taskId); continue; }
        for (const e of (Array.isArray(val) ? val : (val ? [val] : []))) {
          if (!e || !isUuid(e.id)) { console.warn('Skipping a Week Review entry without a database id'); continue; }
          seen.add(e.id);
          // several dens: no link on the entry itself, and its den rows through the door; one den: its link, and its one den row through the door
          const many = manyDens(e.classroom), spots = many ? weekPlaces(e.classroom, dens) : null;
          const row = Object.assign({ task_id: taskId, entry_date: addDays(monday, idx) }, toRow(WEEK_FIELDS, many ? Object.assign({}, e, { classroom: '' }) : e, dens));
          kept.push(e);
          if (!st.rows.has(e.id) || String(e.classroom || '') !== st.places.get(e.id)) places.push([e.id, spots, String(e.classroom || '')]);
          if (!st.rows.has(e.id)) inserts.push(Object.assign({ id: e.id }, row));
          else { const before = st.rows.get(e.id), patch = denNames(WEEK_FIELDS, changedCols(before, row), row, dens, before); if (Object.keys(patch).length) updates.push([e.id, patch, row]); }
        }
      }
    }
    if (inserts.length) { await db.insert('week_entries', inserts.map(r => { const c = denNames(WEEK_FIELDS, Object.assign({}, r), r, dens); if (c.extra_support === '') delete c.extra_support; if (c.work_time === false) delete c.work_time; if (c.waiting === false) delete c.waiting; return c; })); inserts.forEach(r => { const { id, ...rest } = r; st.rows.set(id, rest); }); }
    for (const [id, patch, row] of updates) { await db.update('week_entries', { id }, patch); st.rows.set(id, row); }
    // an entry's den rows, after the entry itself is saved: the door writes them from the entry's link, or from the dens given
    for (const [id, spots, text] of places) { await db.rpc('week_entry_set_dens', { p_entry: id, p_places: spots }); st.places.set(id, text); }
    await saveCovers(db, WEEK_COVERS, st.cov, kept);
    for (const id of [...st.rows.keys()]) if (!seen.has(id)) { await db.remove('week_entries', { id }); st.rows.delete(id); st.cov.delete(id); st.places.delete(id); }
  }
};

// ---------- attendance snapshots: { monday: { room: { mon: [names] } } } ----------
// H2 (Dec 8, 2026): a snapshot row holds its den by link (classroom_id) only; the typed den name column is gone (migration 137).
// The page keys a den by its short word ("Fox"), so the list's "Fox Den" is shown as "Fox" and "Fox" is turned back into the den's link.
const snapKey = (w, c, d, n) => [w, c, d, n].join('\u0001');
const snapRoom = name => String(name == null ? '' : name).trim().replace(/\s+Den$/i, '');
const snapDenId = (key, dens) => {
  const k = String(key == null ? '' : key).trim().toLowerCase(); if (!k) return '';
  for (const [name, id] of dens.idOf) { const n = name.toLowerCase(); if (n === k || n === k + ' den') return id; }
  return '';
};
// G1 (Dec 9, 2026, DB 30): a saved attendance row is never changed or removed (the database refuses both). The page only ADDS:
//   - a child not yet saved for a week/den/day becomes a new "original" row (the database stamps it; a week that has ended takes none);
//   - the 📸 re-take of the current week sets globalThis.attendanceCorrection = { monday, reason }: a child who is no longer on the live roster
//     becomes a new correction row "not here" with that reason, and a child corrected away who is back becomes a "here" correction.
//   Nothing else is ever corrected or removed by a save, so an old page can never undo what another page or the Monday job saved.
// The latest row for a week, den, day and child wins when the grid is read (newest "seq"); a latest row that says "not here" leaves the child off.
const addOriginals = async (db, st, adds) => {
  if (!adds.length) return;
  try { await db.insert('attendance_snapshots', adds.map(([, r]) => r)); adds.forEach(([k]) => { st.rows.add(k); st.here.add(k); }); return; }
  catch (e) { if (!(e && (e.code === '23505' || /duplicate key/i.test(e.message || '')))) throw e; }
  // the Monday job (or another page) added some of these first: read the weeks again and add only what is still missing
  const have = new Set();
  for (const w of new Set(adds.map(([, r]) => r.week_monday))) for (const r of await db.select('attendance_snapshots', { eq: { week_monday: w } })) have.add(snapKey(r.week_monday, r.classroom_id, r.day_key, r.child_name));
  const rest = adds.filter(([k]) => !have.has(k));
  if (rest.length) await db.insert('attendance_snapshots', rest.map(([, r]) => r));
  adds.forEach(([k]) => { st.rows.add(k); st.here.add(k); });
};
const attendanceCodec = {
  async load(db, key, st) {
    const raw = await db.select('attendance_snapshots', { order: 'week_monday' });
    const weeks = await db.select('attendance_snapshot_weeks', { order: 'week_monday', pk: 'week_monday' });
    const dens = st.dens = await densForRows(db, raw, ['classroom_id']);
    st.rows = new Set(); st.here = new Set(); st.weeks = new Set(weeks.map(w => w.week_monday));
    const out = {};
    weeks.forEach(w => { out[w.week_monday] = {}; });
    // the latest row per week, den, day and child wins (newest seq; a row without one counts in the order it came)
    const latest = new Map();
    raw.map((r, i) => [r.seq != null ? Number(r.seq) : i, r]).sort((a, b) => a[0] - b[0]).forEach(([, r]) => latest.set(snapKey(r.week_monday, r.classroom_id, r.day_key, r.child_name), r));
    for (const [k, r] of latest) {
      st.rows.add(k);
      if (r.present === false) continue;
      const name = dens.nameOf.get(r.classroom_id);
      if (!name) { console.warn('Skipping an attendance row whose den is not on the dens list', r.week_monday, r.day_key); continue; }
      st.here.add(k);
      out[r.week_monday] = out[r.week_monday] || {};
      const room = out[r.week_monday][snapRoom(name)] = out[r.week_monday][snapRoom(name)] || {};
      (room[r.day_key] = room[r.day_key] || []).push(r.child_name);
    }
    return out;
  },
  async save(db, key, st, obj) {
    const dens = st.dens || await denListFor(db);
    const corr = globalThis.attendanceCorrection || null;      // { monday, reason }: set only while the 📸 re-take saves
    const want = new Map(); // key -> row
    const newWeeks = [];
    for (const [monday, byRoom] of Object.entries(obj || {})) {
      if (!st.weeks.has(monday)) newWeeks.push({ week_monday: monday });
      for (const [room, byDay] of Object.entries(byRoom || {})) {
        const denId = snapDenId(room, dens);
        const names = Object.values(byDay || {}).some(l => (l || []).length);
        if (!denId) { if (names) throw new Error('The den "' + room + '" is not on the dens list (Settings > Dens), so its attendance could not be saved.'); continue; }
        for (const [dayKey, kids] of Object.entries(byDay || {})) {
          if (!DAY_KEYS.includes(dayKey)) continue;
          for (const n of new Set((kids || []).map(x => String(x).trim()).filter(Boolean)))
            want.set(snapKey(monday, denId, dayKey, n), { week_monday: monday, classroom_id: denId, day_key: dayKey, child_name: n });
        }
      }
    }
    // the child link (A6): a NEW row (an original or a correction) carries the child's hidden ID when the typed name matches exactly one child on My Kids;
    // none or more than one: no link. A saved row is never changed, so an old row keeps what it had.
    const kidIds = want.size || corr ? await kidMatches(db) : new Map();
    const withKid = r => { const id = kidIds.get(nameKey(r.child_name)); return id ? Object.assign(r, { kid_id: id }) : r; };
    for (const r of want.values()) withKid(r);
    // children never saved for that week, den and day: new original rows (the database says no to a week that has ended)
    await addOriginals(db, st, [...want.entries()].filter(([k]) => !st.rows.has(k)));
    // the 📸 re-take of one week: corrections, each with the reason (one reason for the whole re-take)
    if (corr && corr.monday) {
      const reason = String(corr.reason || '').trim();
      const fixes = [];
      for (const k of st.here) { const [w, c, d, n] = k.split('\u0001'); if (w === corr.monday && !want.has(k)) fixes.push([k, withKid({ week_monday: w, classroom_id: c, day_key: d, child_name: n, present: false })]); }
      for (const [k, r] of want) if (r.week_monday === corr.monday && st.rows.has(k) && !st.here.has(k)) fixes.push([k, Object.assign({}, r, { present: true })]);
      if (fixes.length) {
        if (!reason) throw new Error('A correction needs a reason: nothing was changed.');
        await db.insert('attendance_snapshots', fixes.map(([, r]) => Object.assign(r, { reason })));
        fixes.forEach(([k, r]) => { if (r.present) st.here.add(k); else st.here.delete(k); });
      }
    }
    // the week marker last, so a week is never marked when its rows did not save (a marker that is already there stays as it is)
    if (newWeeks.length) { await db.insertNew('attendance_snapshot_weeks', newWeeks, 'week_monday'); newWeeks.forEach(w => st.weeks.add(w.week_monday)); }
  }
};


// ===== STORAGE-ADAPTER · storage-adapter-04 · which codec each storage key uses, the window.storage object, the real database access =====
// ---------- key -> codec ----------
function codecFor(key) {
  if (LISTS[key]) return LISTS[key];
  if (key.startsWith('entries:')) return entriesCodec;
  if (key.startsWith('week:')) return weekCodec;
  if (key.startsWith('cardtasks:')) return cardTasksCodec(key.slice('cardtasks:'.length));
  switch (key) {
    case 'playgroundgymentries': return pgCodec;
    case 'newsletter': return newsletterCodec;
    case 'attendancesnapshots': return attendanceCodec;
    case 'projectdetails': return PROJECT_DETAILS;
    case 'passwordlinks': return PASSWORD_LINKS;
    case 'materialclassrooms': return CLASSROOMS;
    case 'categorydescriptions': return CATEGORY_DESCRIPTIONS;
    case 'schedulerowmodes': return SCHEDULE_ROW_MODES;
    case 'staffday': return STAFF_DAY;
    case 'scheduleseries': return SCHEDULE_SERIES;
    case 'scheduleroworder': return SCHEDULE_ROW_ORDER;
    case 'namelists': return NAME_LISTS;
    case 'sectiontext': return SECTION_TEXT;
    case 'staffnames': return STAFF_NAMES;
    case 'laundryschedule': return LAUNDRY;
    case 'playgroundgymschedule': return PG_SCHEDULE;
    case 'schedulesemesters': return SCHEDULE_SEMESTERS;
    case 'accessconfig': return accessConfigCodec;
    default: return null;
  }
}
// The tasks of one card made from a project ('cardtasks:<card key>'): the same shape as the Project tracker's tasks, tied to the card (migration 023)
function cardTasksCodec(cardKey) {
  return listCodec({ table: 'card_tasks', where: { card_key: cardKey }, constants: { card_key: cardKey }, omitEmptyOnInsert: ['owner', 'urgency'],
    fields: [['title', 'title', 's'], ['owner', 'owner', 's'], ['startDate', 'start_date', 'd'], ['dueDate', 'due_date', 'd'], ['status', 'status', 's'],
      ['repeat', 'repeat', 's'], ['notes', 'notes', 's'], ['howTo', 'how_to', 's'], ['urgency', 'urgency', 's']],
    children: [
      { prop: 'subtasks', table: 'card_subtasks', parentCol: 'card_task_id', sortCol: 'sort_order', omitEmptyOnInsert: ['due_date'],
        fields: [['text', 'note', 's'], ['done', 'done', 'b'], ['assignee', 'assignee', 's'], ['howTo', 'how_to', 's'], ['dueDate', 'due_date', 'd']] },
      { prop: 'thread', table: 'card_comments', parentCol: 'card_task_id',
        fields: [['name', 'author', 's'], ['text', 'body', 's']] }] });
}
// a description, owner, helpers and due date for each project, by project name (Settings > Projects)
const PROJECT_DETAILS = settingsCodec('project_details', () => ({}));
const PASSWORD_LINKS = settingsCodec('password_links', () => ({}));      // where the password manager's shared vaults are (a name and two links, never a password)
// The classrooms list the old page's Classroom drop-downs offer: the names of the dens and locations that are open, in the Settings order.
// A den whose state is not shown in choices (Hibernating, Retired: den_states, migration 106) is left out. Read only: dens are added,
// renamed and closed on Settings › Dens, never by this page saving a list of names (den move part 6, decision 12).
const CLASSROOMS = {
  async load(db) {
    const [rows, states] = await Promise.all([db.select('classrooms', { order: 'sort_order', pk: 'name' }), db.select('den_states', { order: 'sort_order', pk: 'key' })]);
    const hidden = new Set(states.filter(s => s.shows_in_choices === false).map(s => s.key));
    return rows.filter(r => !hidden.has(r.state)).map(r => r.name);
  },
  async save() { throw new Error('The dens list is changed on Settings › Dens.'); }
};
const CATEGORY_DESCRIPTIONS = settingsCodec('category_descriptions', () => ({}));
const SECTION_TEXT = settingsCodec('section_text', () => ({}));
const STAFF_NAMES = settingsCodec('staff_names', () => []);
const SCHEDULE_ROW_MODES = settingsCodec('schedule_row_modes', () => ({}));
const STAFF_DAY = settingsCodec('staff_day', () => ({ start: '07:45', end: '17:30' }));      // when the staff day starts and ends (Site Fix List item 33)
const SCHEDULE_SERIES = settingsCodec('schedule_series', () => []);
const SCHEDULE_ROW_ORDER = settingsCodec('schedule_row_order', () => []);
const NAME_LISTS = settingsCodec('name_lists', () => ({}));
const LAUNDRY = settingsCodec('laundry_schedule', () => ({ accessNote: '', grid: {} }));
const PG_SCHEDULE = settingsCodec('playground_gym_schedule', () => ({ locationTimes: {} }));
const SCHEDULE_SEMESTERS = settingsCodec('schedule_semesters', () => null);

// ---------- the window.storage object the page talks to ----------
// Keeps the old safety net: reads are retried; if every attempt fails but we have a good copy
// from earlier we hand that back, otherwise the key is marked unreadable and saving it is refused.
export function createStorage(db, { retries = 3, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const states = new Map();      // key -> codec working state (what this page last read/wrote)
  const lastGood = new Map();    // key -> last JSON string handed to the page
  const readFailed = new Set();

  // Reads and saves of the same list take turns. Without this, two quick actions (a new task and then a
  // subtask on it, say) would each compare against the same "what the database holds" snapshot and both
  // try to insert the new task, and the second would be refused as a duplicate (409). One at a time, each
  // save sees what the one before it wrote.
  const lines = new Map();       // key -> the last operation queued for it
  const inTurn = (key, work) => {
    const run = (lines.get(key) || Promise.resolve()).catch(() => {}).then(work);
    lines.set(key, run);
    return run;
  };

  async function getNow(key, shared) {
    {
      const codec = codecFor(key);
      if (!codec) { console.warn('No table for storage key', key); return null; }
      let lastErr;
      for (let attempt = 0; attempt < retries; attempt++) {
        try {
          const st = {};
          const value = await codec.load(db, key, st);
          states.set(key, st);
          const json = JSON.stringify(value);
          lastGood.set(key, json);
          readFailed.delete(key);
          return { key, value: json, shared: !!shared };
        } catch (err) {
          lastErr = err;
          if (attempt < retries - 1) await wait(400 * (attempt + 1));
        }
      }
      if (lastGood.has(key)) { console.warn('Read of "' + key + '" failed; using the last copy this page saw.', lastErr); return { key, value: lastGood.get(key), shared: !!shared }; }
      readFailed.add(key);
      throw lastErr;
    }
  }

  async function setNow(key, value, shared) {
    {
      const codec = codecFor(key);
      if (!codec) { console.warn('No table for storage key', key); return null; }
      if (readFailed.has(key)) throw new Error('Not saving "' + key + '": it could not be read first.');
      const st = states.get(key);
      if (!st) throw new Error('Not saving "' + key + '": it has not been read yet, so there is nothing to compare against.');
      await codec.save(db, key, st, typeof value === 'string' ? JSON.parse(value) : value);
      lastGood.set(key, typeof value === 'string' ? value : JSON.stringify(value));
      return { key, value: lastGood.get(key), shared: !!shared };
    }
  }

  return {
    get: (key, shared) => inTurn(key, () => getNow(key, shared)),
    set: (key, value, shared) => inTurn(key, () => setNow(key, value, shared))
  };
}

// ---------- the real database access (Supabase) ----------
export function supabaseDb(sb) {
  const PK = { task_log: 'task_id', classrooms: 'name', app_settings: 'key', attendance_snapshot_weeks: 'week_monday' };
  const fail = (error, what) => { if (error) { const e = new Error(what + ': ' + error.message); e.code = error.code; throw e; } };
  return {
    async select(table, { eq = {}, between, order, pk } = {}) {
      const tie = pk === undefined ? (table in PK ? PK[table] : 'id') : pk;
      const all = [];
      for (let from = 0; ; from += 1000) {
        let q = sb.from(table).select('*');
        for (const [c, v] of Object.entries(eq)) q = q.eq(c, v);
        if (between) q = q.gte(between[0], between[1]).lte(between[0], between[2]);
        if (order) q = q.order(order, { ascending: true });
        if (tie && tie !== order) q = q.order(tie, { ascending: true });
        const { data, error } = await q.range(from, from + 999);
        fail(error, 'Reading ' + table);
        all.push(...data);
        if (data.length < 1000) break;
      }
      return all;
    },
    // a read-only question to a database function (A8: the name door, logged_child_names)
    async rpc(fn, args) { const { data, error } = await sb.rpc(fn, args || {}); fail(error, 'Asking ' + fn); return data || []; },
    async insert(table, rows) { const { error } = await sb.from(table).insert(rows); fail(error, 'Saving to ' + table); },
    async update(table, match, patch) {
      let q = sb.from(table).update(patch);
      for (const [c, v] of Object.entries(match)) q = q.eq(c, v);
      const { data, error } = await q.select();
      fail(error, 'Updating ' + table);
      if (!data || !data.length) throw new Error('Updating ' + table + ': nothing was changed (you may not have permission, or the row is gone).');
    },
    async remove(table, match) {
      let q = sb.from(table).delete();
      for (const [c, v] of Object.entries(match)) q = q.eq(c, v);
      const { data, error } = await q.select();
      fail(error, 'Removing from ' + table);
      if (!data || !data.length) throw new Error('Removing from ' + table + ': nothing was removed (you may not have permission).');
    },
    async removeIn(table, match, col, values) {
      for (let i = 0; i < values.length; i += 100) {
        let q = sb.from(table).delete();
        for (const [c, v] of Object.entries(match)) q = q.eq(c, v);
        const { error } = await q.in(col, values.slice(i, i + 100));
        fail(error, 'Removing from ' + table);
      }
    },
    async upsert(table, rows, onConflict) { const { error } = await sb.from(table).upsert(rows, { onConflict }); fail(error, 'Saving to ' + table); },
    // add the rows that are not there yet and leave the ones that are exactly as they are (a saved attendance week marker is never changed: G1)
    async insertNew(table, rows, onConflict) { const { error } = await sb.from(table).upsert(rows, { onConflict, ignoreDuplicates: true }); fail(error, 'Saving to ' + table); }
  };
}
