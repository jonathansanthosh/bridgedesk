# Bridgedesk after implementation

This is the operating guide for the application that was built from `Requirements + Context.docx` and `Test cases + requirements mappings.docx`. It explains how the system behaves, how each role uses it during a normal day, how the screens map to FR-1.1 through FR-4.5, and how to execute the test cases in section 8.

## 1. What you are looking at

Every customer issue is one ticket, from the first message to Done. Support and engineering share that record. The customer conversation, the fix write-up, the QA runs, and the ownership clock live on the same page, so nobody retypes a ticket into a second tool.

Nothing in the workflow is inferred. A person clicks a named action, the API checks that the role and the current stage allow it, and the database constraints reject anything that still gets through. Changing an SLA number only changes how open tickets are labeled the next time a page loads. It does not rewrite history.

There are four roles:

| Role | Home | What they do |
| --- | --- | --- |
| Customer | My requests (`/crm`) | Opens a request and replies on their own tickets. |
| Support / QA | Inbox (`/crm`) | Takes the inbox, answers customers, escalates or resolves, tests fixes, and closes after release. The sidebar is Inbox, then Board. |
| Developer | Board (`/board`) | Picks up backlog work, records blockers and the fix, and marks a release. The sidebar is Board, then Inbox. |
| Admin | Dashboard (`/dashboard`) | Reads every view and is the only role that can change SLA thresholds. The sidebar is Inbox, Board, Dashboard, then SLA settings. |

Customers see a plain-language status (“A developer is working on this.”) instead of the internal stage name. Staff see the stage, the SLA badges, the fix, the QA history, and the timeline.

## 2. How the two projects fit together

```text
Browser (web/)  -- Bearer token -->  API (api/)  -- service key -->  Supabase Postgres
```

- `web/` is a Vite + React application. It stores the session token in `localStorage` under `bridgedesk_token` and sends `Authorization: Bearer …` on every API call. It does not contain a Supabase client or key.
- `api/` is an Express application. It is the only process that reads or writes the database. Passwords are bcrypt hashes. The token stored in the database is the SHA-256 hash of the bearer token, and a session lasts 7 days. Logout deletes that row.
- Locally, Vite proxies `/api` to `http://localhost:4000`. The deployed web app is https://bridgedesk-web.vercel.app/, and its `VITE_API_URL` is https://bridgedesk-indol.vercel.app.

The API also accepts paths with the `/api` prefix stripped, which is what a Vercel rewrite sometimes does. `GET /api/health` checks that the SLA settings row is readable.

On startup the API looks for any ticket that has no ownership history and writes one open row from `stage_entered_at`. Seed ticket T-105 already has history, so it is left alone. History rows cannot be deleted; a database trigger rejects that.

## 3. The eight stages

A ticket is always in exactly one stage. Someone owns it, or it is unassigned. The database still records which team is responsible, but the screen never says “pool.”

```mermaid
stateDiagram-v2
  [*] --> New: customer or support creates it
  New --> Backlog: Escalate to developers
  New --> Done: Move to Resolved
  Backlog --> InProgress: Pick Up Ticket
  InProgress --> Blocked: Move to Blocked
  Blocked --> InProgress: Move to In Progress
  InProgress --> Testing: Move to Testing
  Testing --> InProgress: Move to In Progress, failed check
  Testing --> Ready: Move to Ready to Deploy, passed check
  Ready --> Deployed: Move to Deployed
  Deployed --> Done: Move to Resolved, or silence window
  Deployed --> InProgress: Move to In Progress
  Deployed --> Done: Close and spawn a linked ticket
```

| Stage | Who owns it | Who may move it | What the move requires |
| --- | --- | --- | --- |
| New | Unassigned until a support member takes ownership | The support owner, and any support member can close it | **Escalate to developers** once someone owns it. That dialog asks for the product name, what went wrong, and the steps to reproduce, then moves the ticket to Backlog. **Move to** Resolved is available to support on every open ticket, with a note of at least 10 characters. |
| Backlog | Unassigned | Any developer | Pick Up Ticket. Sets `picked_up_at` and assigns that developer. A developer sees no other status until they pick it up. Support can still choose **Resolved**. |
| In Progress | That developer | That developer | **Move to** Blocked (note of at least 10 characters) or Testing. Testing asks for a new fix document: background, context, steps to test, and suggested acceptance criteria. Each part needs at least 15 characters. Support can still choose **Resolved**. |
| Blocked | Same developer | That developer | **Move to** In Progress. The blocked reason stays on the record. The card shows the reason so support can see why work is paused. Support can still choose **Resolved**. |
| Testing | Unassigned until a support member takes ownership | The support owner | **Move to** In Progress sends the ticket back to the developer. **Move to** Ready to Deploy sends it forward. Both need a QA result. Support chooses the fix document and sets the suite to PASS, FAIL, or UNCERTAIN. FAIL and UNCERTAIN need next steps. Both moves appear only after someone takes ownership. Support can still choose **Resolved** before that. |
| Ready to Deploy | The developer who last submitted the fix | That developer | **Move to** Deployed, with a deployment note of at least 5 characters. Support can still choose **Resolved**. |
| Deployed | Unassigned until a support member takes ownership | The support owner | **Move to** Resolved, or **Move to** In Progress once someone owns it (customer rejected the fix). Silence-window close and spawning a linked ticket stay as their own buttons. |
| Done | Nobody. Team is none, assignee is empty, `closed_at` is set. | Nobody | The thread is read-only. A new message returns HTTP 409. |

Support must take ownership of a New, Testing, or Deployed ticket before the owner-only stages appear in **Move to**. **Resolved** is the exception: every support member sees it on every open ticket, with or without ownership. **Take Ownership** asks for confirmation first. The timeline records who acted. **Reassign** appears only after someone already owns the ticket. Any member of that same team can hand it to a different teammate, and the current owner is left out of the list. An unassigned ticket shows Take Ownership, not Reassign. Choosing **Escalate to developers** opens a dialog titled **Escalate to the developer team?** It uses the same three fields as the brief above the ticket: product name, what went wrong, and steps to reproduce. Confirming hands the ticket to the developer team and moves it to Backlog. The customer can see the product name. The customer cannot see what went wrong or the steps.

**Move to** sits at the top right of Workflow. For the current owner it lists the next legal stages. For support it also lists **Resolved** on any ticket that is not already Done. Every choice opens a confirmation first, so a misclick does not move the ticket. **Resolved**, Blocked, and Deployed ask for a note in that dialog. **Escalate to developers** asks for the product name, what went wrong, and the steps to reproduce. The button says **Escalate to developers**, and the ticket’s stage becomes Backlog. The resolution note is what the customer sees, and it is saved on the timeline. Testing, a QA result, and a customer rejection ask for the text those moves already require, also inside the dialog. **Pick Up Ticket**, the silence-window close, and spawning a follow-up ask for confirmation too.

Only the developer who currently holds an In Progress, Blocked, or Ready to Deploy ticket can move it along the engineering path. Another developer sees no **Move to** list on it, and can still **Reassign** it to a different developer. Support can still choose **Resolved** on that ticket, and cannot reassign a developer-owned ticket. Reassignment never crosses teams: New, Testing, and Deployed list only Support / QA people; In Progress, Blocked, and Ready to Deploy list only developers. Backlog and Done have no reassignment.

Customers and support can reply in the conversation. A developer can add an internal note for support, and cannot post anything the customer can see. Admins can read the thread and cannot post. Admin’s only write is SLA settings.

Each successful take-ownership, reassignment, or transition closes the open ownership row (it gets an end time and a stored duration) and opens a new one. The ticket page shows from-stage, to-stage, from-person or Unassigned, to-person or Unassigned, both timestamps, and the duration in days and in seconds. The open row shows a live elapsed time, refreshed about every 30 seconds. The screen says **Unassigned** when nobody owns the ticket. It does not mention a support pool or a developer pool.

QA pickup time is the ownership row created by Take Ownership while the ticket is in Testing. The schema has no `picked_up_for_qa_at` column, so the ledger is the record.

### Closing from Deployed

- **Move to Resolved** is the close after the customer says the fix worked. Support can choose it on any open ticket, including one they do not own. The dialog requires a note of at least 10 characters. That note is posted on the public thread and saved on the timeline. There is no separate acceptance checkbox.
- **Confirm Silence-Window Acceptance** appears on Main only after the ticket has been Deployed for at least the configured window (default 7 days, and exactly 7 days counts) and a support member owns it. Silence does not close a ticket by itself. After the note is filled in, a dialog titled **Move to Done?** asks for confirmation.
- **Move to In Progress**, once a support member owns the Deployed ticket, sends it back to the developer who wrote the fix. The dialog requires a rejection note. That note is stored on the timeline and on the thread as an internal note.
- **Close & Spawn Linked Edge-Case Ticket** is on Main when the Deployed ticket has a last fixer and a support member owns it. The form is prefilled with a title based on the parent and a summary taken from the customer’s latest public reply (or the original description if there is no reply). Submitting opens a dialog, **Close and open a follow-up?**, before anything is written. The parent becomes Done. The child is created **In Progress and assigned to the developer who shipped the fix**, and the edge-case summary is stored as that child’s “what went wrong,” with the parent’s product name and steps copied across. It cannot be created in New with a developer assigned: the database only allows a developer assignee in In Progress, Blocked, or Ready to Deploy, and Backlog cannot have an assignee. Both tickets link to each other on the page.

Moving a ticket to Resolved is the close: the note is required, **Move to Resolved** is the confirmation, and no developer is involved. Support can do this from any open stage.

## 4. A normal operations day

### Customer

Alex opens **My requests**. **New request** sits on the same row as that title. Alex enters a title and description, then **Product name** and **Product section**. Product name comes first, because the section depends on which product it is. The name is the product itself, such as Monthly export, not a category. Product section is the dropdown: General, Billing, Reporting, Webhooks, Authentication, or Analytics. There is no priority control, and the list and the ticket page do not show a priority. The ticket is stored as **Medium** for staff and appears in New, unassigned, on the support side. Alex’s status pill is only ever **Received**, **In Progress**, or **Resolved**. New is Received. Every stage from Backlog through Deployed is In Progress. Done is Resolved. The sentence under the title, only on the customer list, matches that: “We received your request.”, “We are working on this.”, or “This request is resolved.” Staff, including admin, do not see that sentence in the inbox. It stays on the ticket as “Customer sees:”. Resolved rows are grey. Alex does not see an owner icon, a person’s name on the ticket, or which specialist is working it. A public reply is labeled **Support**. If Alex asks where the ticket really is, support answers in the thread. Alex cannot open the board, the dashboard, or settings; those addresses return to My requests. Internal notes, what went wrong, the steps to reproduce, the blocked reason, fix documentation, QA runs, priority, SLA badges, the internal stage, and the assignee are omitted from the customer payload on the server. The customer does see the product name and the product section.

### Support, morning triage

Sam lands on **Inbox**. **Log ticket for a customer** sits on the same row as the Inbox title. Under the title and summary, the status pill and the priority pill sit in a row. On the right, a grey circle shows the owner’s first and last initials, or a plain person icon when nobody owns it. Hovering the icon shows that person’s name with a team tag, **(supp/qa)** or **(dev)**, or Unassigned. The same tag is on the Owner line and on the board card. Seeded names include a longer role in parentheses in the database; the screen drops that suffix so the initials are the person’s own, then adds the short tag. The inbox does not repeat the customer sentence (“We are working on this.” and the others). Done rows are grey. **Sort** sits next to the search box and starts closed. Clicking it opens the filters underneath, and clicking it again hides them without clearing the choices. They run in order, and they combine:

1. **Status.** Include or Exclude, then check the stages you mean. With nothing checked, every stage stays in the list.
2. **Date.** Newest first, oldest first, or off. Newest first is the default.
3. **Priority.** Off, highest first, or lowest first. Off is the default. Customers do not get this control.
4. **Assignee.** Anyone, My tickets, then the other people who currently own a ticket. Those people are grouped under **Developer** and **Support/QA**. Someone with no ticket assigned does not appear. Customers do not get this control.

Status narrows the list first. Date then orders it by the last update, and by when the ticket was opened when those update times match. Priority is applied after date, so when priority is on it is the order you see, and date orders tickets that share a priority. Set priority to Off to order the whole list by date. Assignee is last and keeps only that person’s current tickets. With both sorts off, the list falls back to newest first. **Clear filters** restores that default.

Sam also uses the **Board**. New tickets are not a column there; they stay in the inbox until someone takes ownership. On a Testing or Deployed card that nobody owns, **Take Ownership** asks for confirmation before it assigns Sam. The workspace is two panes: the conversation on the left, and Workflow on the right. Above the thread, a card lists the customer’s name, company, role at that company, and email, then the product name and product section. The opened time sits in the original-request bubble. The owner line reads the name plus **(supp/qa)** or **(dev)**. **Move to** is at the top right of Workflow. Sam always sees **Resolved** there on an open ticket. The other stages appear only while Sam owns it. Workflow has three tabs. **Main** shows the owner’s icon above the owner line, the pickup time on the next line, deployment notes, priority, and reassignment. **Fix Docs** lists one **Show Docs vN** button per handoff into Testing, newest first. Opening a button shows that version in a dialog. The developer who wrote a version can edit it until the ticket is Done. **History** holds QA testing runs. Reassign is hidden until the ticket has an owner, and it stays on Main.

- If Sam can solve it, Sam replies in public, waits for the customer, then chooses **Resolved** in **Move to** and writes a short note. The ticket goes to Done.
- If engineering has to build something, Sam sets the priority, takes ownership, and chooses **Escalate to developers** in **Move to**. The dialog is titled **Escalate to the developer team?** and says support is handing the ticket over. It asks for three separate fields: product name (already filled from the request), what went wrong, and steps to reproduce. **Escalate to developers** clears the assignee and moves the card to Backlog. Highest to lowest, the levels are Critical, Urgent, Medium, and Low. Medium is the default. From Backlog onward, including Testing, Deployed, and Done, **For the developer team** sits above Conversation and Workflow. Product name comes first, then the product section, what went wrong, and the steps to reproduce. Support can edit them there. Customers see the product name and do not see the other two fields. `migrations/0004_seed_ticket_brief.sql` fills those fields on the tickets that were already in the database.
- **Internal note** is a checkbox on the support reply box. It starts unchecked, so a reply is public. Check it when the note is for staff only. A developer’s box is an internal note only, with no way to send a public reply.
- If the request was a misunderstanding, or support otherwise needs to close it from whatever stage it is in, **Resolved** is already in **Move to**. The dialog asks why, then the ticket goes to Done.

Filters on the board are assignee, priority, and SLA (On Time, At Risk, Late). There is no team filter. Assignee is Anyone, My tickets, then the other people who currently own a board ticket, grouped under **Developer** and **Support/QA**. Search matches id, title, product name, and product section. The board refreshes about every 15 seconds. When Sam logs a ticket, the customer dropdown groups people under the company name stored on their account. Alex Rivera is under Northwind Commerce.

### Developer

Riley looks at **Backlog** and clicks **Pick Up Ticket**, then confirms. The card moves to In Progress under Riley’s name, and the pickup time is stored. Above Conversation and Workflow, **For the developer team** shows the product name, then the product section, what went wrong, and the steps to reproduce. It stays on the ticket from Backlog through Done. Riley reads that before the customer thread. The reply box is an internal note for support. Customers never see that brief.

- If a vendor or a missing answer stops the work, Riley chooses **Blocked** in **Move to** and writes why. That note is stored on the timeline, and the reason shows on the card.
- When the blocker is gone, Riley chooses **In Progress** in **Move to**. The timeline records how long the ticket sat in Blocked.
- When the fix is ready, Riley chooses **Testing** in **Move to** and writes a new fix document: background, context, steps to test, and suggested acceptance criteria. A later trip through Testing saves another version. **Fill fields from v1** copies an earlier version into the form, and saving still creates the next version. The ticket lands in Testing with no assignee, and Riley is stored as the last fixer and as the author of that version. **Fix Docs** shows **Show Docs v1**, then **Show Docs v2**, with the newest on top. The dialog names the author as Riley Chen (dev).
- If QA fails, the ticket comes back to Riley already In Progress. **History** shows **QA Result v1** with the failed suite and the next steps.
- If QA passes, it comes back as Ready to Deploy, still assigned to Riley. Riley chooses **Deployed** in **Move to** and writes the release note. The ticket returns to Deployed, unassigned, for support to follow up with the customer.

Any developer can **Reassign** an owned In Progress, Blocked, or Ready to Deploy ticket to a different developer. The list leaves out the person who already owns it, and it asks for confirmation. Riley cannot change the stage of a ticket Casey owns.

### Support, after a release

Jordan or Sam clicks **Take Ownership** on the Testing ticket, opens the newest **Show Docs** button, and uses **Move to**. The form asks which fix document the suite covers. A fix document that already has a QA result is left out of that list. They set the suite to PASS, FAIL, or UNCERTAIN. FAIL and UNCERTAIN ask for next steps. A single case can fail or stay uncertain while the suite still passes. **In Progress** sends the ticket back to the developer. **Ready to Deploy** sends it forward. Each result uses the same version as the fix document it covers: **QA Result v1** is fix document v1, and the dialog says so. The dialog names the tester as Jordan Lee (supp/qa) and shows when the result was written and last edited. **History** counts failed test suite iterations. The tester can edit the result until the ticket is Done, including the linked fix document, the suite result, and the next steps. The edit list still includes the fix document this result already covers, and leaves out every other fix document that already has a result.

After the developer moves it to Deployed, support takes ownership, tells the customer in a public reply, and then either chooses **Resolved**, chooses **In Progress** when the customer rejects the fix, confirms the silence window, or closes the main bug and spawns the edge case. The spawned ticket is already on that developer’s In Progress list.

### Admin

Taylor uses **Dashboard** for the morning numbers and **SLA settings** when the clocks need to change. Saving settings does not edit tickets or history. The four KPI cards and four charts are described in section 6. Taylor can open any ticket to read it. There is no **Move to** list and no reply box. The workflow pane says there are no actions for that role.

## 5. Seed data you can practice on

Password for every seeded person: `Password123!`.

| Ticket | Stage now | Why it is useful |
| --- | --- | --- |
| T-101 | New, unassigned. In the inbox, not on the board. | Take Ownership, then escalate or resolve. |
| T-102 | Backlog, unassigned, Urgent | Pick Up Ticket. Support has no pickup button. |
| T-103 | In Progress, Riley Chen | Public reply plus an internal note that mentions “trailing CRLF”. Use it for the customer-visibility test. |
| T-104 | Blocked, Casey Brooks | The card shows the vendor-sandbox reason. It is old enough to show Stuck in Blocked at the default 3-day cap. |
| T-105 | Testing, Jordan Lee, last fixer Riley | About 22 days old overall and about 6 days in Testing when the schema was loaded. **QA Result v1** is an overall FAIL. One failure is under the default failed-suite limit of 3. This is the time-based SLA specimen. |
| T-113 | In Progress, Riley Chen | Three failed QA suites, one for each fix document. At the default limit of 3 this is a failed-suite SLA breach. It is not old enough to trip the day clocks. |
| T-114 | Backlog, unassigned | About 18 days old. With a 20-day resolution limit and a 4-day at-risk window, two days remain, so the card is SLA at risk and not Overall SLA Breached. |

Ages move forward with the clock. Read the “In this stage for …” line on the ticket and compare it with the threshold. Do not expect the 6-day and 22-day figures to stay exact. This query shows the live ages:

```sql
select id, stage,
       now() - stage_entered_at as in_stage,
       now() - created_at as since_created
from tickets
order by id;
```

An automated API walkthrough also left these tickets in the database. They are real rows, not fixtures to delete (history cannot be deleted, and deleting a ticket would have to delete its history):

| Ticket | What it shows |
| --- | --- |
| T-107 | A full path through to Done. |
| T-108 | A direct New → Done resolution. |
| T-109 | Deployed, rejected, then reassigned from Riley to Casey. Still In Progress. |
| T-110 | Closed parent of a spawned edge case. |
| T-111 | That child, In Progress, assigned to Casey. |

The next ticket a person creates will take the next id after these.

Do not re-apply `migrations/0001_initial_schema.sql`. The script drops every table and rebuilds the seed, which would also remove anyone who registered after that. After `0003_ticket_brief.sql`, run `0004_seed_ticket_brief.sql`. It fills product name, what went wrong, and steps to reproduce on tickets that are still missing them, including T-101 through T-105 and T-107 through T-112 when those rows exist. Then run `0005_customer_company.sql`. It adds `company_name` and `company_role` on users and fills them for existing customers. Alex Rivera is Northwind Commerce, Finance lead. Any other customer who still has no company is set to Northwind Commerce with the role Stakeholder. Then run `0006_fix_documents.sql`. It stores one fix document per handoff into Testing. T-105 becomes v1. A ticket whose current note is the UTF-8 BOM export fix gets v1 and v2. Every other ticket that already has a fix note gets one structured version. Then run `0007_test_result_qa.sql`. It stores one QA result for each fix document, plus the test cases inside that result. Existing QA runs are copied onto the fix document with the same version number, as test case 1.1. Then run `0008_qa_overall_result.sql`. It lets the suite result be PASS, FAIL, or UNCERTAIN, and requires next steps for FAIL and UNCERTAIN. Then run `0009_failed_suite_sla.sql`. It adds the failed-suite limit to SLA settings, default 3, and seeds T-113 with three failed suites. Then run `0010_resolution_at_risk.sql`. It adds the at-risk window, default 4 days, and seeds T-114 inside that window. Then run `0011_purge_test_tickets.sql`. It lets a deleted ticket take its ownership history with it. A direct delete of a history row is still rejected. The end-to-end suite needs that so it can remove the tickets it created. All of these scripts are safe to run more than once.

## 6. SLA clocks

Defaults: overall resolution 20 days, at risk 4 days before that limit, Testing 5, In Progress 10, Blocked 3, Deployed acceptance window 7, and failed test suites 3. Admin edits them at `/settings`. Day values are whole days from 1 to 3650. The failed-suite limit is a whole number from 1 to 99.

A ticket is **late** on a day clock only when its age is **greater than** the cap. Exactly on the cap is not late. **SLA at risk** is the resolution clock only. An open ticket is at risk when the days left before the resolution limit are less than or equal to the at-risk window, and it is not already late. With the defaults, that is day 16 through day 20. A stage clock does not have its own at-risk band. Failed test suites have no at-risk band: the ticket is late when the number of overall FAIL suites is **greater than or equal to** the limit. The board’s Late filter includes an overall clock breach, a stage-time breach, or a failed-suite breach. At Risk is the resolution window and is not drawn as a late bar.

| Flag | When it appears |
| --- | --- |
| Overall SLA Breached | Open ticket older than the resolution cap. Done tickets are not badged, but they still count as late on the dashboard if they closed after the cap. |
| SLA at risk | Open ticket with this many days, or fewer, left before the resolution limit, and not already late. The default window is 4 days, so a 20-day limit marks day 16 through day 20. |
| Delayed Testing | In Testing for more than the testing cap. |
| Delayed Development | In Progress for more than the in-progress cap. The chart labels this bar “Delayed In Progress > Nd”. |
| Stuck in Blocked | In Blocked for more than the blocked cap. |
| Acceptance window elapsed | In Deployed for at least the acceptance window. This unlocks Confirm Silence-Window Acceptance. |
| Failed test suites | The ticket has at least as many overall FAIL suites as the failed-suite limit. Three failures breach the default of 3. Two do not. The badge stays after the ticket leaves Testing, including on Done. |

Dashboard, admin only:

| Card or chart | What it counts |
| --- | --- |
| Open tickets | Everything that is not Done. |
| Open past resolution SLA | Open tickets over the resolution cap. |
| Stage-delayed tickets | Open tickets with Delayed Testing, Delayed Development, or Stuck in Blocked. |
| Avg resolution | Mean time from created to closed, for Done tickets. A day or more shows as days to one decimal. A shorter mean shows as hours, minutes, or seconds, so a same-day close is not rounded to 0.0d. Empty when nothing is Done. |
| Tickets by stage | All eight stages, including zeros. |
| Overall resolution SLA | On time versus Late (> N days), using the overall clock only. At-risk tickets count as on time here. |
| Stage-specific SLA delays | Four bars: the three stage-time limits, plus Failed test suites at or over the configured limit. |
| Workload by team member | Open tickets assigned to each active developer and support member, including zeros. |

## 7. Requirements map

| ID | What the requirement asks for | Where it lives |
| --- | --- | --- |
| FR-1.1 | Register, log in, log out, session survives refresh. Four roles. | `/register`, `/login`, the **Logout** button, and `/logout`. `GET /api/auth/me` restores the session. Registration chooses customer, support_qa, developer, or admin and signs the person in. A customer also enters company name and their role at that company. |
| FR-1.2 | Customer sees only their tickets and public replies. Support triages, tests, and closes. Developer picks up, blocks, documents, and deploys. Admin reads everything and alone writes settings. | Enforced in `api/src/domain/actions.ts` and the ticket routes, then reflected by which buttons the page renders. Customer navigation never includes Board, Dashboard, or SLA settings. |
| FR-2.1 | New is the support pool. Escalate to Backlog, or resolve straight to Done with a note. | Take Ownership, then **Escalate to developers**. **Move to** Resolved closes it from any open stage. |
| FR-2.2 | Backlog is an unassigned developer pool. Only a developer picks it up. | Pick Up Ticket. Support is not offered that button. |
| FR-2.3 | In Progress records who picked it up and when, and can be handed to another developer. | `picked_up_at` plus Reassign limited to developers. |
| FR-2.4 | Blocked requires a reason of at least 10 characters, stays with the developer, and shows the reason. | **Move to** Blocked, the board card, then **Move to** In Progress. |
| FR-2.5 | Testing requires fix documentation, returns to the support pool, and QA pass/fail sends it back to the last fixer. | **Move to** Testing writes a new fix document. **Move to** In Progress or Ready to Deploy records the matching QA result. |
| FR-2.6 | Ready to Deploy belongs to that developer, who then marks it deployed. | **Move to** Deployed. |
| FR-2.7 | Deployed returns to support for acceptance, rejection, or a linked follow-up. | **Move to** Resolved, **Move to** In Progress, Confirm Silence-Window Acceptance, Close & Spawn Linked Edge-Case Ticket. |
| FR-2.8 | Done is terminal, unassigned, timestamped, and read-only. | `closed_at`, empty assignee, team none. Further messages are rejected. |
| FR-3.1 | Every hand-off stores stages, people or pools, start, end, and duration, and history is kept. | Ownership & stage timeline. The history table rejects deletes. |
| FR-3.2 | Open tickets show time in the current stage and how long the current person has held them. | “In this stage for …” and “held …” on the ticket, and the age on the card. |
| FR-4.1 | CRM list and an embedded thread, with an internal-note toggle. | `/crm` and the conversation pane. Customers never receive internal notes, priority, the assignee, or the internal stage. Their pill is Received, In Progress, or Resolved, and a public reply is labeled Support. Support has the internal-note checkbox. A developer can add an internal note only. A new request starts at Medium and only support can see or change that priority. Staff see a status pill under the summary, an owner avatar on the right, and grey Done rows. **Sort** starts closed. |
| FR-4.2 | Kanban board with assignee, priority, and SLA filters. Cards show id, title, priority, owner or Unassigned, time in state, SLA, and blocked reason. | `/board`. There is no team filter. Assignee is Anyone, My tickets, then other current owners under Developer and Support/QA. The New column is omitted; those tickets stay in the inbox. **Take Ownership** and **Pick Up Ticket** on a card both ask for confirmation. |
| FR-4.3 | Ticket workspace with the thread, the actions, QA history, and the timeline. | `/tickets/:id` for staff. Workflow has **Main**, **Fix Docs**, and **History**. **History** opens each suite as **QA Result vN**. **Move to** is at the top right. Customers use `/crm/:id`, which is the same record without staff fields. |
| FR-4.4 | Admin SLA settings, defaults 20 / 5 / 10 / 3 / 7, plus 3 failed test suites. | `/settings`. |
| FR-4.5 | KPI cards and four bar charts. | `/dashboard`. |

The traceability matrix in the test document matches this table: 1.1 covers FR-1.1; 1.2, 1.3, 3.2, 7.1, and 7.2 cover FR-1.2; 2.4 covers the board and inbox assignee groups on FR-4.2; 8.1 through 8.4 cover the API checks in section 11; and the remaining ids run through FR-4.5. Section 8 is the procedure for each of those cases, and the same titles run unattended.

## 8. How to run the test cases

### Automated suite

Playwright runs the cases in this section, plus the API checks 8.1 through 8.4, against the local app. From the repo root, with Node already installed:

```bash
npm install
npx playwright install chromium
npm run test:e2e
```

If `npm run dev` is already running, the suite uses that web server and that API. If port 5173 is not open, Playwright starts `npm run dev` for the run.

One file:

```bash
npx playwright test --config e2e/playwright.config.ts e2e/tests/03-lifecycle.spec.ts
```

One case, matched against the id at the start of the test title:

```bash
npm run test:e2e:case -- "1.2"
npm run test:e2e:case -- "7.4"
```

The terminal prints pass or fail for each title. The run overwrites `docs/LAST_TEST_RESULTS.md` with the count, the pass rate, and one row per case (result, duration, and the first line of a failure or the reason a case was skipped). A failure also writes a screenshot and a trace under `test-results/`. Open a trace with `npx playwright show-trace test-results/<folder>/trace.zip`.

The suite signs in as the seeded accounts in section 5. It reads T-101, T-102, T-103, T-104, T-105, T-107, and T-114, and it does not take ownership of T-102. Before the first case, and again after the last case (including a run that stops early), it deletes every ticket whose title comes from the suite and every account registered as `e2e.…@demo.io`. Messages, fix documents, QA results, and ownership history for those tickets go with them. The six demo accounts and the seeded tickets stay. Apply `migrations/0011_purge_test_tickets.sql` once before the first run. Cases 7.1 and 7.4 put the SLA settings back to the values they read at the start. Case 7.3 is skipped until `migrations/0009_failed_suite_sla.sql` has been applied, because that file creates T-113. If saving settings fails for the same reason, 7.1 and 7.4 still check the board and skip the step that changes a threshold.

There is no test page in the product. This suite is how development verifies the cases.

### Manual procedure

Use a desktop browser at http://localhost:5173 with the API running. The ids in the test document (T-201, T-301, cust_alex) are labels. In this app the people are the seeded accounts in section 5, and a newly created ticket receives the next id, which the screen announces (“T-112 is in New.”). Follow that id. Write down the SLA values before test 7.1 and put them back afterward if you change them.

Ownership is required before **Move to** lists the next working stage. If that stage is missing, take ownership first with the person who is supposed to act. **Resolved** stays in the list for every support member on every open ticket. Choosing a stage always asks for confirmation before the ticket moves. Developers can add an internal note and cannot send a public reply.

### 1.1 Registration, session, logout

1. Open a private window so no token is stored.
2. Go to `/register`. Create four accounts, one of each role. Any email you control is fine; the role cards are the assignment. When the role is Customer, the form also asks for company name and role at the company. Each registration lands you inside the app.
3. Click **Logout**. You should be on `/login`, and `/board` should send you back to `/login`.
4. Sign in again at `/login`. Refresh. You should still be signed in.
5. Click **Logout** once more. `/board`, `/crm`, `/settings`, and `/dashboard` should all return to `/login`.

Visiting `/logout` while signed in does the same thing as the button. The seeded accounts already exist, so you do not need to recreate Alex, Sam, Riley, and Taylor unless you specifically want to watch registration.

### 1.2 Customer boundary

1. Sign in as Alex Rivera (`customer@demo.io`).
2. Visit `/board`, `/settings`, and `/dashboard` by typing the address. Each one returns to `/crm`. The nav shows **My requests** only.
3. Open T-103. You should see the original description and the public “Invalid Signature” reply, and you should not see a priority, the internal note that mentions trailing CRLF, any fix documentation, or any QA run. The list row has an “In progress” pill and no priority pill.
4. Open T-105 the same way. The status is a sentence about support verifying a fix, not the word Testing, and the FAIL run is absent.

### 1.3 Who can take a ticket

The test document calls this the pool-claim check. The screen says **Unassigned** and **Take Ownership**.

1. As Sam Patel, open the board. There is no New column, and the legend does not say “pool.” T-102 in Backlog has no **Take Ownership** and no **Pick Up Ticket**. The owner line says Unassigned.
2. Sign in as Riley Chen. T-102 shows **Pick Up Ticket**, and clicking it asks for confirmation before the stage changes. T-101 is not on the board; it is in the inbox, and Riley has no **Take Ownership** and no **Move to** list on it.

### 2.1 Intake

1. As Alex, **New request** (the button is beside the My requests title). Enter a product name such as Monthly export first. Then choose a product section from the dropdown (it is a real select, already set to General). Title it “Monthly export button spins indefinitely.” There is no priority field. Submit. The notice shows the new id. The row’s pill says Received, the product name is on the row, and there is no owner icon and no priority. The status filter offers only Received, In Progress, and Resolved. As Sam, the same row’s pills say New and Medium, and the owner icon is the unassigned person.
2. Sign in as Sam. **Inbox** → **Log ticket for a customer**. Open Customer. Alex Rivera is listed under the company name Northwind Commerce. Choose Alex Rivera. The priority dropdown is here and starts on Medium. Title it “Customer called regarding invoice address update.” Submit.
3. Both ids appear in Alex’s My requests as Received, with no owner icon. They appear in Sam’s inbox with a plain person icon because nobody owns them. They do not appear on the board until they leave New.

### 2.2 Direct resolution

Use the invoice ticket from 2.1, or T-108 if you only want to see a finished example (T-108 is already Done, so it cannot be walked again).

1. As Sam, open the invoice ticket and click **Take Ownership**. Confirm in the dialog. Reassign is not on the page until that succeeds.
2. Leave **Internal note** unchecked (that is how the box starts for support) and send a public reply about updating the billing address.
3. As Alex, reply `That worked, thank you!`.
4. As Sam, open **Move to** at the top right of Workflow, choose **Resolved**, enter a note of at least 10 characters, and click **Move to Resolved**. The ticket is Done.
5. The ticket is Done, the assignee is empty, and the timeline shows Sam’s time in New with a start, an end, and a duration. As Alex, the reply box is gone. A further reply is rejected.

### 2.3 Escalate to Backlog

1. As Sam, open the export ticket from 2.1 and click **Take Ownership**. Confirm.
2. Set priority to Urgent and click **Update Priority**. Then choose **Escalate to developers** in **Move to**. The dialog is titled **Escalate to the developer team?** Product name is already filled. Leave what went wrong or the steps shorter than 15 characters and **Escalate to developers** stays disabled. Fill both fields, then click **Escalate to developers**.
3. The card is in Backlog on the board, with a plain person icon in the inbox and the word Unassigned on the board. Priority is Urgent. **For the developer team** sits above Conversation and Workflow and shows the product name, then the product section, what went wrong, and the steps. It remains there after the ticket leaves Backlog. As Alex, that section is absent, and the product name is still visible. The timeline says the ticket was escalated to the developer team, Sam Patel → Unassigned.

### 2.4 Assignee groups

1. As Sam, open `/board`. There is no Team filter. Assignee lists current owners under Developer and Support/QA. Casey Brooks and Riley Chen are under Developer. Jordan Lee is under Support/QA. Sam is not listed there; My tickets is the current person.
2. Choose Riley Chen. T-103 remains. T-104, owned by Casey, does not.
3. Open the inbox, click **Sort**, and choose Riley Chen again. T-103 remains. T-101, which has no owner, does not.

### 3.1 Pick up

1. As Riley, **Pick Up Ticket** on that backlog card and confirm.
2. The stage is In Progress, the assignee is Riley, and the page shows a pickup time plus a live “in this stage” timer.
3. As Sam, the same owner, pickup time, and timer are visible. **Move to** lists only **Resolved**. There is no **Pick Up Ticket**, no **Blocked**, no **Testing**, and no **Reassign**. **Update Priority** is still there.

### 3.2 Reassignment stays inside the team

Walk one ticket, and use the **Reassign** dropdown on each stage. You do not have to reuse the export ticket if you would rather split the checks.

1. While Riley holds it In Progress, sign in as Casey and open the ticket. **Move to** is absent. **Reassign** is on Main, and the list is Casey Brooks only, because Riley already owns it. Confirm the reassignment. The timeline adds a hand-off with durations. Riley can do the same hand-off from his own session; his list shows Casey Brooks only.
2. As Casey, move it to Blocked with a valid reason (see 3.3). Reassign again. The list is Riley Chen only.
3. Later, when the ticket is in Testing and Sam has clicked **Take Ownership**, Reassign lists Jordan Lee only. Reassign to Jordan and confirm. The timeline records that hand-off too. Jordan can also reassign it back to Sam without owning it first.
4. Ready to Deploy (developer list) and Deployed (support list) follow the same rule. Choosing someone from the other team is rejected by the API even if the page is bypassed.

### 3.3 Blocked reason

1. As the assigned developer, choose **Blocked** in **Move to** and type `stuck` (5 characters). **Move to Blocked** stays disabled, and the counter shows `5/10`.
2. Enter `Blocked awaiting staging API rate-limit increase from vendor` and click **Move to Blocked**. The note appears on the timeline.
3. The ticket stays assigned to that developer, `blocked_at` is set, and the board card prints the reason.
4. Choose **In Progress** in **Move to** and confirm. The timeline row for Blocked now has an end time and a duration.

### 4.1 Fix documentation

1. On that In Progress ticket, choose **Testing** in **Move to**. The dialog has Background, Context, Steps to test, and Suggested acceptance criteria. Leave Background shorter than 15 characters. **Move to Testing** stays disabled.
2. Fill all four parts with at least 15 characters each. Background can say the export loaded every row and timed out. Context can say the export should stream. Steps can name a staging export of more than 10,000 rows. Acceptance can say it passes when the file downloads and fails when it times out. Click **Move to Testing**.
3. The stage is Testing and the owner line says Unassigned. **Fix Docs** shows **Show Docs v1**. The dialog says it was written by that developer, with **(dev)** after the name, and shows the four sections. The timeline shows the hand-off away from the developer. The page does not print a separate “last fixer” label; that person is stored and is who receives the ticket if QA fails.

### 4.2 QA fail

1. As Jordan, open the Testing ticket and click **Take Ownership**, then confirm.
2. Open **Fix Docs** and click **Show Docs v1**. Read the four sections, then close the dialog.
3. In **Move to**, choose **In Progress**. Choose **Fix document v1**. Set overall result to FAIL. Write an overall summary of at least 10 characters, such as `Streamed export works for 10k rows, but UTF-8 BOM header is missing in Excel`. Write next steps of at least 10 characters. Fill the actual result, choose FAIL, PASS, or UNCERTAIN for that case, and click **Move to In Progress**.
4. The ticket is In Progress assigned to the developer who wrote the fix. **History** shows **QA Result v1**. The dialog says fix document v1, names Jordan Lee (supp/qa), the overall FAIL, the summary, the next steps, and a table of the cases. Failed test suite iterations is 1.

### 4.3 QA pass

1. As that developer, choose **Testing** in **Move to**. The form starts blank. Choose **Fill fields from v1** if you want the previous text, change the background so it mentions the missing UTF-8 BOM, and click **Move to Testing**. That saves v2. It does not replace v1.
2. As Jordan, click **Take Ownership** and confirm. Choose **Ready to Deploy** in **Move to**. The fix-document list offers v2 and leaves out v1, because v1 already has a result. Choose v2. Set overall result to PASS, so next steps stay hidden. UNCERTAIN would show next steps. A case can still be FAIL or UNCERTAIN. Complete the suite, with a summary such as `Verified UTF-8 BOM header and 25k-row export in Excel and Google Sheets`, and click **Move to Ready to Deploy**.
3. The ticket is Ready to Deploy, assigned to that same developer. **History** shows **QA Result v2** above **QA Result v1**. Failed test suite iterations stays 1.

### 4.4 Deploy

1. As that developer, choose **Deployed** in **Move to**, enter `Deployed in release v2.14.3`, and click **Move to Deployed**. The note is on the timeline.
2. The stage is Deployed, the assignee is empty, and the owner line reads Unassigned.

### 5.1 Acceptance close

1. As Sam, click **Take Ownership** and confirm. Send a public reply that the export fix is live.
2. As Alex, reply `Tested on our account—exports cleanly now!`.
3. As Sam, choose **Resolved** in **Move to**, enter a note of at least 10 characters, and click **Move to Resolved**.
4. The ticket is Done, `closed_at` is set, and the timeline is complete. **Move to** is gone. The workflow pane says there are no actions for this stage, and the thread is still available to read. Another message is rejected.

### 5.2 Rejection

Use a second ticket that has reached Deployed with a known last fixer (the export ticket is Done if you finished 5.1). T-109 already demonstrates the outcome: it was rejected and is In Progress on Casey.

1. As Alex, reply on the Deployed ticket: `Still broken when filtering by custom date range.`
2. As Sam, click **Take Ownership** and confirm. Choose **In Progress** in **Move to**, enter `Customer confirmed custom date range filter still triggers 500 error in prod`, and click **Move to In Progress**.
3. The same ticket is In Progress, assigned to the last fixer, and the reason is on the thread and the timeline.

### 5.3 Spawn a linked edge case

Use a Deployed ticket whose last fixer is Casey, or walk a short ticket to Deployed with Casey as the fixer. T-110 / T-111 are the already-created pair if you only need to inspect the link.

1. As Alex, reply that the main bug is fixed and that archived fiscal years before 2020 still fail.
2. As Sam, click **Take Ownership** and confirm. The spawn form’s edge-case summary is already filled from that reply. Adjust it if you want, click **Close & Spawn Linked Edge-Case Ticket**, and confirm **Close and open a follow-up?**.
3. The parent is Done. The new ticket’s parent is the one you closed. It is In Progress, assigned to Casey, and each page links to the other.

### 6.1 Internal notes

1. On a ticket Alex owns, as Sam, check **Internal note** and send `Customer is on legacy shard DB-04; watch timezone offset.`
2. As Riley, open the same ticket. The public thread and the dashed internal note are both there. The composer is labeled **Internal note** and says the customer cannot see it. Send `This looks like a misunderstanding of the webhook signature, not a code defect.`
3. As Alex, open it from My requests. Neither staff note is on the page. T-103 is the seeded version of the visibility check. A developer request that omits the internal flag is rejected.

### 6.2 Timeline arithmetic

Open a ticket that has finished a path, such as T-107, or the ticket you closed in 5.1.

Each row shows the stage change, the from-party and to-party (a person or Unassigned), the start timestamp, the end timestamp or “ongoing”, the duration, and who recorded it. Closed rows also show the duration in seconds, which is the stored `duration_seconds` value. The live row’s elapsed time matches “In this stage for …” on the header.

The test’s sample durations (1h, 2h, 4h, …) are an example ledger, not the seed. Compare each row with the timestamps printed on that row. They are the database times.

### 7.1 SLA thresholds

1. Sign in as Taylor Morgan.
2. Open **SLA settings**. Set overall resolution to 20, the at-risk window to 4, Testing to 5, In Progress to 10, Blocked to 3, the acceptance window to 7, and failed test suite iterations to 3. Save. The page names Taylor and the save time. Ticket history is unchanged; reopen T-105 and the old timeline rows are still there.
3. On the board, T-105 shows **Delayed Testing** and **Overall SLA Breached** while its on-screen Testing age is over 5 days and its age since creation is over 20. T-104 shows **Stuck in Blocked** while its blocked age is over 3 days. T-105 has one failed suite, so it does not show **Failed test suites**. T-114 is the at-risk specimen in test 7.4.
4. Set Max time in Testing to 8 and save. If T-105’s Testing age is still under 8 days, **Delayed Testing** disappears and **Overall SLA Breached** stays.
5. Set Testing back to 5 before you leave, so later checks match the defaults.

There is no seeded ticket that has been In Progress for 11 days. T-103 is the In Progress sample and is younger than 10 days, so it should not show Delayed Development. If you need that bar specifically, leave a picked-up ticket untouched until it passes the cap, or temporarily lower Max time in In Progress below T-103’s on-screen age and confirm the badge appears and disappears with the setting.

### 7.2 Dashboard

As Taylor, open **Dashboard** and click **Refresh**.

- Tickets by stage has eight bars. Add them up and compare with the board, remembering the extra T-107 through T-111 rows.
- Overall resolution SLA is On time versus Late (> 20 days). At-risk tickets sit in On time. T-105 is the late one while the cap is 20 and it is still open past that age. A Done ticket that took longer than the cap counts as late here even though it has no badge.
- Stage-specific delays has four bars: Delayed Testing > 5d, Delayed In Progress > 10d, Stuck in Blocked > 3d, and Failed test suites ≥ 3. T-113 is the failed-suite bar while the limit is 3.
- Avg resolution is the mean time from open to close for Done tickets. T-107, T-108, and T-110 closed within a minute of being opened, so the card shows seconds rather than 0.0d.
- Workload lists Sam, Jordan, Riley, and Casey, including anyone at zero. Only open assigned tickets count. Unassigned tickets are not on a person.

### 7.3 Failed test suite SLA

1. As Taylor, confirm **Failed test suite iterations** is 3 on **SLA settings**.
2. Open the board. T-113 is In Progress, assigned to Riley Chen, and the card shows **Failed test suites**. The Late / Breached filter includes it. T-105, which has one failed suite, does not show that badge.
3. Open T-113 and choose **History**. The line reads Failed test suite iterations: 3, and it says the SLA is breached at 3 or more. **QA Result v3**, **QA Result v2**, and **QA Result v1** are each an overall FAIL.
4. Set the limit to 4 and save. Reopen the board and T-113. **Failed test suites** is gone, and History no longer says the SLA is breached. The three results are still there. The dashboard bar reads Failed test suites ≥ 4 and its count is 0.
5. Set the limit back to 3 before you leave. The badge, the History breach, and the dashboard count return.

### 7.4 Resolution at-risk window

1. As Taylor, confirm **At risk before resolution limit (days)** is 4 and **Overall time to resolve (days)** is 20.
2. Open the board. T-114 is in Backlog, unassigned, and the card says **SLA at risk**. The At Risk filter includes it. It does not say Overall SLA Breached. The board legend names the 4-day window. A younger ticket such as T-102 does not say SLA at risk.
3. Set the at-risk window to 1 and save. T-114 still has about two days left before the 20-day limit, so **SLA at risk** is gone and the At Risk filter no longer includes it.
4. Set the window back to 4. The badge and the At Risk filter return. T-105 stays Late / Breached, because it is already past the resolution limit.

Customers and non-admins who open `/dashboard` or `/settings` are sent to their home page. `GET /api/dashboard` and `GET /api/settings/sla` return 403 for them.

### 8.1 Signed-out requests

`GET /api/tickets` and `GET /api/dashboard` with no token return 401 and “Sign in to continue.” A wrong password on `POST /api/auth/login` returns 401.

### 8.2 Role gates

Alex cannot call `/api/dashboard`, `/api/settings/sla`, or `/api/users` (403). Sam cannot `PUT /api/settings/sla` (403). Riley cannot call `/api/dashboard` or `/api/settings/sla` (403). A second registered customer who requests Alex’s T-101 receives 404.

### 8.3 Actions stay inside the role

A customer create that sends priority `critical` is stored as medium, and the customer response has no priority and no stage. A developer `claim` on that New ticket is 403. After support escalates it, support `pick_up` is 403 and a developer pickup succeeds. A developer message without an internal note is 403. A customer message with an internal note is 403. Reassigning that developer-owned ticket to Sam is 400. An admin message or action is 403.

### 8.4 Customer payload

Alex’s `GET /api/tickets` and `GET /api/tickets/T-103` omit priority, assignee, stage, fix documents, and QA results. The public text “Invalid Signature” is present. The internal note “trailing CRLF” is not. Riley’s `GET /api/tickets/T-103` includes that note.

## 9. API surface

All routes are under `/api`. Authenticated routes expect the bearer token. Errors are JSON with a `message`.

| Method and path | Who | Purpose |
| --- | --- | --- |
| `POST /auth/register` | Public | Creates the user and returns a token. A customer must send `companyName` and `companyRole`. |
| `POST /auth/login` | Public | Checks the password. A seeded `demo_hash_*` value accepts `Password123!` once and is then replaced with bcrypt. |
| `POST /auth/logout` | Signed in | Deletes the session. |
| `GET /auth/me` | Signed in | Returns the current user. |
| `GET /users?role=` | Staff | Active users, no password hashes. Customers receive 403. |
| `GET /tickets` | Signed in | Customers are forced to their own tickets. Staff may filter with `q`, `priority` (`critical`, `urgent`, `medium`, or `low`), `team`, `mine=1`, `sla`, and `sort=inbox`. |
| `POST /tickets` | Customer or support | Creates a New ticket, unassigned, for support. Support must send `customerId` and may send a priority. A customer priority is ignored and the ticket is stored as medium. The customer response omits priority. |
| `GET /tickets/:id` | Signed in | Customer payload is the public view. Anyone else’s ticket is 404 for a customer. |
| `POST /tickets/:id/messages` | Customer, support, or a developer internal note | `{ body, isInternalNote }`. Customers cannot set the internal flag. A developer message without `isInternalNote: true` receives 403. Admin receives 403. Done returns 409. |
| `POST /tickets/:id/actions` | The role the state machine allows | Body is `{ type, ...fields }`. Unknown or illegal actions are rejected. A spawn returns `spawnedTicketId`. |
| `GET /settings/sla` | Admin | Current thresholds and who last saved them. |
| `PUT /settings/sla` | Admin | Replaces the day values, the at-risk window, and the failed-suite limit. |
| `GET /dashboard` | Admin | KPI and chart payload. |
| `GET /health` | Public | `{ ok, db }`. |

`npm run check` from the repo root typechecks the web app and runs `api/src/domain/selfcheck.ts`, which asserts the SLA boundaries (including “exactly 5 days in Testing is not delayed” and “18 days into a 20-day cap with a 4-day window is at risk”) and the action matrix.

`node scripts/smoke.mjs` from the `api` folder, with the API already running, walks the same rules against the live database: both teams, the internal-note filter, the testing-cap toggle, a full happy path, a rejection, a spawn, a same-team reassignment, and logout. It **creates tickets**. Run it on a database you are willing to add sample rows to, not on a production project you need to keep tidy. That script is what created T-107 through T-111.

## 10. Deploying

The running app is https://bridgedesk-web.vercel.app/. Its API is https://bridgedesk-indol.vercel.app. Both are Vercel projects from this repository. Seeded accounts and `Password123!` work on the deployed site.

**API.** Root directory `api`. Leave the build command empty. The function file `api/[...path].ts` inside that directory exports the Express app. `api/vercel.json` rewrites `/api/:path*` onto that function, so `/api/auth/login` and the other nested routes reach Express. A single segment such as `/api/health` is the only path the catch-all receives without that rewrite. Environment:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` if the project has one; otherwise `SUPABASE_PUBLISHABLE_KEY`
- `WEB_ORIGIN` set to `https://bridgedesk-web.vercel.app`, no trailing slash

**Web.** Root directory `web`, build `npm run build`, output `dist`. `VITE_API_URL` is `https://bridgedesk-indol.vercel.app` with no trailing slash. Change it and redeploy; Vite reads it at build time. `vercel.json` sends every path to `index.html` so refresh works on `/tickets/T-105` and the rest.

The browser will refuse requests if the web origin is missing from `WEB_ORIGIN`. Localhost ports 5173 on both `localhost` and `127.0.0.1` are always allowed in addition to that variable.

## 11. Security boundary

- The web bundle has no Supabase URL or key. Searching the web source for `supabase` should find nothing.
- Row-level security is not turned on. The published anon key can currently read the project through PostgREST, which is why the API is allowed to use it, and why the key must stay on the server. When you have a secret key, put it in `SUPABASE_SECRET_KEY`, stop deploying the publishable key, and then enable RLS so the tables are not reachable from the browser. Doing that earlier will break the API while it still uses the publishable key.
- Customers cannot read another customer’s ticket, internal notes, QA, fix text, priority, the assignee, or the internal stage. Their status is only Received, In Progress, or Resolved. A public reply from staff is labeled Support, without that person’s name. That filtering happens in the API before JSON is sent. Staff still receive the owner so the avatar can show initials.
- Workflow writes check the role and the stage, then the database checks assignee role, team, blocked-reason length, fix-documentation length, and the Done shape.
- Admin cannot post a message or run an action. Support cannot pick up the backlog. A developer cannot take ownership of New, and a public reply from a developer is rejected. An internal note from a developer is stored and hidden from the customer. Cases 8.1 through 8.4 call these routes directly, without the browser, and the automated suite runs them on every pass.

## 12. Choices the documents left to the implementation

- Priority is shown to staff as Critical, Urgent, Medium, and Low, highest first. Medium is the second-lowest level and the default. Customers cannot set it or see it, including in the inbox filters. Support sets it when logging a ticket or with **Update Priority**. Moving a ticket to Backlog keeps the priority already on the ticket. There is no priority field in that dialog. The database column still stores `P0` through `P3` (`critical` = `P0`, `urgent` = `P1`, `medium` = `P2`, `low` = `P3`). The API translates those codes for staff and leaves them out of customer responses.
- Inbox filters apply in numbered order: status include/exclude, date sort, priority sort, then assignee. Date newest-first is the default. Priority sort is off until someone turns it on. When it is on, it groups the list, and date orders tickets that share a priority. Date uses the last update, then the opened time when those update times match. Staff inbox rows do not show the customer sentence; that sentence stays on the ticket as “Customer sees:” and on the customer’s own list. An owner’s name includes (supp/qa) or (dev). The conversation card shows the customer’s name, company, role at the company, email, product name, and product section. The opened time is on the original-request bubble. Done rows in that list are grey. Sidebar order is Inbox then Board for support, Board then Inbox for developers, and Inbox, Board, Dashboard, SLA settings for admin.

- The spawned follow-up is In Progress on the last fixer, for the database reason in section 3. The parent link, the prefilled customer context, and the default assignee match test 5.3.
- Silence closes a ticket only when a support member clicks **Confirm Silence-Window Acceptance** after the window. There is no background job.
- **Move to Resolved** plus the note is the acceptance confirmation, from New or from any other open stage, so a tester following the written steps is not blocked on a checkbox the test document does not mention.
- At risk is the number of days remaining before the resolution limit, set on SLA settings, default 4. It is a board filter. A stage clock does not mark at risk on its own. Chart 2 does not plot at risk as late.
- Late means strictly over the cap.
- The chart calls the in-progress delay “Delayed In Progress”. The badge on the ticket says “Delayed Development”, which is the name in the requirements.
- A support member must own the ticket to move it to Backlog, to score QA, to reject a deployed fix, to confirm the silence window, or to spawn a follow-up. **Move to Resolved** does not require ownership. **Take Ownership** asks for confirmation. **Pick Up Ticket** asks for confirmation on the board card and on the ticket page. Reassign is offered only when the ticket already has an owner. Anyone on that team can use it, the list omits the current owner, and the hand-off stays inside the team. Escalating to the developer team requires a product name, what went wrong, and steps to reproduce. Those last two fields stay visible to staff from Backlog onward, and they stay off the customer payload. The product name is entered before the product section, and it is visible to the customer. Customers never see who owns the ticket. Support tells them the finer status in the thread if they ask. The board does not show a New column. The inbox sort controls stay closed until **Sort**, beside the search box, is clicked.
