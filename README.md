Instagram → Shopify Blog Sync (Serverless)

What it does
- Polls Instagram Graph API for your latest posts
- Creates Shopify Blog Articles automatically (with image(s), caption, link)
- Runs on Vercel with a scheduled cron every 30 minutes

Prerequisites
- Instagram Business Account connected to a Facebook Page
- Long-lived Instagram Graph API token
- Shopify store + an Admin API access token (private custom app)

Configuration
1) Copy `env.example` to `.env` (locally) and fill values:
   - `INSTAGRAM_IG_USER_ID`: numeric IG user id
   - `INSTAGRAM_ACCESS_TOKEN`: long-lived token
   - `SHOPIFY_STORE_DOMAIN`: your-store.myshopify.com
   - `SHOPIFY_ADMIN_ACCESS_TOKEN`: Admin API token
   - `SHOPIFY_BLOG_HANDLE`: existing blog handle, e.g. `instagram`
   - `CRON_SECRET`: any random string; used to protect the endpoint
   - `SYNC_LIMIT`: how many new posts per sync (default 5)

2) In Shopify Admin, make sure the blog with the handle exists (Online Store → Blog posts → Manage blogs).

Local run
```bash
npm install
cp env.example .env
RUN_ONCE=1 node api/sync.js
```

Deploy to Vercel
1) `npm i -g vercel` and `vercel login`
2) `vercel` to create project
3) Add the same environment variables in Vercel Project Settings → Environment Variables
   - Also create an Environment Variable named `CRON_SECRET` with the same value
4) The `vercel.json` contains a cron that hits `/api/sync?secret=@CRON_SECRET` every 30 minutes

Notes
- Dedupe is done via metafield `ig.media_id` on Article and the `instagram` tag
- Carousels include all images (videos link to Instagram)
- Title uses the caption (truncated) or a fallback date title

