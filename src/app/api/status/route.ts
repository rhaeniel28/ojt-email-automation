import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";

export async function GET() {
  const { user, forbidden } = await requireAdminUser();
  if (forbidden) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    supabaseConfigured: Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    gmailConfigured: Boolean(
      process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim()
    ),
    gmailUser: process.env.GMAIL_USER?.trim() || null,
    adminEmailRestricted: Boolean(process.env.ADMIN_EMAIL?.trim()),
  });
}
