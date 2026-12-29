import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { getSupabaseConfig } from "@/lib/supabase/config";

export async function GET() {
  const { user, forbidden } = await requireAdminUser();
  if (forbidden) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { url, key } = getSupabaseConfig();

  return NextResponse.json({
    supabaseConfigured: Boolean(url && key),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    gmailConfigured: Boolean(
      process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim()
    ),
    gmailUser: process.env.GMAIL_USER?.trim() || null,
    adminEmailRestricted: Boolean(process.env.ADMIN_EMAIL?.trim()),
  });
}
