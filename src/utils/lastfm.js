const crypto = require('node:crypto');
const db = require('./db');

const API_URL = 'https://ws.audioscrobbler.com/2.0/';
const AUTHORIZATION_URL = 'https://www.last.fm/api/auth/';
const AUTHORIZATION_TTL = 60 * 60 * 1000;
const AUTHORIZATION_POLL_INTERVAL = 20 * 1000;

class LastFmError extends Error {
  constructor(message, code, options) {
    super(message, options);
    this.name = 'LastFmError';
    this.code = code;
  }
}

function credentials(requireSecret = false) {
  const apiKey = process.env.LASTFM_API_KEY?.trim();
  const apiSecret = process.env.LASTFM_API_SECRET?.trim();
  if (!apiKey || (requireSecret && !apiSecret)) {
    throw new LastFmError('Last.fm is not configured. Set LASTFM_API_KEY and LASTFM_API_SECRET in the bot environment.', 'CONFIGURATION');
  }
  return { apiKey, apiSecret };
}

function apiSignature(parameters, apiSecret) {
  const canonical = Object.entries(parameters)
    .filter(([key]) => !['api_sig', 'callback', 'format', 'sk'].includes(key))
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([key, value]) => `${key}${value}`)
    .join('');
  return crypto.createHash('md5').update(`${canonical}${apiSecret}`).digest('hex');
}

async function apiCall(method, parameters = {}, { signed = false, fetchImpl = global.fetch } = {}) {
  const { apiKey, apiSecret } = credentials(signed);
  const query = { ...parameters, method, api_key: apiKey, format: 'json' };
  if (signed) query.api_sig = apiSignature(query, apiSecret);

  let response;
  try {
    response = await fetchImpl(`${API_URL}?${new URLSearchParams(query)}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new LastFmError('Could not reach Last.fm. Try again later.', undefined, { cause: error });
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new LastFmError('Last.fm returned an unreadable response.', undefined, { cause: error });
  }
  if (data?.error) {
    const code = Number(data.error);
    if (code === 33) {
      throw new LastFmError(
        'The configured Last.fm API key cannot access listening history. The bot owner must upgrade or replace the Last.fm API key.',
        code,
      );
    }
    throw new LastFmError(data.message || `Last.fm returned error ${data.error}.`, code);
  }
  if (!response.ok) {
    throw new LastFmError(`Last.fm returned HTTP ${response.status}.`, response.status);
  }
  return data;
}

async function requestAuthorizationToken(fetchImpl) {
  const data = await apiCall('auth.getToken', {}, { signed: true, fetchImpl });
  if (!data.token) throw new LastFmError('Last.fm did not return an authorization token.');
  return data.token;
}

function authorizationUrl(token) {
  const { apiKey } = credentials(true);
  const url = new URL(AUTHORIZATION_URL);
  url.searchParams.set('api_key', apiKey);
  url.searchParams.set('token', token);
  return url.href;
}

async function requestSession(token, fetchImpl) {
  const data = await apiCall('auth.getSession', { token }, { signed: true, fetchImpl });
  if (!data.session?.name || !data.session?.key) {
    throw new LastFmError('Last.fm did not return a user session.');
  }
  return { username: data.session.name };
}

function lastfmConfig() {
  return db.global().lastfm;
}

function getAccount(discordUserId) {
  return lastfmConfig().accounts[discordUserId] || null;
}

function savePendingAuthorization(discordUserId, token, createdAt = Date.now()) {
  const config = lastfmConfig();
  const previous = config.pending[discordUserId];
  config.pending[discordUserId] = { token, createdAt };
  try {
    db.save();
  } catch (error) {
    if (previous) config.pending[discordUserId] = previous;
    else delete config.pending[discordUserId];
    throw error;
  }
}

function removePendingAuthorization(discordUserId, token) {
  const config = lastfmConfig();
  const pending = config.pending[discordUserId];
  if (!pending || (token && pending.token !== token)) return false;
  delete config.pending[discordUserId];
  try {
    db.save();
  } catch (error) {
    config.pending[discordUserId] = pending;
    throw error;
  }
  return true;
}

function saveAccount(discordUserId, account) {
  const config = lastfmConfig();
  const previousAccount = config.accounts[discordUserId];
  const previousPending = config.pending[discordUserId];
  config.accounts[discordUserId] = { ...account, connectedAt: Date.now() };
  delete config.pending[discordUserId];
  try {
    db.save();
  } catch (error) {
    if (previousAccount) config.accounts[discordUserId] = previousAccount;
    else delete config.accounts[discordUserId];
    if (previousPending) config.pending[discordUserId] = previousPending;
    throw error;
  }
}

function removeAccount(discordUserId) {
  const config = lastfmConfig();
  const account = config.accounts[discordUserId];
  const pending = config.pending[discordUserId];
  if (!account && !pending) return false;
  delete config.accounts[discordUserId];
  delete config.pending[discordUserId];
  try {
    db.save();
  } catch (error) {
    if (account) config.accounts[discordUserId] = account;
    if (pending) config.pending[discordUserId] = pending;
    throw error;
  }
  return true;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function count(value) {
  const result = Number(value);
  return Number.isSafeInteger(result) && result >= 0 ? result : null;
}

async function getNowPlaying(username, fetchImpl) {
  const recentData = await apiCall('user.getRecentTracks', { user: username, limit: 1 }, { fetchImpl });
  const recent = recentData.recenttracks?.track;
  const track = Array.isArray(recent) ? recent[0] : recent;
  if (!track) throw new LastFmError('No Last.fm listening history was found for this account.', 'NO_TRACK');

  const artist = text(track.artist?.['#text'] || track.artist?.name || track.artist);
  const trackName = text(track.name);
  if (!artist || !trackName) throw new LastFmError('Last.fm returned incomplete track information.');

  const [userData, trackData] = await Promise.all([
    apiCall('user.getInfo', { user: username }, { fetchImpl }),
    apiCall('track.getInfo', { artist, track: trackName, username }, { fetchImpl })
      .catch((error) => {
        if (error instanceof LastFmError && [6, 7].includes(error.code)) return null;
        throw error;
      }),
  ]);
  const user = userData.user;
  if (!user?.name) throw new LastFmError('Last.fm returned incomplete account information.');

  const images = Array.isArray(track.image) ? track.image : [];
  const cover = [...images].reverse().map((image) => text(image?.['#text'])).find(Boolean) || null;
  const userImages = Array.isArray(user.image) ? user.image : [];
  const userImage = [...userImages].reverse().map((image) => text(image?.['#text'])).find(Boolean) || null;
  const album = text(track.album?.['#text'] || track.album) || 'Unknown album';
  return {
    username: user.name,
    userUrl: text(user.url) || null,
    userImage,
    totalScrobbles: count(user.playcount),
    track: trackName,
    trackUrl: text(track.url) || null,
    artist,
    artistUrl: text(track.artist?.url) || null,
    album,
    playcount: count(trackData?.track?.userplaycount),
    cover,
    nowPlaying: track['@attr']?.nowplaying === 'true',
    playedAt: count(track.date?.uts),
  };
}

async function notifyUser(client, userId, content) {
  try {
    const user = client.users.cache.get(userId) || await client.users.fetch(userId);
    await user.send(content);
  } catch (error) {
    console.error(`Could not send Last.fm authorization status to Discord user ${userId}:`, error);
  }
}

let pollInProgress = false;
async function pollPendingAuthorizations(client, { fetchImpl = global.fetch, now = Date.now() } = {}) {
  if (pollInProgress) return;
  pollInProgress = true;
  try {
    const config = lastfmConfig();
    const prefix = client.prefix || ',';
    for (const [userId, pending] of Object.entries(config.pending)) {
      if (!pending?.token || !Number.isFinite(pending.createdAt)) {
        delete config.pending[userId];
        db.save();
        console.warn(`Removed malformed Last.fm authorization data for Discord user ${userId}.`);
        continue;
      }
      if (now - pending.createdAt >= AUTHORIZATION_TTL) {
        delete config.pending[userId];
        db.save();
        await notifyUser(client, userId, `Your Last.fm authorization expired. Run \`${prefix}fm login\` to try again.`);
        continue;
      }

      let account;
      try {
        account = await requestSession(pending.token, fetchImpl);
      } catch (error) {
        if (error instanceof LastFmError && error.code === 14) continue;
        if (error instanceof LastFmError && [4, 15].includes(error.code)) {
          delete config.pending[userId];
          db.save();
          await notifyUser(client, userId, `Your Last.fm authorization expired. Run \`${prefix}fm login\` to try again.`);
          continue;
        }
        if (error instanceof LastFmError && error.code === 'CONFIGURATION') {
          console.error('Last.fm authorization polling requires LASTFM_API_KEY and LASTFM_API_SECRET.');
          return;
        }
        if (error instanceof LastFmError && [10, 13, 26].includes(error.code)) {
          console.error('Last.fm rejected authorization polling; check the API credentials and signature:', error.message);
          return;
        }
        if (error instanceof LastFmError &&
          (!Number.isInteger(error.code) || error.code === 408 || error.code === 429 || error.code >= 500)) {
          console.warn(`Could not check Last.fm authorization for Discord user ${userId}; will retry:`, error.message);
          continue;
        }
        if (error instanceof LastFmError && ![11, 16, 29].includes(error.code)) {
          delete config.pending[userId];
          db.save();
          await notifyUser(client, userId, `Last.fm could not authorize this request. Run \`${prefix}fm login\` to try again.`);
          console.error(`Last.fm authorization failed for Discord user ${userId}:`, error.message);
          continue;
        }
        console.warn(`Could not check Last.fm authorization for Discord user ${userId}:`, error.message);
        continue;
      }

      saveAccount(userId, account);
      await notifyUser(client, userId, `Your Last.fm account **${account.username}** is connected. Try \`${prefix}fm\` to see what you are listening to.`);
    }
  } finally {
    pollInProgress = false;
  }
}

let authorizationTimer;
function startAuthorizationPoller(client) {
  if (!process.env.LASTFM_API_KEY?.trim() || !process.env.LASTFM_API_SECRET?.trim()) return null;
  if (authorizationTimer) clearInterval(authorizationTimer);
  const poll = () => pollPendingAuthorizations(client)
    .catch((error) => console.error('Last.fm authorization poll failed:', error));
  void poll();
  authorizationTimer = setInterval(poll, AUTHORIZATION_POLL_INTERVAL);
  authorizationTimer.unref?.();
  return authorizationTimer;
}

module.exports = {
  LastFmError,
  apiCall,
  apiSignature,
  authorizationUrl,
  getAccount,
  getNowPlaying,
  pollPendingAuthorizations,
  removeAccount,
  removePendingAuthorization,
  requestAuthorizationToken,
  requestSession,
  savePendingAuthorization,
  startAuthorizationPoller,
};
