# AI Coding Assistant Instructions — Placement Drive Tracker

Follow these rules strictly whenever designing, generating, modifying, or reviewing code in this repository. Before implementing any feature, read the relevant specification in `docs/` (`PRD.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `RULES.md`, `SECURITY.md`, `UI.md`, `TESTING.md`, `PHASES.md`, `DEPLOYMENT.md`).

---

## 1. No Fake Data Policy (Zero Exceptions)

- **Never** create seed scripts, demo data generators, sample JSON files loaded by the app, hardcoded companies/students, or placeholder dashboard numbers.
- All UI lists, cards, tables, charts, and KPI counters must render real backend API responses only, with explicit empty states (`0`, `"No drives published yet"`, etc.) when no records exist.
- Automated tests (`tests/`) may use clearly isolated in-memory or `moto` fixtures that **never** connect to or write to any deployed AWS account, DynamoDB table, or S3 bucket.

---

## 2. Canonical Names (Do Not Drift)

Use these exact names everywhere across backend, frontend, SAM template, tests, and docs:

- **Cognito Groups:** `Student`, `Officer`
- **DynamoDB Tables:** `Students`, `RollNumbers`, `CustomFields`, `Drives`, `Applications`, `Reminders`, `AuditLog`
- **Student Field Name:** `passing_year` (never `graduation_year`)
- **Verification Statuses:** `PENDING`, `VERIFIED`, `REJECTED`
- **Drive Statuses:** `DRAFT`, `PUBLISHED`, `CLOSED`
- **Eligibility Statuses:** `ELIGIBLE`, `NOT_ELIGIBLE`, `INFORMATION_REQUIRED`, `VERIFICATION_PENDING`
- **Application Statuses:** `APPLIED`, `SHORTLISTED`, `SELECTED`, `REJECTED`, `OFFER_ACCEPTED`, `SUPERSEDED`, `DECLINED`
- **Custom Field Types:** `number`, `text`, `boolean`

---

## 3. Non-Negotiable Architecture & Security Invariants

1. **JWT Identity & Role Enforcement:**
   - Every Lambda handler must call `require_student(event)` or `require_officer(event)` and verify `cognito:groups`.
   - `Student` handlers must derive `student_id` strictly from JWT `sub`—never from URL params or request bodies.
   - Public Cognito signup (`PostConfirmation` trigger) may assign `Student` only—never `Officer`.
2. **Strict `PUT /me` Allowlist & Tamper Reset:**
   - Reject (`400`) protected fields (`verification_status`, `verification_remarks`, `placed_status`, `highest_ctc_lpa`, `active_accepted_drive_id`, `student_id`, `email`) in `PUT /me`.
   - Changing `name`, `branch`, `passing_year`, `cgpa`, `tenth_pct`, `twelfth_pct`, `active_backlogs`, `marksheet_s3_key`, or `custom_attributes` on a `VERIFIED`/`REJECTED` profile must reset `verification_status` to `PENDING` and log `PROFILE_EDIT_RESET` to `AuditLog`.
   - Changing **only** `resume_s3_key` must **not** reset `verification_status`.
3. **Unique `roll_no` Enforcement:**
   - First-time `roll_no` setup must use a DynamoDB `TransactWriteItems` transaction with `RollNumbers` (`ConditionExpression="attribute_not_exists(roll_no)"`).
   - Once set, a student cannot edit `roll_no` (`403 ROLL_NO_LOCKED`). Only an `Officer` may update it via `PUT /officer/students/{id}/roll-no`.
4. **Private S3 & Versioned Keys:**
   - S3 bucket must block all public access. Generate presigned URLs with a 300-second expiry.
   - Every upload URL must use a fresh UUID key (`marksheets/{student_id}/{uuid}.pdf`, `resumes/{student_id}/{uuid}.pdf`, `drive-pdfs/{uuid}.pdf`)—never overwrite existing keys.
   - Validate key prefix ownership before persisting keys in `PUT /me`.
5. **Single Rule Engine (`backend/common/rule_engine.py`):**
   - Never duplicate eligibility logic across handlers, What-If simulator, or reminder cron. Always call `evaluate_eligibility()`.
   - Evaluate in exact order: `INFORMATION_REQUIRED` -> `VERIFICATION_PENDING` -> `NOT_ELIGIBLE` -> `ELIGIBLE`.
   - Support `allowed_passing_years`, `any_of`, `custom_rules`, and Dream-Offer CTC checks using `Decimal` arithmetic.
6. **Application Snapshots & Drive Closing:**
   - `POST /student/drives/{id}/apply` must verify `drive.status == "PUBLISHED"` and `now <= drive.deadline`, re-run `evaluate_eligibility()`, use `ConditionExpression="attribute_not_exists(student_id)"`, and store the full `snapshot` (`student`, `rules`, `ctc_lpa`, `eligibility`).
   - Closing a drive (`CLOSED`) blocks new applications only; round updates and offer acceptance/decline must continue to work.
7. **Offer Lifecycle Transactions:**
   - `SELECTED` must **never** set `Students.placed_status = true`.
   - Only `POST /student/applications/{drive_id}/accept-offer` sets `OFFER_ACCEPTED`, `placed_status = true`, `highest_ctc_lpa`, and `active_accepted_drive_id` inside one DynamoDB `TransactWriteItems` transaction.
   - A second offer can be accepted only if `new_ctc >= current_highest_ctc * new_drive.rules.dream_offer_multiplier`, atomically marking the prior offer `SUPERSEDED`.
   - `decline-offer` requires confirmation, sets `DECLINED` permanently, and does not change `placed_status`.
8. **AI Extraction, CSV & SMTP:**
   - PDF extraction uses `pypdf` + Gemini API (`gemini-2.5-flash`) with `response_schema`, returning `DRAFT` JSON only (never auto-publishing) and returning `422` for scanned PDFs with zero text.
   - Bulk CSV round updates match strictly by `roll_no` and report `unknown_roll_numbers` and `not_applied_roll_numbers`.
   - Deadline reminders use Python `smtplib` (never AWS SES), run at 9:00 AM IST (`03:30 UTC`), target only `VERIFIED` + `ELIGIBLE` + non-applied students within 24h of deadline, and deduplicate via `Reminders` conditional write.
9. **Audit Logging:**
   - Append an `AuditLog` entry for every verification decision, profile verification reset, `roll_no` change, custom field change, drive publish/close, application, bulk CSV update, and offer accept/decline/supersede.

---

## 4. Development & Verification Workflow

- Keep Python code typed, modular, and compatible with **Python 3.12** on AWS Lambda.
- Whenever modifying `rule_engine.py`, `students.py`, `drives.py`, `applications.py`, or `reminder_cron.py`, add or update corresponding `pytest` + `moto` tests in `tests/`.
- Run `pytest` and `sam validate` (when `template.yaml` changes) before reporting any task complete.
- Never commit `.env` files, `GEMINI_API_KEY`, SMTP credentials, or AWS secrets.
- If any requirement conflicts with `docs/`, update the relevant doc or confirm with the user rather than silently inventing behavior.
