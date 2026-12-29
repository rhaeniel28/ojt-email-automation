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
  const escaped = escapeHtml(body);
  const linked = escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#2d5a27;text-decoration:underline;">$1</a>'
  );
  const paragraphs = linked
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px 0;">${p.replace(/\n/g, "<br/>")}</p>`)
    .join("");

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14.5px;line-height:1.65;color:#1a1a1a;">${paragraphs}</div>`;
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
