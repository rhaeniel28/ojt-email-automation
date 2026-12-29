export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type PreferredTone = "concise_formal" | "ultra_short" | "detailed_warm";

export type AttachmentCategory =
  | "resume"
  | "cover_letter"
  | "endorsement"
  | "portfolio"
  | "other";

export type ApplicationStatus =
  | "draft"
  | "sent"
  | "replied"
  | "interview"
  | "rejected";

export interface DefaultLink {
  id: string;
  label: string;
  url: string;
  included_by_default: boolean;
}

export interface IncludedLink {
  label: string;
  url: string;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  school: string;
  course: string;
  ojt_hours: string;
  phone: string;
  bio: string;
  email_signature: string;
  default_links: DefaultLink[];
  preferred_tone: PreferredTone;
  created_at: string;
  updated_at: string;
}

export interface AttachmentRecord {
  id: string;
  user_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  category: AttachmentCategory;
  is_default: boolean;
  created_at: string;
}

export interface ApplicationRecord {
  id: string;
  user_id: string;
  source_type: "image" | "text";
  source_text: string | null;
  source_image_path: string | null;
  recipient_email: string;
  recipient_name: string;
  company_name: string;
  ojt_role: string;
  extracted_notes: string;
  email_subject: string;
  email_body: string;
  included_attachment_ids: string[];
  included_links: IncludedLink[];
  status: ApplicationStatus;
  notes: string;
  sent_at: string | null;
  gmail_message_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface DuplicateMatch {
  id: string;
  company_name: string;
  recipient_email: string;
  ojt_role: string;
  status: ApplicationStatus;
  sent_at: string | null;
  created_at: string;
  match_reason: "email" | "company";
}
