# Queue Signal — Support Ticket Bottleneck Analyzer

Queue Signal is a SQL portfolio project for support operations. It asks which queue transfers are taking the longest, which issues account for the most missed targets, and which tickets are already overdue.

[Open the GitHub Pages demo](https://burdhan-srishant.github.io/support-ticket-bottleneck-analyzer/)

## Try it

Start with the 28-day view. Compare **Triage → Specialist** with the other paths, then select **Account access** under Recurring issues. Change the slow-handoff threshold and observe that the slow count moves while SLA breaches stay the same. Drill into the breach register or export it as CSV.

## Run locally

Use Node.js 24 and Python 3:

```sh
npm ci
npm test
npm run build
npm run serve
```

Open http://localhost:8090. From a second terminal, install Chromium with `npx playwright install chromium` and run `npm run test:browser`. Override `DEMO_URL` to test a deployment or `BROWSER_EXECUTABLE` to use an existing Chromium install.

## Data and queries

- `data/model.sql` creates the normalized ticket, priority, queue, and queue-visit tables. Its window-function view pairs consecutive visits to different queues.
- `data/demo.sql` generates 112 deterministic fictional tickets. Timestamps are integer UTC minutes from Nov 1, 2026 at midnight.
- `data/report.sql` takes bound parameters and returns the cohort totals, handoff percentiles, issue counts, and sorted breached tickets in one JSON result. The browser runs these SQL files directly in a local SQLite database through the pinned sql.js WebAssembly build; JavaScript renders the result and exports the visible cohort's breaches.
- The model has no server, login, analytics, external assets, or real customer records. The build copies the runtime from the npm lockfile and includes its MIT license.

The analysis window is based on ticket opening time and ends at the fixed Dec 1 snapshot. SLA clock time includes non-working hours and uses 8 hours for urgent and 24 hours for standard tickets. A ticket exactly at the target is within SLA. Open tickets use snapshot age. A handoff is time between queue departure and the next arrival; P90 uses nearest rank. Pending transfers and time spent inside a queue are excluded. The data is illustrative: a high P90, particularly for a small cohort, points to a follow-up question rather than a root cause.

## Publishing

Set the repository's GitHub Pages source to **GitHub Actions**. The deployment workflow installs the locked dependencies, checks the report SQL, builds static files, runs browser checks, and publishes `dist/`.
