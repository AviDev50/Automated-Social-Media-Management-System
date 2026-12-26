import { createHash } from "crypto";
import prisma from "../../config/db.js";
import { AppError } from "../../utils/error.js";
import {
  CloudinaryCredentials,
  getDecryptedIntegration,
} from "../integration/integration.service.js";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/quicktime",
  "video/webm",
]);

function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string) {
  const serialized = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(`${serialized}${apiSecret}`).digest("hex");
}

function serializeMedia(row: {
  id: string;
  organizationId: string;
  provider: string;
  providerAssetId: string | null;
  url: string;
  mimeType: string;
  sizeBytes: bigint | null;
  durationSeconds: number | null;
  createdById: string;
}) {
  return {
    ...row,
    sizeBytes: row.sizeBytes !== null ? Number(row.sizeBytes) : null,
  };
}

export async function createUploadSignatureService(
  organizationId: string,
  resourceType: "image" | "video",
) {
  const creds = await getDecryptedIntegration<CloudinaryCredentials>(organizationId, "CLOUDINARY");
  const timestamp = Math.floor(Date.now() / 1000);
  const baseFolder = (creds.folderPrefix || "smms").replace(/^\/+|\/+$/g, "");
  const folder = `${baseFolder}/${organizationId}/${resourceType}s`;

  const signature = signCloudinaryParams({ folder, timestamp }, creds.apiSecret);

  return {
    cloudName: creds.cloudName,
    apiKey: creds.apiKey,
    timestamp,
    folder,
    resourceType,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/${resourceType}/upload`,
  };
}

export async function registerMediaService(
  organizationId: string,
  userId: string,
  input: {
    providerAssetId: string;
    url: string;
    mimeType: string;
    sizeBytes?: number;
    durationSeconds?: number;
  },
) {
  if (!ALLOWED_MIME_TYPES.has(input.mimeType)) {
    throw new AppError(400, "Unsupported media mime type");
  }

  const creds = await getDecryptedIntegration<CloudinaryCredentials>(organizationId, "CLOUDINARY");
  const expectedPrefix = `https://res.cloudinary.com/${creds.cloudName}/`;
  if (!input.url.startsWith(expectedPrefix)) {
    throw new AppError(400, "Media URL does not belong to your configured Cloudinary account");
  }

  const row = await prisma.media.create({
    data: {
      organizationId,
      provider: "CLOUDINARY",
      providerAssetId: input.providerAssetId,
      url: input.url,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes !== undefined ? BigInt(input.sizeBytes) : null,
      durationSeconds: input.durationSeconds ?? null,
      createdById: userId,
    },
  });

  return serializeMedia(row);
}

export async function listMediaService(organizationId: string) {
  const rows = await prisma.media.findMany({
    where: { organizationId },
    orderBy: { id: "desc" },
  });
  return rows.map(serializeMedia);
}

export async function deleteMediaService(organizationId: string, mediaId: string) {
  const media = await prisma.media.findFirst({
    where: { id: mediaId, organizationId },
    include: { _count: { select: { posts: true } } },
  });
  if (!media) throw new AppError(404, "Media not found");
  if (media._count.posts > 0) {
    throw new AppError(409, "Media is attached to a post and cannot be deleted");
  }

  // Best-effort delete from customer's Cloudinary account if asset id exists
  if (media.providerAssetId) {
    try {
      const creds = await getDecryptedIntegration<CloudinaryCredentials>(organizationId, "CLOUDINARY");
      const resourceType = media.mimeType.startsWith("video/") ? "video" : "image";
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = signCloudinaryParams(
        { public_id: media.providerAssetId, timestamp },
        creds.apiSecret,
      );

      const body = new URLSearchParams({
        public_id: media.providerAssetId,
        api_key: creds.apiKey,
        timestamp: String(timestamp),
        signature,
      });

      await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/${resourceType}/destroy`,
        {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        },
      );
    } catch {
      // Do not block DB cleanup if external asset was already removed
    }
  }

  await prisma.media.delete({ where: { id: media.id } });
}
