"use client";

import React, { useEffect, useState } from "react";
import {
  User,
  Link as LinkIcon,
  Paperclip,
  Plus,
  Trash2,
  Save,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  AttachmentCategory,
  AttachmentRecord,
  DefaultLink,
  PreferredTone,
  Profile,
} from "@/types/database";

interface SystemStatus {
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  gmailConfigured: boolean;
  gmailUser: string | null;
  adminEmailRestricted: boolean;
}

const CATEGORY_LABELS: Record<AttachmentCategory, string> = {
  resume: "Resume / CV",
  endorsement: "Endorsement Letter",
  cover_letter: "Cover Letter",
  portfolio: "Portfolio PDF",
  other: "Other",
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function SettingsClient({
  userId,
  initialProfile,
  initialAttachments,
}: {
  userId: string;
  initialProfile: Profile | null;
  initialAttachments: AttachmentRecord[];
}) {
  const [fullName, setFullName] = useState(initialProfile?.full_name ?? "");
  const [school, setSchool] = useState(initialProfile?.school ?? "");
  const [course, setCourse] = useState(initialProfile?.course ?? "");
  const [ojtHours, setOjtHours] = useState(initialProfile?.ojt_hours ?? "");
  const [phone, setPhone] = useState(initialProfile?.phone ?? "");
  const [bio, setBio] = useState(initialProfile?.bio ?? "");
  const [emailSignature, setEmailSignature] = useState(
    initialProfile?.email_signature ?? ""
  );
  const [preferredTone, setPreferredTone] = useState<PreferredTone>(
    initialProfile?.preferred_tone ?? "concise_formal"
  );
  const [links, setLinks] = useState<DefaultLink[]>(
    initialProfile?.default_links ?? []
  );

  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");

  const [attachments, setAttachments] =
    useState<AttachmentRecord[]>(initialAttachments);
  const [uploadCategory, setUploadCategory] =
    useState<AttachmentCategory>("resume");
  const [uploading, setUploading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "danger";
    text: string;
  } | null>(null);

  const [status, setStatus] = useState<SystemStatus | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setStatus(data);
      })
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.from("profiles").upsert(
        {
          user_id: userId,
          full_name: fullName.trim(),
          school: school.trim(),
          course: course.trim(),
          ojt_hours: ojtHours.trim(),
          phone: phone.trim(),
          bio: bio.trim(),
          email_signature: emailSignature.trim(),
          preferred_tone: preferredTone,
          default_links: links,
        },
        { onConflict: "user_id" }
      );

      if (error) throw error;
      setNotice({
        type: "success",
        text: "Applicant profile and default links saved.",
      });
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "Failed to save profile.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddLink = () => {
    if (!newLinkLabel.trim() || !newLinkUrl.trim()) return;
    const url = /^https?:\/\//i.test(newLinkUrl.trim())
      ? newLinkUrl.trim()
      : `https://${newLinkUrl.trim()}`;

    setLinks((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        label: newLinkLabel.trim(),
        url,
        included_by_default: true,
      },
    ]);
    setNewLinkLabel("");
    setNewLinkUrl("");
  };

  const toggleLinkDefault = (id: string) => {
    setLinks((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, included_by_default: !l.included_by_default } : l
      )
    );
  };

  const removeLink = (id: string) => {
    setLinks((prev) => prev.filter((l) => l.id !== id));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);

    try {
      const supabase = createClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${userId}/${Date.now()}_${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("ojt-attachments")
        .upload(storagePath, file, {
          contentType: file.type || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data, error: insertError } = await supabase
        .from("attachments")
        .insert({
          user_id: userId,
          file_name: file.name,
          storage_path: storagePath,
          mime_type: file.type || "application/octet-stream",
          size_bytes: file.size,
          category: uploadCategory,
          is_default: true,
        })
        .select("*")
        .single();

      if (insertError) throw insertError;

      setAttachments((prev) => [data as AttachmentRecord, ...prev]);
      setNotice({
        type: "success",
        text: `Uploaded "${file.name}" and enabled as a default attachment.`,
      });
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "Failed to upload file.",
      });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const toggleAttachmentDefault = async (item: AttachmentRecord) => {
    const supabase = createClient();
    const nextVal = !item.is_default;
    const { error } = await supabase
      .from("attachments")
      .update({ is_default: nextVal })
      .eq("id", item.id);

    if (!error) {
      setAttachments((prev) =>
        prev.map((a) => (a.id === item.id ? { ...a, is_default: nextVal } : a))
      );
    }
  };

  const deleteAttachment = async (item: AttachmentRecord) => {
    const supabase = createClient();
    await supabase.storage.from("ojt-attachments").remove([item.storage_path]);
    const { error } = await supabase
      .from("attachments")
      .delete()
      .eq("id", item.id);

    if (!error) {
      setAttachments((prev) => prev.filter((a) => a.id !== item.id));
      setNotice({ type: "success", text: `Removed "${item.file_name}".` });
    }
  };

  return (
    <div className="stack">
      {notice ? (
        <div className={`alert alert-${notice.type}`}>
          {notice.type === "success" ? (
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : (
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          )}
          <span>{notice.text}</span>
        </div>
      ) : null}

      <div className="settings-grid">
        {/* Left Column: Applicant Profile + Default Links */}
        <form onSubmit={handleSaveProfile} className="stack">
          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">
                <User size={17} />
                Applicant Profile
              </h2>
              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary btn-sm"
              >
                {saving ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Save size={14} />
                )}
                <span>Save Profile</span>
              </button>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="full-name" className="field-label">
                  Full Name
                </label>
                <input
                  id="full-name"
                  className="input"
                  placeholder="Juan Dela Cruz"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="phone" className="field-label">
                  Phone Number
                </label>
                <input
                  id="phone"
                  className="input"
                  placeholder="+63 912 345 6789"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="school" className="field-label">
                  School / University
                </label>
                <input
                  id="school"
                  className="input"
                  placeholder="e.g. Polytechnic University of the Philippines"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="course" className="field-label">
                  Course / Degree
                </label>
                <input
                  id="course"
                  className="input"
                  placeholder="e.g. BS Computer Science"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="ojt-hours" className="field-label">
                  Required OJT Hours
                </label>
                <input
                  id="ojt-hours"
                  className="input"
                  placeholder="e.g. 500 hours (Start: Jan 2027)"
                  value={ojtHours}
                  onChange={(e) => setOjtHours(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="tone" className="field-label">
                  Default Email Style
                </label>
                <select
                  id="tone"
                  className="select"
                  value={preferredTone}
                  onChange={(e) =>
                    setPreferredTone(e.target.value as PreferredTone)
                  }
                >
                  <option value="concise_formal">
                    Concise &amp; Formal (3 short paragraphs)
                  </option>
                  <option value="ultra_short">
                    Ultra-Short &amp; Direct (4–6 sentences)
                  </option>
                  <option value="detailed_warm">
                    Detailed &amp; Warm (highlights projects)
                  </option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="bio" className="field-label">
                Skills &amp; Key Highlights (used by Gemini to personalize emails)
              </label>
              <textarea
                id="bio"
                rows={3}
                className="textarea"
                placeholder="e.g. Full-stack web development (Next.js, TypeScript, Supabase), Python, UI/UX design, eager to contribute to real-world engineering teams."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="signature" className="field-label">
                Custom Email Sign-Off (optional)
              </label>
              <textarea
                id="signature"
                rows={3}
                className="textarea"
                placeholder={"Best regards,\nJuan Dela Cruz\nBS Computer Science | +63 912 345 6789"}
                value={emailSignature}
                onChange={(e) => setEmailSignature(e.target.value)}
              />
            </div>
          </section>

          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">
                <LinkIcon size={17} />
                Default Links
              </h2>
              <span className="small-muted">
                Included automatically in new drafts
              </span>
            </div>

            <div className="form-grid-2">
              <input
                className="input"
                placeholder="Label (e.g. Portfolio, GitHub, LinkedIn)"
                value={newLinkLabel}
                onChange={(e) => setNewLinkLabel(e.target.value)}
              />
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <input
                  className="input"
                  placeholder="https://..."
                  value={newLinkUrl}
                  onChange={(e) => setNewLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddLink();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="btn btn-secondary"
                >
                  <Plus size={15} />
                  <span>Add</span>
                </button>
              </div>
            </div>

            {links.length === 0 ? (
              <p className="muted-text">
                No links added yet. Add your Portfolio, LinkedIn, or GitHub URL
                above, then click Save Profile.
              </p>
            ) : (
              <div className="stack" style={{ gap: "0.5rem" }}>
                {links.map((link) => (
                  <div key={link.id} className="file-row">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                        {link.label}
                      </div>
                      <div
                        className="small-muted mono"
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {link.url}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <button
                        type="button"
                        onClick={() => toggleLinkDefault(link.id)}
                        className={`toggle-chip ${
                          link.included_by_default ? "active" : ""
                        }`}
                      >
                        {link.included_by_default ? "Default On" : "Optional"}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLink(link.id)}
                        className="btn btn-ghost btn-icon"
                        aria-label={`Remove ${link.label}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary"
              >
                {saving ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Save size={15} />
                )}
                <span>Save Profile &amp; Links</span>
              </button>
            </div>
          </section>
        </form>

        {/* Right Column: Default Attachments + System Status */}
        <div className="stack">
          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">
                <Paperclip size={17} />
                Default Files &amp; Attachments
              </h2>
            </div>

            <p className="muted-text">
              Upload your Resume/CV, Endorsement Letter, or Portfolio PDF. Files
              marked <strong>Default On</strong> will be pre-attached to every
              newly scanned OJT email.
            </p>

            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <select
                className="select"
                style={{ flex: "1 1 160px" }}
                value={uploadCategory}
                onChange={(e) =>
                  setUploadCategory(e.target.value as AttachmentCategory)
                }
              >
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              <label
                className="btn btn-primary"
                style={{ cursor: uploading ? "not-allowed" : "pointer" }}
              >
                {uploading ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Upload size={15} />
                )}
                <span>{uploading ? "Uploading..." : "Upload File"}</span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  style={{ display: "none" }}
                />
              </label>
            </div>

            {attachments.length === 0 ? (
              <p className="muted-text">No files uploaded yet.</p>
            ) : (
              <div className="stack" style={{ gap: "0.55rem" }}>
                {attachments.map((file) => (
                  <div key={file.id} className="file-row">
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: "0.88rem",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {file.file_name}
                      </div>
                      <div className="small-muted">
                        {CATEGORY_LABELS[file.category] ?? file.category}{" "}
                        &middot; {formatBytes(file.size_bytes)}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                      <button
                        type="button"
                        onClick={() => toggleAttachmentDefault(file)}
                        className={`toggle-chip ${
                          file.is_default ? "active" : ""
                        }`}
                      >
                        {file.is_default ? "Default On" : "Optional"}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAttachment(file)}
                        className="btn btn-ghost btn-icon"
                        aria-label={`Delete ${file.file_name}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">
                <ShieldCheck size={17} />
                Integration Status
              </h2>
            </div>

            <div className="stack" style={{ gap: "0.55rem" }}>
              <div className="file-row">
                <span>Supabase Database &amp; Storage</span>
                <span
                  className={`badge ${
                    status?.supabaseConfigured ? "badge-sent" : "badge-draft"
                  }`}
                >
                  {status?.supabaseConfigured ? "Connected" : "Checking..."}
                </span>
              </div>

              <div className="file-row">
                <div>
                  <div>Gemini AI Scanner</div>
                  <div className="small-muted mono">GEMINI_API_KEY</div>
                </div>
                <span
                  className={`badge ${
                    status?.geminiConfigured ? "badge-sent" : "badge-rejected"
                  }`}
                >
                  {status?.geminiConfigured ? "Ready" : "Missing Key"}
                </span>
              </div>

              <div className="file-row">
                <div>
                  <div>Gmail SMTP Sender</div>
                  <div className="small-muted mono">
                    {status?.gmailUser ?? "GMAIL_USER + GMAIL_APP_PASSWORD"}
                  </div>
                </div>
                <span
                  className={`badge ${
                    status?.gmailConfigured ? "badge-sent" : "badge-rejected"
                  }`}
                >
                  {status?.gmailConfigured ? "Ready" : "Not Configured"}
                </span>
              </div>

              <div className="file-row">
                <div>
                  <div>Admin Email Lock</div>
                  <div className="small-muted mono">ADMIN_EMAIL</div>
                </div>
                <span
                  className={`badge ${
                    status?.adminEmailRestricted
                      ? "badge-sent"
                      : "badge-draft"
                  }`}
                >
                  {status?.adminEmailRestricted ? "Locked" : "Optional"}
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
