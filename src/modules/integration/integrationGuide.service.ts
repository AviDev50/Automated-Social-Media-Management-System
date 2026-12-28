import PDFDocument from "pdfkit";
import { IntegrationProvider } from "@prisma/client";
import { env } from "../../config/env.js";

export type IntegrationGuide = {
  provider: IntegrationProvider;
  title: string;
  subtitle: string;
  version: string;
  lastUpdated: string;
  portalUrl: string;
  redirectUri: string | null;
  scopes: string[];
  requiredFields: Array<{ name: string; description: string }>;
  steps: Array<{ heading: string; details: string[] }>;
  notes: string[];
};

const GUIDE_VERSION = "1.0";
const GUIDE_UPDATED = "2026-12-28";

function metaRedirectUri() {
  return `${env.APP_BASE_URL.replace(/\/$/, "")}/api/v1/customer/social-accounts/meta/callback`;
}

function linkedInRedirectUri() {
  return `${env.APP_BASE_URL.replace(/\/$/, "")}/api/v1/customer/social-accounts/linkedin/callback`;
}

export function getIntegrationGuide(provider: IntegrationProvider): IntegrationGuide {
  if (provider === "CLOUDINARY") {
    return {
      provider: "CLOUDINARY",
      title: "Cloudinary Setup Guide",
      subtitle: "Connect your own Cloudinary account to store photos and videos for scheduled posts.",
      version: GUIDE_VERSION,
      lastUpdated: GUIDE_UPDATED,
      portalUrl: "https://console.cloudinary.com/",
      redirectUri: null,
      scopes: [],
      requiredFields: [
        { name: "cloudName", description: "Your unique Cloudinary Cloud Name (e.g., my-brand-cloud)." },
        { name: "apiKey", description: "API Key from your Cloudinary Product Environment." },
        { name: "apiSecret", description: "API Secret used securely by the backend to sign uploads." },
        { name: "folderPrefix (optional)", description: "Optional folder name (defaults to 'smms')." },
      ],
      steps: [
        {
          heading: "Step 1: Sign in or Create a Cloudinary Account",
          details: [
            "Open https://console.cloudinary.com/ in your browser.",
            "Log in to your business account or create a free account and verify your email.",
          ],
        },
        {
          heading: "Step 2: Locate Your API Keys",
          details: [
            "Go to Settings (gear icon) in the bottom-left sidebar.",
            "Open the 'API Keys' tab under your Product Environment.",
            "Alternatively, you can find these on the main Dashboard home page under 'Product Environment Credentials'.",
          ],
        },
        {
          heading: "Step 3: Copy Cloud Name, API Key & API Secret",
          details: [
            "Copy your Cloud Name exactly as shown (case-sensitive).",
            "Copy the API Key.",
            "Click 'Reveal' / view icon next to API Secret and copy it.",
          ],
        },
        {
          heading: "Step 4: Save & Verify in SMMS Dashboard",
          details: [
            "Open your SMMS Dashboard -> Integrations -> Cloudinary.",
            "Paste cloudName, apiKey, and apiSecret (and optional folderPrefix).",
            "Click Save. Our backend immediately verifies your keys via Cloudinary's ping API.",
            "Once status shows ACTIVE, all post photos and videos upload directly into your Cloudinary account.",
          ],
        },
      ],
      notes: [
        "Only images and videos are stored in Cloudinary. Post captions/text stay securely in the database.",
        "Never share your API Secret publicly. In our system, it is encrypted with AES-256-GCM at rest.",
        "If you regenerate your API Secret inside Cloudinary, update it in SMMS Integrations immediately.",
      ],
    };
  }

  if (provider === "META") {
    return {
      provider: "META",
      title: "Meta (Facebook & Instagram) Setup Guide",
      subtitle: "Configure your Meta Developer App to connect Facebook Pages and Instagram Business accounts.",
      version: GUIDE_VERSION,
      lastUpdated: GUIDE_UPDATED,
      portalUrl: "https://developers.facebook.com/apps/",
      redirectUri: metaRedirectUri(),
      scopes: [
        "pages_show_list",
        "pages_read_engagement",
        "pages_manage_posts",
        "instagram_basic",
        "instagram_content_publish",
      ],
      requiredFields: [
        { name: "appId", description: "Meta App ID from App Settings -> Basic." },
        { name: "appSecret", description: "Meta App Secret from App Settings -> Basic." },
      ],
      steps: [
        {
          heading: "Step 1: Verify Facebook Page & Instagram Prerequisites",
          details: [
            "Ensure you have a Facebook Page where you have Admin / Full Control access.",
            "For Instagram auto-posting, your Instagram account must be a Business or Creator account linked to that Facebook Page.",
            "Personal Instagram accounts are not supported by Meta's publishing API.",
          ],
        },
        {
          heading: "Step 2: Create a Meta Developer App",
          details: [
            "Open https://developers.facebook.com/apps/ and click 'Create App'.",
            "Choose a Business-type app (or 'Other' -> 'Business').",
            "Enter your App Name, contact email, and link your Business Portfolio if prompted.",
          ],
        },
        {
          heading: "Step 3: Add Facebook Login & Configure Redirect URI",
          details: [
            "In your App Dashboard, add the 'Facebook Login for Business' (or 'Facebook Login') product.",
            "Open Facebook Login -> Settings.",
            "Under 'Valid OAuth Redirect URIs', paste the exact Redirect URI listed on page 1 of this guide.",
            "Click 'Save Changes'.",
          ],
        },
        {
          heading: "Step 4: Enable Required Permissions",
          details: [
            "Ensure your app has access to the required permissions listed in this guide.",
            "Note: While your app is in Development Mode, only App Admins/Testers can connect and publish.",
            "To allow external users, complete Meta App Review and switch the app to Live Mode.",
          ],
        },
        {
          heading: "Step 5: Copy App ID & App Secret",
          details: [
            "Go to App Settings -> Basic in the left sidebar.",
            "Copy the 'App ID'.",
            "Click 'Show' next to 'App Secret', enter your password if asked, and copy it.",
          ],
        },
        {
          heading: "Step 6: Save Keys & Connect Accounts in SMMS",
          details: [
            "Open SMMS Dashboard -> Integrations -> Meta.",
            "Paste appId and appSecret, then save (status becomes ACTIVE after verification).",
            "Click 'Connect Facebook / Instagram' and complete the login approval in your browser.",
            "Your Facebook Pages and linked Instagram Business accounts will appear automatically.",
          ],
        },
      ],
      notes: [
        `Graph API version currently used by this platform: ${env.META_GRAPH_VERSION}.`,
        "Instagram posts require at least one image or video (text-only posts are rejected by Instagram).",
        "If you change your Meta App Secret or revoke permissions, reconnect your account from Integrations.",
      ],
    };
  }

  return {
    provider: "LINKEDIN",
    title: "LinkedIn Setup Guide",
    subtitle: "Configure your LinkedIn Developer App to schedule and publish posts to your LinkedIn profile.",
    version: GUIDE_VERSION,
    lastUpdated: GUIDE_UPDATED,
    portalUrl: "https://www.linkedin.com/developers/apps",
    redirectUri: linkedInRedirectUri(),
    scopes: ["openid", "profile", "w_member_social"],
    requiredFields: [
      { name: "clientId", description: "Client ID from the Auth tab of your LinkedIn Developer App." },
      { name: "clientSecret", description: "Primary Client Secret from the Auth tab." },
    ],
    steps: [
      {
        heading: "Step 1: Create a LinkedIn Developer App",
        details: [
          "Open https://www.linkedin.com/developers/apps and click 'Create app'.",
          "Enter App Name, select/associate your LinkedIn Company Page, upload a logo, and accept the legal terms.",
          "Click 'Create app'.",
        ],
      },
      {
        heading: "Step 2: Request Required Products",
        details: [
          "Open the 'Products' tab in your LinkedIn App dashboard.",
          "Request access to 'Share on LinkedIn' (grants w_member_social permission).",
          "Request access to 'Sign In with LinkedIn using OpenID Connect' (grants openid and profile permissions).",
          "Note: Company Page posting requires LinkedIn's separate Community Management API approval.",
        ],
      },
      {
        heading: "Step 3: Add the Authorized Redirect URL",
        details: [
          "Open the 'Auth' tab in your LinkedIn App dashboard.",
          "Under 'OAuth 2.0 settings' -> 'Authorized redirect URLs for your app', click the edit icon.",
          "Add the exact Redirect URI shown on page 1 of this guide and click 'Update'.",
        ],
      },
      {
        heading: "Step 4: Copy Client ID & Client Secret",
        details: [
          "Stay in the 'Auth' tab under 'Application credentials'.",
          "Copy your 'Client ID'.",
          "Reveal and copy your 'Primary Client Secret'.",
        ],
      },
      {
        heading: "Step 5: Save Keys & Connect LinkedIn in SMMS",
        details: [
          "Open SMMS Dashboard -> Integrations -> LinkedIn.",
          "Paste clientId and clientSecret and save. Initial status will show PENDING (this is normal for LinkedIn).",
          "Click 'Connect LinkedIn', sign in, and approve the requested permissions.",
          "After connecting, your integration status automatically switches to ACTIVE.",
        ],
      },
    ],
    notes: [
      "Full verification of LinkedIn Client ID & Secret occurs during the OAuth connect step.",
      "LinkedIn access tokens expire periodically — reconnect your account before expiry if posting fails.",
      "Never share your Client Secret publicly. It is encrypted with AES-256-GCM at rest in our database.",
    ],
  };
}

export function streamGuidePdf(guide: IntegrationGuide, stream: NodeJS.WritableStream) {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  doc.pipe(stream);

  // Header banner
  const primary = "#0F172A";
  const accent = "#2563EB";
  const muted = "#475569";
  const border = "#CBD5E1";

  doc.rect(0, 0, doc.page.width, 96).fill(primary);
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(20).text(guide.title, 48, 28);
  doc.fillColor("#CBD5E1").font("Helvetica").fontSize(10).text(guide.subtitle, 48, 56, {
    width: doc.page.width - 96,
  });

  doc.y = 114;
  doc.fillColor(muted).font("Helvetica").fontSize(9).text(
    `Provider: ${guide.provider}   |   Version: ${guide.version}   |   Last Updated: ${guide.lastUpdated}`,
    48,
  );
  doc.moveDown(0.5);
  doc.fillColor(accent).font("Helvetica-Bold").fontSize(9.5).text(`Developer Portal: ${guide.portalUrl}`, {
    link: guide.portalUrl,
    underline: true,
  });
  doc.moveDown(1);

  // Highlight Redirect URI box (if applicable)
  if (guide.redirectUri) {
    const boxY = doc.y;
    const boxWidth = doc.page.width - 96;
    doc.roundedRect(48, boxY, boxWidth, 48, 6).fillAndStroke("#EFF6FF", "#93C5FD");
    doc.fillColor("#1E3A8A").font("Helvetica-Bold").fontSize(9.5).text(
      "Exact Authorized Redirect URI (Copy & Paste into Developer App):",
      60,
      boxY + 10,
    );
    doc.fillColor("#0F172A").font("Courier").fontSize(8.5).text(guide.redirectUri, 60, boxY + 26, {
      width: boxWidth - 24,
    });
    doc.y = boxY + 62;
  }

  // Required Fields
  doc.fillColor(primary).font("Helvetica-Bold").fontSize(12).text("Required Fields to Paste in SMMS");
  doc.moveDown(0.35);
  for (const field of guide.requiredFields) {
    doc.fillColor(primary).font("Helvetica-Bold").fontSize(9.5).text(`• ${field.name}: `, { continued: true });
    doc.fillColor(muted).font("Helvetica").fontSize(9.5).text(field.description);
    doc.moveDown(0.2);
  }

  // Scopes / Permissions
  if (guide.scopes.length > 0) {
    doc.moveDown(0.6);
    doc.fillColor(primary).font("Helvetica-Bold").fontSize(12).text("Required Scopes / Permissions");
    doc.moveDown(0.25);
    doc.fillColor(muted).font("Courier").fontSize(9).text(guide.scopes.join(", "));
  }

  // Divider
  doc.moveDown(0.8);
  doc.moveTo(48, doc.y).lineTo(doc.page.width - 48, doc.y).strokeColor(border).stroke();
  doc.moveDown(0.8);

  // Step-by-step instructions
  doc.fillColor(primary).font("Helvetica-Bold").fontSize(13).text("Step-by-Step Setup Instructions");
  doc.moveDown(0.5);

  for (const step of guide.steps) {
    if (doc.y > doc.page.height - 130) {
      doc.addPage();
    }
    doc.fillColor(accent).font("Helvetica-Bold").fontSize(11).text(step.heading);
    doc.moveDown(0.25);
    for (const line of step.details) {
      doc.fillColor("#1E293B").font("Helvetica").fontSize(9.5).text(`-  ${line}`, 58, doc.y, {
        width: doc.page.width - 106,
      });
      doc.moveDown(0.18);
    }
    doc.moveDown(0.55);
  }

  // Important Notes
  if (guide.notes.length > 0) {
    if (doc.y > doc.page.height - 130) {
      doc.addPage();
    }
    doc.moveDown(0.3);
    doc.fillColor(primary).font("Helvetica-Bold").fontSize(11.5).text("Important Notes");
    doc.moveDown(0.25);
    for (const note of guide.notes) {
      doc.fillColor(muted).font("Helvetica").fontSize(9).text(`•  ${note}`, 56, doc.y, {
        width: doc.page.width - 104,
      });
      doc.moveDown(0.2);
    }
  }

  doc.end();
}
