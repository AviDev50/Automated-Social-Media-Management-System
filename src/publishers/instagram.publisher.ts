import { env } from "../config/env.js";
import { fetchWithTimeout, isRetryableHttpStatus, PublishError, PublishInput, PublishResult } from "./types.js";

function graphUrl(path: string) {
  return `https://graph.facebook.com/${env.META_GRAPH_VERSION}/${path}`;
}

async function postGraph(path: string, body: Record<string, unknown>) {
  const res = await fetchWithTimeout(graphUrl(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string; code?: number };
  };
  if (!res.ok) {
    throw new PublishError(
      data.error?.message || `Instagram API error (${res.status})`,
      isRetryableHttpStatus(res.status),
      data.error?.code ? String(data.error.code) : String(res.status),
    );
  }
  return data;
}

async function waitForContainer(containerId: string, accessToken: string) {
  const maxAttempts = 12;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const url = new URL(graphUrl(containerId));
    url.searchParams.set("fields", "status_code");
    url.searchParams.set("access_token", accessToken);
    const res = await fetchWithTimeout(url.toString());
    const data = (await res.json().catch(() => ({}))) as { status_code?: string };
    if (data.status_code === "FINISHED") return;
    if (data.status_code === "ERROR") {
      throw new PublishError("Instagram media processing failed", false, "IG_MEDIA_ERROR");
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new PublishError("Instagram media processing timed out", true, "IG_TIMEOUT");
}

export async function publishToInstagram(input: PublishInput): Promise<PublishResult> {
  const { externalAccountId: igUserId, accessToken, text, media } = input;
  if (media.length === 0) {
    throw new PublishError("Instagram requires at least one image or video", false, "IG_MEDIA_REQUIRED");
  }

  let creationId: string;

  if (media.length === 1) {
    const item = media[0];
    const isVideo = item.mimeType.startsWith("video/");
    const container = await postGraph(`${igUserId}/media`, {
      ...(isVideo
        ? { media_type: "REELS", video_url: item.url }
        : { image_url: item.url }),
      caption: text,
      access_token: accessToken,
    });
    if (!container.id) throw new PublishError("Failed to create Instagram media container", true);
    creationId = container.id;
    if (isVideo) await waitForContainer(creationId, accessToken);
  } else {
    const childIds: string[] = [];
    for (const item of media.slice(0, 10)) {
      const isVideo = item.mimeType.startsWith("video/");
      const child = await postGraph(`${igUserId}/media`, {
        ...(isVideo
          ? { media_type: "VIDEO", video_url: item.url }
          : { image_url: item.url }),
        is_carousel_item: true,
        access_token: accessToken,
      });
      if (!child.id) throw new PublishError("Failed to create Instagram carousel item", true);
      if (isVideo) await waitForContainer(child.id, accessToken);
      childIds.push(child.id);
    }

    const carousel = await postGraph(`${igUserId}/media`, {
      media_type: "CAROUSEL",
      children: childIds.join(","),
      caption: text,
      access_token: accessToken,
    });
    if (!carousel.id) throw new PublishError("Failed to create Instagram carousel container", true);
    creationId = carousel.id;
  }

  const published = await postGraph(`${igUserId}/media_publish`, {
    creation_id: creationId,
    access_token: accessToken,
  });
  return { externalPostId: published.id || creationId };
}
