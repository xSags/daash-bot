class RobloxError extends Error {}

function normalizeUsername(value) {
  const username = (typeof value === 'string' ? value : '').trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    throw new RobloxError('Enter a valid Roblox username, for example `,roblox Builderman`.');
  }
  return username;
}

async function requestJson(url, {
  fetchImpl = globalThis.fetch, method = 'GET', body, allowUnauthorized = false,
} = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      method,
      headers: {
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new RobloxError('Could not reach Roblox. Try again later.', { cause: error });
  }
  if (response.status === 429) throw new RobloxError('Roblox rate-limited the request. Try again later.');
  if (response.status === 401 && allowUnauthorized) return null;

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new RobloxError(`Roblox returned an unreadable response (HTTP ${response.status}).`, { cause: error });
  }
  if (!response.ok || response.redirected) {
    throw new RobloxError(`Roblox could not provide this profile (HTTP ${response.status}). Check the username and try again.`);
  }
  return result;
}

function count(response, label) {
  if (!Number.isSafeInteger(response?.count) || response.count < 0) {
    throw new RobloxError(`Roblox returned an invalid ${label} count.`);
  }
  return response.count;
}

async function getProfile(input, { fetchImpl = globalThis.fetch } = {}) {
  const username = normalizeUsername(input);
  const lookup = await requestJson('https://users.roblox.com/v1/usernames/users', {
    fetchImpl,
    method: 'POST',
    body: { usernames: [username], excludeBannedUsers: false },
  });
  const user = Array.isArray(lookup?.data)
    ? lookup.data.find((entry) => typeof entry.name === 'string' && entry.name.toLowerCase() === username.toLowerCase())
    : null;
  if (!Number.isSafeInteger(user?.id) || user.id < 1) {
    throw new RobloxError('I could not find that Roblox user.');
  }

  const userId = user.id;
  const [details, followingResponse, followersResponse, thumbnailResponse, badgesResponse] = await Promise.all([
    requestJson(`https://users.roblox.com/v1/users/${userId}`, { fetchImpl }),
    requestJson(`https://friends.roblox.com/v1/users/${userId}/followings/count`, { fetchImpl }),
    requestJson(`https://friends.roblox.com/v1/users/${userId}/followers/count`, { fetchImpl }),
    requestJson(`https://thumbnails.roblox.com/v1/users/avatar?userIds=${userId}&size=420x420&format=Png&isCircular=false`, { fetchImpl }),
    requestJson(`https://badges.roblox.com/v1/users/${userId}/badges?limit=10&sortOrder=Desc`, {
      fetchImpl,
      allowUnauthorized: true,
    }),
  ]);
  if (details?.id !== userId || typeof details.name !== 'string' || typeof details.created !== 'string') {
    throw new RobloxError('Roblox returned incomplete profile information.');
  }
  const created = new Date(details.created);
  if (Number.isNaN(created.getTime())) throw new RobloxError('Roblox returned an invalid account creation date.');

  const thumbnail = Array.isArray(thumbnailResponse?.data)
    ? thumbnailResponse.data.find((entry) => entry.targetId === userId && typeof entry.imageUrl === 'string')
    : null;
  const avatarUrl = thumbnail ? new URL(thumbnail.imageUrl) : null;
  if (avatarUrl && (avatarUrl.protocol !== 'https:' || !avatarUrl.hostname.endsWith('.rbxcdn.com'))) {
    throw new RobloxError('Roblox returned an invalid avatar thumbnail URL.');
  }
  if (badgesResponse !== null && !Array.isArray(badgesResponse?.data)) {
    throw new RobloxError('Roblox returned an invalid badge list.');
  }

  return {
    id: userId,
    username: details.name,
    created,
    followingCount: count(followingResponse, 'following'),
    followersCount: count(followersResponse, 'follower'),
    avatarUrl: avatarUrl?.href ?? null,
    badges: badgesResponse === null
      ? null
      : badgesResponse.data.filter((badge) =>
        Number.isSafeInteger(badge.id) && typeof (badge.displayName || badge.name) === 'string'),
  };
}

module.exports = { RobloxError, getProfile, normalizeUsername };
