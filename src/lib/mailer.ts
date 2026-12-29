import nodemailer from "nodemailer";

export interface EmailAttachmentPayload {
  filename: string;
  content: Buffer;
  contentType?: string;
}

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function textToCleanHtml(body: string) {
  const normalized = body
    .replace(/\r\n/g, "\n")
    .replace(/\\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const escaped = escapeHtml(normalized);
  const linked = escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#1155cc;text-decoration:underline;">$1</a>'
  );
  const paragraphs = linked
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px 0;line-height:1.5;">${p.replace(/\n/g, "<br/>")}</p>`
    )
    .join("");

  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222222;">${paragraphs}</div>`;
}

export async function sendViaGmailSmtp(params: {
  to: string;
  subject: string;
  body: string;
  senderName?: string;
  attachments?: EmailAttachmentPayload[];
}) {
  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

  if (!gmailUser || !gmailAppPassword) {
    throw new Error(
      "Gmail SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in .env.local or Vercel Environment Variables."
    );
  }

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: gmailUser,
      pass: gmailAppPassword,
    },
  });

  const fromHeader = params.senderName?.trim()
    ? `"${params.senderName.trim().replace(/"/g, "")}" <${gmailUser}>`
    : gmailUser;

  const info = await transporter.sendMail({
    from: fromHeader,
    to: params.to.trim(),
    subject: params.subject.trim(),
    text: params.body,
    html: textToCleanHtml(params.body),
    attachments: (params.attachments ?? []).map((att) => ({
      filename: att.filename,
      content: att.content,
      contentType: att.contentType,
    })),
  });

  return { messageId: info.messageId };
}
