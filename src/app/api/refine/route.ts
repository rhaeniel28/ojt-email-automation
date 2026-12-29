import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { refineEmailDraft, type RefineAction } from "@/lib/gemini";
import type {
  AttachmentRecord,
  DefaultLink,
  IncludedLink,
  Profile,
} from "@/types/database";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const { supabase, user, forbidden } = await requireAdminUser();
    if (forbidden) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      applicationId?: string;
      action?: RefineAction;
      customInstruction?: string;
      currentSubject?: string;
      currentBody?: string;
      companyName?: string;
      recipientName?: string;
      ojtRole?: string;
    };

    if (!body.applicationId || !body.action) {
      return NextResponse.json(
        { error: "applicationId and action are required." },
        { status: 400 }
      );
    }

    const [{ data: appRow, error: appErr }, { data: profileRow }] =
      await Promise.all([
        supabase
          .from("applications")
          .select("*")
          .eq("id", body.applicationId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("profiles")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

    if (appErr || !appRow) {
      return NextResponse.json(
        { error: "Application not found." },
        { status: 404 }
      );
    }

    const attachmentIds: string[] = Array.isArray(
      appRow.included_attachment_ids
    )
      ? appRow.included_attachment_ids
      : [];

    let attachmentNames: string[] = [];
    if (attachmentIds.length > 0) {
      const { data: attRows } = await supabase
        .from("attachments")
        .select("file_name")
        .in("id", attachmentIds)
        .eq("user_id", user.id);
      attachmentNames = ((attRows ?? []) as Pick<AttachmentRecord, "file_name">[]).map(
        (a) => a.file_name
      );
    }

    const profile: Profile | null = profileRow
      ? {
          ...profileRow,
          default_links: Array.isArray(profileRow.default_links)
            ? (profileRow.default_links as unknown as DefaultLink[])
            : [],
        }
      : null;

    const includedLinks: IncludedLink[] = Array.isArray(appRow.included_links)
      ? (appRow.included_links as unknown as IncludedLink[])
      : [];

    const refined = await refineEmailDraft({
      action: body.action,
      customInstruction: body.customInstruction,
      companyName: body.companyName ?? appRow.company_name,
      recipientName: body.recipientName ?? appRow.recipient_name,
      ojtRole: body.ojtRole ?? appRow.ojt_role,
      extractedNotes: appRow.extracted_notes ?? "",
      currentSubject: body.currentSubject ?? appRow.email_subject,
      currentBody: body.currentBody ?? appRow.email_body,
      profile,
      includedLinks,
      attachmentNames,
    });

    const { error: updateErr } = await supabase
      .from("applications")
      .update({
        email_subject: refined.email_subject,
        email_body: refined.email_body,
      })
      .eq("id", appRow.id)
      .eq("user_id", user.id);

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json(refined);
  } catch (err) {
    console.error("[/api/refine] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to refine email draft.",
      },
      { status: 500 }
    );
  }
}
