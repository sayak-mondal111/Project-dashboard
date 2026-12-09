<div align="center">

# ProjectHub

**Centralized Project Coordinator Dashboard & AI-Powered Gmail Workspace**

Built with **Next.js 15 (App Router)**, **React 19**, **Supabase PostgreSQL / MySQL**, **Gmail API (OAuth 2.0 + PKCE)**, and **Google Gemini AI**.

![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-3ecf8e?style=flat-square&logo=supabase)
![Gemini AI](https://img.shields.io/badge/Gemini_AI-Auto_Triage_%26_Reply-4f46e5?style=flat-square&logo=google)
![Gmail API](https://img.shields.io/badge/Gmail_API-OAuth_2.0_%2B_PKCE-ea4335?style=flat-square&logo=gmail)

</div>

---

## Overview

**ProjectHub** is a full-stack project coordination command center designed for project coordinators and managers who live inside Gmail. It combines Google OAuth 2.0 authentication, a distraction-free Gmail mailbox, Gemini AI email triage and auto-reply drafting, an automatic **Reply Pending -> Completed** work queue backed by Supabase, and a live analytics dashboard.

---

## Key Features

### 1. Google / Gmail OAuth 2.0 & Security
- **Sign in with Google (`/login`)** using Authorization Code flow + **PKCE (`S256`)** and CSRF `state` verification.
- **AES-256-GCM Encryption** (`src/lib/crypto.js`) using Web Crypto API for HTTP-only session cookies and stored Gmail OAuth tokens in PostgreSQL/MySQL (`connected_accounts`).
- **Automatic Token Refresh** (`src/lib/gmail-auth.js`) and **Edge Middleware** (`src/middleware.js`) protecting pages and `/api/*` endpoints.
- Works both with a SQL database **and** in cookie-only fallback mode before a database is attached.

### 2. Coordinator Gmail Mailbox (`/emails`)
- **Distraction-Free Primary Inbox:** Automatically excludes `CATEGORY_PROMOTIONS`, `CATEGORY_SOCIAL`, and `CATEGORY_UPDATES`.
- **Smart Workflow Tabs:**
  - `Inbox` — All recent Primary emails
  - `Unread` — Unread inbox emails (`is:unread`)
  - `Seen` — Already-read emails (`is:read`)
  - `Reply Pending` — Actionable emails awaiting your reply
  - `Completed` — Replied or completed work items
  - `Sent` & `All Mail` — Sent messages and all non-promo/social/updates mail
- **Full-Width Reader & Pagination:**
  - Batch loading (`+50 More` and `Load All` with stop support).
  - Dedicated full-page email reader with sandboxed HTML rendering (`<iframe>`), `HTML` / `Plain Text` toggle, `Prev` / `Next` message navigation, and attachment downloads.
- **Right-Click Context Menu:**
  - **Mark as Unread / Mark as Read** (via Gmail `modify` API)
  - **Move to Project** (hover flyout listing projects from Supabase)
  - **Create Project Label** (creates project in Supabase `projects` table and assigns it to the email)
  - **Delete** (moves email to Gmail Trash and removes it from the queue)

### 3. Gemini AI Smart Filter, Auto-Sync & Auto-Reply
- **Automatic Work Queue Sync (`/api/gmail/auto-sync`):**
  - New inbox emails are automatically analyzed by Gemini (`gemini-3.5-flash-lite` by default) and added to **Reply Pending** if a reply or approval is needed (marketing/automated noise is ignored).
  - Any **Reply Pending** thread where you send a reply—either from ProjectHub or directly from Gmail web/mobile—is **automatically moved to Completed**.
- **AI Categorize & Natural-Language Filter (`/api/gmail/ai-filter`):**
  - Classifies emails into `Client Project`, `Approval Request`, `Urgent / Action Needed`, `Meeting / Schedule`, `Invoice / Billing`, `Newsletter / Promo`, `Automated / Notification`, and `General`.
  - Filter loaded emails using plain-language prompts (e.g. `"client emails needing reply"`).
- **AI Auto-Reply Composer (`/api/gmail/ai-reply` & `/api/gmail/send`):**
  - Generates context-aware replies with tone presets (`Professional`, `Friendly`, `Short & Direct`, `Acknowledge Receipt`, `Request Info`) and custom user instructions.
  - Warns on `no-reply` addresses and sends RFC 2822 threaded replies (`threadId`, `In-Reply-To`, `References`) directly via Gmail API.

### 4. Live Dashboard & Real-Time Notifications
- **Interactive Dashboard (`/` & `/dashboard`):**
  - 8 clickable KPI cards deep-linked directly to Mailbox tabs (`/emails?tab=inbox`, `unread`, `work_pending`, `work_completed`) and modules.
  - 4 **Chart.js** visualizations (`Project-wise Email Communication`, `Monthly Email Activity`, `Project Status Distribution`, `Client Communication History`).
  - Hybrid mode: queries Supabase PostgreSQL / MySQL when populated and seamlessly falls back to live Gmail API metrics when email rows aren't synced yet.
- **Real-Time Bell Notifications (`AppShell.jsx` & `/api/gmail/notifications`):**
  - Polls every 30 seconds for unread Primary emails, displays an unread count badge, clickable notification dropdown (`/emails?open=<id>`), and floating toast alerts for newly arrived messages.

---

## Architecture

```mermaid
flowchart LR
    Browser["Next.js Client (Dashboard & Mailbox)"] --> Middleware["Edge Middleware (AES-256-GCM Session)"]
    Middleware --> Pages["App Router Pages (/, /emails, /login, /env-check)"]
    Browser --> API["Serverless API Routes (/api/auth/*, /api/gmail/*, /api/dashboard)"]
    API --> Google["Google OAuth 2.0 & Gmail REST API"]
    API --> Gemini["Google Gemini API (generateContent)"]
    API --> DB["Supabase PostgreSQL / MySQL (12 Tables)"]
```

---

## Project Structure

```text
├── database/
│   ├── schema.postgres.sql       # PostgreSQL schema (12 tables — Supabase / Neon / Vercel Postgres)
│   └── schema.sql                # MySQL / MariaDB schema
├── src/
│   ├── middleware.js             # Route & API session protection
│   ├── app/
│   │   ├── page.js               # Dashboard Overview (/)
│   │   ├── dashboard/page.js     # Dashboard alias (/dashboard)
│   │   ├── login/page.js         # Google / Gmail OAuth login (/login)
│   │   ├── emails/page.js        # Gmail Mailbox, AI Filter & Auto-Reply (/emails)
│   │   ├── env-check/page.js     # Environment & Database diagnostics (/env-check)
│   │   ├── [...slug]/page.js     # Placeholder pages for upcoming modules
│   │   └── api/
│   │       ├── auth/google/      # OAuth initiation & callback
│   │       ├── auth/me/          # Active session & Gmail status
│   │       ├── auth/logout/      # Clear session cookies
│   │       ├── dashboard/        # Dashboard KPIs & chart datasets
│   │       ├── health/           # Runtime & DB health report
│   │       └── gmail/
│   │           ├── messages/     # Paginated list, full message [id], & attachments
│   │           ├── actions/      # Mark read/unread & trash
│   │           ├── send/         # Send threaded Gmail replies
│   │           ├── notifications/# Unread Primary inbox polling
│   │           ├── work-items/   # Pending / In Progress / Completed / Project Labels
│   │           ├── auto-sync/    # Automatic AI triage & sent-reply completion
│   │           ├── projects/     # List & create project labels
│   │           ├── ai-filter/    # Gemini email classification & NL filtering
│   │           ├── ai-reply/     # Gemini reply drafting
│   │           └── disconnect/   # Revoke & disconnect Gmail
│   ├── components/
│   │   ├── AppShell.jsx          # Sidebar, topbar search, theme toggle, live notifications
│   │   ├── DashboardClient.jsx   # KPI cards, filters, charts, recent tables
│   │   ├── DashboardCharts.jsx   # Chart.js visualizations
│   │   ├── GmailClient.jsx       # Full mailbox, context menu, AI filter & reply composer
│   │   ├── LoginClient.jsx       # Google Sign-In UI
│   │   └── EnvCheckClient.jsx    # Environment & DB diagnostics UI
│   └── lib/
│       ├── crypto.js             # Edge + Node Web Crypto AES-256-GCM & PKCE helpers
│       ├── session.js            # Encrypted session & OAuth state cookies
│       ├── db.js                 # PostgreSQL / MySQL dual-dialect pool
│       ├── gmail-auth.js         # Google OAuth 2.0, token refresh & persistence
│       ├── gmail-api.js          # MIME parser, base64url decoder, entity decoder
│       ├── gemini.js             # Gemini REST API classification & reply drafting
│       ├── work-items.js         # Coordinator work queue DB persistence
│       ├── dashboard-data.js     # SQL + live Gmail hybrid dashboard aggregator
│       └── health.js             # Health check payload builder
├── .env.example                  # Environment variable template
├── next.config.mjs
└── package.json
```

---

## Database Schema (`database/schema.postgres.sql`)

| Table | Purpose |
| :--- | :--- |
| `users` | Authenticated dashboard users & roles (`admin`, `manager`, `member`) |
| `connected_accounts` | AES-256-GCM encrypted Gmail OAuth access & refresh tokens |
| `clients` | Client directory and contact emails |
| `projects` | Project workspaces, statuses, priorities, and project labels |
| `email_threads` | Grouped Gmail conversation threads |
| `emails` | Synced inbox & sent messages |
| `email_attachments` | Attachment metadata |
| `project_emails` | Many-to-many project-to-email mapping |
| `email_work_items` | Coordinator work queue (`pending`, `in_progress`, `completed`, `ignored`), `project_label`, and notes |
| `tasks` | Actionable tasks linked to projects & source emails |
| `notes` | Internal polymorphic notes |
| `activity_logs` | Audit trail for logins, Gmail syncs, and sent replies |

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```env
NEXT_PUBLIC_APP_NAME=ProjectHub
APP_ENV=development

# Supabase PostgreSQL (use Session Pooler URI for IPv4 compatibility; URL-encode special chars in password)
DATABASE_URL=postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-1-[REGION].pooler.supabase.com:5432/postgres

# Google OAuth 2.0 (Google Cloud Console -> Web Application)
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback

# Random 32+ char secret for AES-256-GCM session & token encryption
TOKEN_ENCRYPTION_KEY=replace-with-a-long-random-secret

# Google Gemini API (AI Smart Filter & Auto-Reply)
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

### 3. Google Cloud Console Setup
1. Enable **Gmail API** in **APIs & Services -> Library**.
2. Configure **Google Auth Platform -> Branding / Audience** (add your Gmail address under **Test users** while in Testing mode).
3. Create an **OAuth 2.0 Client ID (Web application)**:
   - Authorized JavaScript origin: `http://localhost:3000`
   - Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`

### 4. Apply Supabase / PostgreSQL Schema
1. Open **Supabase -> SQL Editor -> New query**.
2. Paste the contents of [`database/schema.postgres.sql`](database/schema.postgres.sql) and click **Run** to create all 12 tables.

### 5. Run Locally

```bash
npm run dev
```

1. Open `http://localhost:3000/env-check` to verify runtime, environment variables, and `12 / 12 tables` database connectivity.
2. Open `http://localhost:3000/login` and sign in with Google/Gmail.

---

## Deploying to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket and import it into Vercel.
2. Add all environment variables from `.env.local` in **Vercel Project Settings -> Environment Variables**, updating `GOOGLE_REDIRECT_URI` to:
   ```text
   https://your-vercel-domain.vercel.app/api/auth/google/callback
   ```
3. Add the same production callback URL to **Authorized redirect URIs** in Google Cloud Console.
4. Deploy—Vercel runs `next build` automatically.
