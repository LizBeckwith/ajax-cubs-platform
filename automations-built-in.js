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
  // the data-health check and the End-date check (migrations 212, 213, 215, 216; plan docs/plan/data-health-check.md): one job, listed twice.
  // dataHealth: which of the two lists of checks the opened row shows (tools/automations/au-02c, au-02d). Fixing starts off: it only reports.
  { id: 'builtin-end-date-check', name: 'End-date check', place_key: 'family_bills', dataHealth: 'end_date',
    when: 'with the Data health check, on the days and hour set on that row (it starts as every day at 6:00 AM Mountain time)',
    then: 'a task for each CCCAP authorization, county fiscal agreement or unfinished renewal whose end date has passed or is within the days ahead. One task per end date, never a second. It changes nothing',
    lands: ['Home'], who: 'the main admin, or the person picked on the Data health check row',
    where: 'The days ahead: Family Bills › Rates and Settings › CCCAP › CCCAP Renewal Timing. Its log: Settings › Automations › Data health check.',
    always: 'Always on with the Data health check. It only makes tasks: it never changes a record.' },
  { id: 'builtin-data-health-check', name: 'Data health check', place_key: '', dataHealth: 'data_health',
    when: 'on the days and hour set on this row (it starts as every day at 6:00 AM Mountain time), or Run now',
    then: 'runs the checks on the list below and writes down what it found. Each problem becomes one task with the full list; an easy fix is only logged as "would fix" until Fixing and that fix are both switched on',
    lands: ['Home', 'Settings › Automations'], who: 'the main admin, or the person picked on this row',
    where: 'Settings › Automations › Data health check: the schedule, the checks, the log and the Old copies list.',
    always: 'Fixing starts off: the checks only report. An easy fix is done only when the Fixing switch and the switch of that fix are both on. Each check has its own switch.' },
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
  { id: "builtin-transition-program", name: "A transition changes the program", place_key: "",
    when: "a transition still ahead, and not cancelled, changes a child's program", then: "a flag on the child: \"Transition [date] changes the program\". Nothing is saved and no bill is changed", lands: ["Family bills"], who: "the admin team",
    where: "Family bills › Roster › Needs Attention, and the Enrollment card › Transitions. Belongs to Kids and Enrollment." },
  { id: "builtin-teacher-note", name: "A teacher's note or question", place_key: "",
    when: "a teacher adds a note or question to a new child's start or a transition", then: "a row in Needs you with Reply and Mark reviewed; the teacher sees the reply on the same event", lands: ["My kids"], who: "the admin team, and the teacher for the reply",
    where: "My kids › Needs you. Belongs to Kids and Enrollment." },
  // behind the scenes (migration 114, Liz 2026-12-05): temporary, it retires at step A8 of the database audit; take this row and its level off then
  { id: "builtin-list-links-follow", name: "A child's program and status links follow the typed values", place_key: "",
    when: "a child or a Family Bills record is saved with a program, previous program or status", then: "the link beside it is set to the matching row of the Programs or Child statuses list; a blank value, or one that matches no list row, leaves the link alone", lands: ["Nowhere (the child's record, the Family Bills record)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It changes no den, bill, family or typed value, and sends nothing. Temporary: it retires at step A8 of the database audit. Belongs to Kids and Enrollment and Family Bills.' },
  // The row "A login's den rows follow its typed dens" (the keep-in-step rule of migration 181) came off with step C of the People move (Dec 18, 2026): the rule
  // retired with migration 183, when the typed den list on logins went.
  // behind the scenes (migration 184, sitting A of the People move, Liz's decisions and OK to build of 2026-12-18). Built as temporary; here to stay (Liz, Dec 20, 2026).
  // Migration 211 (Dec 22, 2026) gave its functions their lasting names and took out its side notes and its counter for old tabs. The row of 185 left in sitting D.
  // 30 built-in rows now (20 not on a card, 12 Fully Locked, 10 behind the scenes); the saved automations come on top
  { id: "builtin-person-record-follows", name: "A new login gets its staff record", place_key: "",
    when: "a login for a person is made, a login is tied to another staff record, or a sub is added, renamed or archived", then: "the login is tied to its one staff record (the one with the same name or email and no login, or a new one with the name only); an empty record the rule made itself is taken away when its login is tied to another record; the login's den rows carry the person link; a sub's staff record follows the sub. A classroom login gets none", lands: ["Nowhere (the staff records, the login's den rows)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: "Behind the scenes. It changes no bill, child, family, den or access, never removes a record with anything on file, and sends nothing. Here to stay (Liz, Dec 20, 2026; its lasting names came with migration 211, Dec 22, 2026). Belongs to People." },
  // behind the scenes (migrations 186 to 190, sitting B of the People move; Liz, 2026-12-19: "fold the four new temporary rules under Behind the scenes", and the
  // several-dens calendar entries are part of sitting B, so its rule sits with them): all five temporary;
  // each retires in sitting D, when the old words it keeps in step go; take each row and its level off then.
  { id: "builtin-small-areas-people-follow", name: "Hand-offs and Home shelves point to the person", place_key: "",
    when: "a hand-off or a Home shelf is saved", then: "it gets the person link of its login", lands: ["Nowhere (the person links)"], who: "no one",
    where: "Behind the scenes. It changes no login, bill, child or access, never stops a save, and sends nothing. Since sitting D of the People move (migration 199) it no longer makes attendee or office event rows: the pages save those through their doors. Belongs to Tasks and Home." },
  // Rule 112's row ("A child's family link follows Family Bills") came off with B9b part 1 (Dec 17, 2026): the rule retired with migration 175
  // The rows of rules 120 and 122 ("A bill's status link and typed status keep in step", "A bill's Pays By, Billing and program links and typed words
  // keep in step") came off with B9b part 2 (Dec 17, 2026): both rules retired with migration 177, run 2026-12-17
  // behind the scenes (migration 155, C5b part 2, Liz's plan of 2026-12-11; widened by migration 156, C5b part 3, Liz's picks of 2026-12-13): here to stay.
  // Rule 128's row ("A child's CCCAP authorization rows follow the Family Bills record") left with migration 156
  { id: "builtin-cccap-authorization-retires", name: "A CCCAP authorization row keeps to its record", place_key: "",
    when: "a Family Bills record goes off CCCAP, is Archived or is brought back, or its child link changes", then: "off CCCAP or Archived: its authorization row is retired, never deleted, and its fee rows and month rows stay as they were; an Archived record that is brought back while still on CCCAP gets the same row back (no second row); a child link set or changed later is copied onto all of the record's authorization rows, the Retired ones too", lands: ["Nowhere (the CCCAP authorization rows)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It touches no bill and changes no record, child, family or den, and sends nothing. Here to stay. Belongs to Family Bills.' },
  // Rule 132's row ("A child's custom billing day rows follow the Family Bills record") left at B6b part 2 (migration 162, Liz 2026-12-14): the new-child set-up and the door write the rows themselves
  // 2026-12-15 (B9a part 3, migration 167): the row "A calendar row's typed type follows its kind" (rule 134) left with the typed type itself; All 32, Not on a Card Yet 17, Fully Locked 8, Behind the scenes 6.
  // behind the scenes (B8b part 2, migration 164, Liz's pick D5, 2026-12-15): the bridge; temporary, it goes when the Deadlines work reads the calendar itself; take this row and its level off then
  { id: "builtin-holidays-follow-calendar", name: "The Holidays list follows the School Calendar", place_key: "",
    when: "a School Calendar row whose kind moves due dates is added, changed, retired or brought back", then: "the Holidays list gets, changes or loses that day and its name, one way only; the Holidays list is saved by nothing else, so a direct save to it is refused; if it fails, the calendar save still goes through", lands: ["Nowhere (the Holidays list)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It writes only the Holidays list: no bill, child, family, den or calendar row, and sends nothing. Temporary: it goes when the Deadlines work reads the School Calendar itself. Belongs to Settings › School Calendar.' },
  // behind the scenes (database finish, small sitting B, migration 219; Liz, 2026-12-26): permanent, Fully Locked; All 34, Not on a Card Yet 18, Fully Locked 8
  { id: "builtin-settings-last-changed", name: "Settings: Last changed by is written by the database", place_key: "",
    when: "someone on the admin team saves a real change in a Settings box (a row added, changed or removed)", then: "the database writes who and when for that box, the line Last changed by under its title; a save that changes nothing, a scheduled job or a save from outside the admin team writes no line; if it fails, the Settings save still goes through", lands: ["Nowhere (the Last changed by line)"], who: "no one; the main admin gets a notice on Home only if it fails",
    where: 'Behind the scenes. It writes only the Last changed by line of that Settings box: no setting, bill, child, family, person or task, and sends nothing. Belongs to Settings.' },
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

