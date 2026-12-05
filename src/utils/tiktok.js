class TikTokError extends Error {}

function normalizeUsername(value) {
  if (typeof value !== 'string') throw new TikTokError('Enter a TikTok username, for example `,tt username`.');
  let username = value.trim();
  if (/^https?:\/\//i.test(username)) {
    let url;
    try {
      url = new URL(username);
    } catch (error) {
      throw new TikTokError('Enter a valid TikTok profile URL or username.', { cause: error });
    }
    if (!/(^|\.)tiktok\.com$/i.test(url.hostname)) throw new TikTokError('Enter a valid TikTok profile URL or username.');
    username = url.pathname.match(/^\/@([^/]+)\/?$/)?.[1] || '';
  }
  username = username.replace(/^@/, '');
  if (!/^[\w.]{2,24}$/.test(username) || username.startsWith('.') || username.endsWith('.') || username.includes('..')) {
    throw new TikTokError('Enter a valid TikTok username, for example `,tt username`.');
  }
  return username;
}

function parseState(html) {
  const scripts = [
    html.match(/<script\b(?=[^>]*\bid=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'])[^>]*>([\s\S]*?)<\/script\s*>/i)?.[1],
    html.match(/<script\b(?=[^>]*\bid=["']SIGI_STATE["'])[^>]*>([\s\S]*?)<\/script\s*>/i)?.[1],
  ].filter(Boolean);
  let parseError;
  for (const script of scripts) {
    try {
      return JSON.parse(script);
    } catch (error) {
      parseError = error;
    }
  }
  throw new TikTokError('TikTok did not provide profile details. Check the username or try again later.', { cause: parseError });
}

function profileFromState(state, username) {
  const scope = state.__DEFAULT_SCOPE__ || {};
  const detail = scope['webapp.user-detail'] || state['webapp.user-detail'] || {};
  let user = detail.userInfo?.user || detail.user;
  let stats = detail.userInfo?.stats || detail.userInfo?.statsV2 || detail.stats;
  const userModule = state.UserModule || {};
  if (!user) {
    const users = Object.values(userModule.users || {});
    user = users.find((item) => item.uniqueId?.toLowerCase() === username.toLowerCase());
  }
  if (!stats && user) {
    stats = userModule.stats?.[user.secUid] || userModule.stats?.[user.id];
  }
  if (!user) throw new TikTokError('TikTok did not provide profile details. Check the username or try again later.');

  const items = Object.values(state.ItemModule || {}).filter((item) => item?.id && item.createTime);
  items.sort((a, b) => Number(b.createTime) - Number(a.createTime));
  const video = items[0];
  return {
    username: user.uniqueId || username,
    name: user.nickname || user.uniqueId || username,
    avatarUrl: user.avatarLarger || user.avatarMedium || user.avatarThumb || null,
    followers: stats?.followerCount ?? stats?.follower_count ?? null,
    following: stats?.followingCount ?? stats?.following_count ?? null,
    likes: stats?.heartCount ?? stats?.heart_count ?? null,
    videoCount: stats?.videoCount ?? stats?.video_count ?? null,
    isLive: Boolean(user.isLive || (user.roomId && String(user.roomId) !== '0')),
    latestVideo: video ? {
      id: String(video.id),
      description: typeof video.desc === 'string' ? video.desc : '',
      url: `https://www.tiktok.com/@${encodeURIComponent(user.uniqueId || username)}/video/${video.id}`,
    } : null,
  };
}

async function getPublicProfile(input, { fetchImpl = globalThis.fetch } = {}) {
  const username = normalizeUsername(input);
  const profileUrl = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
  let response;
  try {
    response = await fetchImpl(profileUrl, {
      headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'en-US,en;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new TikTokError('Could not reach TikTok. Try again later.', { cause: error });
  }
  if (response.status === 429) throw new TikTokError('TikTok rate-limited the request. Try again later.');
  if (!response.ok) throw new TikTokError(`TikTok could not provide this profile (HTTP ${response.status}).`);
  const responseUrl = new URL(response.url || profileUrl);
  if (!/(^|\.)tiktok\.com$/i.test(responseUrl.hostname)) {
    throw new TikTokError('TikTok redirected the profile request to an unexpected site.');
  }
  if (!response.body || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    throw new TikTokError('TikTok returned an unexpected response.');
  }

  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 5_000_000) throw new TikTokError('TikTok returned an unexpectedly large page.');
      chunks.push(chunk);
    }
  } catch (error) {
    if (error instanceof TikTokError) throw error;
    throw new TikTokError('Could not read TikTok profile details. Try again later.', { cause: error });
  }
  const state = parseState(Buffer.concat(chunks).toString('utf8'));
  return profileFromState(state, username);
}

module.exports = { TikTokError, getPublicProfile, normalizeUsername };
