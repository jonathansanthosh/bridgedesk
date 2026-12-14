# Bridgedesk

Bridgedesk is one ticket desk for customer support and engineering. A request stays a single record from the first customer message through QA and release, so the CRM conversation and the delivery board are not two systems.

The browser never talks to the database. The web app calls the API, and only the API uses Supabase.

The deployed app is https://bridgedesk-web.vercel.app/. Sign in there with the seeded accounts below. The API for that site is https://bridgedesk-indol.vercel.app (`/api/health`).

Day-to-day use, the state machine, the requirements map, and a click-by-click test guide are in [docs/POST_IMPLEMENTATION.md](docs/POST_IMPLEMENTATION.md).

## Run locally

From this folder, with Node 20 or newer:

```bash
npm install
npm install --prefix api
npm install --prefix web
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:4000
- Health: http://localhost:4000/api/health

The web dev server proxies `/api` to the API. Leave `web/.env` unset locally. The API reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_SECRET_KEY`) from the repo `.env`.

`npm run check` typechecks both projects and runs the API’s SLA and permission self-check.

## Automated tests

With the app running (`npm run dev`), from this folder:

```bash
npm install
npx playwright install chromium
npm run test:e2e
```

One file: `npx playwright test --config e2e/playwright.config.ts e2e/tests/02-boundaries.spec.ts`

One case, matched on the id in the title: `npm run test:e2e:case -- "1.2"`

Each run overwrites [docs/LAST_TEST_RESULTS.md](docs/LAST_TEST_RESULTS.md). A failure leaves a screenshot and a trace in `test-results/`. The suite uses the seeded accounts and does not add a test screen to the product. Before the cases start, and again when they finish, it deletes the tickets it created and the extra customers it registered, including their messages, fix documents, QA results, and history. Seeded tickets stay. Apply `migrations/0011_purge_test_tickets.sql` once so that cleanup is allowed. The click-by-click version of the same cases is section 8 of the operating guide.

## Sign in

Every seeded account uses the password `Password123!`.

| Person | Role | Email |
| --- | --- | --- |
| Alex Rivera | Customer | customer@demo.io |
| Sam Patel | Support / QA | support@demo.io |
| Jordan Lee | Support / QA | qa@demo.io |
| Riley Chen | Developer | dev@demo.io |
| Casey Brooks | Developer | dev2@demo.io |
| Taylor Morgan | Admin | admin@demo.io |

The login page can fill these addresses. New accounts are created at `/register` and choose one of the four roles. A new customer also enters their company name and their role at that company.

## Database

The Supabase project already has `migrations/0001_initial_schema.sql` applied, including the seed users and tickets T-101 through T-105. Do not run that file again. It drops and recreates every table.

`migrations/0002_developer_summary.sql` adds a single developer-summary column. `migrations/0003_ticket_brief.sql` replaces that column with product name, what went wrong, and steps to reproduce. `migrations/0004_seed_ticket_brief.sql` fills those fields on tickets that do not have them yet, including T-101 through T-105. `migrations/0005_customer_company.sql` adds each customer’s company and role at that company, and fills them for customers already in the database. `migrations/0006_fix_documents.sql` stores a separate fix document for every handoff into Testing, and fills one for tickets that already have a fix note. `migrations/0007_test_result_qa.sql` stores one QA result for each of those documents, with the test cases QA recorded, and copies existing QA runs onto the matching version. `migrations/0008_qa_overall_result.sql` lets that suite result be PASS, FAIL, or UNCERTAIN. `migrations/0009_failed_suite_sla.sql` adds the failed-suite SLA limit and seeds T-113 with three failed suites. `migrations/0010_resolution_at_risk.sql` adds the days-before-resolution at-risk window, default 4, and seeds T-114 inside that window. `migrations/0011_purge_test_tickets.sql` lets a deleted ticket take its ownership history with it. A direct delete of a history row is still rejected. Run 0003, then 0004, then 0005, then 0006, then 0007, then 0008, then 0009, then 0010, then 0011. Each is safe to run more than once and does not drop tickets. Do not re-run 0001.

## Deploy on Vercel

The live pair is already deployed from this repository:

| Project | Vercel root | URL |
| --- | --- | --- |
| Web | `web` | https://bridgedesk-web.vercel.app |
| API | `api` | https://bridgedesk-indol.vercel.app |

**API project.** Root directory `api`. No build command. Vercel serves `api/api/[...path].ts`, which is the Express app. `api/vercel.json` rewrites `/api/:path*` to that function so nested paths such as `/api/auth/login` reach it. Set:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY` when you have one, otherwise `SUPABASE_PUBLISHABLE_KEY`
- `WEB_ORIGIN` to `https://bridgedesk-web.vercel.app` (no trailing slash; comma-separate extra origins if needed)

**Web project.** Root directory `web`. Build command `npm run build`, output `dist`. Set `VITE_API_URL` to `https://bridgedesk-indol.vercel.app` with no trailing slash, then redeploy the web project so the value is baked into the bundle. `web/vercel.json` already rewrites routes to `index.html`.

Do not put a Supabase key in the web project.
