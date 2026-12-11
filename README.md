# Smart Roster Management System

Live demo: <PASTE YOUR DEPLOYED URL>

A browser-based roster planner for an operations team that runs support processes (CS, ACC, NDR, Retention…) for many D2C brands. It generates a monthly roster, validates it against client coverage rules, flags conflicts with plain-language explanations, and suggests fixes when something changes.

## Features
- Central data for employees, pods (with leads), brands, processes and assignments, all editable in the UI (no code changes)
- Per-process operating calendars (365 days / daily except holidays / except Sundays and holidays), minimum staffing and per-weekday overrides
- Leaves, comp-offs, public holidays, preferred and unavailable weekdays
- Deterministic roster generation with 3 plan styles and a plan comparison
- Validation: coverage gaps, missing weekly offs, max consecutive days, availability, overloaded backups, missed preferences (mandatory vs soft)
- Company, pod, brand, process and employee views with a daily coverage matrix
- Manual edits with live impact preview; edits are pinned across regeneration
- Change handling: leave and requirement changes are simulated before applying, with ranked fix suggestions and auto-resolve
- Pod-lead approval then publish; post-publish changes queue notifications
- CSV export, JSON backup and import

## Run locally
No build step and no dependencies:

```bash
git clone <your-repo-url>
cd smart-roster
python3 -m http.server 8000   # or just open index.html
```
Then open http://localhost:8000. Data is stored in your browser (localStorage); use Approach & README > Reset sample data to start over.

## Deploy
Any static host works (Netlify Drop, Vercel, GitHub Pages). Publish the repo root.

## Structure
```
index.html
styles.css
js/engine.js   scheduling + validation (pure logic)
js/data.js     sample dataset: 33 employees, 25 brands (80% single-owner), 4 pods
js/app.js      UI
```

## Assumptions
- Weekly off: one per Monday–Sunday week for full weeks; partial weeks at month edges are protected by the max-consecutive-days rule (default 6).
- Every employee works one day-shift; shift timing is not modelled (the brief asks for day coverage).
- A day counts as covered when staffed people (assigned and working, or approved backup) ≥ the process minimum for that day.
- Public holidays are illustrative and editable. A person is on automatic PH/WO when every process they own is closed that day.
- Leaves and comp-offs are approved hard blocks; pending requests are ignored until approved.
- A backup may cover at most 2 extra processes per day (configurable) and only on days they are working.
- Working on a day all your processes are closed raises a warning (comp-off due).
- Data is saved in the browser (localStorage). Use Reset sample data to start again.

## Tell us how you think
**1. How did you model employees, brands, processes, pods and their relationships?**

A brand owns processes (CS, ACC, NDR, Retention…). A process carries its own operating calendar (365 days / daily except public holidays / except Sundays and holidays), a minimum staffing number and optional per-weekday overrides. An employee belongs to one pod and holds a list of process assignments, so one person can work several processes or brands, and one process can have several people. Pods have a lead. The brand calendar is kept separate from the personal schedule: the calendar says when a process needs people, the roster cell says what each person is doing (Working, Weekly off, Public holiday, Leave, Comp-off). Everything is plain data edited in the UI, so new brands, processes, pods and rules need no code change.

**2. How does your system generate a roster and determine that it satisfies the constraints?**

Generation is deterministic and explainable, not a black box. Step 1: leave and comp-off are fixed blocks; days when all of a person's processes are closed (Sundays, holidays) and personal unavailable weekdays become automatic offs. Step 2: for each person and each full Mon–Sun week it needs one weekly off, so it scores every candidate day: +1000 for every extra coverage shortfall the off would create, minus a bonus for the person's preferred day, plus penalties for piling offs on the same day or giving the same person all the weekend offs. People with the least flexibility (sole owners first) pick first. Step 3: a safety net enforces the max-consecutive-days rule. Step 4: remaining gaps are filled with backup cover from people who are working that day (same brand, then same pod, lowest load first, within a per-person cover limit). A separate validator then recomputes everything from scratch for every process and day, so a roster is judged by the validator and never trusted just because the generator made it.

**3. How did you handle single-resource brands vs brands with multiple employees?**

Same model, different consequences. For a sole owner the scheduler knows any off day on a required day creates a gap, so it places the off where the brand is closed, or the requirement is lowest, or otherwise on the preferred day, then schedules a named backup from the same pod. The dashboard tags these brands as sole owner / no backup. For multi-employee brands the scheduler staggers weekly offs so the minimum is met every day (for example 3 people with a minimum of 2 means offs on different days), and overlapping process assignments let one person back up another.

**4. What happens when an employee managing all processes of a brand is unavailable on a required day?**

The validator raises a blocking “nobody available” gap for each process and day, naming who is out and why. “Fix options” then simulates every candidate remedy against the whole roster and lists only those that reduce the number of blocking issues without creating new ones: usually a named backup from the same brand or pod to cover for the day. If no safe backup exists, the system says so plainly and leaves the gap flagged for the manager. The “Handle a change” page demonstrates this end to end.

**5. How does it handle conflicting requirements or insufficient staffing?**

Constraints are ranked. Mandatory: client coverage, availability, max consecutive days, weekly off, approved leave. Soft: preferred weekly-off days. Coverage always wins over preferences, and every missed preference is listed so the manager can see the trade-off. When requirements cannot all be met the app never hides it: it keeps the roster, marks the exact process and day, explains who is unavailable, and blocks publishing until the manager fixes it by hand or by an accepted suggestion.

**6. What did you automate and what did you leave under human control?**

Automated: weekly-off placement, backup selection, validation, impact analysis and fix suggestions. Human-controlled: approving leave, every manual edit (edited cells are pinned and survive regeneration), accepting a suggested fix, pod-lead approval and final publishing. Scheduling affects people's lives and client SLAs, so the system proposes with evidence and the manager decides.

**7. If the company doubled its team and brand count, what would you change?**

The current engine is a fast greedy planner with a full validator, which is fine for hundreds of employees. At 2–3× scale I would move data to a database with an API, run generation server-side, and replace the greedy step with a constraint solver (OR-Tools CP-SAT) that optimises coverage, fairness and preference as one objective, keeping the same validator as the referee. I would add skills/language tags, shifts within a day, and incremental re-solve of just the affected week.

**8. With one more week, what would you improve first?**

A proper multi-month fairness ledger (weekend offs and holiday work balanced across months, with automatic comp-off accrual), real notifications (email/Slack) when a published roster changes, and a CP-SAT solver behind the same interface so alternative plans can be optimised rather than heuristically generated.
