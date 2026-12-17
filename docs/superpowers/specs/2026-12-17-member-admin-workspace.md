# PAICT member and admin workspace

**Proposed scope · 17 December 2026, revised the same day · 11 member features and 12 admin features in six phases, built into the pages the team already uses**

The team should be able to answer three questions from its normal home screens. What needs doing today? Who owns it? What could stop the next class from running on time?

The owner's goal for this build, in their words: "I'm very focus on our members and admins. so they need the best and better UI and UX experience to work with us and the admin panel must load without interrupting and can work in that pages without having lagging so they can easy to work with it and very pleasure to work with us".

This is a proposal for the internal team. Members are staff. Students do not need accounts. The [implementation plan](../plans/2026-12-17-member-admin-workspace.md) gives the delivery order, code locations, component sources, performance budgets, permissions and tests. All examples are illustrative.

## What it should feel like

Six promises every feature is judged against, before its data model.

1. **Never wait on a blank page.** A page's frame and title appear the moment a link is pressed. Each card fills in on its own as its data arrives, and a slow card never holds back a fast one.
2. **Every tap answers at once.** Ticking a checklist item, marking a task done or acknowledging a blocker changes on screen straight away. The server confirms in the background. If it refuses, the change rolls back with a plain reason and nothing typed is lost.
3. **One place to start the day.** A member opens Dashboard and sees today in one list. An admin opens Overview and sees what is at risk. Nobody has to visit five pages to find out what is waiting.
4. **Same place, more power.** Features land inside pages people already know. Navigation gains no new top-level items for members, and only permission-gated tabs for admins.
5. **Phone first for duties.** Anything done in a hall or on the move, such as starting a duty, ticking readiness, requesting cover or confirming custody, works one-handed at 390px with 16px inputs, no sideways scroll and large tap targets.
6. **Calm, with one bright moment.** Chrome stays quiet. Each page has one rich moment, such as the readiness board, the pay ruler or a colourful chart. Completing work earns the existing stamp, never a confetti burst.

## How one class would work

1. **Plan.** A coordinator opens Classes, selects an existing class and schedules Saturday at 3 pm. They assign hall setup and invigilation, link the exam and select the tutes needed for this session.
2. **Prepare.** The system checks staffing and linked work. A missing English paper keeps printing in Waiting. Its owner reports the missing file on the task. The admin sees the same issue on Overview, with a link to the discussion.
3. **Cover.** The invigilator requests leave from My week and proposes a replacement. The replacement accepts from their own My Day. A coordinator checks for clashes and approves. Both calendars update and the original assignment remains in history.
4. **Run.** The assigned member opens My Day on their phone, starts their duty, confirms the hall and reports a shortage. The stock editor records the handout once in Tute stock. The checklist reflects that record.
5. **Close.** The coordinator reviews open issues and closes the session. Members confirm eligible work suggestions in My work and submit receipts. Work review and expense approval remain separate. Main admins see attributed costs and costs still awaiting allocation.
6. **Learn.** The next briefing highlights unresolved work. A reviewer can turn a recurring correction into a guide. Members see approved contributions in their portfolios and milestones in My performance.

## Phases

| Phase | Member | Admin |
|---|---|---|
| 1. Daily planning | M01 My Day, M06 personal calendar, M03 earnings tracker | A01 live operations dashboard |
| 2. Task coordination | M04 blocker reporting, M05 task discussions | A03 recurring tasks, A04 dependencies, A06 quality control |
| 3. Class operations | M07 class duty mode, M10 leave and replacement requests | A05 class readiness, A10 shift planning, A02 smart workload allocation |
| 4. Work and learning | M02 smart work logging, M08 portfolio, M09 knowledge base, M11 achievements | Integrated review and publishing controls in Work review and guides |
| 5. Resources and finance | Expense submissions, equipment acknowledgement | A07 class profitability, A08 expense approvals, A09 equipment management |
| 6. Automation | Automated task and notification updates | A11 automation builder, A12 daily briefing |

## Page by page

No feature gets a new top-level page. Each lands in the page that already owns its subject.

| Existing page | Becomes | Features |
|---|---|---|
| Dashboard `/dashboard` | **My Day.** Today's list, the next duty, things waiting on the member, ready-to-log work and the earnings tracker beside the pay ruler. A duty opens as a focused phone view at `/dashboard/duty/[id]`. | M01, M03, M07, entry to M04 and M10 replies |
| My week `/week` | **Personal calendar.** Agenda, week and month views of tasks, paper deadlines, shifts and time away. Leave requests and cover offers start here. | M06, M10 |
| My work `/work` | **Smart logging and portfolio.** A "Ready to log" tray above the existing list, plus Portfolio, Guides and Requests tabs. | M02, M08, M09, member side of A08 |
| My performance `/performance` | **Achievements.** Personal milestones with their evidence, below the existing charts. | M11 |
| Tasks `/tasks` and `/admin/tasks` | **Coordination.** Discussions and blockers in the expanded row. Admins add dependencies and recurrence in the task dialog. | M04, M05, A03, A04 |
| Classes `/admin/class-ops` | **Sessions, readiness and staff duties.** A Sessions tab with the readiness board, a Staff tab for shifts and cover, and an Equipment tab. | A05, A10, A09 |
| Team performance `/admin/team` | **Workload and quality.** Who is loaded this week, and recurring correction categories. | A02 overview, A06 insights |
| Days off (Members page and My week) | **Leave approval and replacements.** Informal days off stay. Formal leave shows the affected duties and who covers them. | M10 approval |
| Work review `/admin/review` | **Integrated review.** Suggested submissions show their source. Reviewers tag corrections and link a guide. | A06, publishing side of M02 and M09 |
| Income & profit `/admin/money` | **Class profitability and expenses.** Class margins with unallocated costs kept visible, and an expense approval queue. | A07, A08 |
| Overview `/admin` | **Live operations and the daily briefing.** What is at risk today, with every count opening its source. | A01, A12 |
| Page access (member dialog) | **Granular permissions.** New keys for roster, guides, equipment, expenses and automations. | Access for all of the above |
| Notifications `/notifications` | **Automated updates.** Members see rule-made updates in the existing list. Main admins get a Rules tab. | Member side of phase 6, A11 |
| Profile `/profile` | Equipment in the member's custody to acknowledge or report. | Member side of A09 |

## How work flows

Each arrow in the owner's diagram maps to a real link in the app.

| From | To | How it shows up |
|---|---|---|
| Admin Operations Dashboard | Class Sessions, Task Management, Staff Scheduling | Overview counts open Classes → Sessions, Tasks and Classes → Staff, filtered to the issue |
| Class Sessions | Class Readiness, Tutes and Papers | Each session has a readiness board. Paper and tute rows link to the paper page and Tute stock |
| Staff Scheduling | Leave and Replacements | A leave request lists the shifts it touches. Approving cover updates the roster |
| Class Readiness, Task Management, Leave and Replacements, Staff Scheduling | Member My Day | My Day lists a member's checklist items, tasks, cover requests and published shifts |
| Member My Day | Complete Work | Mark done, finish a stage or finish a duty, from the row |
| Complete Work | Smart Work Logging | Finished work appears in My work → Ready to log |
| Smart Work Logging | Admin Review | A confirmed suggestion becomes an ordinary pending submission with its source |
| Admin Review | Portfolio and Achievements, Earnings and Payroll, Quality Control | Approval feeds the portfolio, milestones and the existing payroll. Correction tags feed quality |
| Earnings and Payroll, Expenses | Class Profitability | Staff cost and accepted expenses attribute to classes in Income & profit |
| Quality Control, Class Profitability | Daily Briefing | The briefing summarises open quality issues and margin warnings |
| Daily Briefing | Admin Operations Dashboard | The briefing sits at the top of Overview and each line opens its source |

## Member experience

| ID | Feature and where it lives | What a member can do | What the team sees |
|---|---|---|---|
| M01 | My Day · Dashboard | Open overdue work, today's duties, marking and returned items, then see what is ready to log. | The same source records drive Overview. |
| M02 | Smart work logging · My work → Ready to log | Review suggested pages, marked papers, edited videos and completed quantity-based tasks such as designs. Correct or dismiss a suggestion before submitting. | Reviewers receive standard submissions with a source link. |
| M03 | Earnings tracker · Dashboard beside the pay ruler, and My work | See fixed salary, approved work, pending work, estimated pay and the last closed payslip. | Only the owner sees their estimate. Payroll is unchanged. |
| M04 | Blockers · Task row or paper stage | Report a missing file, unclear instruction, dependency or other issue. See its owner and resolution. | Admins can acknowledge, assign follow-up and resolve it. |
| M05 | Discussions · Task row or paper | Reply, mention an authorised colleague and attach a private file. | The relevant team reads one thread and its history. |
| M06 | Personal calendar · My week | Switch between agenda, week and month for tasks, paper deadlines, shifts, meetings and time away. | Scheduling changes appear in the same calendar. |
| M07 | Class duty mode · My Day → next duty | Start a duty, tick assigned items, report issues and finish with a handover note from a phone. | The coordinator sees progress and missing handovers live. |
| M08 | Work portfolio · My work → Portfolio | Filter approved work by period, role and kind. Open available evidence or see why it is unavailable. | Private by default. No public sharing links. |
| M09 | Knowledge base · My work → Guides, and inside tasks and corrections | Search published procedures, training videos and templates by topic or role. | Editors maintain versions and see what is published. |
| M10 | Leave and cover · My week, replies on My Day | Request leave, see affected assignments, suggest cover and accept or decline a proposal. | A planner approves or declines and sees uncovered work. |
| M11 | Achievements · My performance | See personal milestones for consistency, quality and completed work, with the underlying evidence. | No public ranking, salary adjustment or penalty for leave. |

## Admin experience

| ID | Feature and where it lives | What changes for admins | Member impact |
|---|---|---|---|
| A01 | Live operations · Overview | See upcoming classes, missing requirements, late papers, marking progress, stock issues and open blockers. Each count opens its source. | Fewer separate status requests. |
| A02 | Workload suggestions · Assignment pickers and Team performance | Compare role fit, availability, overlapping shifts, due work and relevant past completion times. See the reasons before choosing. | Members keep control of availability and see confirmed assignments only. |
| A03 | Recurring tasks · Tasks → task dialog | Preview, pause or edit future instances of weekly or monthly work. | Each occurrence is an ordinary assigned task. |
| A04 | Dependencies · Tasks → task dialog | Make a task wait for one or more prerequisites. Keep the current paper stage sequence. | Members see why work is waiting and when it opens. |
| A05 | Class readiness · Classes → Sessions | Check staffing, hall or meeting link, papers, tutes, printing and LMS upload against a dated session. | Assigned people see their part of the checklist. |
| A06 | Quality control · Work review, Papers and Team performance | Record correction categories, severity, evidence, resolution and recurring issues. | Members see the fix requested and related guidance. |
| A07 | Class profitability · Income & profit | Drill into class income, direct costs, allocated costs and unallocated amounts. Identify estimates and missing fees. | Main-admin financial reporting only. |
| A08 | Purchases and expenses · Income & profit → Requests | Approve a purchase, check the receipt, decline with a reason or record reimbursement. | Members submit and track their own requests from My work. |
| A09 | Equipment · Classes → Equipment | Assign tagged equipment, record condition, return, loss and maintenance. | Members acknowledge custody and report damage from Profile. |
| A10 | Shift planning · Classes → Staff | Schedule class, invigilation, marking and office shifts. Resolve coverage and time clashes. | Published shifts feed My Day and My week. |
| A11 | Automation builder · Notifications → Rules | Set an allowed trigger, condition and action, preview the effect, enable it, inspect runs and pause it. | Existing tasks and notifications carry the result. |
| A12 | Daily briefing · Overview | Review yesterday's completions, today's deadlines and unresolved risks, with a link for each item. | No separate daily report needed from members. |

## Design direction

Taken from the product and the app as it looks today, using the unslop method. The plan maps each component to its source.

- **Product.** The private workspace where PAICT staff plan, run and log the work behind each class, and where admins keep every class ready and the team paid fairly.
- **Character.** Steady, exact, a little warm.
- **World.** The exam desk: printed papers, red-pen corrections, the class timetable on the staffroom wall and the brand blue. The existing desk backdrop already draws this.
- **Moments.** One per page. On My Day, the next-duty card on the desk beside the pay ruler. On Overview, the readiness board for upcoming classes. On Team performance and Income & profit, the existing radar, donut and radial charts, kept in full colour.
- **Signature.** The stamp. Done, Ready, Covered and Approved land as the existing stamp on the row that changed, and nowhere else.

**Rules that follow from it**

- Chrome uses the existing neutrals and brand blue `#0868D8` as the one accent. Colour belongs to charts, status dots and the page's moment.
- Font weights 400 and 500 only, with sentence case labels. There are no uppercase tracked labels, no exclamation marks, no emoji and no greeting headlines. The page title names the context, such as "Saturday 20 December".
- No coloured left-border strips, gradients, glows, gradient text, pulsing or shimmer on anything that is not live.
- Liquid glass stays subtle and only on floating chrome: the header bar, docks, dialogs, drawers and tab bars, plus panes sitting on the desk backdrop. It never goes on list rows or content cards and never carries a coloured shadow or glow. Refraction stays on tab bars only, and the reduced-transparency fallback stays.
- Motion explains a change. A row glides out when done, a number tweens and a drawer rises. No looping, bouncing or hover scaling. Reduced motion is respected through the existing motion root.
- Existing pages keep their look. New sections match the page they land in, and any restyle of a working page is asked first.

**Tells found in the current code to keep out of new work.** About 87 files use `font-semibold`, 17 use uppercase or tracked labels, 22 use gradients and 6 use glow shadows. React Bits Aurora, Gradient Text, Shiny Text, Glare Hover and Spotlight Card are imported on 17 pages. New sections do not use any of these. Existing pages are not swept unless the owner asks.

## Speed and smoothness

The admin panel must load without interruptions and never lag while someone works. The plan sets a budget per page and the technique for each. Every new or upgraded page commits to the following.

- **Frame first.** The route's loading frame matches the real layout, so nothing jumps when content arrives.
- **Cards stream independently.** Each card on Dashboard, Overview, Classes and Income & profit sits in its own streaming boundary. A slow source shows its own skeleton, and a failed source shows its own error with a retry, never a broken page.
- **Optimistic writes.** Ticks, status changes, replies and acknowledgements show at once and reconcile with the server. Repeated taps cannot create two records.
- **No layout shift, no long tasks.** Typing in a filter or a reply never freezes the page. Long lists page or window. Charts load after the frame and keep their height.
- **Fresh without reloading.** Overview and the duty view refresh when visible and stop when hidden. Saving refreshes only what changed.

## Proposed operating rules

These are defaults for review before enabling the affected features.

| Decision | Proposed starting point | Reason |
|---|---|---|
| Navigation | Extend existing pages. New admin areas are tabs inside Classes, Income & profit and Notifications, shown only to eligible accounts. | Keep familiar routes and phone navigation. |
| Class structure | A class can have many dated sessions. A session can have several shifts. Office shifts can stand alone. | Scheduling a lesson must not create a new fee class. |
| Leave | Existing days off remain availability notices. Formal cover changes require acceptance and approval. | Preserve existing records and avoid silently moving work. |
| Pay | Show estimated base pay and pending work separately. Drafts, badges, duty clock times and expenses never create salary entries. | Keep existing work review and payroll controls. |
| Costs | Attribute verified direct costs first. Leave shared costs unallocated until a main admin chooses a split. | Avoid misleading per-class profit. |
| Communication | Use the existing bell and push notifications. Build the calendar and briefing inside PAICT. | No external accounts or provider charges. |
| Automation | Start disabled. Allow only internal tasks and notifications. Keep financial decisions, reviews, leave approval and external messages manual. | A retry must never pay someone or contact a student. |
| Visibility | Recheck access when opening any link. Never copy protected student details, private leave reasons or salary data into general summaries. | A duty assignment carries limited work access. |

## What is outside these 23 features

External calendar sync, WhatsApp Cloud API, payment gateways, LMS synchronisation, Zoom attendance, student QR cards, individual tute tracking and AI services are separate projects. Keep existing Drive, Sheets, WhatsApp links and manual processes working. A readiness item can link to an existing file or require human confirmation where there is no connected data source. Turning on Cache Components and partial prefetching across the app is a separate spike, explained in the plan.

## How to judge the pilot

Pilot the changes with one physical class and one online class, including a member, a delegated coordinator and a main admin. Compare two class cycles with the preceding two. Record preparation issues found before class, unowned blockers, time spent preparing work logs and manual assignment changes.

For feel, record each page's budget on a mid-range phone and a laptop at the start and at each release. Ask the pilot group two questions after each cycle. Did anything make you wait? Did anything feel slower than before? Any page over budget, and any "yes" that names a page, is fixed before the rollout widens.

Treat unauthorised access, duplicate work claims, duplicate generated tasks and unreconciled money as release blockers. Use the team's baseline before setting improvement targets.
