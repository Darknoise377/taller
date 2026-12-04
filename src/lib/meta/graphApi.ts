interface MetaErrorResponse {
  error: {
    message: string;
    type: string;
    code: number;
    fbtrace_id: string;
  };
}

interface PageTokenResponse {
  data: Array<{
    access_token: string;
    id: string;
    name: string;
  }>;
}

interface InstagramAccountResponse {
  instagram_business_account?: { id: string };
}

interface FacebookPostResponse {
  post_id?: string;
  id: string;
}

interface InstagramContainerResponse {
  id: string;
}

const APP_ID = process.env.META_APP_ID;
const APP_SECRET = process.env.META_APP_SECRET;
const GRAPH_API_VERSION = process.env.META_GRAPH_VERSION ?? 'v22.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_API_VERSION}`;

const MAX_CAROUSEL_IMAGES = 10;

function isMetaError(data: unknown): data is MetaErrorResponse {
  return (
    typeof data === 'object' &&
    data !== null &&
    'error' in data &&
    typeof (data as MetaErrorResponse).error.code === 'number'
  );
}

export async function exchangeForLongLivedToken(
  shortLivedToken: string
): Promise<{ accessToken: string; expiresAt: Date } | null> {
  const params = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: APP_ID!,
    client_secret: APP_SECRET!,
    fb_exchange_token: shortLivedToken,
  });

  const res = await fetch(`${GRAPH_BASE}/oauth/access_token?${params}`);

  if (!res.ok) {
    console.error('Failed to exchange token:', await res.text());
    return null;
  }

  const data = await res.json();
  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + (data.expires_in || 5184000) * 1000),
  };
}

export async function fetchPageTokens(
  userAccessToken: string
): Promise<Array<{ pageId: string; pageAccessToken: string; pageName: string }> | null> {
  const params = new URLSearchParams({
    access_token: userAccessToken,
  });

  const res = await fetch(
    `${GRAPH_BASE}/me/accounts?${params}`
  );

  if (!res.ok) {
    console.error('Failed to fetch pages:', await res.text());
    return null;
  }

  const data: PageTokenResponse = await res.json();
  return data.data.map((page) => ({
    pageId: page.id,
    pageAccessToken: page.access_token,
    pageName: page.name,
  }));
}

export async function fetchInstagramAccountId(
  pageAccessToken: string,
  pageId: string
): Promise<string | null> {
  const params = new URLSearchParams({
    access_token: pageAccessToken,
  });

  const res = await fetch(
    `${GRAPH_BASE}/${pageId}?fields=instagram_business_account&${params}`
  );

  if (!res.ok) {
    console.error('Failed to fetch Instagram account:', await res.text());
    return null;
  }

  const data: InstagramAccountResponse = await res.json();
  return data.instagram_business_account?.id ?? null;
}

export async function publishToFacebook(
  pageAccessToken: string,
  pageId: string,
  mediaUrls: string | string[],
  caption: string,
  isVideo?: boolean
): Promise<string | null> {
  const urls = (Array.isArray(mediaUrls) ? mediaUrls : [mediaUrls])
    .filter((u): u is string => typeof u === 'string' && u.startsWith('http'))
    .slice(0, MAX_CAROUSEL_IMAGES);

  if (urls.length === 0) {
    console.error('[publishToFacebook] No valid image URLs provided');
    return null;
  }

  // Fix: use file_url (not source) for URL-based video uploads
  if (isVideo) {
    const params = new URLSearchParams({ access_token: pageAccessToken, description: caption, file_url: urls[0] });
    const res = await fetch(`${GRAPH_BASE}/${pageId}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json();
    if (isMetaError(data)) {
      console.error('Facebook video publish error:', data.error);
      return null;
    }
    return (data as FacebookPostResponse).id;
  }

  const uploadPhoto = async (url: string, published: boolean, message?: string): Promise<string | null> => {
    const body = new FormData();
    body.set('access_token', pageAccessToken);
    body.set('published', String(published));
    if (message) body.set('message', message);
    body.set('url', url);
    // Cloudinary images can be uploaded directly when Meta cannot retrieve the CDN copy.
    if (new URL(url).origin === 'https://res.cloudinary.com') {
      try {
        const image = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) });
        if (image.ok && image.headers.get('content-type')?.startsWith('image/')) {
          body.set('source', await image.blob(), 'photo.jpg');
          body.delete('url');
        }
      } catch {
        // Meta can still fetch the public URL.
      }
    }
    const response = await fetch(GRAPH_BASE + '/' + pageId + '/photos', { method: 'POST', body });
    const photo = await response.json();
    if (!response.ok || !photo.id) return null;
    return published ? photo.post_id ?? photo.id : photo.id;
  };

  if (urls.length === 1) return uploadPhoto(urls[0], true, caption);

  // Multiple images — upload all concurrently as unpublished, then attach to a feed post
  console.log('[carousel] Uploading', urls.length, 'photos as binary');
  const uploadResults = await Promise.all(urls.map(url => uploadPhoto(url, false)));
  const childIds = uploadResults.filter((id): id is string => id !== null);
  console.log('[carousel] Uploaded', childIds.length, '/', urls.length, 'photos successfully');

  if (childIds.length !== urls.length) return null;

  const attachedMediaArray = childIds.map(id => ({ media_fbid: id }));
  console.log('[carousel] Creating feed post with', childIds.length, 'attached photos');

  const res = await fetch(`${GRAPH_BASE}/${pageId}/feed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: caption,
      attached_media: attachedMediaArray,
      access_token: pageAccessToken,
    }),
  });

  const data = await res.json();
  console.log('[carousel] Feed response:', JSON.stringify(data));

  if (isMetaError(data) || !(data as FacebookPostResponse).id) {
    console.error('[carousel] Feed post failed:', data);
    return null;
  }

  return (data as FacebookPostResponse).id;
}

export async function createInstagramMediaContainer(
  pageAccessToken: string,
  instagramAccountId: string,
  mediaUrls: string | string[],
  caption: string,
  isVideo?: boolean
): Promise<string | null> {
  const urls = Array.isArray(mediaUrls) ? mediaUrls.slice(0, MAX_CAROUSEL_IMAGES) : [mediaUrls];

  if (isVideo) {
    const params = new URLSearchParams({ access_token: pageAccessToken, video_url: urls[0], caption, media_type: 'REELS' });
    const res = await fetch(`${GRAPH_BASE}/${instagramAccountId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json();
    if (isMetaError(data)) {
      console.error('Instagram video error:', data.error);
      return null;
    }
    return (data as InstagramContainerResponse).id;
  }

  if (urls.length === 1) {
    const params = new URLSearchParams({ access_token: pageAccessToken, image_url: urls[0], caption });
    const res = await fetch(`${GRAPH_BASE}/${instagramAccountId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json();
    if (isMetaError(data)) {
      console.error('Instagram container error:', data.error);
      return null;
    }
    return (data as InstagramContainerResponse).id;
  }

// Carousel
   const childIds: string[] = [];
   for (const url of urls) {
     const childParams = new URLSearchParams({
       access_token: pageAccessToken,
       image_url: url,
       is_carousel_item: 'true',
     });
     const childRes = await fetch(`${GRAPH_BASE}/${instagramAccountId}/media`, {
       method: 'POST',
       headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
       body: childParams.toString(),
     });
     const childData = await childRes.json();
     console.log('[ig-carousel] Child response:', JSON.stringify(childData));
     if (isMetaError(childData)) {
       console.error('Instagram carousel child error:', childData.error);
       return null;
     }
     childIds.push((childData as InstagramContainerResponse).id);
   }

   console.log('[ig-carousel] Created', childIds.length, 'child IDs, now creating main container');

   const mainParams = new URLSearchParams({
     access_token: pageAccessToken,
     caption,
     media_type: 'CAROUSEL',
   });
   mainParams.set('children', childIds.join(','));

   const mainRes = await fetch(`${GRAPH_BASE}/${instagramAccountId}/media`, {
     method: 'POST',
     headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
     body: mainParams.toString(),
   });
   const mainData = await mainRes.json();
   console.log('[ig-carousel] Main container response:', JSON.stringify(mainData));

   if (isMetaError(mainData)) {
     console.error('Instagram carousel container error:', mainData.error);
     return null;
   }

   return (mainData as InstagramContainerResponse).id;
 }

export async function publishInstagramContainer(
  pageAccessToken: string,
  instagramAccountId: string,
  creationId: string,
  waitForVideo = false
): Promise<string | null> {
  if (waitForVideo) {
    for (let attempt = 0; attempt < 10; attempt++) {
      const status = await fetch(GRAPH_BASE + "/" + creationId + "?fields=status_code", {
        headers: { Authorization: "Bearer " + pageAccessToken }, cache: "no-store", signal: AbortSignal.timeout(5000),
      });
      if (!status.ok) return null;
      const { status_code: code } = await status.json();
      if (code === "FINISHED") break;
      if (code !== "IN_PROGRESS" || attempt === 9) return null;
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  const params = new URLSearchParams({
    creation_id: creationId,
    access_token: pageAccessToken,
  });

  const res = await fetch(
    `${GRAPH_BASE}/${instagramAccountId}/media_publish`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    }
  );

  const data = await res.json();

  if (isMetaError(data)) {
    console.error('Instagram publish error:', data.error);
    return null;
  }

  return (data as InstagramContainerResponse).id;
}

export function isTokenInvalidError(errorCode: number): boolean {
  return errorCode === 190;
}

export interface PostInsights {
  like: number | null;
  comments: number | null;
  shares: number | null;
}

type PostReference = { platform: string; metaPostId: string | null };

export async function fetchInsightsForPosts(token: string, posts: PostReference[]) {
  const result = new Map<string, PostInsights>();
  for (const instagram of [false, true]) {
    const ids = [...new Set(posts.filter(p => (p.platform === 'INSTAGRAM') === instagram)
      .map(p => p.metaPostId).filter((id): id is string => !!id))];
    for (let start = 0; start < ids.length; start += 50) {
      const group = ids.slice(start, start + 50);
      const fields = instagram ? 'like_count,comments_count' : 'likes.limit(0).summary(true),comments.limit(0).summary(true),shares';
      const batch = group.map(id => ({ method: 'GET', relative_url: encodeURIComponent(id) + '?fields=' + fields }));
      try {
        const response = await fetch(GRAPH_BASE, {
          method: 'POST', body: new URLSearchParams({ access_token: token, batch: JSON.stringify(batch) }),
          cache: 'no-store', signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) continue;
        const entries = await response.json();
        if (!Array.isArray(entries)) continue;
        for (const [index, id] of group.entries()) {
          const entry = entries[index];
          if (entry?.code !== 200) continue;
          const item = JSON.parse(entry.body);
          const counts = {
            like: (instagram ? item.like_count : item.likes?.summary?.total_count) ?? null,
            comments: (instagram ? item.comments_count : item.comments?.summary?.total_count) ?? null,
            shares: instagram ? null : item.shares?.count ?? null,
          };
          if (Object.values(counts).some(value => typeof value === 'number')) result.set(id, counts);
        }
      } catch {
        // Keep local history available when Meta is offline.
      }
    }
  }
  return result;
}

export async function editFacebookPost(
  pageAccessToken: string,
  postId: string,
  caption: string
): Promise<boolean> {
  const params = new URLSearchParams({
    access_token: pageAccessToken,
    message: caption,
  });

  const res = await fetch(`${GRAPH_BASE}/${postId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  const data = await res.json();
  if (isMetaError(data)) {
    console.error('Edit post error:', data.error);
    return false;
  }
  return true;
}