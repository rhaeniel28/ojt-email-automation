"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Upload,
  FileText,
  Image as ImageIcon,
  Sparkles,
  Send,
  Save,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Paperclip,
  Link as LinkIcon,
  RefreshCw,
  Eye,
  EyeOff,
  SlidersHorizontal,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type {
  ApplicationRecord,
  AttachmentRecord,
  DefaultLink,
  DuplicateMatch,
  IncludedLink,
} from "@/types/database";

type RefineAction = "shorter" | "more_formal" | "warmer" | "regenerate";

export function ScanWorkspaceClient({
  initialApplications,
  attachments,
  defaultLinks,
  initialDraftId,
  profileIncomplete,
}: {
  initialApplications: ApplicationRecord[];
  attachments: AttachmentRecord[];
  defaultLinks: DefaultLink[];
  initialDraftId: string | null;
  profileIncomplete: boolean;
}) {
  const [allApps, setAllApps] =
    useState<ApplicationRecord[]>(initialApplications);
  const drafts = useMemo(
    () => allApps.filter((a) => a.status === "draft"),
    [allApps]
  );

  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (initialDraftId && initialApplications.some((a) => a.id === initialDraftId)) {
      return initialDraftId;
    }
    const firstDraft = initialApplications.find((a) => a.status === "draft");
    return firstDraft?.id ?? null;
  });

  // Intake state
  const [intakeMode, setIntakeMode] = useState<"image" | "text">("image");
  const [pasteText, setPasteText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<string | null>(null);

  // Editor state
  const selectedApp = useMemo(
    () => allApps.find((a) => a.id === selectedId) ?? null,
    [allApps, selectedId]
  );

  const [prevSyncedId, setPrevSyncedId] = useState<string | null>(null);
  const [recipientEmail, setRecipientEmail] = useState(
    () => selectedApp?.recipient_email ?? ""
  );
  const [recipientName, setRecipientName] = useState(
    () => selectedApp?.recipient_name ?? ""
  );
  const [companyName, setCompanyName] = useState(
    () => selectedApp?.company_name ?? ""
  );
  const [ojtRole, setOjtRole] = useState(() => selectedApp?.ojt_role ?? "");
  const [emailSubject, setEmailSubject] = useState(
    () => selectedApp?.email_subject ?? ""
  );
  const [emailBody, setEmailBody] = useState(
    () => selectedApp?.email_body ?? ""
  );
  const [selectedAttachmentIds, setSelectedAttachmentIds] = useState<string[]>(
    () => selectedApp?.included_attachment_ids ?? []
  );
  const [selectedLinks, setSelectedLinks] = useState<IncludedLink[]>(
    () => selectedApp?.included_links ?? []
  );
  const [showSource, setShowSource] = useState(false);
  const [signedImageEntry, setSignedImageEntry] = useState<{
    path: string;
    url: string;
  } | null>(null);

  const [refining, setRefining] = useState<RefineAction | null>(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "danger" | "warning";
    text: string;
  } | null>(null);

  const currentId = selectedApp?.id ?? null;
  if (currentId !== prevSyncedId) {
    setPrevSyncedId(currentId);
    setRecipientEmail(selectedApp?.recipient_email ?? "");
    setRecipientName(selectedApp?.recipient_name ?? "");
    setCompanyName(selectedApp?.company_name ?? "");
    setOjtRole(selectedApp?.ojt_role ?? "");
    setEmailSubject(selectedApp?.email_subject ?? "");
    setEmailBody(selectedApp?.email_body ?? "");
    setSelectedAttachmentIds(selectedApp?.included_attachment_ids ?? []);
    setSelectedLinks(selectedApp?.included_links ?? []);
    setShowSource(false);
  }

  const imagePath = selectedApp?.source_image_path ?? null;
  const signedImageUrl =
    imagePath && signedImageEntry?.path === imagePath
      ? signedImageEntry.url
      : null;

  useEffect(() => {
    if (!imagePath) return;
    let cancelled = false;
    const supabase = createClient();
    supabase.storage
      .from("ojt-scans")
      .createSignedUrl(imagePath, 3600)
      .then(({ data }) => {
        if (!cancelled && data?.signedUrl) {
          setSignedImageEntry({ path: imagePath, url: data.signedUrl });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [imagePath]);

  // Duplicate detector: checks all OTHER applications for matching email or company
  const duplicates: DuplicateMatch[] = useMemo(() => {
    if (!selectedApp) return [];
    const normEmail = recipientEmail.trim().toLowerCase();
    const normCompany = companyName.trim().toLowerCase();
    const matches: DuplicateMatch[] = [];

    for (const app of allApps) {
      if (app.id === selectedApp.id) continue;
      const appEmail = (app.recipient_email ?? "").trim().toLowerCase();
      const appCompany = (app.company_name ?? "").trim().toLowerCase();

      if (normEmail && appEmail && normEmail === appEmail) {
        matches.push({
          id: app.id,
          company_name: app.company_name,
          recipient_email: app.recipient_email,
          ojt_role: app.ojt_role,
          status: app.status,
          sent_at: app.sent_at,
          created_at: app.created_at,
          match_reason: "email",
        });
      } else if (
        normCompany &&
        normCompany.length >= 3 &&
        appCompany &&
        normCompany === appCompany
      ) {
        matches.push({
          id: app.id,
          company_name: app.company_name,
          recipient_email: app.recipient_email,
          ojt_role: app.ojt_role,
          status: app.status,
          sent_at: app.sent_at,
          created_at: app.created_at,
          match_reason: "company",
        });
      }
    }
    return matches;
  }, [allApps, selectedApp, recipientEmail, companyName]);

  const scanFiles = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (fileArray.length === 0) {
      setNotice({
        type: "danger",
        text: "Please select valid image files (PNG, JPG, WebP).",
      });
      return;
    }

    setScanning(true);
    setNotice(null);
    const newlyCreated: ApplicationRecord[] = [];
    const errors: string[] = [];

    for (let i = 0; i < fileArray.length; i++) {
      const file = fileArray[i];
      setScanProgress(
        `Scanning ${i + 1} of ${fileArray.length}: ${file.name}...`
      );
      try {
        const fd = new FormData();
        fd.append("image", file);
        const res = await fetch("/api/scan", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Failed to scan ${file.name}`);
        }
        newlyCreated.push(data.application as ApplicationRecord);
      } catch (err) {
        errors.push(
          `${file.name}: ${err instanceof Error ? err.message : "Scan failed"}`
        );
      }
    }

    if (newlyCreated.length > 0) {
      setAllApps((prev) => [...newlyCreated.reverse(), ...prev]);
      setSelectedId(newlyCreated[0].id);
      setNotice({
        type: errors.length > 0 ? "warning" : "success",
        text:
          errors.length > 0
            ? `Drafted ${newlyCreated.length} email(s). Some failed: ${errors.join(" | ")}`
            : `Scanned ${newlyCreated.length} job posting(s) into your Review Queue! Review and approve when ready.`,
      });
    } else if (errors.length > 0) {
      setNotice({ type: "danger", text: errors.join(" | ") });
    }

    setScanProgress(null);
    setScanning(false);
  };

  const handleTextScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteText.trim()) return;
    setScanning(true);
    setScanProgress("Analyzing job post & drafting unique OJT email...");
    setNotice(null);

    try {
      const fd = new FormData();
      fd.append("sourceText", pasteText.trim());
      const res = await fetch("/api/scan", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scan failed");

      const created = data.application as ApplicationRecord;
      setAllApps((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setPasteText("");
      setNotice({
        type: "success",
        text: "Email drafted! Check the details on the right, then click Approve & Send.",
      });
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "Scan failed.",
      });
    } finally {
      setScanProgress(null);
      setScanning(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!selectedApp) return;
    setSaving(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("applications")
        .update({
          recipient_email: recipientEmail.trim(),
          recipient_name: recipientName.trim(),
          company_name: companyName.trim(),
          ojt_role: ojtRole.trim(),
          email_subject: emailSubject.trim(),
          email_body: emailBody.trim(),
          included_attachment_ids: selectedAttachmentIds,
          included_links: selectedLinks,
        })
        .eq("id", selectedApp.id)
        .select("*")
        .single();

      if (error) throw error;
      setAllApps((prev) =>
        prev.map((a) =>
          a.id === selectedApp.id
            ? ({
                ...data,
                included_links: selectedLinks,
              } as ApplicationRecord)
            : a
        )
      );
      setNotice({ type: "success", text: "Draft changes saved." });
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "Could not save draft.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRefine = async (action: RefineAction) => {
    if (!selectedApp) return;
    setRefining(action);
    setNotice(null);
    try {
      const res = await fetch("/api/refine", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: selectedApp.id,
          action,
          currentSubject: emailSubject,
          currentBody: emailBody,
          companyName,
          recipientName,
          ojtRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Refinement failed.");

      setEmailSubject(data.email_subject);
      setEmailBody(data.email_body);
      setAllApps((prev) =>
        prev.map((a) =>
          a.id === selectedApp.id
            ? {
                ...a,
                email_subject: data.email_subject,
                email_body: data.email_body,
              }
            : a
        )
      );
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "AI refinement failed.",
      });
    } finally {
      setRefining(null);
    }
  };

  const handleApproveAndSend = async () => {
    if (!selectedApp) return;
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId: selectedApp.id,
          recipient_email: recipientEmail,
          recipient_name: recipientName,
          company_name: companyName,
          ojt_role: ojtRole,
          email_subject: emailSubject,
          email_body: emailBody,
          included_attachment_ids: selectedAttachmentIds,
          included_links: selectedLinks,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send email.");

      const sentApp = data.application as ApplicationRecord;
      const updatedAll = allApps.map((a) =>
        a.id === sentApp.id ? sentApp : a
      );
      setAllApps(updatedAll);

      const nextDraft = updatedAll.find((a) => a.status === "draft");
      setSelectedId(nextDraft?.id ?? null);

      setNotice({
        type: "success",
        text: `Approved & sent to ${sentApp.recipient_email}! Logged in your Application Tracker.`,
      });
    } catch (err) {
      setNotice({
        type: "danger",
        text: err instanceof Error ? err.message : "Failed to send email.",
      });
    } finally {
      setSending(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!selectedApp) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("applications")
      .delete()
      .eq("id", selectedApp.id);

    if (!error) {
      const remaining = allApps.filter((a) => a.id !== selectedApp.id);
      setAllApps(remaining);
      const nextDraft = remaining.find((a) => a.status === "draft");
      setSelectedId(nextDraft?.id ?? null);
      setNotice({ type: "success", text: "Draft removed from queue." });
    }
  };

  const toggleAttachment = (id: string) => {
    setSelectedAttachmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleLink = (link: DefaultLink) => {
    const exists = selectedLinks.some((l) => l.url === link.url);
    if (exists) {
      setSelectedLinks((prev) => prev.filter((l) => l.url !== link.url));
    } else {
      setSelectedLinks((prev) => [
        ...prev,
        { label: link.label, url: link.url },
      ]);
      if (!emailBody.includes(link.url)) {
        setEmailBody((prev) => `${prev.trimEnd()}\n${link.label}: ${link.url}`);
      }
    }
  };

  return (
    <div className="stack">
      {profileIncomplete ? (
        <div className="alert alert-warning">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>
            Your applicant profile is not filled in yet. Set your Name, School,
            Course, Default Links, and Resume in{" "}
            <Link
              href="/settings"
              style={{ textDecoration: "underline", fontWeight: 700 }}
            >
              Settings
            </Link>{" "}
            so Gemini personalizes every email automatically.
          </div>
        </div>
      ) : null}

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

      <div className="workspace-grid">
        {/* LEFT COLUMN: Intake + Review Queue */}
        <div className="stack">
          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">
                <Sparkles size={17} />
                New OJT Scan
              </h2>
              <span className="badge badge-accent">Gemini Vision</span>
            </div>

            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${intakeMode === "image" ? "active" : ""}`}
                onClick={() => setIntakeMode("image")}
              >
                <ImageIcon size={15} />
                <span>Photo / Batch</span>
              </button>
              <button
                type="button"
                className={`segmented-btn ${intakeMode === "text" ? "active" : ""}`}
                onClick={() => setIntakeMode("text")}
              >
                <FileText size={15} />
                <span>Paste Text</span>
              </button>
            </div>

            {intakeMode === "image" ? (
              <label
                className={`dropzone ${dragging ? "dragging" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (!scanning && e.dataTransfer.files.length > 0) {
                    scanFiles(e.dataTransfer.files);
                  }
                }}
              >
                <span className="dropzone-icon">
                  {scanning ? (
                    <Loader2 size={20} className="spin" />
                  ) : (
                    <Upload size={20} />
                  )}
                </span>
                <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>
                  {scanning
                    ? scanProgress ?? "Scanning..."
                    : "Drop job-post photos here or click to browse"}
                </div>
                <div className="small-muted">
                  Supports batch upload (multiple screenshots at once)
                </div>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={scanning}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      scanFiles(e.target.files);
                    }
                    e.target.value = "";
                  }}
                  style={{ display: "none" }}
                />
              </label>
            ) : (
              <form onSubmit={handleTextScan} className="stack" style={{ gap: "0.75rem" }}>
                <textarea
                  rows={6}
                  className="textarea"
                  placeholder="Paste the OJT / internship job post text here (including HR email, company, and role)..."
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  disabled={scanning}
                />
                <button
                  type="submit"
                  disabled={scanning || !pasteText.trim()}
                  className="btn btn-primary"
                  style={{ width: "100%" }}
                >
                  {scanning ? (
                    <Loader2 size={15} className="spin" />
                  ) : (
                    <Sparkles size={15} />
                  )}
                  <span>
                    {scanning ? scanProgress ?? "Analyzing..." : "Scan & Draft Email"}
                  </span>
                </button>
              </form>
            )}
          </section>

          <section className="panel stack">
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <h2 className="panel-title">Review Queue</h2>
              <span className="badge badge-draft">{drafts.length} pending</span>
            </div>

            {drafts.length === 0 ? (
              <p className="muted-text">
                No drafts waiting for review. Upload a job posting above to
                generate your next OJT email.
              </p>
            ) : (
              <div className="queue-list">
                {drafts.map((draft) => (
                  <button
                    key={draft.id}
                    type="button"
                    onClick={() => setSelectedId(draft.id)}
                    className={`queue-item ${
                      selectedId === draft.id ? "selected" : ""
                    }`}
                  >
                    <div className="queue-item-top">
                      <span className="queue-company">
                        {draft.company_name || "Untitled Company"}
                      </span>
                      <span className="badge badge-draft">Draft</span>
                    </div>
                    <div className="queue-role">
                      {draft.ojt_role || "OJT / Internship"}
                    </div>
                    <div className="queue-email mono">
                      {draft.recipient_email || "No email detected yet"}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Review & Approve Editor */}
        <section className="panel stack">
          {!selectedApp ? (
            <div
              style={{
                padding: "4rem 1.5rem",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.75rem",
              }}
            >
              <span className="dropzone-icon">
                <Send size={20} />
              </span>
              <h2 style={{ fontSize: "1.15rem" }}>Ready for Review</h2>
              <p className="muted-text" style={{ maxWidth: 420 }}>
                Upload a screenshot or paste an OJT posting on the left. Gemini
                will extract the employer email, role, and company, then craft a
                formal email here for you to verify before sending.
              </p>
            </div>
          ) : (
            <>
              <div className="panel-header" style={{ marginBottom: 0 }}>
                <div>
                  <h2 className="panel-title">Review &amp; Approve Email</h2>
                  <p className="small-muted" style={{ marginTop: "0.2rem" }}>
                    Nothing is sent until you click{" "}
                    <strong>Approve &amp; Send Email</strong>.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowSource((v) => !v)}
                  className="btn btn-secondary btn-sm"
                >
                  {showSource ? <EyeOff size={14} /> : <Eye size={14} />}
                  <span>{showSource ? "Hide Source" : "View Source"}</span>
                </button>
              </div>

              {/* Duplicate Detector Banner */}
              {duplicates.length > 0 ? (
                <div className="alert alert-warning">
                  <AlertTriangle
                    size={17}
                    style={{ flexShrink: 0, marginTop: 2 }}
                  />
                  <div>
                    <strong>Possible Duplicate Detected:</strong> You already
                    have {duplicates.length} other application
                    {duplicates.length > 1 ? "s" : ""} matching this{" "}
                    {duplicates[0].match_reason === "email"
                      ? "recipient email"
                      : "company"}{" "}
                    ({duplicates[0].company_name || duplicates[0].recipient_email}{" "}
                    &middot; status:{" "}
                    <strong style={{ textTransform: "capitalize" }}>
                      {duplicates[0].status}
                    </strong>
                    ). Double-check before sending!
                  </div>
                </div>
              ) : null}

              {/* Collapsible Source Preview */}
              {showSource ? (
                <div
                  className="stack"
                  style={{
                    gap: "0.75rem",
                    padding: "0.9rem",
                    background: "var(--bg-input)",
                    borderRadius: 12,
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  {signedImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={signedImageUrl}
                      alt="Uploaded job posting"
                      className="source-preview-img"
                    />
                  ) : null}
                  {selectedApp.extracted_notes ? (
                    <div>
                      <div className="field-label" style={{ marginBottom: "0.25rem" }}>
                        AI Extracted Notes
                      </div>
                      <p className="muted-text" style={{ whiteSpace: "pre-wrap" }}>
                        {selectedApp.extracted_notes}
                      </p>
                    </div>
                  ) : null}
                  {selectedApp.source_text ? (
                    <div>
                      <div className="field-label" style={{ marginBottom: "0.25rem" }}>
                        Source Text
                      </div>
                      <p
                        className="small-muted"
                        style={{
                          whiteSpace: "pre-wrap",
                          maxHeight: 160,
                          overflowY: "auto",
                        }}
                      >
                        {selectedApp.source_text}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Recipient & Metadata Fields */}
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="to-email" className="field-label">
                    To (Employer Email) *
                  </label>
                  <input
                    id="to-email"
                    type="email"
                    className="input mono"
                    placeholder="hr@company.com"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="contact-name" className="field-label">
                    Contact Name
                  </label>
                  <input
                    id="contact-name"
                    className="input"
                    placeholder="e.g. Ms. Maria Santos (or Hiring Team)"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="company-name" className="field-label">
                    Company
                  </label>
                  <input
                    id="company-name"
                    className="input"
                    placeholder="Company name"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="ojt-role" className="field-label">
                    OJT Role
                  </label>
                  <input
                    id="ojt-role"
                    className="input"
                    placeholder="e.g. Web Developer Intern"
                    value={ojtRole}
                    onChange={(e) => setOjtRole(e.target.value)}
                  />
                </div>
              </div>

              {/* AI Quick-Refine Bar */}
              <div className="refine-bar">
                <span
                  className="small-muted"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    marginRight: "0.25rem",
                    fontWeight: 600,
                  }}
                >
                  <SlidersHorizontal size={13} />
                  AI Quick-Refine:
                </span>
                {(
                  [
                    { id: "shorter", label: "Shorter" },
                    { id: "more_formal", label: "More Formal" },
                    { id: "warmer", label: "Warmer" },
                    { id: "regenerate", label: "Regenerate" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={refining !== null}
                    onClick={() => handleRefine(item.id)}
                    className="btn btn-secondary btn-sm"
                  >
                    {refining === item.id ? (
                      <Loader2 size={13} className="spin" />
                    ) : item.id === "regenerate" ? (
                      <RefreshCw size={13} />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {/* Subject & Body */}
              <div className="field">
                <label htmlFor="email-subject" className="field-label">
                  Subject Line
                </label>
                <input
                  id="email-subject"
                  className="input"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="email-body" className="field-label">
                  Email Body
                </label>
                <textarea
                  id="email-body"
                  rows={11}
                  className="textarea"
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                />
              </div>

              {/* Attachments & Default Links Toggles */}
              <div className="form-grid-2">
                <div className="field">
                  <span className="field-label">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      <Paperclip size={13} /> Attachments ({selectedAttachmentIds.length})
                    </span>
                    <Link href="/settings" className="small-muted" style={{ textDecoration: "underline" }}>
                      Manage
                    </Link>
                  </span>
                  {attachments.length === 0 ? (
                    <span className="small-muted">
                      No files uploaded in Settings yet.
                    </span>
                  ) : (
                    <div className="chip-grid">
                      {attachments.map((att) => {
                        const active = selectedAttachmentIds.includes(att.id);
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onClick={() => toggleAttachment(att.id)}
                            className={`toggle-chip ${active ? "active" : ""}`}
                          >
                            <Paperclip size={12} />
                            <span>{att.file_name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="field">
                  <span className="field-label">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                      <LinkIcon size={13} /> Quick-Insert Links
                    </span>
                    <Link href="/settings" className="small-muted" style={{ textDecoration: "underline" }}>
                      Manage
                    </Link>
                  </span>
                  {defaultLinks.length === 0 ? (
                    <span className="small-muted">
                      No default links saved in Settings yet.
                    </span>
                  ) : (
                    <div className="chip-grid">
                      {defaultLinks.map((link) => {
                        const active = selectedLinks.some(
                          (l) => l.url === link.url
                        );
                        return (
                          <button
                            key={link.id}
                            type="button"
                            onClick={() => toggleLink(link)}
                            className={`toggle-chip ${active ? "active" : ""}`}
                          >
                            <LinkIcon size={12} />
                            <span>{link.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Actions */}
              <div className="editor-footer">
                <button
                  type="button"
                  onClick={handleDeleteDraft}
                  className="btn btn-danger btn-sm"
                >
                  <Trash2 size={14} />
                  <span>Discard</span>
                </button>

                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    disabled={saving || sending}
                    onClick={handleSaveDraft}
                    className="btn btn-secondary"
                  >
                    {saving ? (
                      <Loader2 size={15} className="spin" />
                    ) : (
                      <Save size={15} />
                    )}
                    <span>Save Draft</span>
                  </button>

                  <button
                    type="button"
                    disabled={sending || !recipientEmail.trim()}
                    onClick={handleApproveAndSend}
                    className="btn btn-primary"
                  >
                    {sending ? (
                      <Loader2 size={15} className="spin" />
                    ) : (
                      <Send size={15} />
                    )}
                    <span>
                      {sending ? "Sending via Gmail..." : "Approve & Send Email"}
                    </span>
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
