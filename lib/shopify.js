const DEFAULT_API_VERSION = process.env.SHOPIFY_API_VERSION || "2024-07";

async function shopifyGraphQl({ shopifyDomain, shopifyToken, query, variables = {} }) {
  const url = `https://${shopifyDomain}/admin/api/${DEFAULT_API_VERSION}/graphql.json`;
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": shopifyToken,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await resp.json();
  if (!resp.ok || json.errors || (json.data && json.data.userErrors && json.data.userErrors.length)) {
    throw new Error(`Shopify GraphQL error: ${JSON.stringify(json)}`);
  }
  return json;
}

export async function getBlogIdByHandle({ shopifyDomain, shopifyToken, handle }) {
  const query = /* GraphQL */ `
    query getBlog($handle: String!) {
      blogByHandle(handle: $handle) { id handle title }
    }
  `;
  const { data } = await shopifyGraphQl({ shopifyDomain, shopifyToken, query, variables: { handle } });
  if (!data.blogByHandle) {
    throw new Error(`Blog with handle '${handle}' not found`);
  }
  return data.blogByHandle.id;
}

export async function getRecentInstagramArticleMediaIds({ shopifyDomain, shopifyToken, blogId }) {
  const mediaIds = new Set();
  let hasNext = true;
  let cursor = null;
  let pages = 0;

  while (hasNext && pages < 5) { // up to ~250 articles
    const query = /* GraphQL */ `
      query getArticles($blogId: ID!, $after: String) {
        blog(id: $blogId) {
          articles(first: 50, after: $after, sortKey: PUBLISHED_AT, reverse: true, query: "tag:instagram") {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              tags
              metafield(namespace: "ig", key: "media_id") { value }
            }
          }
        }
      }
    `;

    const { data } = await shopifyGraphQl({
      shopifyDomain,
      shopifyToken,
      query,
      variables: { blogId, after: cursor },
    });

    const connection = data.blog.articles;
    for (const node of connection.nodes) {
      const v = node?.metafield?.value;
      if (v) mediaIds.add(v);
    }
    hasNext = connection.pageInfo.hasNextPage;
    cursor = connection.pageInfo.endCursor;
    pages += 1;
  }

  return mediaIds;
}

export async function createArticleWithMetafields({ shopifyDomain, shopifyToken, blogId, articleInput, metafields }) {
  const createMutation = /* GraphQL */ `
    mutation blogArticleCreate($blogId: ID!, $article: ArticleInput!) {
      blogArticleCreate(blogId: $blogId, article: $article) {
        article { id handle title }
        userErrors { field message }
      }
    }
  `;
  const created = await shopifyGraphQl({
    shopifyDomain,
    shopifyToken,
    query: createMutation,
    variables: { blogId, article: articleInput },
  });

  const articleId = created.data.blogArticleCreate.article?.id;
  if (!articleId) {
    throw new Error(`Failed to create article: ${JSON.stringify(created)}`);
  }

  if (Array.isArray(metafields) && metafields.length > 0) {
    const metafieldsMutation = /* GraphQL */ `
      mutation metafieldsSet($ownerId: ID!, $metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(ownerId: $ownerId, metafields: $metafields) {
          metafields { id key namespace value }
          userErrors { field message }
        }
      }
    `;

    await shopifyGraphQl({
      shopifyDomain,
      shopifyToken,
      query: metafieldsMutation,
      variables: { ownerId: articleId, metafields },
    });
  }

  return { articleId };
}

