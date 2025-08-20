const IG_GRAPH_BASE = "https://graph.facebook.com/v19.0";

async function httpJson(url) {
  const resp = await fetch(url, { method: "GET" });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Instagram API ${resp.status}: ${text}`);
  }
  return resp.json();
}

function parseChildren(children) {
  if (!children || !children.data) return [];
  return children.data.map((c) => ({
    id: c.id,
    media_type: c.media_type,
    media_url: c.media_url,
    thumbnail_url: c.thumbnail_url,
  }));
}

export async function fetchRecentMedia({ igUserId, accessToken, limit = 25 }) {
  const params = new URLSearchParams({
    fields:
      "id,caption,media_type,media_url,permalink,timestamp,thumbnail_url,children{media_type,media_url,thumbnail_url}",
    access_token: accessToken,
    limit: String(limit),
  });
  const url = `${IG_GRAPH_BASE}/${igUserId}/media?${params.toString()}`;

  const data = await httpJson(url);
  const items = Array.isArray(data.data) ? data.data : [];

  // Normalize and sort by timestamp desc
  const normalized = items
    .map((m) => ({
      id: m.id,
      caption: m.caption || "",
      media_type: m.media_type,
      media_url: m.media_url,
      permalink: m.permalink,
      timestamp: m.timestamp,
      thumbnail_url: m.thumbnail_url,
      children: parseChildren(m.children),
    }))
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  return normalized;
}

