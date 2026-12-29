import { GoogleGenAI, Type } from "@google/genai";
import type { IncludedLink, PreferredTone, Profile } from "@/types/database";

const DEFAULT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
];

function getModelCandidates(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  const list = configured
    ? [configured, ...DEFAULT_MODEL_CHAIN]
    : DEFAULT_MODEL_CHAIN;
  return Array.from(new Set(list));
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it in .env.local or Vercel Environment Variables."
    );
  }
  return new GoogleGenAI({ apiKey });
}

function isRetryableGeminiError(err: unknown): boolean {
  const message =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if ([404, 429, 500, 502, 503, 504].includes(status)) {
    return true;
  }

  return /503|502|504|500|429|404|UNAVAILABLE|RESOURCE_EXHAUSTED|NOT_FOUND|high demand|overloaded|temporarily/i.test(
    message
  );
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateWithFallback(
  ai: GoogleGenAI,
  request: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  const candidates = getModelCandidates();
  let lastError: unknown;

  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    try {
      const response = await ai.models.generateContent({
        ...request,
        model,
      });
      if (response.text) {
        return response;
      }
      lastError = new Error(`Model ${model} returned an empty response.`);
    } catch (err) {
      lastError = err;
      const canRetry = isRetryableGeminiError(err);
      const hasNext = i < candidates.length - 1;
      console.warn(
        `[gemini] model "${model}" failed${canRetry && hasNext ? ", trying backup model" : ""}:`,
        err instanceof Error ? err.message : err
      );
      if (!canRetry || !hasNext) {
        throw err;
      }
      // Small backoff before switching to the spare model
      await sleep(500);
    }
  }

  throw (
    lastError ??
    new Error(
      "All Gemini models are temporarily busy. Please try again in a few seconds."
    )
  );
}

function describeTone(tone: PreferredTone | undefined) {
  switch (tone) {
    case "ultra_short":
      return "Ultra-short, direct, and polite (2 very short body paragraphs + closing line, 4–5 crisp sentences total).";
    case "detailed_warm":
      return "Formal yet warm and sincere (3 short, easy-to-read paragraphs highlighting projects, coursework, and enthusiasm for the company + closing line).";
    case "concise_formal":
    default:
      return "Simple, formal, and natural (2 short body paragraphs of 1–2 sentences each + optional links line + closing sentence + clean signature block).";
  }
}

function normalizeEmailBody(raw: string): string {
  let text = raw
    .replace(/\r\n/g, "\n")
    .replace(/\\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trim();

  // Ensure a blank line after a greeting line (e.g., "Good day Ms. Santos,")
  text = text.replace(
    /^((?:Good day|Dear|Hi|Hello)[^\n,]*,)[ \t]*\n(?!\n)/i,
    "$1\n\n"
  );

  // Ensure a blank line before common closing sentences
  text = text.replace(
    /([^\n])\n((?:Thank you for your time|Thank you, and|I look forward to hearing|Please let me know)[^\n]*)/gi,
    "$1\n\n$2"
  );

  // Ensure a blank line before common sign-offs
  text = text.replace(
    /([^\n])\n((?:Best regards|Kind regards|Warm regards|Sincerely|Respectfully),)/gi,
    "$1\n\n$2"
  );

  // Collapse 3+ consecutive newlines down to a single blank line
  text = text.replace(/\n{3,}/g, "\n\n");

  return text;
}

const FORMAT_GUIDE = `EXACT PARAGRAPH FORMAT & SPACING (strictly follow this clean Gmail layout, with a single blank line between every paragraph/section):

Good day <Contact Name or Hiring Team>,

<Paragraph 1 (1–2 short sentences): Introduce yourself by full name, course, and school, state the OJT/internship role and company, and mention your attached resume/documents.>

<Paragraph 2 (1–2 short sentences): Express that you believe you are qualified / eager to contribute with your relevant skills, and that you would be glad to have an interview to learn more about the OJT role.>

<Optional Paragraph 3 (ONLY if links are provided): Share your link(s) neatly on a short line, e.g. "Here is the link to my portfolio: https://...">

Thank you for your time and consideration.

Best regards,
<Full Name>
<Course, School>
<Phone>

FORMATTING RULES:
- Put exactly ONE blank line (\\n\\n) between the greeting, each body paragraph, the closing line, and "Best regards,".
- Inside the signature block after "Best regards,", use single line breaks (\\n) so Name, Course/School, and Phone sit neatly one per line. If the applicant provided a Preferred Sign-off, use that instead.
- Keep paragraphs short, simple, direct, and easy to scan on a phone screen. No long walls of text.
- Plain text only (no markdown asterisks, no bullet points in the email body, no HTML tags).`;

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
   - Tone: ${toneGuide}
   - If the posting specifies a required email subject format (e.g., "[OJT] Role - Name"), follow it; otherwise write a clear, formal subject line like "OJT Internship Application – <Applicant Name>" or "OJT Application: <Role> – <Applicant Name>".
   - Address the contact person politely if known (e.g., "Good day Ms. Santos," or "Good day sir Kean,"), otherwise use "Good day Hiring Team,".
   - Avoid robotic clichés, buzzwords, or overly long sentences. Keep it genuine and concise.

${FORMAT_GUIDE}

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

  const response = await generateWithFallback(ai, {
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
    email_body: normalizeEmailBody(parsed.email_body ?? ""),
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

${FORMAT_GUIDE}`;

  const response = await generateWithFallback(ai, {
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
    email_body: normalizeEmailBody(parsed.email_body ?? params.currentBody),
  };
}
