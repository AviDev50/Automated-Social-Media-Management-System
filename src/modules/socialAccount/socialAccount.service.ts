import { createHash, randomBytes } from "crypto";
import { Platform } from "@prisma/client";
import prisma from "../../config/db.js";
import { env } from "../../config/env.js";
import { encryptSecret } from "../../utils/crypto.js";
import { AppError } from "../../utils/error.js";
import {
  getDecryptedIntegration,
  LinkedInCredentials,
  MetaCredentials,
} from "../integration/integration.service.js";

export type OAuthClientType = "web" | "mobile";

const STATE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

export function getClientTypeFromState(rawState: unknown): OAuthClientType {
  return typeof rawState === "string" && rawState.startsWith("m.") ? "mobile" : "web";
}

const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
].join(",");

const LINKEDIN_SCOPES = ["openid", "profile", "w_member_social"].join(" ");

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

function getMetaRedirectUri() {
  return `${env.APP_BASE_URL.replace(/\/$/, "")}/api/v1/customer/social-accounts/meta/callback`;
}

function getLinkedInRedirectUri() {
  return `${env.APP_BASE_URL.replace(/\/$/, "")}/api/v1/customer/social-accounts/linkedin/callback`;
}

async function fetchJsonWithTimeout<T>(url: string, init?: RequestInit, provider = "OAuth provider"): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => ({}))) as T & { error?: unknown; error_description?: string };
    if (!res.ok) {
      throw new AppError(400, `${provider} rejected the request. Please verify app permissions and try again.`);
    }
    return data;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(502, `Could not reach ${provider}. Please try again.`);
  } finally {
    clearTimeout(timer);
  }
}

async function createOAuthState(
  userId: string,
  organizationId: string,
  platform: Platform,
  clientType: OAuthClientType = "web",
) {
  const prefix = clientType === "mobile" ? "m." : "w.";
  const rawState = `${prefix}${randomBytes(32).toString("base64url")}`;
  await prisma.oAuthState.create({
    data: {
      stateHash: sha256(rawState),
      userId,
      organizationId,
      platform,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });
  return rawState;
}

async function consumeOAuthState(rawState: string, expectedPlatform: Platform) {
  const stateHash = sha256(rawState);
  const existing = await prisma.oAuthState.findUnique({ where: { stateHash } });
  if (!existing || existing.platform !== expectedPlatform || existing.expiresAt <= new Date()) {
    throw new AppError(400, "Invalid or expired OAuth state. Please try connecting again.");
  }

  // Atomic delete so the same callback state cannot be replayed
  const { count } = await prisma.oAuthState.deleteMany({
    where: { stateHash, expiresAt: { gt: new Date() } },
  });
  if (count !== 1) {
    throw new AppError(400, "Invalid or expired OAuth state. Please try connecting again.");
  }

  return existing;
}

export function getRedirectUrisService() {
  return {
    meta: getMetaRedirectUri(),
    linkedin: getLinkedInRedirectUri(),
  };
}

export async function listSocialAccountsService(organizationId: string) {
  return prisma.socialAccount.findMany({
    where: { organizationId },
    select: {
      id: true,
      platform: true,
      accountType: true,
      externalAccountId: true,
      displayName: true,
      tokenExpiresAt: true,
      scopes: true,
      isActive: true,
    },
    orderBy: [{ platform: "asc" }, { displayName: "asc" }],
  });
}

export async function disconnectSocialAccountService(organizationId: string, id: string) {
  const { count } = await prisma.socialAccount.updateMany({
    where: { id, organizationId },
    data: { isActive: false },
  });
  if (count === 0) throw new AppError(404, "Social account not found");
}

export async function initiateMetaConnectService(
  userId: string,
  organizationId: string,
  clientType: OAuthClientType = "web",
) {
  const creds = await getDecryptedIntegration<MetaCredentials>(organizationId, "META");
  const state = await createOAuthState(userId, organizationId, "FACEBOOK", clientType);
  const redirectUri = getMetaRedirectUri();

  const url = new URL(`https://www.facebook.com/${env.META_GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set("client_id", creds.appId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", META_SCOPES);
  url.searchParams.set("response_type", "code");

  return { authorizeUrl: url.toString(), redirectUri };
}

type MetaTokenResponse = {
  access_token: string;
  expires_in?: number;
};

type MetaPage = {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: {
    id: string;
    username?: string;
    name?: string;
  };
};

export async function handleMetaCallbackService(code: string, rawState: string) {
  const oauthState = await consumeOAuthState(rawState, "FACEBOOK");
  const { organizationId, userId } = oauthState;
  const creds = await getDecryptedIntegration<MetaCredentials>(organizationId, "META");
  const redirectUri = getMetaRedirectUri();

  // 1) Exchange code for short-lived user token
  const shortTokenUrl = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION}/oauth/access_token`);
  shortTokenUrl.searchParams.set("client_id", creds.appId);
  shortTokenUrl.searchParams.set("client_secret", creds.appSecret);
  shortTokenUrl.searchParams.set("redirect_uri", redirectUri);
  shortTokenUrl.searchParams.set("code", code);
  const shortToken = await fetchJsonWithTimeout<MetaTokenResponse>(shortTokenUrl.toString(), undefined, "Meta");

  // 2) Exchange short-lived token for long-lived token
  const longTokenUrl = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION}/oauth/access_token`);
  longTokenUrl.searchParams.set("grant_type", "fb_exchange_token");
  longTokenUrl.searchParams.set("client_id", creds.appId);
  longTokenUrl.searchParams.set("client_secret", creds.appSecret);
  longTokenUrl.searchParams.set("fb_exchange_token", shortToken.access_token);
  const longToken = await fetchJsonWithTimeout<MetaTokenResponse>(longTokenUrl.toString(), undefined, "Meta");

  const tokenExpiresAt = longToken.expires_in ? new Date(Date.now() + longToken.expires_in * 1000) : null;

  // 3) Fetch Facebook Pages and linked Instagram Business accounts
  const pagesUrl = new URL(`https://graph.facebook.com/${env.META_GRAPH_VERSION}/me/accounts`);
  pagesUrl.searchParams.set("fields", "id,name,access_token,instagram_business_account{id,username,name}");
  pagesUrl.searchParams.set("access_token", longToken.access_token);
  const pagesResp = await fetchJsonWithTimeout<{ data?: MetaPage[] }>(pagesUrl.toString(), undefined, "Meta");

  const pages = pagesResp.data ?? [];
  if (pages.length === 0) {
    throw new AppError(400, "No Facebook Pages found for this account.");
  }

  let connectedCount = 0;
  for (const page of pages) {
    const encryptedPageToken = encryptSecret(page.access_token);

    await prisma.socialAccount.upsert({
      where: {
        organizationId_platform_externalAccountId: {
          organizationId,
          platform: "FACEBOOK",
          externalAccountId: page.id,
        },
      },
      create: {
        organizationId,
        platform: "FACEBOOK",
        accountType: "PAGE",
        externalAccountId: page.id,
        displayName: page.name,
        accessTokenEncrypted: encryptedPageToken,
        tokenExpiresAt,
        scopes: META_SCOPES,
        isActive: true,
        connectedById: userId,
      },
      update: {
        displayName: page.name,
        accessTokenEncrypted: encryptedPageToken,
        tokenExpiresAt,
        scopes: META_SCOPES,
        isActive: true,
        connectedById: userId,
      },
    });
    connectedCount += 1;

    const ig = page.instagram_business_account;
    if (ig?.id) {
      const igDisplayName = ig.username ? `@${ig.username}` : ig.name ?? ig.id;
      await prisma.socialAccount.upsert({
        where: {
          organizationId_platform_externalAccountId: {
            organizationId,
            platform: "INSTAGRAM",
            externalAccountId: ig.id,
          },
        },
        create: {
          organizationId,
          platform: "INSTAGRAM",
          accountType: "BUSINESS",
          externalAccountId: ig.id,
          displayName: igDisplayName,
          accessTokenEncrypted: encryptedPageToken,
          tokenExpiresAt,
          scopes: META_SCOPES,
          isActive: true,
          connectedById: userId,
        },
        update: {
          displayName: igDisplayName,
          accessTokenEncrypted: encryptedPageToken,
          tokenExpiresAt,
          scopes: META_SCOPES,
          isActive: true,
          connectedById: userId,
        },
      });
      connectedCount += 1;
    }
  }

  await prisma.organizationIntegration.update({
    where: { organizationId_provider: { organizationId, provider: "META" } },
    data: { status: "ACTIVE", lastVerifiedAt: new Date(), lastError: null },
  });

  return { connectedCount };
}

export async function initiateLinkedInConnectService(
  userId: string,
  organizationId: string,
  clientType: OAuthClientType = "web",
) {
  const creds = await getDecryptedIntegration<LinkedInCredentials>(organizationId, "LINKEDIN");
  const state = await createOAuthState(userId, organizationId, "LINKEDIN", clientType);
  const redirectUri = getLinkedInRedirectUri();

  const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", creds.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", LINKEDIN_SCOPES);

  return { authorizeUrl: url.toString(), redirectUri };
}

type LinkedInTokenResponse = {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
};

type LinkedInUserInfo = {
  sub: string;
  name?: string;
};

export async function handleLinkedInCallbackService(code: string, rawState: string) {
  const oauthState = await consumeOAuthState(rawState, "LINKEDIN");
  const { organizationId, userId } = oauthState;
  const creds = await getDecryptedIntegration<LinkedInCredentials>(organizationId, "LINKEDIN");
  const redirectUri = getLinkedInRedirectUri();

  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
  });

  const token = await fetchJsonWithTimeout<LinkedInTokenResponse>(
    "https://www.linkedin.com/oauth/v2/accessToken",
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    },
    "LinkedIn",
  );

  const profile = await fetchJsonWithTimeout<LinkedInUserInfo>(
    "https://api.linkedin.com/v2/userinfo",
    { headers: { Authorization: `Bearer ${token.access_token}` } },
    "LinkedIn",
  );

  if (!profile.sub) {
    throw new AppError(400, "Could not retrieve LinkedIn profile identifier.");
  }

  const tokenExpiresAt = token.expires_in ? new Date(Date.now() + token.expires_in * 1000) : null;
  const displayName = profile.name || "LinkedIn Profile";

  await prisma.socialAccount.upsert({
    where: {
      organizationId_platform_externalAccountId: {
        organizationId,
        platform: "LINKEDIN",
        externalAccountId: profile.sub,
      },
    },
    create: {
      organizationId,
      platform: "LINKEDIN",
      accountType: "PERSON",
      externalAccountId: profile.sub,
      displayName,
      accessTokenEncrypted: encryptSecret(token.access_token),
      refreshTokenEncrypted: token.refresh_token ? encryptSecret(token.refresh_token) : null,
      tokenExpiresAt,
      scopes: token.scope ?? LINKEDIN_SCOPES,
      isActive: true,
      connectedById: userId,
    },
    update: {
      displayName,
      accessTokenEncrypted: encryptSecret(token.access_token),
      refreshTokenEncrypted: token.refresh_token ? encryptSecret(token.refresh_token) : null,
      tokenExpiresAt,
      scopes: token.scope ?? LINKEDIN_SCOPES,
      isActive: true,
      connectedById: userId,
    },
  });

  await prisma.organizationIntegration.update({
    where: { organizationId_provider: { organizationId, provider: "LINKEDIN" } },
    data: { status: "ACTIVE", lastVerifiedAt: new Date(), lastError: null },
  });

  return { connectedCount: 1 };
}
