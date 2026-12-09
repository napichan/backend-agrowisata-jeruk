import "dotenv/config";
import dns from "node:dns";
import nodemailer from "nodemailer";

const RESEND_API_URL = "https://api.resend.com/emails";
const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const DEFAULT_FROM = "Agro Wisata Jeruk <onboarding@resend.dev>";

export class ResendNotConfiguredError extends Error {
  constructor() {
    super(
      "Layanan email OTP belum dikonfigurasi (isi BREVO_API_KEY, SMTP_USER/SMTP_PASS, atau RESEND_API_KEY).",
    );
    this.name = "ResendNotConfiguredError";
  }
}

export class ResendRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ResendRequestError";
  }
}

type ResendErrorResponse = {
  name?: string;
  message?: string;
  statusCode?: number;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildOtpHtml(input: {
  name: string;
  otp: string;
  expiresInMinutes: number;
}): string {
  const safeName = escapeHtml(input.name);
  const safeOtp = escapeHtml(input.otp);

  return `<!DOCTYPE html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Kode Verifikasi OTP - Agro Wisata Jeruk Selorejo</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f9fafb;font-family:Arial,Helvetica,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background-color:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;">
            <tr>
              <td style="background-color:#f97316;padding:24px;text-align:center;">
                <h1 style="margin:0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">
                  Agro Wisata Jeruk Selorejo
                </h1>
                <p style="margin:6px 0 0;font-size:13px;color:#ffedd5;">
                  Verifikasi Pendaftaran Akun
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 24px;">
                <p style="margin:0 0 12px;font-size:15px;line-height:1.6;">
                  Halo <strong>${safeName}</strong>,
                </p>
                <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#4b5563;">
                  Gunakan kode OTP berikut untuk menyelesaikan pendaftaran akun Anda di aplikasi Agro Wisata Petik Jeruk Selorejo:
                </p>
                <div style="margin:0 0 20px;padding:18px;background-color:#fff7ed;border:1px dashed #fdba74;border-radius:12px;text-align:center;">
                  <span style="display:inline-block;font-size:32px;font-weight:800;letter-spacing:10px;color:#ea580c;padding-left:10px;">
                    ${safeOtp}
                  </span>
                </div>
                <p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#4b5563;">
                  Kode ini berlaku selama <strong>${input.expiresInMinutes} menit</strong>.
                </p>
                <p style="margin:0;font-size:12px;line-height:1.6;color:#6b7280;">
                  Demi keamanan, jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa mendaftar akun, abaikan email ini.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;background-color:#f9fafb;border-top:1px solid #e5e7eb;text-align:center;">
                <p style="margin:0;font-size:11px;color:#9ca3af;">
                  &copy; ${new Date().getFullYear()} Agro Wisata Petik Jeruk Selorejo, Dau, Malang
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/**
 * Mengirim email OTP pendaftaran melalui REST API Resend.
 */
export async function sendRegistrationOtpEmail(input: {
  to: string;
  name: string;
  otp: string;
  expiresInMinutes: number;
}): Promise<{ id: string }> {
  return sendOtpViaResend({
    ...input,
    subject: `Kode OTP Pendaftaran Anda: ${input.otp}`,
    text:
      `Halo ${input.name},\n\n` +
      `Kode OTP pendaftaran akun Agro Wisata Jeruk Selorejo Anda adalah: ${input.otp}\n` +
      `Kode berlaku selama ${input.expiresInMinutes} menit.\n\n` +
      `Jangan bagikan kode ini kepada siapa pun.`,
    html: buildOtpHtml(input),
  });
}

/**
 * Mengirim email OTP reset kata sandi melalui REST API Resend.
 */
export async function sendPasswordResetOtpEmail(input: {
  to: string;
  name: string;
  otp: string;
  expiresInMinutes: number;
}): Promise<{ id: string }> {
  const safeOtp = escapeHtml(input.otp);
  const safeName = escapeHtml(input.name);
  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#f7f8fa;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
      <tr>
        <td style="background:#FF7A00;padding:20px 24px;color:#ffffff;">
          <h1 style="margin:0;font-size:18px;font-weight:700;">Agro Wisata Petik Jeruk Selorejo</h1>
          <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">Reset Kata Sandi Akun</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:14px;">Halo <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#4b5563;">
            Kami menerima permintaan untuk mereset kata sandi akun Anda. Masukkan kode OTP berikut di aplikasi:
          </p>
          <div style="margin:0 0 20px;padding:16px;text-align:center;background:#fff7ed;border:1px dashed #fb923c;border-radius:12px;">
            <span style="font-size:30px;font-weight:800;letter-spacing:8px;color:#ea580c;">${safeOtp}</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;color:#4b5563;">
            Kode ini berlaku selama <strong>${input.expiresInMinutes} menit</strong>.
          </p>
          <p style="margin:0;font-size:12px;color:#6b7280;">
            Jika Anda tidak meminta reset kata sandi, abaikan email ini. Jangan bagikan kode kepada siapa pun.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return sendOtpViaResend({
    ...input,
    subject: `Kode OTP Reset Kata Sandi: ${input.otp}`,
    text:
      `Halo ${input.name},\n\n` +
      `Kode OTP reset kata sandi Agro Wisata Jeruk Selorejo Anda adalah: ${input.otp}\n` +
      `Kode berlaku selama ${input.expiresInMinutes} menit.\n\n` +
      `Jika Anda tidak meminta reset kata sandi, abaikan email ini.`,
    html,
  });
}

async function sendOtpViaBrevoHttp(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ id: string } | null> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail =
    process.env.BREVO_SENDER_EMAIL?.trim() || process.env.SMTP_USER?.trim();

  if (!apiKey || !senderEmail) {
    return null;
  }

  const senderName =
    process.env.BREVO_SENDER_NAME?.trim() || "Agro Wisata Jeruk";

  let res: Response;
  try {
    res = await fetch(BREVO_API_URL, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: input.to }],
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("Gagal menghubungi Brevo HTTPS API:", error);
    throw new ResendRequestError("Gagal menghubungi layanan email OTP (Brevo).", 502);
  }

  const payload = (await res.json().catch(() => null)) as
    | { messageId?: string; message?: string; code?: string }
    | null;

  if (!res.ok) {
    console.error(`Brevo menolak pengiriman email (${res.status}):`, payload);
    throw new ResendRequestError(
      payload?.message ||
        "Gagal mengirim kode OTP melalui Brevo API. Pastikan BREVO_API_KEY dan BREVO_SENDER_EMAIL sudah terverifikasi.",
      502,
    );
  }

  return { id: payload?.messageId || "brevo-sent" };
}

async function sendOtpViaSmtp(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ id: string } | null> {
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "") ?? "";

  if (!smtpUser || !smtpPass) {
    return null;
  }

  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT) || 465;
  const from =
    process.env.SMTP_FROM?.trim() || `"Agro Wisata Jeruk" <${smtpUser}>`;

  // Gunakan OS DNS resolver (dns.lookup IPv4) agar tidak terkena timeout c-ares
  // pada jaringan Windows dengan DoH / WARP, sambil tetap memverifikasi sertifikat TLS `host`.
  const resolvedHost = await dns.promises
    .lookup(host, { family: 4 })
    .then((res) => res.address)
    .catch(() => host);

  const transporter = nodemailer.createTransport({
    host: resolvedHost,
    port,
    secure: port === 465,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 12_000,
    tls: {
      servername: host,
    },
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  try {
    const info = await transporter.sendMail({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });
    return { id: info.messageId || "smtp-sent" };
  } catch (error) {
    console.error("Gagal mengirim email OTP melalui SMTP:", error);
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";

    // Bila port SMTP diblokir cloud provider (mis. Railway Trial/Hobby) dan RESEND_API_KEY tersedia,
    // lanjutkan fallback ke HTTPS API.
    if (
      (code === "ETIMEDOUT" || code === "ESOCKET" || code === "ECONNREFUSED") &&
      process.env.RESEND_API_KEY?.trim()
    ) {
      console.warn(
        "Port SMTP tidak terjangkau; beralih otomatis ke Resend HTTPS API.",
      );
      return null;
    }

    if (code === "ETIMEDOUT" || code === "ESOCKET" || code === "ECONNREFUSED") {
      throw new ResendRequestError(
        "Port SMTP diblokir oleh server hosting (mis. Railway Hobby/Trial). Gunakan BREVO_API_KEY atau RESEND_API_KEY (jalur HTTPS port 443).",
        502,
      );
    }

    throw new ResendRequestError(
      "Gagal mengirim kode OTP melalui Gmail SMTP. Periksa SMTP_USER dan App Password.",
      502,
    );
  }
}

async function sendOtpViaResend(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ id: string }> {
  // 1. Prioritaskan Brevo HTTPS API (port 443) bila dikonfigurasi:
  //    Kompatibel 100% dengan Railway Trial/Hobby & gratis ke semua email tanpa domain sendiri.
  const brevoResult = await sendOtpViaBrevoHttp(input);
  if (brevoResult) {
    return brevoResult;
  }

  // 2. Gunakan Gmail SMTP bila dikonfigurasi (lokal / VPS / Railway Pro).
  const smtpResult = await sendOtpViaSmtp(input);
  if (smtpResult) {
    return smtpResult;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!apiKey) {
    throw new ResendNotConfiguredError();
  }

  const from = process.env.RESEND_FROM?.trim() || DEFAULT_FROM;

  let res: Response;

  try {
    res = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error("Gagal menghubungi layanan Resend:", error);
    throw new ResendRequestError("Gagal menghubungi layanan email OTP.", 502);
  }

  const payload = (await res.json().catch(() => null)) as
    | ({ id?: string } & ResendErrorResponse)
    | null;

  if (!res.ok || !payload?.id) {
    const detail = payload?.message ?? `HTTP ${res.status}`;
    console.error(`Resend menolak pengiriman email (${res.status}):`, detail);

    if (
      res.status === 403 &&
      detail.toLowerCase().includes("testing emails")
    ) {
      throw new ResendRequestError(
        "Mode uji Resend hanya dapat mengirim ke email pemilik akun Resend. Verifikasi domain di Resend untuk mengirim ke email lain.",
        502,
      );
    }

    throw new ResendRequestError(
      "Gagal mengirim kode OTP ke email. Periksa konfigurasi Resend.",
      502,
    );
  }

  return { id: payload.id };
}
