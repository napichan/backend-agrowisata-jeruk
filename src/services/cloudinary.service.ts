import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { v2 as cloudinary } from "cloudinary";

export type CloudinaryResourceType = "image" | "raw";

const CLOUDINARY_PREFIX = "cloudinary://";

function getConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() || "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() || "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() || "";
  const folder =
    process.env.CLOUDINARY_FOLDER?.trim() || "agrowisata-jeruk/payments";

  return { cloudName, apiKey, apiSecret, folder };
}

export function isCloudinaryConfigured(): boolean {
  if (process.env.CLOUDINARY_URL?.trim()) return true;
  const { cloudName, apiKey, apiSecret } = getConfig();
  return Boolean(cloudName && apiKey && apiSecret);
}

function ensureConfigured() {
  const { cloudName, apiKey, apiSecret } = getConfig();
  if (cloudName && apiKey && apiSecret) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
  } else {
    cloudinary.config({ secure: true });
  }
}

export function isCloudinaryProofPath(proofPath: string): boolean {
  return proofPath.startsWith(CLOUDINARY_PREFIX);
}

export function parseCloudinaryProofPath(proofPath: string): {
  resourceType: CloudinaryResourceType;
  publicId: string;
} | null {
  if (!isCloudinaryProofPath(proofPath)) return null;

  const rest = proofPath.slice(CLOUDINARY_PREFIX.length);
  const slashIndex = rest.indexOf("/");
  if (slashIndex <= 0) return null;

  const resourceType = rest.slice(0, slashIndex);
  const publicId = rest.slice(slashIndex + 1).trim();

  if (
    (resourceType !== "image" && resourceType !== "raw") ||
    !publicId ||
    publicId.includes("..")
  ) {
    return null;
  }

  return { resourceType, publicId };
}

/**
 * Mengunggah berkas bukti pembayaran ke Cloudinary dengan mode `authenticated`
 * agar tidak bisa diakses secara publik tanpa URL bertanda tangan server.
 */
export async function uploadPaymentProofToCloudinary(
  filePath: string,
  options: { bookingId: number; mimetype: string },
): Promise<{ proofPath: string; secureUrl: string }> {
  ensureConfigured();
  const { folder } = getConfig();
  const resourceType: CloudinaryResourceType =
    options.mimetype === "application/pdf" ? "raw" : "image";
  const unique = randomBytes(6).toString("hex");
  const publicId = `booking-${options.bookingId}-${Date.now()}-${unique}`;

  const result = await cloudinary.uploader.upload(filePath, {
    folder,
    public_id: publicId,
    resource_type: resourceType,
    type: "authenticated",
    overwrite: false,
  });

  await fs.promises.unlink(filePath).catch(() => {});

  return {
    proofPath: `${CLOUDINARY_PREFIX}${resourceType}/${result.public_id}`,
    secureUrl: result.secure_url,
  };
}

/**
 * Menghasilkan URL bertanda tangan sementara untuk diambil oleh server backend
 * saat admin yang sudah terautentikasi meminta slip pembayaran.
 */
export function getSignedCloudinaryUrl(proofPath: string): string | null {
  const parsed = parseCloudinaryProofPath(proofPath);
  if (!parsed || !isCloudinaryConfigured()) return null;

  ensureConfigured();

  return cloudinary.url(parsed.publicId, {
    resource_type: parsed.resourceType,
    type: "authenticated",
    sign_url: true,
    secure: true,
  });
}

export async function deleteCloudinaryAsset(proofPath: string): Promise<void> {
  const parsed = parseCloudinaryProofPath(proofPath);
  if (!parsed || !isCloudinaryConfigured()) return;

  ensureConfigured();
  await cloudinary.uploader
    .destroy(parsed.publicId, {
      resource_type: parsed.resourceType,
      type: "authenticated",
    })
    .catch(() => {});
}
