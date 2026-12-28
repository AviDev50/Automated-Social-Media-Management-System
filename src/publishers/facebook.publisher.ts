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
    post_id?: string;
    error?: { message?: string; code?: number };
  };
  if (!res.ok) {
    throw new PublishError(
      data.error?.message || `Facebook API error (${res.status})`,
      isRetryableHttpStatus(res.status),
      data.error?.code ? String(data.error.code) : String(res.status),
    );
  }
  return data;
}

export async function publishToFacebook(input: PublishInput): Promise<PublishResult> {
  const { externalAccountId: pageId, accessToken, text, media } = input;
  const videos = media.filter((m) => m.mimeType.startsWith("video/"));
  const images = media.filter((m) => m.mimeType.startsWith("image/"));

  if (videos.length > 0) {
    const res = await postGraph(`${pageId}/videos`, {
      file_url: videos[0].url,
      description: text,
      access_token: accessToken,
    });
    return { externalPostId: res.id || res.post_id || "" };
  }

  if (images.length === 1) {
    const res = await postGraph(`${pageId}/photos`, {
      url: images[0].url,
      caption: text,
      access_token: accessToken,
    });
    return { externalPostId: res.post_id || res.id || "" };
  }

  if (images.length > 1) {
    const attachedMedia: Array<{ media_fbid: string }> = [];
    for (const img of images) {
      const uploaded = await postGraph(`${pageId}/photos`, {
        url: img.url,
        published: false,
        access_token: accessToken,
      });
      if (uploaded.id) attachedMedia.push({ media_fbid: uploaded.id });
    }
    const res = await postGraph(`${pageId}/feed`, {
      message: text,
      attached_media: attachedMedia,
      access_token: accessToken,
    });
    return { externalPostId: res.id || "" };
  }

  const res = await postGraph(`${pageId}/feed`, {
    message: text,
    access_token: accessToken,
  });
  return { externalPostId: res.id || "" };
}
