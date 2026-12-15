# TalentFlow — Design Candidate Workflow (Simulated Recruitment Portal)

A full-stack, responsive **Candidate Recruitment Workflow** portal built with **React + Vite** on the frontend and **Node.js + Express** on the backend, featuring a guided 5-step candidate application wizard, enforced finite-state recruiter pipeline transitions, interview scheduling, evaluation scorecards, offer management, candidate status tracking, and an interactive dataset & validation lab.

---

## 1. Important Context & Assumptions

### Missing External Reference Files
The original assignment prompt referenced 7 external supplied files (*Task Brief, Learning Guide, Dataset Guide, Mock Input, Practice Data*, and 2 remaining files). Those files were **not present** in `C:\sakshi\Recruitment-portal` or elsewhere on the local machine. After confirming with the user (`"haa bana do"`), this implementation was designed using explicit, transparent simulated specifications and datasets stored under `data/` so every workflow feature can be inspected, tested, and verified end-to-end.

### Key Assumptions
- **Single-Organization Simulated Portal**: Roles (`Recruiter`, `Hiring Manager`, `Candidate`) operate within a unified simulated workspace without requiring external OAuth/JWT login walls, while recording the `actor` name on every audit timeline event.
- **Resume Attachment Simulation**: To avoid storing arbitrary binary files on disk, the portal validates resume filename extensions (`.pdf`, `.doc`, `.docx`) and stores metadata + professional summary text.
- **Currency & Locale**: Simulated job salary bands and expected compensation default to `INR`, formatted cleanly via `Intl.NumberFormat`.
- **Persistence**: Runtime pipeline state is stored in `data/runtime-candidates.json` (auto-initialized from `data/practice-data.json` on first run) so `data/practice-data.json` remains pristine for one-click resets.

---

## 2. Technology Stack & Project Structure

- **Frontend**: React 19, Vite 6, `lucide-react` icons, custom responsive CSS design system (`client/src/index.css`)
- **Backend**: Node.js 26 (ES Modules), Express 4, CORS
- **Testing**: Node built-in test runner (`node:test`) + `node:assert/strict` + live HTTP integration tests against isolated temporary storage

```text
Recruitment-portal/
├── package.json                       # Root workspace scripts (build, start, test)
├── README.md                          # Documentation, assumptions, decisions, test evidence
├── data/
│   ├── jobs.json                      # 5 simulated open job requisitions
│   ├── mock-input.json                # Valid & intentionally invalid candidate payloads
│   ├── practice-data.json             # 8-candidate cohort spanning all 8 workflow stages
│   └── runtime-candidates.json        # Auto-created live persistence store (gitignored/runtime)
├── server/
│   ├── package.json
│   ├── src/
│   │   ├── index.js                   # Server entrypoint (default port 4000)
│   │   ├── app.js                     # Express REST API + static SPA serving
│   │   ├── store.js                   # JSON persistence & dataset loader/reset helpers
│   │   ├── validation.js              # Schema & cross-field validation rules
│   │   └── workflow.js                # Finite-state transitions & skill-match calculator
│   └── tests/
│       └── workflow.test.js           # Unit + dataset + REST API integration tests
└── client/
    ├── package.json
    ├── index.html
    ├── vite.config.js                 # Dev proxy (/api -> localhost:4000)
    └── src/
        ├── main.jsx
        ├── App.jsx                    # Workspace shell & state coordination
        ├── api.js                     # Fetch client with structured error parsing
        ├── index.css                  # Responsive desktop & mobile design tokens/styles
        ├── utils/format.js            # Currency, date, and initials helpers
        └── components/
            ├── StageBadge.jsx
            ├── ApplicationWizard.jsx  # 5-step guided candidate intake workflow
            ├── RecruiterPipeline.jsx  # KPI strip, filters, Kanban Board & Table view
            ├── CandidateDrawer.jsx    # Stage transition, interviews, scorecard, offer, audit log
            ├── CandidateTracker.jsx   # Candidate self-service status tracker & withdrawal
            └── DatasetLab.jsx         # Mock/Practice dataset loader & live guardrail tester
```

---

## 3. Workflow Design & Technical Decisions

### Finite-State Pipeline (`server/src/workflow.js`)
Every candidate moves through a strict directed workflow:
- `Applied` → `Screening`, `Rejected`, `Withdrawn`
- `Screening` → `Interview`, `Assessment`, `Rejected`, `Withdrawn`
- `Interview` → `Assessment`, `Offer`, `Rejected`, `Withdrawn`
- `Assessment` → `Offer`, `Rejected`, `Withdrawn`
- `Offer` → `Hired`, `Rejected`, `Withdrawn`
- **Terminal Stages** (`Hired`, `Rejected`, `Withdrawn`): Locked against further transitions (`HTTP 409 Conflict`) and interview/offer mutations.

### Validation Rules (`server/src/validation.js` & `ApplicationWizard.jsx`)
- **Profile & Contact**: Name (2–100 chars), email format + duplicate active application check per `(email, jobId)`, phone (8–15 digits), valid `http(s)` portfolio/LinkedIn URLs, notice period (`0–180` days).
- **Experience & Resume**: Years of experience (`0–50`), 1–20 skills, resume extension `.pdf`/`.doc`/`.docx`, professional summary (`>= 20` chars).
- **Screening & Compensation**: Screening answer (`>= 15` chars), positive salary bounds with `expectedSalaryMax >= expectedSalaryMin`, mandatory declaration confirmation.
- **Stage Actions**: Mandatory reviewer name and decision note (min 10 chars when rejecting), `Video` interview requires valid meeting URL, evaluation scores strictly `1–5`, offer `joiningDate >= expiresOn`.

---

## 4. Limitations

- **No Database Server**: Uses local JSON file storage (`data/runtime-candidates.json`) instead of PostgreSQL/MongoDB for zero-setup portability; concurrent multi-process writes are not intended.
- **Simulated File Upload & Notifications**: Resume files and interview calendar invites/emails are simulated in metadata and audit timeline entries rather than dispatched over SMTP or stored in object storage.
- **Simulated Authentication**: Recruiter/evaluator identity is entered in the actor field rather than enforced via user accounts/RBAC.

---

## 5. How to Run & Test

### Prerequisites
- Node.js 20+ (verified on Node `v26.2.0` and npm `11.13.0`)

### Install Dependencies
```bash
npm run install:all
```

### Build & Run Production Server (Single Port `4000`)
```bash
npm run build
npm start
```
Then open **http://localhost:4000** in your browser.

### Development Mode (Hot Reload)
Run backend and frontend dev servers in separate terminals:
```bash
npm run dev:server
npm run dev:client
```

### Run Automated Tests
```bash
npm test
```

---

## 6. Validation & Testing Evidence

- **Automated Test Suite (`npm test`)**: 3 suites, **9/9 tests passing**, 0 failures, 0 skipped (`server/tests/workflow.test.js`):
  - Workflow state-machine transition guards & skill-match percentage calculations.
  - Validation pass checks on all `data/mock-input.json` valid payloads.
  - Validation rejection checks on all `data/mock-input.json` invalid payloads (bad email/phone/negative experience/`.exe` resume, salary inversion, empty skills, unchecked declaration).
  - Full schema validation of all 8 `data/practice-data.json` cohort records across all 8 pipeline stages.
  - End-to-end HTTP API integration tests covering `POST /api/candidates`, duplicate detection (`400`), illegal stage jumps (`409`), full `Applied -> Screening -> Interview -> Assessment -> Offer -> Hired` lifecycle, terminal lock (`409`), interview scheduling, evaluation scorecards, candidate tracker lookup, mock dataset import, practice reset, and deletion.
- **Frontend Production Build (`npm run build`)**: Clean Vite bundle (`dist/index.html`, `dist/assets/*.css`, `dist/assets/*.js`).
- **Live Server & Frontend Verification (`http://localhost:4000`)**: Verified running Express server serving the built Vite SPA (`/` + static JS/CSS bundles) and live API endpoints (`/api/health`, `/api/jobs`, `/api/candidates`, `/api/datasets`, `/api/candidates/track`, and validation rejections). *(Note: Automated headless Chrome DevTools verification was skipped because Chrome remote debugging was not active in the local environment; manual browser inspection at `http://localhost:4000` is recommended.)*
