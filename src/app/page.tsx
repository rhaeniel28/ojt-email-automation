import { redirect } from "next/navigation";
import { requireAdminUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { ScanWorkspaceClient } from "@/components/ScanWorkspaceClient";
import type {
  ApplicationRecord,
  AttachmentRecord,
  DefaultLink,
  IncludedLink,
} from "@/types/database";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ draft?: string }>;
}) {
  const { supabase, user, forbidden } = await requireAdminUser();
  if (forbidden) {
    redirect("/login?error=unauthorized");
  }
  if (!user) {
    redirect("/login");
  }

  const params = await searchParams;

  const [{ data: appsRows }, { data: attachmentRows }, { data: profileRow }] =
    await Promise.all([
      supabase
        .from("applications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("attachments")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("full_name, default_links")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  const applications: ApplicationRecord[] = (appsRows ?? []).map((row) => ({
    ...row,
    included_links: Array.isArray(row.included_links)
      ? (row.included_links as unknown as IncludedLink[])
      : [],
  })) as ApplicationRecord[];

  const defaultLinks: DefaultLink[] = Array.isArray(profileRow?.default_links)
    ? (profileRow.default_links as unknown as DefaultLink[])
    : [];

  const profileIncomplete = !profileRow?.full_name?.trim();

  return (
    <AppShell userEmail={user.email ?? undefined}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Scan &amp; Review Queue</h1>
          <p className="page-subtitle">
            Upload one or more job-post screenshots or paste text. Gemini drafts
            each unique OJT email for your approval before sending.
          </p>
        </div>
      </div>

      <ScanWorkspaceClient
        initialApplications={applications}
        attachments={(attachmentRows ?? []) as AttachmentRecord[]}
        defaultLinks={defaultLinks}
        initialDraftId={params.draft ?? null}
        profileIncomplete={profileIncomplete}
      />
    </AppShell>
  );
}
