# OJT Dispatch — AI OJT Email Automation

An AI-powered OJT application email automation web app built with **Next.js (App Router)**, **Supabase** (Auth, Postgres, Storage), **Google Gemini 2.5 Flash**, and **Gmail SMTP**, designed for deployment on **Vercel**.

## Features

- **Photo (Single & Batch) or Text Scanning**: Upload one or multiple OJT job-posting screenshots or paste text. Gemini extracts the employer email, contact name, company, OJT role, and key notes.
- **Unique Formal Email Drafting**: Generates a tailored, concise, formal OJT email for every company and role using your saved applicant profile, links, and attachments.
- **Review & Approve Workflow**: Nothing is sent automatically until you inspect the draft, optionally tweak it with **AI Quick-Refine** (`Shorter`, `More Formal`, `Warmer`, `Regenerate`), and click **Approve & Send Email**.
- **Duplicate Detector**: Warns you before sending if you already have an application matching the same recipient email or company name.
- **Default Files & Links**: Upload your Resume/CV, Endorsement Letter, or Portfolio PDF once in Settings and toggle them as defaults so they auto-attach to every new scan.
- **Application Tracker**: Track every application across `Draft → Sent → Replied → Interview → Rejected` with search and personal notes.
- **Admin Login**: Protected by Supabase Auth with optional `ADMIN_EMAIL` lock.
- **Dual Theme**: **Neon Dark** (default, Electric Lime `#B4FF39`) and **Matcha Light** (`#5A7D4C`) with instant toggle.

## Environment Variables

Copy `.env.example` to `.env.local` for local development, and add the same variables in **Vercel → Project Settings → Environment Variables**:

```env
NEXT_PUBLIC_SUPABASE_URL=https://zzkosfmickvobqykxxav.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YN7cxoIvFr9CYG1NnpGLSw_OVXWFMd3

# Google AI Studio: https://aistudio.google.com/apikey
GEMINI_API_KEY=

# Gmail SMTP with Google App Password: https://myaccount.google.com/apppasswords
GMAIL_USER=
GMAIL_APP_PASSWORD=

# Optional: Lock admin portal to your email address only
ADMIN_EMAIL=
```

### How to get a Gmail App Password

1. Enable **2-Step Verification** on your Google Account.
2. Go to [Google App Passwords](https://myaccount.google.com/apppasswords).
3. Create an app password named `OJT Dispatch` and copy the 16-character password into `GMAIL_APP_PASSWORD`.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, create your admin account on the **First-Time Setup** tab, then configure your applicant details, links, and resume files in **Settings**.

## Deploying to Vercel

1. Import `rhaeniel28/ojt-email-automation` in [Vercel](https://vercel.com/new).
2. Add the environment variables listed above.
3. Click **Deploy**.
