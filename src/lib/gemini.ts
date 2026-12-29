import { GoogleGenAI, Type } from "@google/genai";
import type { IncludedLink, PreferredTone, Profile } from "@/types/database";

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in .env.local or Vercel Environment Variables."
    );
  }
  return new GoogleGenAI({ apiKey });
}

function describeTone(tone: PreferredTone | undefined) {
  switch (tone) {
    case "ultra_short":
      return "Ultra-short, direct, and polite (4 to 6 crisp sentences total). Ideal for busy HR recruiters.";
    case "detailed_warm":
      return "Formal yet warm and enthusiastic (3–4 well-crafted paragraphs highlighting relevant projects, coursework, and genuine interest in the company).";
    case "concise_formal":
    default:
      return "Concise, formal, and simple (3 short, clear paragraphs: 1) greeting, OJT role & student background, 2) relevant skills & fit for the role, 3) mention of attached documents/links & polite call to action).";
  }
}

function buildApplicantContext(
  profile: Profile | null,
  includedLinks: IncludedLink[],
  attachmentNames: string[]
) {
  const lines: string[] = [];
  if (profile?.full_name) lines.push(`Applicant Name: ${profile.full_name}`);
  if (profile?.school) lines.push(`School / University: ${profile.school}`);
  if (profile?.course) lines.push(`Course / Degree: ${profile.course}`);
  if (profile?.ojt_hours) lines.push(`Required OJT Hours: ${profile.ojt_hours}`);
  if (profile?.phone) lines.push(`Phone: ${profile.phone}`);
  if (profile?.bio) lines.push(`Skills & Highlights: ${profile.bio}`);
  if (profile?.email_signature) {
    lines.push(`Preferred Sign-off:\n${profile.email_signature}`);
  }
  if (includedLinks.length > 0) {
    lines.push(
      `Links to include naturally:\n${includedLinks
        .map((l) => `- ${l.label}: ${l.url}`)
        .join("\n")}`
    );
  }
  if (attachmentNames.length > 0) {
    lines.push(`Attached files: ${attachmentNames.join(", ")}`);
  }

  return lines.length > 0
    ? lines.join("\n")
    : "Applicant details are not yet filled in; use clean placeholders like [Your Name] only where missing.";
}

export interface ScanDraftResult {
  recipient_email: string;
  recipient_name: string;
  company_name: string;
  ojt_role: string;
  extracted_notes: string;
  source_text: string;
  email_subject: string;
  email_body: string;
}

export async function scanAndDraftApplication(params: {
  imageBase64?: string;
  imageMimeType?: string;
  sourceText?: string;
  profile: Profile | null;
  includedLinks: IncludedLink[];
  attachmentNames: string[];
}): Promise<ScanDraftResult> {
  const ai = getGeminiClient();

  const applicantContext = buildApplicantContext(
    params.profile,
    params.includedLinks,
    params.attachmentNames
  );
  const toneGuide = describeTone(params.profile?.preferred_tone);

  const prompt = `You are an expert career assistant helping a student apply for an On-the-Job Training (OJT) / internship position.

TASK:
1. Carefully analyze the provided job posting (screenshot image or pasted text).
2. Extract:
   - recipient_email: The employer/HR email address to send the application to (empty string "" if not found).
   - recipient_name: The hiring manager / contact person's name if mentioned (empty string "" if not mentioned).
   - company_name: The company or organization name.
   - ojt_role: The specific OJT / internship position or department mentioned.
   - extracted_notes: Brief bullet summary of key details spotted (location, remote/hybrid/onsite, required skills, subject line instructions, or deadlines).
   - source_text: Clean transcription of the job posting text (if an image was provided) or the cleaned input text.
3. Draft a UNIQUE, natural, formal, and simple OJT application email tailored specifically to this company, contact person, and role:
   - Tone & Structure: ${toneGuide}
   - If the posting specifies a required email subject format (e.g., "[OJT] Role - Name"), follow it; otherwise write a clear, formal subject line like "OJT Application: <Role> — <Applicant Name>".
   - Address the contact person by name if known (e.g., "Dear Ms. Santos,"), otherwise use "Dear Hiring Team," or "Dear <Company> Recruitment Team,".
   - Mention the attached files naturally if provided, and include the applicant's links neatly if provided.
   - Avoid robotic clichés, buzzwords, or overly long walls of text. Keep it genuine, clear, and easy to read.
   - Output plain text for email_body (no markdown asterisks or HTML tags).

APPLICANT PROFILE & DEFAULTS:
${applicantContext}
${params.sourceText ? `\nJOB POSTING TEXT:\n${params.sourceText}` : ""}`;

  const contents: Array<
    string | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.imageBase64 && params.imageMimeType) {
    contents.push({
      inlineData: {
        data: params.imageBase64,
        mimeType: params.imageMimeType,
      },
    });
  }
  contents.push(prompt);

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recipient_email: { type: Type.STRING },
          recipient_name: { type: Type.STRING },
          company_name: { type: Type.STRING },
          ojt_role: { type: Type.STRING },
          extracted_notes: { type: Type.STRING },
          source_text: { type: Type.STRING },
          email_subject: { type: Type.STRING },
          email_body: { type: Type.STRING },
        },
        required: [
          "recipient_email",
          "recipient_name",
          "company_name",
          "ojt_role",
          "extracted_notes",
          "source_text",
          "email_subject",
          "email_body",
        ],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response. Please try again.");
  }

  const parsed = JSON.parse(rawText) as Partial<ScanDraftResult>;
  return {
    recipient_email: (parsed.recipient_email ?? "").trim(),
    recipient_name: (parsed.recipient_name ?? "").trim(),
    company_name: (parsed.company_name ?? "").trim(),
    ojt_role: (parsed.ojt_role ?? "").trim(),
    extracted_notes: (parsed.extracted_notes ?? "").trim(),
    source_text: (parsed.source_text ?? params.sourceText ?? "").trim(),
    email_subject: (parsed.email_subject ?? "").trim(),
    email_body: (parsed.email_body ?? "").trim(),
  };
}

export type RefineAction =
  | "shorter"
  | "more_formal"
  | "warmer"
  | "regenerate"
  | "custom";

export async function refineEmailDraft(params: {
  action: RefineAction;
  customInstruction?: string;
  companyName: string;
  recipientName: string;
  ojtRole: string;
  extractedNotes: string;
  currentSubject: string;
  currentBody: string;
  profile: Profile | null;
  includedLinks: IncludedLink[];
  attachmentNames: string[];
}): Promise<{ email_subject: string; email_body: string }> {
  const ai = getGeminiClient();

  const instructionMap: Record<RefineAction, string> = {
    shorter:
      "Make the email noticeably shorter and tighter (4–6 crisp sentences max) while keeping it formal, polite, and preserving the links/attachment mention.",
    more_formal:
      "Elevate the tone to be more formal, polished, and executive-ready while staying simple and clear.",
    warmer:
      "Make the tone slightly warmer, more personable, and enthusiastic about the company while staying professional.",
    regenerate:
      "Write a fresh, completely unique variation of this OJT application email with different phrasing while keeping all factual details, links, and attachment mentions accurate.",
    custom:
      params.customInstruction?.trim() ||
      "Polish and improve clarity while keeping it formal and simple.",
  };

  const applicantContext = buildApplicantContext(
    params.profile,
    params.includedLinks,
    params.attachmentNames
  );

  const prompt = `You are refining an OJT application email draft.

REFINEMENT GOAL:
${instructionMap[params.action]}

TARGET APPLICATION:
- Company: ${params.companyName || "Unknown"}
- Contact Name: ${params.recipientName || "Hiring Team"}
- OJT Role: ${params.ojtRole || "OJT / Intern"}
- Notes from posting: ${params.extractedNotes || "None"}

APPLICANT DETAILS:
${applicantContext}

CURRENT SUBJECT:
${params.currentSubject}

CURRENT BODY:
${params.currentBody}

Return plain text only (no markdown formatting or HTML tags).`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          email_subject: { type: Type.STRING },
          email_body: { type: Type.STRING },
        },
        required: ["email_subject", "email_body"],
      },
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty refinement response.");
  }

  const parsed = JSON.parse(rawText) as {
    email_subject?: string;
    email_body?: string;
  };

  return {
    email_subject: (parsed.email_subject ?? params.currentSubject).trim(),
    email_body: (parsed.email_body ?? params.currentBody).trim(),
  };
}
