# CourseLens
 
**Know the course before you register.** CourseLens lets university students rate and discuss **courses, not instructors**: end-of-course reviews, mid-semester ratings, course-combination advice ("take before", "pairs well", "avoid together") and a searchable library of student notes, study guides, tips and formula sheets. It launches with four universities in Bahrain: the American University of Bahrain, the University of Bahrain, Bahrain Polytechnic and Ahlia University.
 
COSC 484 / 484L Web Engineering project by **Renad Ibrahim (A00848)** and **Talal AlHamer (A01163)**. Instructor: Husain Hameed, American University of Bahrain.
 
| | |
| --- | --- |
| Live site | https://courselens-gamma.vercel.app |
| API health check | https://courselens-api.onrender.com/api/health (the free Render instance sleeps when idle; the first request can take about 50 seconds) |
| Repository | https://github.com/renad-ibrahim2002/COSC484-CourseLens |
| Demo log-in | `student2@aubh.edu.bh` / `CourseLens1` (see [Demo accounts](#demo-accounts)) |
 
---
 
## Contents
 
1. [Quick start](#quick-start)
2. [Demo accounts](#demo-accounts)
3. [Seeded catalog](#seeded-catalog)
4. [Tech stack](#tech-stack)
5. [Architecture](#architecture)
6. [Project structure](#project-structure)
7. [Requirements traceability](#requirements-traceability)
8. [Security](#security)
9. [Testing and quality](#testing-and-quality)
10. [Deployment](#deployment)
11. [Maintenance](#maintenance)
12. [API reference](#api-reference)
 
---
 
## Quick start
 
Requirements: **Node.js 20+** and **MongoDB 7+** (local install, Docker, or a free MongoDB Atlas cluster).
 
```bash
# 1. Install
npm run install:all
 
# 2. Configure the API
cp server/.env.example server/.env        # edit MONGODB_URI if needed
cp client/.env.example client/.env
 
# 3. Start MongoDB (pick one)
docker run -d --name courselens-mongo -p 27017:27017 mongo:8
#   ...or use an Atlas connection string in server/.env
 
# 4. Load the catalog (4 universities) and sample data
npm run seed
 
# 5. Run (two terminals)
npm run dev:api     # http://localhost:4000
npm run dev:web     # http://localhost:5173
```
 
Open http://localhost:5173.
 
**No email or file-storage accounts are needed for local development.** `server/.env.example` sets `MAIL_TRANSPORT=console`, so the API prints emails in its terminal and the "Check your email" screen shows the 6-digit code. To send real email locally, set `SMTP_USER` and `SMTP_PASS` (a Gmail app password) and clear `MAIL_TRANSPORT`. Without `CLOUDINARY_URL` uploaded files are stored in `server/uploads/` (development) or MongoDB GridFS (production) and served through short-lived signed links.
 
## Demo accounts
 
All seeded accounts use the password **`CourseLens1`**.
 
| Email | Role | Use it to |
| --- | --- | --- |
| `student@aubh.edu.bh` (Renad Ibrahim) | Moderator, AUBH | My reviews / uploads / bookmarks, report queue, moderation log |
| `student2@aubh.edu.bh` (Talal AlHamer) | Student | Write reviews, rate mid-terms, upload resources |
| `admin@aubh.edu.bh` | Admin | Catalog, course suggestions, users & roles, statistics & audit log |
| `s001@aubh.edu.bh` … `s080@aubh.edu.bh` | Students | Extra reviewers used by the seed data |
 
Sign up with any new `@aubh.edu.bh` address to try the registration and verification-code flow.
 
## Seeded catalog
 
`npm run seed` loads four real Bahraini universities, each with four majors. Course codes and titles come from each university's published study plans; the sources are listed in `server/src/seed/catalog.js`.
 
| University | Majors | Courses |
| --- | --- | --- |
| American University of Bahrain (AUBH) | Computer Science, Computer Engineering, Business Administration (Management), Business Administration (Finance) | 36 |
| University of Bahrain (UOB) | Computer Science, Computer Engineering, Accounting, Banking and Finance | 24 |
| Bahrain Polytechnic | ICT: Programming, Networking, Management Information Systems, Cyber Security | 23 |
| Ahlia University | Information Technology, Computer and Communications Engineering, Multimedia Systems, Interior Design | 28 |
 
The demo accounts, reviews, mid-semester ratings and resources belong to AUBH. The other three universities have their full catalog and are open for sign-up with their student email domains.
 
## Tech stack
 
| Layer | Technology | Why |
| --- | --- | --- |
| Frontend | React 19, Vite, React Router, Tailwind CSS 4, TanStack Query, React Hook Form, lucide-react, pdf.js | Reusable components that mirror the Figma design system; fast builds; API caching; accessible forms; in-browser PDF preview |
| Backend | Node.js + Express 5 | Lightweight REST API with mature security middleware |
| Database | MongoDB + Mongoose | Reviews with nested ratings and recommendation lists fit documents; text and compound indexes for search |
| Auth | JWT in httpOnly cookies, bcrypt | Stateless API (scales horizontally), passwords never stored in plain text |
| Validation & security | Zod, express-mongo-sanitize, Helmet, CORS, express-rate-limit | Input validation, NoSQL-injection protection, secure headers, brute-force protection |
| Files / email | Cloudinary (optional); Brevo API, nodemailer (Gmail SMTP) or Resend | Private file storage with signed URLs; verification codes and reset emails through a retrying outbox |
| Testing | Jest, Supertest, mongodb-memory-server, Vitest, React Testing Library, Playwright, axe-core | Unit, integration, end-to-end and accessibility tests |
| DevOps | GitHub Actions, Vercel (client), Render (API), MongoDB Atlas | CI on every pull request, automatic deploys |
 
Design tokens (colours, fonts, radii, shadows) come straight from the hi-fi Figma wireframes and live in `client/src/index.css`. Headings use **Bricolage Grotesque**, body text uses **Figtree**; both are self-hosted through `@fontsource`.
 
## Architecture
 
Three-tier client–server architecture. The browser only talks to the REST API; it never reaches the database or file storage directly.
 
```
 Browser (React SPA)
      │  HTTPS, same origin: /api/* is proxied by Vite (dev) or a Vercel rewrite (prod)
      ▼
 Express REST API  ──  auth cookies → requireAuth / requireRole / ownership checks
      │                Zod validation → sanitisation → rate limits
      ├──► MongoDB (Mongoose models, indexes, denormalised rating summaries)
      ├──► File storage (Cloudinary private assets, or local disk) via signed, expiring URLs
      └──► Email outbox ──► Brevo API, Gmail SMTP or Resend (console in development)
```
 
Key design decisions:
 
- **Same-origin API.** In production Vercel rewrites `/api/*` to the Render API, so auth cookies are first-party (`SameSite=Lax`) and no third-party-cookie problems arise.
- **Denormalised rating summaries.** Each course stores `ratingSummary` (count, averages per criterion, 1–5 distribution, % who would recommend). It is recalculated whenever a review is created, edited, deleted, hidden or restored, so course lists and pages load without aggregations (NFR-01).
- **Anonymous by construction.** Reviews store an `authorLabel` ("Computer Science student") at posting time; serializers never output `userId`. Only moderators see the author's email, on the report page.
- **Rating criteria that do not overlap and do not depend on who teaches.** Students score four things about the course itself, where higher is always better: *hands-on practice* (labs, projects, exercises and case studies built into the course), *usefulness* (value for their degree or career), *assessment fairness* (assessments match the course content and are graded transparently) and *engagement* (how interesting the subject and material are). The overall score is their average, so it always means "better course". *Difficulty* (easy to very hard) and *workload* (light to very heavy) are rated separately, shown on their own in a neutral colour on the course header, the rating breakdown, the course list (with "Easiest first" and "Lightest workload first" sorts) and each review, and are **not** part of the score: a hard or heavy course is not a worse course. "% would recommend" comes from an explicit yes/no question. Defined in `server/src/utils/ratingCriteria.js`.
- **Automatic content check, with approval.** Every review, mid-semester comment and resource is checked (`services/contentCheck.js`) for profanity (English and Arabic, including disguised spellings such as `f*ck`, `sh1t`, `f.u.c.k`), insults, people's names (titles such as Dr / Prof / Ms / TA / د. / الأستاذ followed by a name, or common first names), contact details and links, and all-capitals shouting. Matches are *held*: only the author can see them, the author's My reviews / My uploads page says it is waiting and lists the exact words found, and an automatic report puts it in the moderation queue with those words highlighted. A moderator or admin approves (publishes) or rejects it. Wording a moderator approved is not held again when the author edits later, and an author who edits the problem out is published straight away.
- **Sliding sessions.** 15-minute access token + refresh token. Without "Keep me logged in" the refresh token expires after 2 hours of inactivity (FR-02); with it, after 30 days. Changing or resetting a password signs out other devices (`tokenVersion`).
 
### Data model (MongoDB collections)
 
`users`, `universities`, `majors`, `courses` (with `ratingSummary`), `reviews`, `midtermratings`, `resources`, `votes`, `bookmarks`, `reports`, `auditlogs`, `coursesuggestions`, `universitysuggestions`, `tokens` (hashed password-reset tokens with a TTL index), `emailverifications` (keyed hashes of 6-digit codes: expiry, attempts, used/cancelled), `emailoutboxes` (queued emails: status, attempts, next retry, last error), `counters`.
 
Important indexes: unique `users.email`; unique `{universityId, code}` on courses; unique `{userId, courseId, semester}` on reviews (one review per course per semester); unique `{userId, courseId, semester, section, assessment}` on mid-term ratings; unique `{userId, targetType, targetId}` on votes and bookmarks (one vote per user); text index on resource title/description/tags; compound `{courseId, type, semester}` on resources.
 
## Project structure
 
```
courselens/
├── client/                     React app (Vite)
│   ├── src/
│   │   ├── api/client.js       fetch wrapper (cookies, refresh-and-retry, errors)
│   │   ├── components/         UI kit (ui.jsx), Header, ReviewCard, ResourceRow, PdfPreview, …
│   │   ├── lib/                auth context, formatting, interactions (votes/bookmarks)
│   │   ├── pages/              one folder per wireframe section
│   │   │   ├── auth/           1.1–1.4 register, enter code, log in, reset
│   │   │   ├── catalog/        2.2–2.4 universities, majors, courses
│   │   │   ├── course/         3.1–3.6 course tabs, write review, rate mid-term
│   │   │   ├── resources/      4.1–4.3 library, detail, upload
│   │   │   ├── profile/        5.1–5.4 my reviews, uploads, bookmarks, settings
│   │   │   ├── moderation/     6.1–6.3 report queue, reported item, log
│   │   │   └── admin/          7.1–7.4 catalog, suggestions, users, statistics
│   │   └── test/               Vitest + React Testing Library
│   ├── e2e/                    Playwright end-to-end + axe accessibility tests
│   └── vercel.json
├── server/                     Express API
│   ├── src/
│   │   ├── config/env.js       environment variables (secrets never hard-coded in production)
│   │   ├── models/             Mongoose schemas
│   │   ├── middleware/         auth, validate (Zod), sanitize, rate limits, upload checks, errors
│   │   ├── routes/             auth, catalog, courses, resources, interactions, me, moderation, admin, search
│   │   ├── services/           ratings, content check, storage, email, audit, serializers
│   │   └── seed/               seed script, real university catalog, sample PDF/DOCX/PNG generators
│   └── tests/                  Jest unit + Supertest integration tests
├── render.yaml                 Render blueprint for the API
└── .github/workflows/ci.yml    lint, tests, build, e2e on every push / PR
```
 
## Requirements traceability
 
| ID | Requirement (proposal §2.3) | Implemented in | Tested in |
| --- | --- | --- | --- |
| FR-01 | Register with a university email whose domain is in the catalog; verify it with a 6-digit emailed code before posting | `server/src/routes/auth.js` (`/register`, `/verify-email`, `/resend-verification`, `/email-domain`), `services/verification.js`, `services/email.js`, `services/mailer.js`, `middleware/auth.js` (`requireVerified`), `client/src/pages/auth/Register.jsx`, `VerifyCode.jsx` | `tests/integration/auth.test.js`, `emailVerification.test.js`, `e2e/account.spec.js` |
| FR-02 | Log in / log out; session ends after inactivity | `auth.js` (`/login`, `/refresh`, `/logout`, sliding refresh token, lockout after 5 failures), `Login.jsx` | `auth.test.js`, `e2e/account.spec.js` |
| FR-03 | List universities → majors → courses | `routes/catalog.js`, `pages/catalog/*` | `e2e/browse.spec.js` |
| FR-04 | Course averages per criterion, overall score (average of the four quality criteria), difficulty and workload shown separately, review count, distribution, % recommend | `utils/ratingCriteria.js`, `services/ratings.js` (`summarize`, `recalculateCourse`), `components/RatingBreakdown.jsx`, `pages/course/CourseLayout.jsx`, `Overview.jsx`, `Reviews.jsx` | `tests/unit/ratings.test.js`, `reviews.test.js` |
| FR-05 | End-of-course review once per course per semester; 1–5 ratings for hands-on practice, usefulness, fairness, engagement, difficulty and workload, would-recommend, optional text | `routes/courses.js` (`POST /:id/reviews`), `pages/course/WriteReview.jsx` | `reviews.test.js`, `e2e/contribute.spec.js` |
| FR-06 | Mid-term / final ratings per section, current semester, shown separately | `routes/courses.js` (`/:id/midterms`), `pages/course/Midterms.jsx`, `RateMidterm.jsx` | `reviews.test.js` |
| FR-07 | Tag courses "take before / together / avoid together" | review `recommendations`, `services/ratings.js` (`countCombos`), `components/CourseTagInput.jsx`, `pages/course/Combos.jsx` | `ratings.test.js`, `reviews.test.js`, `e2e/contribute.spec.js` |
| FR-08 | Upload PDF / image / DOCX (or a text tip) with title, description, type, course, semester, tags | `routes/resources.js`, `middleware/upload.js` (magic-byte check, 10 MB), `services/storage.js`, `pages/resources/UploadResource.jsx` | `resources.test.js`, `tests/unit/upload.test.js`, `e2e/contribute.spec.js` |
| FR-09 | Search & filter by university, major, course, type, semester, tag, format, rating; sort newest / most helpful | `GET /api/resources`, `GET /api/courses/:id/reviews`, `GET /api/search`, `pages/resources/ResourcesPage.jsx`, header search | `resources.test.js`, `e2e/contribute.spec.js` |
| FR-10 | Helpful votes, bookmarks, reports | `routes/interactions.js`, `ReviewCard.jsx`, `ResourceRow.jsx`, `ReportModal.jsx`, `pages/profile/Bookmarks.jsx` | `reviews.test.js` |
| FR-11 | Moderators hide / restore / dismiss reported content at their university; automatically flagged posts wait for approval; audit log | `routes/moderation.js`, `services/contentCheck.js`, `services/moderation.js`, `services/audit.js`, `pages/moderation/*`, `components/HeldNotice.jsx` | `moderation.test.js`, `autoModeration.test.js`, `tests/unit/contentCheck.test.js`, `e2e/moderation.spec.js`, `e2e/contribute.spec.js` |
| FR-12 | Admins create / edit / archive universities, majors, courses; approve suggestions; assign roles | `routes/admin.js`, `pages/admin/*` | `moderation.test.js` (admin console) |
| FR-13 | Students edit / delete their own reviews and resources | `PATCH/DELETE /api/reviews/:id`, `/api/midterms/:id`, `/api/resources/:id`, `pages/profile/MyReviews.jsx`, `MyUploads.jsx` | `reviews.test.js`, `resources.test.js`, `e2e/contribute.spec.js` |
 
| ID | Non-functional requirement | How it is met |
| --- | --- | --- |
| NFR-01 Performance | Denormalised summaries, indexes, paginated lists, code-split routes, lazy pdf.js. Lighthouse on the live site (6 Dec 2026): performance 99–100 on the home, course and resource pages (see [docs/QUALITY.md](docs/QUALITY.md)). |
| NFR-02 Security | bcrypt (12 rounds), role and ownership checks on every protected route, Zod validation, sanitisation, secrets in env vars, HTTPS-only cookies in production. See [Security](#security). |
| NFR-03 Privacy | Public API never returns review authors; instructors are not stored as entities. Tested in `reviews.test.js`. |
| NFR-04 Usability | Home → "Show courses" → course = 2 clicks to ratings. Tested in `e2e/browse.spec.js`. |
| NFR-05 Accessibility | WCAG 2.1 AA: semantic landmarks, labelled controls, focus rings, skip link, ARIA for meters, radios and tabs. axe finds no serious issues on 23 pages; Lighthouse accessibility 100. |
| NFR-06 Compatibility | Responsive from 360 px (mobile menu, stacked layouts, scrollable tables); e2e also runs on a Pixel 7 profile. Tested on the live site in Google Chrome and Microsoft Edge with no differences. |
| NFR-07 Reliability | Health check endpoint for Render, graceful shutdown, Atlas daily backups. |
| NFR-08 Scalability | Stateless API (JWT), so more instances can be added; indexes on all hot filters. |
| NFR-09 Maintainability | ESLint + Prettier, CI on every PR, this README. |
| NFR-10 Standards | Valid semantic HTML5, `lang`, `meta description`, `robots.txt`. W3C Nu Html Checker: 0 errors on the served HTML and on the rendered course and resource pages. |
 
## Security
 
Mapped to the OWASP Top 10:
 
- **Authentication (A07).** Verified university emails only; bcrypt hashes; JWT in `httpOnly`, `Secure` (production), `SameSite=Lax` cookies so JavaScript cannot read them; 15-minute access tokens with rotating refresh tokens; per-account lockout after 5 failed attempts plus IP rate limits on log-in, sign-up and email endpoints; email verification uses 6-digit codes that expire after 15 minutes, allow 5 attempts, work once and are stored only as keyed HMAC-SHA256 hashes (a new code cancels the old one; at most one code a minute and 5 an hour per address); reset tokens are random, single-use, stored as SHA-256 hashes and expire after 1 hour; unverified accounts can log in and browse but every posting endpoint returns `403 EMAIL_NOT_VERIFIED`; a new email address must be verified before it replaces the old one; resend responses are identical for unknown, unverified and verified emails; password reset and change sign out other sessions; forgot-password responses do not reveal whether an email exists.
- **Access control (A01).** `requireAuth`, `requireRole('moderator','admin')` and `requireRole('admin')` on every protected router; ownership checks for edit/delete; moderators limited to their own university (`canModerate`); students can only post for courses at their own university; admins cannot change their own role.
- **Injection (A03).** Every body and query is validated with Zod (e.g. ratings are integers 1–5, semesters must be a real, non-future term); `$`/`.` keys are stripped from body, params and query; regex search input is escaped; React escapes all rendered text (no `dangerouslySetInnerHTML`); CSV export neutralises formula injection.
- **File uploads.** Type detected from file content (magic bytes), not the name or MIME header; PDF, PNG, JPG, DOCX only; 10 MB limit; stored privately (Cloudinary `authenticated` assets or a non-public folder); served only through 5-minute signed links with `X-Content-Type-Options: nosniff`, a sandboxing CSP and `Content-Disposition`.
- **Security misconfiguration (A05).** Helmet headers (API: `default-src 'none'`), CORS restricted to the client origin, `x-powered-by` disabled, generic 500 messages in production, request body size limits, Vercel security headers (HSTS, frame denial, nosniff).
- **Secrets.** Database URL, JWT secrets and service keys live only in environment variables (`.env` is git-ignored; Render generates JWT secrets). The app refuses to start in production without them.
 
## Testing and quality
 
```bash
npm --prefix server test          # Jest + Supertest against an in-memory MongoDB (134 tests)
npm --prefix client test          # Vitest + React Testing Library (15 tests)
npm --prefix client run e2e       # Playwright: user flows + axe accessibility (20 tests); needs the seeded API running
npm run lint                      # ESLint (both packages)
```
 
| Level | What is covered |
| --- | --- |
| Unit | overall score and rating averages / distribution / % recommend, rating migration, combo counting, content check (profanity incl. disguised and Arabic, insults, names, contact details, shouting, and normal feedback that must pass), file-type detection, semester rules, UI components, API client refresh logic |
| Integration | registration domain check, verification codes (sent once, correct/wrong/expired/used, 6th attempt refused, resend replaces and rate limits, identical responses, only a hash stored), posting blocked until verified, email change, email outbox retries and back-off, lockout, refresh/logout, password reset, NoSQL injection, review posting rules and validation, anonymity, guest previews, held content (each category held, author sees why, editing it out publishes, moderator and admin approve / reject, approved wording not re-held, mid-semester comments and resources), edit/delete ownership, votes, bookmarks, reports, mid-term ratings, uploads (valid, disguised executable, oversize), signed downloads, moderator scope, hide/restore + audit log, CSV export, admin course and role management, suggestion approval |
| End-to-end | register → enter code → signed in; unverified log-in → asked to verify before posting; lockout message; access control; 2-click course discovery (desktop and mobile); write and delete a review with the new criteria; held review shows why it is waiting; upload and find a PDF with filters; moderator decision appears in the log |
| Accessibility | axe-core (WCAG 2.1 A/AA) on guest, student, moderator and admin pages |
 
Final audit on the live site (6 Dec 2026):
 
| Check | Result |
| --- | --- |
| Lighthouse (PageSpeed Insights) | Home, course page and resource library: 100 / 100 / 100 / 100 on desktop; course page 99 / 100 / 100 / 100 on mobile |
| W3C Nu Html Checker | 0 errors on the served HTML and on the rendered course and resource pages, after fixing four ARIA errors (search combobox, file badges, rating box, course tabs) |
| axe-core | 0 critical or serious WCAG 2.1 A/AA violations on 23 pages |
| Browsers | Google Chrome and Microsoft Edge (Windows): same layout and behaviour |
| Usability | 5 timed tasks on the live site as a first-time guest: all passed within the 3-click target; one fix (the log-in page now says why a guest was sent there) |
 
Full audit history, including the problems found and fixed, is in [docs/QUALITY.md](docs/QUALITY.md).
 
> **Note for local test runs:** `mongodb-memory-server` downloads a MongoDB binary on first run. If your network blocks that, point it at an installed `mongod` with `MONGOMS_SYSTEM_BINARY=/path/to/mongod`.
 
## Deployment
 
Live at **https://courselens-gamma.vercel.app** (frontend), with the API on Render.
 
1. **MongoDB Atlas** – create a free M0 cluster, a database user with read/write on one database, and allow Render's outbound IPs (or `0.0.0.0/0` for the free tier). Copy the connection string.
2. **Render (API)** – *New → Blueprint* and select this repository; `render.yaml` creates `courselens-api` from `/server`. Enter `MONGODB_URI`, `BREVO_API_KEY` and `MAIL_FROM` (and optionally `CLOUDINARY_URL`). JWT secrets are generated automatically. The demo data is loaded automatically on first start (see step 6).
3. **Vercel (client)** – import the repository with **Root Directory `client`**. If your Render URL differs from `https://courselens-api.onrender.com`, update the `/api` rewrite in `client/vercel.json`. Set `CLIENT_URL` on Render to the final Vercel URL.
4. **Email** – Render's free plan blocks outbound SMTP (ports 25, 465 and 587), so `render.yaml` sets `MAIL_TRANSPORT=brevo`, which sends over Brevo's HTTPS API (free, 300 emails a day, no domain needed). Create a free Brevo account, add and verify a sender address (Senders, domains & dedicated IPs → Senders), create an API key (SMTP & API → API keys), then in Render's environment settings set `BREVO_API_KEY` and `MAIL_FROM` (for example `CourseLens <you@gmail.com>`, using the verified sender). Brevo shows its own sending address for free email senders such as Gmail, so ask testers to check their spam folder the first time. Alternatives: Resend with a domain you own (`MAIL_TRANSPORT=resend`, `RESEND_API_KEY`), or Gmail SMTP on a paid Render instance (`SMTP_USER`, `SMTP_PASS`, no `MAIL_TRANSPORT`). Secrets live only in the host's environment settings, never in the repository or logs. Without a configured sender, sign-up returns `503 EMAIL_DISABLED`.
5. **Files** – in production uploads are stored in MongoDB GridFS by default, so they survive Render restarts (its free disk is wiped). Set `CLOUDINARY_URL` to use Cloudinary instead.
6. **First start** – with `SEED_IF_EMPTY=true` (set in `render.yaml`) the API loads the four-university catalog and the demo data the first time it starts on an empty database, and never again once data exists.
 
GitHub Actions runs lint, unit/integration tests, the build and the Playwright suite on every push and pull request; Vercel and Render deploy `main` automatically.
 
## Maintenance
 
- **Git workflow:** GitHub Flow. `main` is protected and always deployable; work happens on `feature/*` branches, opened as pull requests, reviewed by the other member and merged only when CI passes.
- **Commit messages:** Conventional prefixes – `feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`.
- **Code style:** `npm run lint` and Prettier (`npm --prefix client run format`, `npm --prefix server run format`).
- **Catalog changes:** admins manage universities, majors and courses in the Admin console; students suggest missing courses; nothing needs a code change.
- **Monitoring:** Render logs (Morgan request logs, errors), the `/api/health` check, Atlas alerts and daily backups; Dependabot/`npm audit` for dependency updates.
- **Rating criteria migration:** `npm --prefix server run migrate:ratings` converts reviews written with earlier criteria without deleting anything. Reviews from the original difficulty / workload / usefulness / fairness format keep all four; reviews from the interim clarity / effort format drop the instructor-based clarity score and keep effort as both difficulty and workload. Hands-on practice (and engagement, where missing) stays empty for those older reviews, the overall score is recalculated from what was given, and course summaries are refreshed. Safe to run more than once.
- **Re-seeding a demo database:** `npm run seed` **drops the database** and recreates the sample data. Never run it against production after real users sign up.
 
## API reference
 
All endpoints are under `/api`. Access: **Public** = anyone, **User** = logged in (creating reviews, ratings, uploads, votes, reports and suggestions also needs a verified email), **Moderator** = moderator or admin, **Admin** = admin only.
 
| Method | Endpoint | Purpose | Access |
| --- | --- | --- | --- |
| GET | `/auth/email-domain?email=` | University + majors for an email domain | Public |
| POST | `/auth/register`, `/auth/verify-email`, `/auth/resend-verification` | Sign-up, 6-digit code check, new code | Public |
| POST | `/auth/login`, `/auth/refresh`, `/auth/logout` | Sessions | Public |
| GET | `/auth/me` | Current user (or `null`) | Public |
| POST | `/auth/forgot-password`, `/auth/reset-password` | Password reset | Public |
| GET | `/universities`, `/universities/:id`, `/universities/:id/majors`, `/universities/:id/courses` | Catalog | Public |
| GET | `/majors/:id`, `/majors/:id/courses?q&level&sort&page` | Courses of a major | Public |
| GET | `/courses/top`, `/courses/lookup`, `/courses/:id` | Home page, autocomplete, course page | Public |
| GET / POST | `/courses/:id/reviews` | List (filter by semester/stars, sort) / post review | Public (GET), User (POST) |
| GET / POST | `/courses/:id/midterms` | Mid-semester ratings | Public (GET), User (POST) |
| GET | `/courses/:id/combos` | Course combinations | Public |
| GET / PATCH / DELETE | `/reviews/:id`, `/midterms/:id` | Own content | User |
| GET / POST | `/resources` | Search & filter / upload (multipart) | Public (GET), User (POST) |
| GET / PATCH / DELETE | `/resources/:id` | Detail / edit / delete | Public (GET), User (PATCH, DELETE) |
| GET | `/resources/:id/file?disposition=` | Signed download or preview link | User |
| POST | `/votes`, `/bookmarks`, `/reports` | Helpful (toggle), bookmark (toggle), report | User |
| POST | `/suggestions/course`, `/suggestions/university`, `/universities/:id/notify` | Suggestions | User |
| GET | `/search?q=` | Header search | Public |
| GET / PATCH / DELETE | `/me`, `/me/summary`, `/me/reviews`, `/me/uploads`, `/me/bookmarks`, `/me/password` | Profile | User |
| POST | `/me/email`, `/me/email/resend`, `/me/email/verify` | Change email (code sent to the new address) | User (verified) |
| GET | `/moderation/queue`, `/moderation/cases/:id`, `/moderation/log`, `/moderation/log.csv` | Moderation | Moderator |
| POST | `/moderation/cases/:id/decision` | Hide / dismiss / restore with a note | Moderator |
| All | `/admin/universities`, `/admin/majors`, `/admin/courses`, `/admin/suggestions`, `/admin/users`, `/admin/stats`, `/admin/audit` | Admin console | Admin |
 
