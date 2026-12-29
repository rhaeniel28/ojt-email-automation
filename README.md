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
