"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Eye, Trash2, X, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ApplicationRecord, ApplicationStatus } from "@/types/database";

const ALL_STATUSES: Array<{ value: "all" | ApplicationStatus; label: string }> =
  [
    { value: "all", label: "All" },
    { value: "draft", label: "Draft" },
    { value: "sent", label: "Sent" },
    { value: "replied", label: "Replied" },
    { value: "interview", label: "Interview" },
    { value: "rejected", label: "Rejected" },
  ];

function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function TrackerClient({
  initialApplications,
}: {
  initialApplications: ApplicationRecord[];
}) {
  const [apps, setApps] = useState<ApplicationRecord[]>(initialApplications);
  const [filter, setFilter] = useState<"all" | ApplicationStatus>("all");
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<ApplicationRecord | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);

  const stats = useMemo(() => {
    return {
      total: apps.length,
      draft: apps.filter((a) => a.status === "draft").length,
      sent: apps.filter((a) => a.status === "sent").length,
      replied: apps.filter((a) => a.status === "replied").length,
      interview: apps.filter((a) => a.status === "interview").length,
    };
  }, [apps]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((a) => {
      if (filter !== "all" && a.status !== filter) return false;
      if (!q) return true;
      return (
        a.company_name.toLowerCase().includes(q) ||
        a.ojt_role.toLowerCase().includes(q) ||
        a.recipient_email.toLowerCase().includes(q) ||
        a.recipient_name.toLowerCase().includes(q)
      );
    });
  }, [apps, filter, query]);

  const updateStatus = async (id: string, nextStatus: ApplicationStatus) => {
    const supabase = createClient();
    const { error } = await supabase
      .from("applications")
      .update({ status: nextStatus })
      .eq("id", id);

    if (!error) {
      setApps((prev) =>
        prev.map((a) => (a.id === id ? { ...a, status: nextStatus } : a))
      );
      if (viewing?.id === id) {
        setViewing((prev) => (prev ? { ...prev, status: nextStatus } : null));
      }
    }
  };

  const deleteApp = async (id: string) => {
    const supabase = createClient();
    const { error } = await supabase.from("applications").delete().eq("id", id);
    if (!error) {
      setApps((prev) => prev.filter((a) => a.id !== id));
      if (viewing?.id === id) setViewing(null);
    }
  };

  const openModal = (app: ApplicationRecord) => {
    setViewing(app);
    setNotesDraft(app.notes ?? "");
  };

  const saveNotes = async () => {
    if (!viewing) return;
    setSavingNotes(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("applications")
      .update({ notes: notesDraft })
      .eq("id", viewing.id);

    if (!error) {
      setApps((prev) =>
        prev.map((a) => (a.id === viewing.id ? { ...a, notes: notesDraft } : a))
      );
      setViewing((prev) => (prev ? { ...prev, notes: notesDraft } : null));
    }
    setSavingNotes(false);
  };

  return (
    <div>
      {/* Stats Row */}
      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-label">Total Applications</div>
          <div className="stat-value">{stats.total}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Drafts Pending</div>
          <div className="stat-value" style={{ color: "var(--status-draft)" }}>
            {stats.draft}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Sent</div>
          <div className="stat-value" style={{ color: "var(--status-sent)" }}>
            {stats.sent}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Replied</div>
          <div className="stat-value" style={{ color: "var(--status-replied)" }}>
            {stats.replied}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Interviews</div>
          <div
            className="stat-value"
            style={{ color: "var(--status-interview)" }}
          >
            {stats.interview}
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="panel">
        <div className="filter-bar">
          <div className="filter-pills">
            {ALL_STATUSES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setFilter(s.value)}
                className={`toggle-chip ${filter === s.value ? "active" : ""}`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div style={{ position: "relative", minWidth: 240, flex: "0 1 300px" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: "0.8rem",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: "2.3rem", paddingTop: "0.48rem", paddingBottom: "0.48rem" }}
              placeholder="Search company, role, email..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div style={{ padding: "3rem 1rem", textAlign: "center" }}>
            <p className="muted-text">
              No applications match your current filter.
            </p>
          </div>
        ) : (
          <div className="tracker-table-wrap">
            <table className="tracker-table">
              <thead>
                <tr>
                  <th>Company &amp; Role</th>
                  <th>Recipient</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {app.company_name || "Untitled Company"}
                      </div>
                      <div className="small-muted">
                        {app.ojt_role || "OJT / Intern"}
                      </div>
                    </td>
                    <td>
                      <div className="mono" style={{ fontSize: "0.82rem" }}>
                        {app.recipient_email || "—"}
                      </div>
                      {app.recipient_name ? (
                        <div className="small-muted">{app.recipient_name}</div>
                      ) : null}
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{
                          width: "auto",
                          padding: "0.32rem 0.6rem",
                          fontSize: "0.8rem",
                        }}
                        value={app.status}
                        onChange={(e) =>
                          updateStatus(
                            app.id,
                            e.target.value as ApplicationStatus
                          )
                        }
                      >
                        <option value="draft">Draft</option>
                        <option value="sent">Sent</option>
                        <option value="replied">Replied</option>
                        <option value="interview">Interview</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </td>
                    <td className="small-muted">
                      {app.sent_at
                        ? `Sent ${formatDate(app.sent_at)}`
                        : `Created ${formatDate(app.created_at)}`}
                    </td>
                    <td>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "flex-end",
                          gap: "0.35rem",
                        }}
                      >
                        {app.status === "draft" ? (
                          <Link
                            href={`/?draft=${app.id}`}
                            className="btn btn-primary btn-sm"
                          >
                            <ExternalLink size={13} />
                            <span>Review</span>
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openModal(app)}
                          className="btn btn-secondary btn-sm"
                        >
                          <Eye size={13} />
                          <span>Details</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteApp(app.id)}
                          className="btn btn-ghost btn-icon"
                          aria-label="Delete application"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Details & Notes Modal */}
      {viewing ? (
        <div className="modal-backdrop" onClick={() => setViewing(null)}>
          <div
            className="modal-card stack"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 style={{ fontSize: "1.15rem" }}>
                  {viewing.company_name || "Application Details"}
                </h2>
                <p className="small-muted">
                  {viewing.ojt_role || "OJT / Intern"} &middot;{" "}
                  <span className="mono">{viewing.recipient_email || "—"}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="btn btn-ghost btn-icon"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="field">
              <span className="field-label">Subject</span>
              <div
                style={{
                  padding: "0.6rem 0.8rem",
                  background: "var(--bg-input)",
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  fontSize: "0.9rem",
                }}
              >
                {viewing.email_subject || "—"}
              </div>
            </div>

            <div className="field">
              <span className="field-label">Email Content</span>
              <div
                style={{
                  padding: "0.8rem 0.9rem",
                  background: "var(--bg-input)",
                  borderRadius: 10,
                  border: "1px solid var(--border-subtle)",
                  fontSize: "0.875rem",
                  whiteSpace: "pre-wrap",
                  lineHeight: 1.55,
                  maxHeight: 260,
                  overflowY: "auto",
                }}
              >
                {viewing.email_body || "—"}
              </div>
            </div>

            <div className="field">
              <label htmlFor="tracker-notes" className="field-label">
                Personal Notes (interview dates, follow-ups, recruiter feedback)
              </label>
              <textarea
                id="tracker-notes"
                rows={3}
                className="textarea"
                placeholder="Add notes about this application..."
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "0.5rem",
              }}
            >
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="btn btn-secondary"
              >
                Close
              </button>
              <button
                type="button"
                disabled={savingNotes}
                onClick={saveNotes}
                className="btn btn-primary"
              >
                {savingNotes ? "Saving..." : "Save Notes"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
