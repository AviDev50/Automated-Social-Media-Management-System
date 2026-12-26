import { Platform } from "@prisma/client";
import { publishToFacebook } from "./facebook.publisher.js";
import { publishToInstagram } from "./instagram.publisher.js";
import { publishToLinkedIn } from "./linkedin.publisher.js";
import { PublishInput, PublishResult } from "./types.js";

export async function publishForPlatform(platform: Platform, input: PublishInput): Promise<PublishResult> {
  switch (platform) {
    case "FACEBOOK":
      return publishToFacebook(input);
    case "INSTAGRAM":
      return publishToInstagram(input);
    case "LINKEDIN":
      return publishToLinkedIn(input);
  }
}
