import { redirect } from "next/navigation";
import { requireAdminUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { SettingsClient } from "@/components/SettingsClient";
import type { AttachmentRecord, DefaultLink, Profile } from "@/types/database";

export default async function SettingsPage() {
  const { supabase, user, forbidden } = await requireAdminUser();

  if (forbidden) {
    redirect("/login?error=unauthorized");
  }
  if (!user) {
    redirect("/login");
  }

  const [{ data: profileRow }, { data: attachmentRows }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("attachments")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  const initialProfile: Profile | null = profileRow
    ? {
        ...profileRow,
        default_links: Array.isArray(profileRow.default_links)
          ? (profileRow.default_links as unknown as DefaultLink[])
          : [],
      }
    : null;

  return (
    <AppShell userEmail={user.email ?? undefined}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Profile &amp; Defaults</h1>
          <p className="page-subtitle">
            Configure your OJT details, default portfolio links, and files that
            auto-attach to every AI-drafted email.
          </p>
        </div>
      </div>

      <SettingsClient
        userId={user.id}
        initialProfile={initialProfile}
        initialAttachments={(attachmentRows ?? []) as AttachmentRecord[]}
      />
    </AppShell>
  );
}
