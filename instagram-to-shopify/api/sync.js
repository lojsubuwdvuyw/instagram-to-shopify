/*
  Instagram → Shopify blog sync
  - Serverless API route for Vercel (Node 18 ESM)
  - Also runnable locally: RUN_ONCE=1 node api/sync.js
*/

import "dotenv/config";
import { fetchRecentMedia } from "../lib/instagram.js";
import {
  getBlogIdByHandle,
  getRecentInstagramArticleMediaIds,
  createArticleWithMetafields,
} from "../lib/shopify.js";

function assertEnv(name) {
  const value = process.env[name];
  if (!value || String(value).trim() === "") {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function htmlEscape(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function buildArticleHtml(media) {
  const caption = media.caption ? htmlEscape(media.caption) : "";
  const permalink = media.permalink;

  const figureItems = [];

  if (media.media_type === "CAROUSEL_ALBUM" && Array.isArray(media.children)) {
    for (const child of media.children) {
      if (child.media_type === "IMAGE") {
        figureItems.push(`<img src="${child.media_url}" alt="${caption}">`);
      } else if (child.media_type === "VIDEO") {
        const poster = child.thumbnail_url || media.thumbnail_url || media.media_url;
        figureItems.push(
          `<a href="${permalink}" target="_blank" rel="nofollow noopener"><img src="${poster}" alt="${caption}"></a>`
        );
      }
    }
  } else if (media.media_type === "IMAGE") {
    figureItems.push(`<img src="${media.media_url}" alt="${caption}">`);
  } else if (media.media_type === "VIDEO") {
    const poster = media.thumbnail_url || media.media_url;
    figureItems.push(
      `<a href="${permalink}" target="_blank" rel="nofollow noopener"><img src="${poster}" alt="${caption}"></a>`
    );
  }

  const figure = figureItems.length
    ? `<figure>\n${figureItems.join("\n")}\n${caption ? `<figcaption>${caption}</figcaption>` : ""}\n</figure>`
    : "";

  const link = `<p><a href="${permalink}" rel="nofollow noopener" target="_blank">Peržiūrėti Instagram</a></p>`;

  const footer =
    "<!-- synced-from-instagram: do not edit below line -->\n" +
    `<!-- ig_media_id:${media.id} -->`;

  return `${figure}\n${link}\n${footer}`.trim();
}

function pickTitleFromCaption(caption, timestampIso) {
  if (caption && caption.trim().length > 0) {
    const raw = caption.trim().replace(/\s+/g, " ");
    const cut = raw.slice(0, 80);
    return cut + (raw.length > 80 ? "…" : "");
  }
  const dt = new Date(timestampIso);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `Instagram ${yyyy}-${mm}-${dd}`;
}

async function runSync() {
  const igUserId = assertEnv("INSTAGRAM_IG_USER_ID");
  const igToken = assertEnv("INSTAGRAM_ACCESS_TOKEN");
  const shopifyDomain = assertEnv("SHOPIFY_STORE_DOMAIN");
  const shopifyToken = assertEnv("SHOPIFY_ADMIN_ACCESS_TOKEN");
  const blogHandle = assertEnv("SHOPIFY_BLOG_HANDLE");

  const syncLimit = Number(process.env.SYNC_LIMIT || 5);

  const blogId = await getBlogIdByHandle({ shopifyDomain, shopifyToken, handle: blogHandle });
  const existingIds = await getRecentInstagramArticleMediaIds({ shopifyDomain, shopifyToken, blogId });

  const mediaList = await fetchRecentMedia({ igUserId, accessToken: igToken });
  // newest first on IG; we want to create oldest first for correct ordering
  const candidates = mediaList.filter((m) => !existingIds.has(m.id)).reverse();

  const toCreate = candidates.slice(0, syncLimit);

  const created = [];
  const skipped = mediaList.length - toCreate.length;
  for (const media of toCreate) {
    const title = pickTitleFromCaption(media.caption, media.timestamp);
    const contentHtml = buildArticleHtml(media);
    const tags = ["instagram", "auto"];

    const articleInput = {
      title,
      contentHtml,
      tags,
      publishedAt: new Date(media.timestamp).toISOString(),
    };

    const metafields = [
      { namespace: "ig", key: "media_id", type: "single_line_text_field", value: media.id },
      { namespace: "ig", key: "permalink", type: "single_line_text_field", value: media.permalink },
      { namespace: "ig", key: "media_type", type: "single_line_text_field", value: media.media_type },
    ];

    const result = await createArticleWithMetafields({
      shopifyDomain,
      shopifyToken,
      blogId,
      articleInput,
      metafields,
    });

    created.push({ mediaId: media.id, articleId: result.articleId, title });
  }

  return { createdCount: created.length, skippedExistingOrOverLimit: skipped, created };
}

function verifySecret(req) {
  const required = process.env.CRON_SECRET;
  if (!required) return true; // not enforced if not set
  const provided = req.query?.secret || req.headers["x-cron-secret"];
  return provided === required;
}

export default async function handler(req, res) {
  try {
    if (!verifySecret(req)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const result = await runSync();
    res.status(200).json({ ok: true, ...result });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, error: error.message });
  }
}

// Local/CLI execution support
if (process.env.RUN_ONCE === "1") {
  runSync()
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}

