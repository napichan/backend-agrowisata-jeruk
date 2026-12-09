import "dotenv/config";

const GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

export class GoogleAuthNotConfiguredError extends Error {
  constructor() {
    super("GOOGLE_CLIENT_ID belum dikonfigurasi.");
    this.name = "GoogleAuthNotConfiguredError";
  }
}

export class GoogleAuthError extends Error {
  constructor(
    message: string,
    readonly status: number = 401,
  ) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

export type VerifiedGoogleUser = {
  sub: string;
  email: string;
  name: string;
};

type TokenInfoResponse = {
  aud?: string;
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  error_description?: string;
};

type UserInfoResponse = {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
};

function getAllowedClientIds(): string[] {
  const raw =
    process.env.GOOGLE_CLIENT_IDS ?? process.env.GOOGLE_CLIENT_ID ?? "";

  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isEmailVerified(value: unknown): boolean {
  return value === true || value === "true";
}

function isAudienceAllowed(
  info: TokenInfoResponse,
  allowedClientIds: string[],
): boolean {
  const aud = info.aud?.trim();
  const azp = info.azp?.trim();

  return (
    (Boolean(aud) && allowedClientIds.includes(aud!)) ||
    (Boolean(azp) && allowedClientIds.includes(azp!))
  );
}

async function verifyWithIdToken(
  idToken: string,
  allowedClientIds: string[],
): Promise<VerifiedGoogleUser> {
  const url = `${GOOGLE_TOKENINFO_URL}?id_token=${encodeURIComponent(idToken)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  const payload = (await res.json().catch(() => null)) as TokenInfoResponse | null;

  if (!res.ok || !payload?.email || !payload.sub) {
    throw new GoogleAuthError("Token Google tidak valid atau sudah kedaluwarsa.");
  }

  if (!isAudienceAllowed(payload, allowedClientIds)) {
    throw new GoogleAuthError("Token Google tidak cocok dengan aplikasi ini.");
  }

  if (!isEmailVerified(payload.email_verified)) {
    throw new GoogleAuthError("Email akun Google belum terverifikasi.");
  }

  const email = payload.email.trim().toLowerCase();
  const fallbackName = email.split("@")[0] || "Pengguna Google";

  return {
    sub: payload.sub,
    email,
    name: payload.name?.trim() || fallbackName,
  };
}

async function verifyWithAccessToken(
  accessToken: string,
  allowedClientIds: string[],
): Promise<VerifiedGoogleUser> {
  const tokenInfoUrl = `${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`;
  const tokenRes = await fetch(tokenInfoUrl, {
    signal: AbortSignal.timeout(10_000),
  });
  const tokenInfo = (await tokenRes
    .json()
    .catch(() => null)) as TokenInfoResponse | null;

  if (!tokenRes.ok || !tokenInfo) {
    throw new GoogleAuthError("Token akses Google tidak valid atau kedaluwarsa.");
  }

  if (!isAudienceAllowed(tokenInfo, allowedClientIds)) {
    throw new GoogleAuthError("Token akses Google tidak cocok dengan aplikasi ini.");
  }

  const userRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  const userInfo = (await userRes
    .json()
    .catch(() => null)) as UserInfoResponse | null;

  if (!userRes.ok || !userInfo?.email || !userInfo.sub) {
    throw new GoogleAuthError("Gagal mengambil profil akun Google.");
  }

  if (!isEmailVerified(userInfo.email_verified)) {
    throw new GoogleAuthError("Email akun Google belum terverifikasi.");
  }

  const email = userInfo.email.trim().toLowerCase();
  const fallbackName = email.split("@")[0] || "Pengguna Google";

  return {
    sub: userInfo.sub,
    email,
    name: userInfo.name?.trim() || fallbackName,
  };
}

/**
 * Memverifikasi token login Google (id_token atau access_token) ke server Google.
 */
export async function verifyGoogleLoginToken(input: {
  idToken?: string;
  accessToken?: string;
}): Promise<VerifiedGoogleUser> {
  const allowedClientIds = getAllowedClientIds();

  if (allowedClientIds.length === 0) {
    throw new GoogleAuthNotConfiguredError();
  }

  const idToken = input.idToken?.trim();
  const accessToken = input.accessToken?.trim();

  if (!idToken && !accessToken) {
    throw new GoogleAuthError("Token Google wajib diisi.", 400);
  }

  try {
    if (idToken) {
      return await verifyWithIdToken(idToken, allowedClientIds);
    }

    return await verifyWithAccessToken(accessToken!, allowedClientIds);
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      throw error;
    }

    console.error("Gagal memverifikasi token Google:", error);
    throw new GoogleAuthError("Gagal menghubungi layanan autentikasi Google.", 502);
  }
}
