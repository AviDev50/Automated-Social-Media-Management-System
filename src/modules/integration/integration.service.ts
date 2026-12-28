import { IntegrationProvider, IntegrationStatus, Prisma } from "@prisma/client";
import prisma from "../../config/db.js";
import { decryptJson, encryptJson, maskSecret } from "../../utils/crypto.js";
import { AppError } from "../../utils/error.js";

export type CloudinaryCredentials = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folderPrefix?: string;
};

export type MetaCredentials = {
  appId: string;
  appSecret: string;
};

export type LinkedInCredentials = {
  clientId: string;
  clientSecret: string;
};

type VerifyResult = {
  status: IntegrationStatus;
  verifiedAt: Date | null;
  message: string;
};

const PROVIDERS: IntegrationProvider[] = ["CLOUDINARY", "META", "LINKEDIN"];
const REQUEST_TIMEOUT_MS = 8000;

async function fetchWithTimeout(url: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function verifyCloudinary(creds: CloudinaryCredentials): Promise<VerifyResult> {
  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(creds.cloudName)}/ping`;
  const auth = Buffer.from(`${creds.apiKey}:${creds.apiSecret}`).toString("base64");
  const res = await fetchWithTimeout(url, { headers: { Authorization: `Basic ${auth}` } });

  if (!res.ok) {
    throw new AppError(400, "Invalid Cloudinary credentials. Please verify cloudName, apiKey, and apiSecret.");
  }

  return { status: "ACTIVE", verifiedAt: new Date(), message: "Cloudinary credentials verified" };
}

async function verifyMeta(creds: MetaCredentials): Promise<VerifyResult> {
  const url = new URL("https://graph.facebook.com/oauth/access_token");
  url.searchParams.set("client_id", creds.appId);
  url.searchParams.set("client_secret", creds.appSecret);
  url.searchParams.set("grant_type", "client_credentials");

  const res = await fetchWithTimeout(url.toString());
  if (!res.ok) {
    throw new AppError(400, "Invalid Meta App credentials. Please verify appId and appSecret.");
  }

  return { status: "ACTIVE", verifiedAt: new Date(), message: "Meta App credentials verified" };
}

async function verifyLinkedIn(): Promise<VerifyResult> {
  // Standard LinkedIn Share apps cannot validate client_credentials without an OAuth handshake
  return {
    status: "PENDING",
    verifiedAt: null,
    message: "LinkedIn App credentials saved. Full verification happens during OAuth account connect.",
  };
}

function safeNetworkError(provider: IntegrationProvider, error: unknown): never {
  if (error instanceof AppError) throw error;
  throw new AppError(502, `Could not reach ${provider} to verify credentials. Please try again.`);
}

async function saveIntegration(
  organizationId: string,
  userId: string,
  provider: IntegrationProvider,
  credentials: object,
  metadata: Prisma.InputJsonValue,
  verify: VerifyResult,
) {
  const record = await prisma.organizationIntegration.upsert({
    where: { organizationId_provider: { organizationId, provider } },
    create: {
      organizationId,
      provider,
      credentialsEncrypted: encryptJson(credentials),
      metadata,
      status: verify.status,
      lastVerifiedAt: verify.verifiedAt,
      lastError: null,
      updatedById: userId,
    },
    update: {
      credentialsEncrypted: encryptJson(credentials),
      metadata,
      status: verify.status,
      lastVerifiedAt: verify.verifiedAt,
      lastError: null,
      updatedById: userId,
    },
    select: {
      provider: true,
      status: true,
      metadata: true,
      lastVerifiedAt: true,
      lastError: true,
      updatedAt: true,
    },
  });

  return { ...record, isConfigured: true, message: verify.message };
}

export async function listIntegrationsService(organizationId: string) {
  const rows = await prisma.organizationIntegration.findMany({
    where: { organizationId },
    select: {
      provider: true,
      status: true,
      metadata: true,
      lastVerifiedAt: true,
      lastError: true,
      updatedAt: true,
    },
  });

  const byProvider = new Map(rows.map((row) => [row.provider, row]));
  return PROVIDERS.map((provider) => {
    const row = byProvider.get(provider);
    if (!row) {
      return {
        provider,
        isConfigured: false,
        status: null,
        metadata: null,
        lastVerifiedAt: null,
        lastError: null,
        updatedAt: null,
      };
    }
    return { ...row, isConfigured: true };
  });
}

export async function upsertCloudinaryService(
  organizationId: string,
  userId: string,
  creds: CloudinaryCredentials,
) {
  const normalized: CloudinaryCredentials = {
    cloudName: creds.cloudName.trim(),
    apiKey: creds.apiKey.trim(),
    apiSecret: creds.apiSecret.trim(),
    folderPrefix: creds.folderPrefix?.trim() || undefined,
  };

  let verify: VerifyResult;
  try {
    verify = await verifyCloudinary(normalized);
  } catch (error) {
    safeNetworkError("CLOUDINARY", error);
  }

  return saveIntegration(
    organizationId,
    userId,
    "CLOUDINARY",
    normalized,
    {
      cloudName: normalized.cloudName,
      apiKeyMasked: maskSecret(normalized.apiKey),
      apiSecretMasked: maskSecret(normalized.apiSecret),
      folderPrefix: normalized.folderPrefix ?? null,
    },
    verify,
  );
}

export async function upsertMetaService(organizationId: string, userId: string, creds: MetaCredentials) {
  const normalized: MetaCredentials = {
    appId: creds.appId.trim(),
    appSecret: creds.appSecret.trim(),
  };

  let verify: VerifyResult;
  try {
    verify = await verifyMeta(normalized);
  } catch (error) {
    safeNetworkError("META", error);
  }

  return saveIntegration(
    organizationId,
    userId,
    "META",
    normalized,
    {
      appIdMasked: maskSecret(normalized.appId),
      appSecretMasked: maskSecret(normalized.appSecret),
    },
    verify,
  );
}

export async function upsertLinkedInService(
  organizationId: string,
  userId: string,
  creds: LinkedInCredentials,
) {
  const normalized: LinkedInCredentials = {
    clientId: creds.clientId.trim(),
    clientSecret: creds.clientSecret.trim(),
  };

  const verify = await verifyLinkedIn();

  return saveIntegration(
    organizationId,
    userId,
    "LINKEDIN",
    normalized,
    {
      clientIdMasked: maskSecret(normalized.clientId),
      clientSecretMasked: maskSecret(normalized.clientSecret),
    },
    verify,
  );
}

export async function verifyIntegrationService(organizationId: string, provider: IntegrationProvider) {
  const row = await prisma.organizationIntegration.findUnique({
    where: { organizationId_provider: { organizationId, provider } },
  });
  if (!row) throw new AppError(404, `${provider} integration is not configured`);

  let verify: VerifyResult;
  try {
    if (provider === "CLOUDINARY") {
      verify = await verifyCloudinary(decryptJson<CloudinaryCredentials>(row.credentialsEncrypted));
    } else if (provider === "META") {
      verify = await verifyMeta(decryptJson<MetaCredentials>(row.credentialsEncrypted));
    } else {
      verify = await verifyLinkedIn();
    }
  } catch (error) {
    if (error instanceof AppError && error.status === 400) {
      await prisma.organizationIntegration.update({
        where: { id: row.id },
        data: { status: "INVALID", lastError: error.message },
      });
    }
    safeNetworkError(provider, error);
  }

  const updated = await prisma.organizationIntegration.update({
    where: { id: row.id },
    data: {
      status: verify.status,
      lastVerifiedAt: verify.verifiedAt ?? row.lastVerifiedAt,
      lastError: null,
    },
    select: {
      provider: true,
      status: true,
      metadata: true,
      lastVerifiedAt: true,
      lastError: true,
      updatedAt: true,
    },
  });

  return { ...updated, isConfigured: true, message: verify.message };
}

export async function deleteIntegrationService(organizationId: string, provider: IntegrationProvider) {
  const { count } = await prisma.organizationIntegration.deleteMany({
    where: { organizationId, provider },
  });
  if (count === 0) throw new AppError(404, `${provider} integration is not configured`);
}

export async function getDecryptedIntegration<T>(organizationId: string, provider: IntegrationProvider): Promise<T> {
  const row = await prisma.organizationIntegration.findUnique({
    where: { organizationId_provider: { organizationId, provider } },
  });
  if (!row) throw new AppError(404, `${provider} integration is not configured`);
  if (row.status === "INVALID") {
    throw new AppError(400, `${provider} credentials are invalid. Please update them in Integrations.`);
  }
  return decryptJson<T>(row.credentialsEncrypted);
}
