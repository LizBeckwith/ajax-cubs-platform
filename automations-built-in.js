// ===== SHARED · automations-built-in.js · what the site already does by itself, as rows for Settings › Automations (split out of automations-lib.js, 2026-12-06, to keep both under 400 lines) =====
// Used by: site/automations-lib.js (it re-exports BUILT_IN_AUTOMATIONS and makes builtInRows from it), tests/checks/check-automations.mjs.
// Add a row here in the same change as the automation, and its level in AUTOMATION_LEVELS in site/automations-lib.js.

// What the site already does by itself, written into its cards before Automations existed (running list item 21; plan part 6).
// View only in Settings › Automations: no pause switch, "Always on (built into the card)". They move into the full system card by
// card (plan part 9). The "ready" notice when a project step opens up is a real automation already, so it is not here.
// place_key '' = Not on a card yet. lands: where it shows. where: where it lives on the site.
export const BUILT_IN_AUTOMATIONS = [
  { id: 'builtin-daily-tasks', name: 'Daily tasks', place_key: 'daily_flow',
    when: 'every school day, or the days picked for the task', then: 'the day\'s tasks on Daily Flow', lands: ['Daily Flow'], who: 'no one person',
    where: 'Daily Flow › Daily tasks. Each task\'s days are set with Edit task (⋯ on its row).' },
  // step 3b of the calendar build (migration 085, tools/tracker-timeoff-check.js)
  { id: 'builtin-time-off-check', name: 'Time off check', place_key: 'daily_flow',
    when: 'every school day', then: 'the day\'s PTO, sick leave and late / early, each with its status and cover, under the Time off check task', lands: ['Daily Flow'], who: 'no one person',
    where: 'Daily Flow › Daily tasks › Time off check, with + Add time off.' },
  // step 4 of the calendar build (migration 088, tools/tracker-calendar-requests.js)
  { id: 'builtin-staff-calendar-request', name: 'Staff calendar requests', place_key: 'daily_flow',
    when: 'a staff member adds a Field trip or Classroom support request from My class', then: 'it shows on the Calendar right away, marked Needs approval, and goes to Approvals with Approve', lands: ['Daily Flow', 'Home'], who: 'the admin team (Calendar Edit)',
    where: 'Approvals › Calendar requests (and Home\'s tasks). Click it to change or remove it. Which rows staff may add to: Settings › Daily Flow, Staff can add.' },
  // listed 2026-11-10 (Liz: every built automation shows here; docs/plan/automations.md, running list items 55 and 60)
  { id: "builtin-cccap-task", name: "CCCAP task", place_key: "daily_flow",
    when: "every school day", then: "the CCCAP task lists the CCCAP children scheduled today, by den", lands: ["Daily Flow"], who: "no one person",
    where: "Daily Flow › Daily tasks, under the CCCAP task." },
  { id: "builtin-classroom-check-in", name: "Classroom Check-in", place_key: "daily_flow",
    when: "every school day", then: "each Classroom Check-in task lists that den's open tasks and projects, which can be changed in place", lands: ["Daily Flow"], who: "no one person",
    where: "Daily Flow › Daily tasks, under each Classroom Check-in task." },
  { id: "builtin-review-calendar-events", name: "Review calendar events", place_key: "daily_flow",
    when: "a Google calendar event is new or changed", then: "a Review calendar events row, with Add or Skip for each event", lands: ["Home","Daily Flow"], who: "the admin, and an admin assistant who can edit Daily Flow",
    where: "Daily Flow › Calendar view, at the top, and a row on Home. The calendars are picked in Settings › Calendars." },
  { id: "builtin-time-off-added", name: "Time off is added", place_key: "daily_flow",
    when: "PTO, sick leave or late / early is added", then: "it shows on the Calendar right away, marked Needs approval, and goes to Needs approval on Home", lands: ["Daily Flow","Home"], who: "the main admin and admins with Timecards",
    where: "The Calendar and Home. Added with + Add time off." },
  { id: "builtin-needs-a-cover", name: "Needs a cover", place_key: "daily_flow",
    when: "a calendar entry or time off is saved with part of its time uncovered", then: "that part shows Needs a cover and counts in the coverage flags", lands: ["Daily Flow"], who: "no one person",
    where: "The Calendar, on the entry's card, and Daily tasks › Time off check." },
  { id: 'builtin-cccap-renewals', name: 'CCCAP renewals', place_key: 'family_bills',
    when: 'an authorization ends within 30 days, or a fiscal agreement within 60', then: 'a flag on Home', lands: ['Home'], who: 'main admin',
    where: 'Worked out from the CCCAP authorizations and fiscal agreements on Family bills.' },
  { id: 'builtin-update-procare', name: 'Update Procare', place_key: '',
    when: 'a child\'s schedule, den, hold, start or withdrawal changes', then: 'a task on Home', lands: ['Home'], who: 'main admin and the Procare helper picked in Settings',
    where: 'Made from three places (My kids, Family bills and child transitions), so it is not on one card yet.' },
  // Kids and Enrollment: under Not on a card yet until that card has an Automation tab (Liz, 2026-11-10)
  { id: "builtin-new-child", name: "A new child is saved", place_key: "",
    when: "a new child is saved", then: "a Family bills Roster card marked NEW, with its set-up questions, and an Update Procare task", lands: ["Family bills","Home"], who: "main admin",
    where: "My kids and Family bills › Roster (+ New Child). Belongs to Kids and Enrollment." },
  { id: "builtin-hold", name: "A hold from Family bills", place_key: "",
    when: "Family bills puts a child on hold", then: "a blue note on My kids; the child leaves the week grid and the count", lands: ["My kids"], who: "the admin team",
    where: "My kids › Needs you. Belongs to Kids and Enrollment." },
  { id: "builtin-back-from-hold", name: "Back from hold", place_key: "",
    when: "a hold's return date arrives", then: "the child is back on the week grid, and a note asks to confirm they're back", lands: ["My kids"], who: "the admin team",
    where: "My kids › Needs you. Belongs to Kids and Enrollment." },
  { id: "builtin-transition-soon", name: "A transition 2 weeks away", place_key: "",
    when: "a transition is 2 weeks away", then: "an orange note with Yes, Confirm · Change · Cancel It", lands: ["My kids","Home"], who: "the admin team",
    where: "My kids › Needs you, and Home. Belongs to Kids and Enrollment." },
  { id: "builtin-age-check", name: "Age check", place_key: "",
    when: "a child will reach the top of their den's age range within 3 months, with no transition scheduled", then: "a red Age check note", lands: ["My kids"], who: "the admin team",
    where: "My kids › Needs you. The age ranges are in Settings › Dens. Belongs to Kids and Enrollment." },
  { id: "builtin-teacher-note", name: "A teacher's note or question", place_key: "",
    when: "a teacher adds a note or question to a new child's start or a transition", then: "a row in Needs you with Reply and Mark reviewed; the teacher sees the reply on the same event", lands: ["My kids"], who: "the admin team, and the teacher for the reply",
    where: "My kids › Needs you. Belongs to Kids and Enrollment." },
  // behind the scenes (migration 112, Liz 2026-12-05): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-family-link-follows", name: "A child's family link follows Family Bills", place_key: "",
    when: "a Family Bills record's family changes, or a child is linked to a Family Bills record", then: "the child's family link is set to that family, only when the child's Family Bills record names exactly one family; no family or an unclear one leaves the link alone", lands: ["Nowhere (the child's record)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It changes no den, bill, Family Bills record or family, and sends nothing. Temporary: it retires at step B9 of the database audit. Belongs to Kids and Enrollment.' },
  // behind the scenes (migration 114, Liz 2026-12-05): temporary, it retires at step A8 of the database audit; take this row and its level off then
  { id: "builtin-list-links-follow", name: "A child's program and status links follow the typed values", place_key: "",
    when: "a child or a Family Bills record is saved with a program, previous program or status", then: "the link beside it is set to the matching row of the Programs or Child statuses list; a blank value, or one that matches no list row, leaves the link alone", lands: ["Nowhere (the child's record, the Family Bills record)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It changes no den, bill, family or typed value, and sends nothing. Temporary: it retires at step A8 of the database audit. Belongs to Kids and Enrollment and Family Bills.' },
  // behind the scenes (migration 152, A8b part 1, Liz 2026-12-11): temporary, it retires at migration 153 (A8b part 2); take this row and its level off then.
  // It took the place of the migration 117 row (a child's first and last name follow the full name), which 152 retires.
  { id: "builtin-child-name-bridge", name: "A child's full name follows the first and last name", place_key: "",
    when: "a child is added or saved on My Kids, or the first or last name on their Family Bills record changes", then: "the child's full name is set to the first name, a space and the last name; a save from a page opened before the update, which still sends a typed full name, has the first and last name worked out from it and is counted", lands: ["Nowhere (the child's record)"], who: "no one; a save with no first name, or with no last name on a child who is not Archived, is refused with a message",
    where: 'Behind the scenes. It changes no den, bill, family or saved attendance, and sends nothing. Temporary: it retires at migration 153 of the database audit (A8b), when the database works the full name out by itself. Belongs to Kids and Enrollment and Family Bills.' },
  // behind the scenes (migration 120, Liz 2026-12-06): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-bill-links-follow", name: "A bill's status link and month date follow the typed values", place_key: "",
    when: "a bill that is not Invoiced is made or saved", then: "its status link is set to the matching row of the Bill statuses list and its month date to the first day of its month; an Invoiced bill is never touched", lands: ["Nowhere (the bill)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It changes no typed value, amount, child, Family Bills record, family or den, and sends nothing. Temporary: it retires at step B9 of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 122, Liz 2026-12-06): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-bill-words-follow", name: "A bill's Pays By, Billing and program links follow the typed words", place_key: "",
    when: "a bill that is not Invoiced, a Family Bills record, or a tuition or UPK rate is made or saved", then: "its Pays By, Billing and program links are set to the matching row of the Pays By, Billing Modes and Programs lists; a blank or unknown word gives an empty link; an Invoiced bill is never touched", lands: ["Nowhere (the bill, the record or the rate)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It changes no typed word, amount, child, family or den, and sends nothing. Temporary: it retires at step B9 of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 124, Liz 2026-12-06): temporary, it retires at step C5c of the database audit; take this row and its level off then
  { id: "builtin-county-links-follow", name: "A county link follows its typed county", place_key: "",
    when: "a Family Bills record's county, a county rate, rate plan, county terms, fee request or CCCAP Drive update is made or saved", then: "its county link is set to the matching row of the Counties list; it never makes a county, and a blank or unknown word is left alone", lands: ["Nowhere (the record, rate, plan, terms, request or update)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill and changes no typed word, amount, child, family or den, and sends nothing. Temporary: it retires at step C5c of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 126, Liz 2026-12-06): temporary, it retires at step C5c of the database audit; take this row and its level off then
  { id: "builtin-cccap-rates-follow", name: "The county rate rows follow the rate plans", place_key: "",
    when: "a county rate plan is made, changed or removed", then: "its rate-type link is set and its four rates are written as four county rate rows; rows it had before a change, or that belong to a removed plan, are retired, never deleted; a plan whose county is not on the Counties list gets no rows", lands: ["Nowhere (the county rate rows)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill and changes no typed word, rate on a plan, child, family or den, and sends nothing. Temporary: it retires at step C5c of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 128, Liz 2026-12-06): temporary, it retires at step C5b of the database audit; take this row and its level off then
  { id: "builtin-cccap-authorizations-follow", name: "A child's CCCAP authorization rows follow the Family Bills record", place_key: "",
    when: "a Family Bills record on CCCAP is made or saved, or a renewal is made or saved", then: "its current authorization row is brought up to date (dates, county, care words, drop-in days, fees left, Drive link), the record's Parent Fee makes the first fee row of a child who has none (a fee row that exists is never changed from the record), each month of days authorized becomes a month row, and a renewal is linked to its authorization; a record that is no longer on CCCAP is retired, never deleted", lands: ["Nowhere (the CCCAP authorization tables)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill and changes no typed field, child, family or den, and sends nothing. Temporary: it retires at step C5b of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 130, Liz 2026-12-06): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-cccap-end-follows", name: "The record's end date follows its authorization row", place_key: "",
    when: "an authorization row's end date is made or changed, or the row is retired", then: "the Family Bills record's end date becomes the end of the child's current authorization row (not retired, latest end); a child with no current row is left alone", lands: ["Nowhere (the Roster's end date, shown grey)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill and sends nothing. Temporary: it retires at step C5b of the database audit. Belongs to Family Bills.' },
  { id: "builtin-family-facts-follow", name: "A family's billing facts follow the Family Bills records", place_key: "",
    when: "a Family Bills record's Pays By, New family, Registration Fee choice or family is made or saved, a Recurring payment tag is added or taken off a record, or a family's Pays By is changed", then: "the family's Pays By, New family, Registration Fee choice and Recurring payment are brought in step with its records (a blank never changes anything)", lands: ["Nowhere (the family's record)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill (Invoiced or open), child or den, and no typed word apart from the Pays By on a Family Bills record, and sends nothing. Temporary: it retires at step B9 of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 132, Liz 2026-12-06): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-custom-days-follow", name: "A child's custom billing day rows follow the Family Bills record", place_key: "",
    when: "a Family Bills record is made, or its custom days or its status are saved", then: "each weekday on the record's custom days list has a row (live, or Retired when the record is archived); a weekday taken off has its row retired, never deleted; one way only, from the old list to the rows", lands: ["Nowhere (the custom billing days rows)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It writes only the custom billing days table: no Family Bills record, bill, child, den or typed word, and sends nothing. A Saturday, a Sunday or a blank day is never made into a row. Temporary: it retires at step B9 of the database audit. Belongs to Family Bills.' },
  // behind the scenes (migration 134, Liz 2026-12-07): temporary, it retires at step B9 of the database audit; take this row and its level off then
  { id: "builtin-calendar-kind-follows", name: "A calendar row's kind follows its typed type", place_key: "",
    when: "a School Calendar row is made or saved (closure, event or holiday)", then: "its kind link is set to the Calendar Kinds row its typed type names; a cleared link comes back; a title or retired change leaves it", lands: ["Nowhere (the School Calendar rows)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It writes only the kind link: no typed type, date, title, retired flag, bill, child, den or Family Bills record, and sends nothing. Temporary: it retires at step B9 of the database audit. Belongs to Settings › School Calendar.' },
  // migration 136 (step H1, Liz 2026-12-08): permanent, Fully Locked, Visible (not under Behind the scenes)
  { id: "builtin-kids-starting-entries", name: "A new child gets their starting enrollment entries", place_key: "",
    when: "a child is added to the roster, by any page or import", then: "the database writes the child's starting status, den, days and program entries from the start date, so the child shows on the My kids By the Week grid; a field that already has an entry is skipped; an archived child gets none", lands: ["Nowhere (the enrollment entries)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Kids and Enrollment. It writes only entries for the new child: no child record, bill, family, den or Family Bills record, and sends nothing. Permanent. Belongs to Kids and Enrollment.' },
  // migration 139 (step G1, Liz 2026-12-08): permanent, Fully Locked, Visible (not under Behind the scenes); it shows its last run and result
  { id: "builtin-monday-attendance-snapshot", name: "Attendance snapshot every Monday", place_key: "daily_flow", lastRun: "attendance_snapshot",
    when: "every Monday at 5:00 a.m. Mountain time (the database's own clock, no page and no person); if it cannot, it tries again every hour through Monday and then once a day until Sunday", then: "the new week's attendance snapshot is taken: one row per Active child per school day, saved by den link; rows already there are skipped, so it is safe to run twice; rows taken after 9:00 a.m. Monday are marked taken late; after two failed tries or 9:00 a.m. Monday, whichever comes first, each main admin gets one notice on Home (never a second for the same week)", lands: ["Nowhere (the saved attendance rows and the job log)"], who: "no one; the main admins get a notice on Home only if it fails",
    where: 'Daily Flow › Kids attendance. It only adds rows (a saved attendance row is never changed or removed), touches no bill, child, family or den, and sends nothing. Permanent. Each try is in the job log, and the card shows the last run and its result.' },
  { id: 'builtin-coverage-flags', name: 'Coverage flags', place_key: '',
    when: 'approved time off has no cover, a month and a week ahead', then: '"Request a Kids First Dynamic Sub?" or "Who\'s covering?"', lands: ['Home', 'Calendar'], who: 'admin and assistants',
    where: 'On Home and the Daily Flow calendar. Not on a card yet: Timecards or Daily Flow is still to be decided.' },
  { id: 'builtin-welcome-email', name: 'Welcome email', place_key: '',
    when: 'a new person is added with "Send a welcome email" ticked', then: 'an email with their sign-in', lands: ['Email'], who: 'the new person',
    where: 'People › + Add Person.' },
];

