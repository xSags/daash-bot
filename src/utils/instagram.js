const { Parser } = require('htmlparser2');

class InstagramError extends Error {}

function normalizeUsername(value) {
  const username = value.trim().replace(/^@/, '');
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9._]{0,29}$/.test(username) ||
      username.endsWith('.') || username.includes('..')) {
    throw new InstagramError('Enter a valid Instagram username, for example `,ig instagram`.');
  }
  return username;
}

async function getPublicProfile(input, { fetchImpl = globalThis.fetch } = {}) {
  const username = normalizeUsername(input);
  const url = new URL(`https://www.instagram.com/${username}/`);
  url.searchParams.set('hl', 'en');
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'en-US,en;q=0.9' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new InstagramError('Could not reach Instagram. Try again later.', { cause: error });
  }
  if (response.status === 429) throw new InstagramError('Instagram rate-limited the request. Try again later.');
  if (!response.ok || response.redirected) throw new InstagramError(`Instagram could not provide this profile (HTTP ${response.status}).`);
  if (!response.body || !response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    throw new InstagramError('Instagram returned an unexpected response.');
  }
  const metadata = {};
  let headFinished = false;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name === 'meta' && ['og:title', 'og:description', 'og:image'].includes(attributes.property) && typeof attributes.content === 'string') {
        metadata[attributes.property] = attributes.content;
      }
    },
    onclosetag(name) {
      if (name === 'head') headFinished = true;
    },
  }, { decodeEntities: true });
  try {
    let bytes = 0;
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 2_000_000) throw new InstagramError('Instagram returned an unexpectedly large page.');
      parser.write(decoder.decode(chunk, { stream: true }));
      if (headFinished) break;
    }
    parser.end(decoder.decode());
  } catch (error) {
    if (error instanceof InstagramError) throw error;
    throw new InstagramError('Could not read Instagram profile details. Try again later.', { cause: error });
  }
  const escapedUsername = username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = metadata['og:title']?.match(new RegExp(`^(.*?)\\s*\\(@${escapedUsername}\\)(?:\\s*•|$)`, 'i'));
  const count = '((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?[KMB]?)';
  const stats = metadata['og:description']?.match(new RegExp(`^${count}\\s+Followers?,\\s*${count}\\s+Following,\\s*${count}\\s+Posts?\\s*-`, 'i'));
  if (!title || !stats) {
    throw new InstagramError('Instagram did not provide public details for this profile; check the username or try again later.');
  }
  return {
    username,
    name: title[1].replace(/\s+/g, ' ').trim(),
    followers_count: stats[1],
    follows_count: stats[2],
    media_count: stats[3],
    ...(metadata['og:image'] ? { profile_picture_url: metadata['og:image'] } : {}),
  };
}

async function getProfile(input, {
  accessToken = process.env.INSTAGRAM_ACCESS_TOKEN,
  accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID,
  fetchImpl = globalThis.fetch,
} = {}) {
  const username = normalizeUsername(input);
  if (!accessToken || !accountId) {
    throw new InstagramError('The bot owner must configure INSTAGRAM_ACCESS_TOKEN and INSTAGRAM_BUSINESS_ACCOUNT_ID.');
  }
  if (!/^\d{1,30}$/.test(accountId)) throw new InstagramError('INSTAGRAM_BUSINESS_ACCOUNT_ID must be numeric.');
  const url = new URL(`https://graph.facebook.com/v27.0/${accountId}`);
  url.searchParams.set('fields', `business_discovery.username(${username}){username,followers_count,media_count,profile_picture_url}`);
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new InstagramError('Could not reach Meta. Try again later.', { cause: error });
  }
  if (response.status === 429) throw new InstagramError('Meta rate-limited the request. Try again later.');
  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new InstagramError(`Meta returned an unreadable response (HTTP ${response.status}).`, { cause: error });
  }
  if (!response.ok || response.redirected || result?.error) {
    const code = Number.isSafeInteger(result?.error?.code) ? result.error.code : null;
    if ([4, 17, 32, 613].includes(code)) throw new InstagramError('Meta rate-limited the request. Try again later.');
    if (code === 190) throw new InstagramError('The Meta access token is invalid or expired. The bot owner must renew it.');
    throw new InstagramError(`Meta could not provide this profile (HTTP ${response.status}${code === null ? '' : `, code ${code}`}). Check the username, professional account, token permissions, and bot configuration.`);
  }
  const profile = result?.business_discovery;
  if (!profile || typeof profile.username !== 'string' || profile.username.toLowerCase() !== username.toLowerCase()) {
    throw new InstagramError('Meta did not return this profile. Business Discovery only supports eligible professional accounts.');
  }
  return profile;
}

module.exports = { InstagramError, getProfile, getPublicProfile, normalizeUsername };
