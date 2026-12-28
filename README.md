# Placement Drive Tracker

> **One-line summary:** Company job-description PDFs are converted into structured eligibility rules approved by a Placement Officer, and every student sees whether they are eligible for each placement drive and the exact reasons why.

---

## Overview

Placement Drive Tracker replaces ad-hoc spreadsheets, WhatsApp broadcasts, and manual eligibility filtering in college Training & Placement (T&P) cells with a structured, auditable web platform.

The system serves two user roles:

- **Student (`Student` group):** Creates an academic profile, uploads private resume and marksheet files, tracks Officer verification status, views published drives with clear eligibility statuses and exact pass/fail reasons, applies to eligible drives, tracks round-by-round progress, and accepts or declines job offers under campus placement policy.
- **Placement Officer (`Officer` group):** Verifies student profiles and documents, defines custom student profile attributes, uploads company PDFs to auto-extract draft eligibility rules via `pypdf` and Gemini API, simulates rule changes with a What-If simulator before publishing, closes drives, uploads bulk CSV round results, and monitors placement analytics.

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | React, Vite, Tailwind CSS | Student and Officer web portals |
| **Frontend Hosting** | AWS Amplify Hosting | HTTPS hosting and continuous frontend builds |
| **Authentication & RBAC** | Amazon Cognito | User authentication, email OTP verification, password reset, `Student` and `Officer` groups |
| **API Layer** | Amazon API Gateway (HTTP API) | JWT validation and routing to backend Lambdas |
| **Backend & Rule Engine** | Python 3.12 on AWS Lambda | Business logic, deterministic eligibility engine, CSV processing, PDF extraction |
| **Database** | Amazon DynamoDB | Serverless storage for profiles, unique roll numbers, drives, applications, reminders, and audit logs |
| **Private File Storage** | Amazon S3 | Private storage for resumes, marksheets, and drive PDFs accessed via short-lived presigned URLs |
| **AI Rule Extraction** | `pypdf` + Gemini API | Extracts text from digital PDFs and drafts structured JSON eligibility rules for Officer review |
| **Scheduled Reminders** | Amazon EventBridge + SMTP (`smtplib`) | Daily 9:00 AM IST cron job sending deadline reminders via SMTP to verified, eligible, non-applied students |
| **Infrastructure as Code** | AWS SAM (`template.yaml`) | Defines and deploys backend AWS resources |
| **Testing** | `pytest` + `moto` (Backend), Vitest / React Testing Library (Frontend) | Isolated unit and integration tests using local fixtures only |

*Note: AWS Lambda supports Python 3.12, 3.13, and 3.14 on Amazon Linux 2023; this project standardizes on Python 3.12 for broad package compatibility.*

---

## Core Design Principles

1. **Human-in-the-Loop AI:** Gemini API only generates a `DRAFT` rule configuration from extracted PDF text. Students never see a drive or AI output until an Officer reviews, edits if needed, and publishes it.
2. **One Deterministic Rule Engine:** A single Python rule engine evaluates standard academic criteria, `passing_year`, `any_of` alternative criteria groups, `custom_rules`, and the Dream-Offer policy across student drive listings, server-side apply validation, and the Officer What-If simulator.
3. **Strict Offer & Uniqueness Guarantees:**
   - A student may receive `SELECTED` status in multiple drives, but only one offer can be `OFFER_ACCEPTED` at a time.
   - Accepting a higher-CTC offer meeting the Dream-Offer multiplier atomically marks the previous accepted offer as `SUPERSEDED` and updates the student record in a single DynamoDB transaction.
   - `roll_no` uniqueness is enforced via a DynamoDB transaction and conditional write; once set, only an Officer can change it.
4. **Tamper-Resistant Verification:** Uploading a new marksheet creates a new versioned S3 key and resets student verification to `PENDING`. Updating academic fields (`name`, `roll_no`, `branch`, `passing_year`, `cgpa`, `tenth_pct`, `twelfth_pct`, `active_backlogs`, `marksheet_s3_key`, `custom_attributes`) resets verification, while updating only `resume_s3_key` does not.
5. **No Fake Data Policy:**
   - There are **no** seed scripts, demo records, hardcoded companies, sample students, or placeholder dashboard numbers.
   - All application screens and analytics dashboards display only data entered by real users, with explicit empty states when no records exist.
   - Automated tests use strictly isolated local test fixtures (`pytest` + `moto`) that never connect to or write to any deployed AWS database.

---

## Planned Repository Structure

```text
aws-project/
├── README.md                  # Project overview, stack, setup plan, and document index
├── AGENTS.md                  # Rules and conventions for AI coding assistants
├── docs/                      # Complete planning and design documentation
│   ├── PRD.md                 # Product requirements, user stories, acceptance criteria
│   ├── ARCHITECTURE.md        # System components, Mermaid flows, design decisions
│   ├── DATABASE.md            # DynamoDB tables, keys, GSIs, transactions, access patterns
│   ├── API.md                 # Full REST/HTTP API contract, roles, payloads, errors
│   ├── RULES.md               # Eligibility rule schema, 4-state engine, offer policy, edge cases
│   ├── SECURITY.md            # Auth, RBAC, S3 privacy, validation, audit log, threat model
│   ├── UI.md                  # Screens, navigation, loading/empty/error states
│   ├── TESTING.md             # Isolated test strategy and detailed test cases
│   ├── PHASES.md              # Phased implementation roadmap and definitions of done
│   └── DEPLOYMENT.md          # AWS setup, environment config, cost controls, cleanup
├── template.yaml              # (Planned) AWS SAM infrastructure template
├── backend/                   # (Planned) Python 3.12 Lambda handlers and shared modules
├── tests/                     # (Planned) Isolated pytest + moto backend test suite
└── frontend/                  # (Planned) React + Vite + Tailwind CSS web application
```

---

## Setup Plan (High-Level)

Code will be implemented sequentially following the phases in [docs/PHASES.md](docs/PHASES.md). Before running Phase 1 setup, prepare the following environment prerequisites:

1. **Local Tools:** Install Python 3.12, Node.js (LTS), AWS CLI v2, and AWS SAM CLI.
2. **AWS Account:** Configure an IAM user or profile for SAM deployments and set an AWS billing alarm as detailed in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
3. **External Secrets (Stored in AWS SSM Parameter Store / SAM Parameters):**
   - `GEMINI_API_KEY` for PDF-to-rule JSON extraction.
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM_EMAIL` for the daily 9:00 AM IST deadline reminder job.
4. **Backend & Frontend Setup (Once Implemented):**
   - Run isolated backend tests locally with `pytest` before any deployment.
   - Deploy backend resources with `sam build && sam deploy`.
   - Create the initial `Officer` user in the Cognito `Officer` group via AWS CLI or AWS Console (Officer signup is never public).
   - Connect the `frontend/` directory to AWS Amplify Hosting with the deployed Cognito and API Gateway outputs.

Full step-by-step commands, runtime limits, and cleanup instructions are documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Document Index

| Document | Location | Contents |
|---|---|---|
| **README** | [README.md](README.md) | Project overview, locked tech stack, core principles, setup plan, document index |
| **Product Requirements (PRD)** | [docs/PRD.md](docs/PRD.md) | Problem statement, user personas, features, user stories, acceptance criteria, out of scope |
| **Architecture** | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Components, end-to-end data flows, Mermaid diagrams, architecture decisions |
| **Database Design** | [docs/DATABASE.md](docs/DATABASE.md) | DynamoDB tables, primary keys, GSIs, conditional writes, transactions, access patterns |
| **API Specification** | [docs/API.md](docs/API.md) | Every Student and Officer endpoint with roles, request/response schemas, and error codes |
| **Eligibility & Offer Rules** | [docs/RULES.md](docs/RULES.md) | Rule schema, 4-state engine, `any_of`, `custom_rules`, Dream-Offer policy, edge cases |
| **Security Design** | [docs/SECURITY.md](docs/SECURITY.md) | Cognito auth, RBAC, private S3 presigned URLs, allowlists, audit logging, threat model |
| **UI Specification** | [docs/UI.md](docs/UI.md) | Screens, navigation, loading/empty/error states, no-fake-data UX rules |
| **Testing Plan** | [docs/TESTING.md](docs/TESTING.md) | Isolated `pytest` + `moto` and frontend test cases, especially for the rule engine |
| **Implementation Phases** | [docs/PHASES.md](docs/PHASES.md) | Phase-by-phase tasks, dependencies, and definitions of done |
| **Deployment Guide** | [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | AWS setup, parameters, limits/pricing notes, cost controls, full teardown |
| **AI Assistant Guide** | [AGENTS.md](AGENTS.md) | Strict coding rules, canonical names, and guardrails for AI assistants |
