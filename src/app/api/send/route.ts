import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { sendViaGmailSmtp, type EmailAttachmentPayload } from "@/lib/mailer";
import type { AttachmentRecord, IncludedLink } from "@/types/database";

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
      recipient_email?: string;
      recipient_name?: string;
      company_name?: string;
      ojt_role?: string;
      email_subject?: string;
      email_body?: string;
      included_attachment_ids?: string[];
      included_links?: IncludedLink[];
    };

    if (!body.applicationId) {
      return NextResponse.json(
        { error: "applicationId is required." },
        { status: 400 }
      );
    }

    const recipientEmail = (body.recipient_email ?? "").trim();
    const emailSubject = (body.email_subject ?? "").trim();
    const emailBody = (body.email_body ?? "").trim();

    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return NextResponse.json(
        { error: "Please enter a valid recipient email address before sending." },
        { status: 400 }
      );
    }
    if (!emailSubject || !emailBody) {
      return NextResponse.json(
        { error: "Email subject and body cannot be empty." },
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
          .select("full_name")
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);

    if (appErr || !appRow) {
      return NextResponse.json(
        { error: "Application not found." },
        { status: 404 }
      );
    }

    const attachmentIds = Array.isArray(body.included_attachment_ids)
      ? body.included_attachment_ids
      : Array.isArray(appRow.included_attachment_ids)
        ? appRow.included_attachment_ids
        : [];

    const emailAttachments: EmailAttachmentPayload[] = [];
    if (attachmentIds.length > 0) {
      const { data: attRows } = await supabase
        .from("attachments")
        .select("*")
        .in("id", attachmentIds)
        .eq("user_id", user.id);

      for (const att of (attRows ?? []) as AttachmentRecord[]) {
        const { data: blob, error: dlErr } = await supabase.storage
          .from("ojt-attachments")
          .download(att.storage_path);
        if (dlErr || !blob) {
          throw new Error(`Could not download attachment "${att.file_name}".`);
        }
        emailAttachments.push({
          filename: att.file_name,
          content: Buffer.from(await blob.arrayBuffer()),
          contentType: att.mime_type,
        });
      }
    }

    const { messageId } = await sendViaGmailSmtp({
      to: recipientEmail,
      subject: emailSubject,
      body: emailBody,
      senderName: profileRow?.full_name || undefined,
      attachments: emailAttachments,
    });

    const sentAt = new Date().toISOString();
    const { data: updated, error: updateErr } = await supabase
      .from("applications")
      .update({
        recipient_email: recipientEmail,
        recipient_name: (body.recipient_name ?? appRow.recipient_name).trim(),
        company_name: (body.company_name ?? appRow.company_name).trim(),
        ojt_role: (body.ojt_role ?? appRow.ojt_role).trim(),
        email_subject: emailSubject,
        email_body: emailBody,
        included_attachment_ids: attachmentIds,
        included_links: body.included_links ?? appRow.included_links,
        status: "sent",
        sent_at: sentAt,
        gmail_message_id: messageId ?? null,
      })
      .eq("id", appRow.id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      throw new Error(updateErr.message);
    }

    return NextResponse.json({
      success: true,
      application: updated,
    });
  } catch (err) {
    console.error("[/api/send] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to send email via Gmail SMTP.",
      },
      { status: 500 }
    );
  }
}
