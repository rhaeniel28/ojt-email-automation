import { NextResponse } from "next/server";
import { requireAdminUser } from "@/lib/auth";
import { scanAndDraftApplication } from "@/lib/gemini";
import type {
  ApplicationRecord,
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

    const formData = await request.formData();
    const imageFile = formData.get("image");
    const rawText = formData.get("sourceText");
    const sourceTextInput = typeof rawText === "string" ? rawText.trim() : "";

    const hasImage = imageFile instanceof File && imageFile.size > 0;
    if (!hasImage && !sourceTextInput) {
      return NextResponse.json(
        { error: "Please upload an image or paste job posting text." },
        { status: 400 }
      );
    }

    // Load user profile & default attachments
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
        .eq("is_default", true),
    ]);

    const profile: Profile | null = profileRow
      ? {
          ...profileRow,
          default_links: Array.isArray(profileRow.default_links)
            ? (profileRow.default_links as unknown as DefaultLink[])
            : [],
        }
      : null;

    const defaultAttachments = (attachmentRows ?? []) as AttachmentRecord[];
    const defaultLinks: IncludedLink[] = (profile?.default_links ?? [])
      .filter((l) => l.included_by_default && l.url)
      .map((l) => ({ label: l.label, url: l.url }));

    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;
    let sourceImagePath: string | null = null;

    if (hasImage) {
      const buffer = Buffer.from(await imageFile.arrayBuffer());
      imageBase64 = buffer.toString("base64");
      imageMimeType = imageFile.type || "image/png";

      const safeName = imageFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${user.id}/${Date.now()}_${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("ojt-scans")
        .upload(storagePath, buffer, {
          contentType: imageMimeType,
          upsert: false,
        });

      if (!uploadError) {
        sourceImagePath = storagePath;
      }
    }

    // Scan & draft with Gemini
    const result = await scanAndDraftApplication({
      imageBase64,
      imageMimeType,
      sourceText: sourceTextInput || undefined,
      profile,
      includedLinks: defaultLinks,
      attachmentNames: defaultAttachments.map((a) => a.file_name),
    });

    const { data: inserted, error: insertError } = await supabase
      .from("applications")
      .insert({
        user_id: user.id,
        source_type: hasImage ? "image" : "text",
        source_text: result.source_text || sourceTextInput || null,
        source_image_path: sourceImagePath,
        recipient_email: result.recipient_email,
        recipient_name: result.recipient_name,
        company_name: result.company_name,
        ojt_role: result.ojt_role,
        extracted_notes: result.extracted_notes,
        email_subject: result.email_subject,
        email_body: result.email_body,
        included_attachment_ids: defaultAttachments.map((a) => a.id),
        included_links: defaultLinks,
        status: "draft",
      })
      .select("*")
      .single();

    if (insertError) {
      throw new Error(insertError.message);
    }

    return NextResponse.json({
      application: inserted as ApplicationRecord,
    });
  } catch (err) {
    console.error("[/api/scan] error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to scan and draft email.",
      },
      { status: 500 }
    );
  }
}
