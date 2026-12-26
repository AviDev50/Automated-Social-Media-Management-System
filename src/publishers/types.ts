export type PublishMediaItem = {
  url: string;
  mimeType: string;
};

export type PublishInput = {
  externalAccountId: string;
  accessToken: string;
  text: string;
  media: PublishMediaItem[];
};

export type PublishResult = {
  externalPostId: string;
};

export class PublishError extends Error {
  constructor(
    message: string,
    public isRetryable: boolean,
    public code?: string,
  ) {
    super(message);
  }
}

export function isRetryableHttpStatus(status: number) {
  return status === 429 || status >= 500;
}

export async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    throw new PublishError(
      error instanceof Error ? `Network error: ${error.message}` : "Network request failed",
      true,
      "NETWORK_ERROR",
    );
  } finally {
    clearTimeout(timer);
  }
}
