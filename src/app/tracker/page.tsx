import { redirect } from "next/navigation";
import { requireAdminUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { TrackerClient } from "@/components/TrackerClient";
import type { ApplicationRecord, IncludedLink } from "@/types/database";

export default async function TrackerPage() {
  const { supabase, user, forbidden } = await requireAdminUser();
  if (forbidden) {
    redirect("/login?error=unauthorized");
  }
  if (!user) {
    redirect("/login");
  }

  const { data: appsRows } = await supabase
    .from("applications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const applications: ApplicationRecord[] = (appsRows ?? []).map((row) => ({
    ...row,
    included_links: Array.isArray(row.included_links)
      ? (row.included_links as unknown as IncludedLink[])
      : [],
  })) as ApplicationRecord[];

  return (
    <AppShell userEmail={user.email ?? undefined}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Application Tracker</h1>
          <p className="page-subtitle">
            Track every OJT application from draft to sent, replied, and
            interview.
          </p>
        </div>
      </div>

      <TrackerClient initialApplications={applications} />
    </AppShell>
  );
}
