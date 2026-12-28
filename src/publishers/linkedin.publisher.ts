import { fetchWithTimeout, isRetryableHttpStatus, PublishError, PublishInput, PublishResult } from "./types.js";

const LINKEDIN_HEADERS = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  "Content-Type": "application/json",
  "X-Restli-Protocol-Version": "2.0.0",
});

async function uploadMediaToLinkedIn(
  ownerUrn: string,
  accessToken: string,
  mediaUrl: string,
  isVideo: boolean,
): Promise<string> {
  const recipe = isVideo
    ? "urn:li:digitalmediaRecipe:feedshare-video"
    : "urn:li:digitalmediaRecipe:feedshare-image";

  const registerRes = await fetchWithTimeout("https://api.linkedin.com/v2/assets?action=registerUpload", {
    method: "POST",
    headers: LINKEDIN_HEADERS(accessToken),
    body: JSON.stringify({
      registerUploadRequest: {
        recipes: [recipe],
        owner: ownerUrn,
        serviceRelationships: [
          {
            relationshipType: "OWNER",
            identifier: "urn:li:userGeneratedContent",
          },
        ],
      },
    }),
  });

  const registerData = (await registerRes.json().catch(() => ({}))) as {
    value?: {
      asset?: string;
      uploadMechanism?: {
        "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"?: {
          uploadUrl?: string;
        };
      };
    };
    message?: string;
  };

  if (!registerRes.ok) {
    throw new PublishError(
      registerData.message || `LinkedIn upload register failed (${registerRes.status})`,
      isRetryableHttpStatus(registerRes.status),
      String(registerRes.status),
    );
  }

  const asset = registerData.value?.asset;
  const uploadUrl =
    registerData.value?.uploadMechanism?.["com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"]
      ?.uploadUrl;
  if (!asset || !uploadUrl) {
    throw new PublishError("LinkedIn did not return upload URL or asset URN", false);
  }

  const fileRes = await fetchWithTimeout(mediaUrl, undefined, 60_000);
  if (!fileRes.ok) {
    throw new PublishError("Could not download media from Cloudinary for LinkedIn upload", true);
  }
  const buffer = Buffer.from(await fileRes.arrayBuffer());

  const putRes = await fetchWithTimeout(
    uploadUrl,
    {
      method: "PUT",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: buffer,
    },
    60_000,
  );
  if (!putRes.ok) {
    throw new PublishError(
      `LinkedIn media binary upload failed (${putRes.status})`,
      isRetryableHttpStatus(putRes.status),
      String(putRes.status),
    );
  }

  return asset;
}

export async function publishToLinkedIn(input: PublishInput): Promise<PublishResult> {
  const { externalAccountId, accessToken, text, media } = input;
  const authorUrn = externalAccountId.startsWith("urn:")
    ? externalAccountId
    : `urn:li:person:${externalAccountId}`;

  let shareMediaCategory: "NONE" | "IMAGE" | "VIDEO" = "NONE";
  const mediaEntries: Array<{ status: "READY"; media: string }> = [];

  if (media.length > 0) {
    const firstIsVideo = media[0].mimeType.startsWith("video/");
    shareMediaCategory = firstIsVideo ? "VIDEO" : "IMAGE";
    const itemsToUpload = firstIsVideo ? [media[0]] : media.filter((m) => m.mimeType.startsWith("image/")).slice(0, 9);

    for (const item of itemsToUpload) {
      const asset = await uploadMediaToLinkedIn(authorUrn, accessToken, item.url, firstIsVideo);
      mediaEntries.push({ status: "READY", media: asset });
    }
  }

  const res = await fetchWithTimeout("https://api.linkedin.com/v2/ugcPosts", {
    method: "POST",
    headers: LINKEDIN_HEADERS(accessToken),
    body: JSON.stringify({
      author: authorUrn,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text },
          shareMediaCategory,
          ...(mediaEntries.length > 0 ? { media: mediaEntries } : {}),
        },
      },
      visibility: {
        "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) {
    throw new PublishError(
      data.message || `LinkedIn publish failed (${res.status})`,
      isRetryableHttpStatus(res.status),
      String(res.status),
    );
  }

  return { externalPostId: data.id || res.headers.get("x-restli-id") || "" };
}
