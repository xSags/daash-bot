const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'lastfm-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');
const previousCredentials = {
  key: process.env.LASTFM_API_KEY,
  secret: process.env.LASTFM_API_SECRET,
};
process.env.LASTFM_API_KEY = 'test-api-key';
process.env.LASTFM_API_SECRET = 'test-api-secret';
const lastfm = require('../src/utils/lastfm');
const command = require('../src/commands/utility/lastfm');
const db = require('../src/utils/db');

after(() => {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  if (previousCredentials.key === undefined) delete process.env.LASTFM_API_KEY;
  else process.env.LASTFM_API_KEY = previousCredentials.key;
  if (previousCredentials.secret === undefined) delete process.env.LASTFM_API_SECRET;
  else process.env.LASTFM_API_SECRET = previousCredentials.secret;
});

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return data; } };
}

test('Last.fm signatures follow the sorted API parameter format and omit excluded fields', () => {
  assert.equal(lastfm.apiSignature({
    method: 'auth.getToken',
    api_key: 'key',
    format: 'json',
    api_sig: 'ignored',
    callback: 'ignored',
    sk: 'ignored',
  }, 'secret'), 'b4705499705a550b07ca058a15bde9b0');
});

test('Last.fm reports a clear API access error instead of exposing Pro Required', async () => {
  await assert.rejects(
    lastfm.apiCall('user.getRecentTracks', { user: 'listener' }, {
      fetchImpl: async () => response({
        error: 33,
        message: 'Pro Required - The owner of this API key must have an active Pro subscription',
      }),
    }),
    (error) => {
      assert.equal(error.code, 33);
      assert.match(error.message, /cannot access listening history/);
      assert.doesNotMatch(error.message, /Pro Required/);
      return true;
    },
  );
});

test('Last.fm now-playing normalizes track, album art and scrobble counts', async () => {
  const data = {
    'user.getRecentTracks': { recenttracks: { track: [{
      name: 'Song',
      artist: { '#text': 'Artist', url: 'https://www.last.fm/music/Artist' },
      album: { '#text': 'Album' },
      image: [{ '#text': '' }, { '#text': 'https://img.example/cover.png' }],
      url: 'https://www.last.fm/music/Artist/_/Song',
      '@attr': { nowplaying: 'true' },
    }] } },
    'user.getInfo': { user: {
      name: 'listener',
      url: 'https://www.last.fm/user/listener',
      playcount: '234',
      image: [{ '#text': '' }, { '#text': 'https://img.example/avatar.png' }],
    } },
    'track.getInfo': { track: { userplaycount: '12' } },
  };
  const nowPlaying = await lastfm.getNowPlaying('listener', async (url) =>
    response(data[new URL(url).searchParams.get('method')]));
  assert.deepEqual({
    username: nowPlaying.username,
    track: nowPlaying.track,
    artist: nowPlaying.artist,
    album: nowPlaying.album,
    playcount: nowPlaying.playcount,
    totalScrobbles: nowPlaying.totalScrobbles,
    cover: nowPlaying.cover,
    userImage: nowPlaying.userImage,
    nowPlaying: nowPlaying.nowPlaying,
  }, {
    username: 'listener',
    track: 'Song',
    artist: 'Artist',
    album: 'Album',
    playcount: 12,
    totalScrobbles: 234,
    cover: 'https://img.example/cover.png',
    userImage: 'https://img.example/avatar.png',
    nowPlaying: true,
  });
});

test('Last.fm now-playing uses the requested card layout and links', async () => {
  const accountId = 'embed-user';
  db.global().lastfm.accounts[accountId] = { username: 'listener' };
  db.save();
  const data = {
    'user.getRecentTracks': { recenttracks: { track: [{
      name: 'Song',
      artist: { '#text': 'Artist', url: 'https://www.last.fm/music/Artist' },
      album: { '#text': 'Album' },
      image: [{ '#text': 'https://img.example/cover.png' }],
      url: 'https://www.last.fm/music/Artist/_/Song',
    }] } },
    'user.getInfo': { user: {
      name: 'listener',
      url: 'https://www.last.fm/user/listener',
      playcount: '234',
      image: [{ '#text': 'https://img.example/avatar.png' }],
    } },
    'track.getInfo': { track: { userplaycount: '12' } },
  };
  const originalFetch = global.fetch;
  let payload;
  global.fetch = async (url) => response(data[new URL(url).searchParams.get('method')]);
  const message = {
    author: { id: accountId },
    async reply(value) { payload = value; },
  };
  try {
    await command.execute(message, [], { prefix: ',' });
  } finally {
    global.fetch = originalFetch;
    lastfm.removeAccount(accountId);
  }
  const embed = payload.embeds[0].data;
  assert.equal(embed.author.name, 'Last.fm: listener');
  assert.equal(embed.author.icon_url, 'https://img.example/avatar.png');
  assert.equal(embed.title, 'Track');
  assert.match(embed.description, /\[Song\]\(https:\/\/www\.last\.fm\/music\/Artist\/_\/Song\)/);
  assert.match(embed.description, /\*\*Artist\*\*\n\[Artist\]\(https:\/\/www\.last\.fm\/music\/Artist\)/);
  assert.match(embed.description, /Playcount:\*\* 12 · \*\*Total Scrobbles:\*\* 234 · \*\*Album:\*\* Album/);
  assert.equal(embed.thumbnail.url, 'https://img.example/cover.png');
});

test('Last.fm authorization polling waits for approval and saves an approved session', async () => {
  const userId = 'authorization-user';
  lastfm.savePendingAuthorization(userId, 'approved-token');
  const notices = [];
  const client = {
    prefix: ',',
    users: {
      cache: { get: () => null },
      async fetch() { return { async send(content) { notices.push(content); } }; },
    },
  };
  await lastfm.pollPendingAuthorizations(client, {
    fetchImpl: async (url) => {
      assert.equal(new URL(url).searchParams.get('method'), 'auth.getSession');
      return response({ session: { name: 'listener', key: 'test-session-key' } });
    },
  });
  assert.equal(lastfm.getAccount(userId).username, 'listener');
  assert.equal(Object.hasOwn(lastfm.getAccount(userId), 'key'), false);
  assert.equal(db.global().lastfm.pending[userId], undefined);
  assert.match(notices[0], /account \*\*listener\*\* is connected/);
  lastfm.removeAccount(userId);
});

test('Last.fm authorization polling retains pending tokens until user approval', async () => {
  const userId = 'waiting-user';
  lastfm.savePendingAuthorization(userId, 'waiting-token');
  let fetchCount = 0;
  await lastfm.pollPendingAuthorizations({
    prefix: ',',
    users: { cache: { get: () => null }, async fetch() { throw new Error('unexpected DM'); } },
  }, {
    fetchImpl: async () => {
      fetchCount++;
      return response({ error: 14, message: 'Not authorized' });
    },
  });
  assert.equal(fetchCount, 1);
  assert.equal(db.global().lastfm.pending[userId].token, 'waiting-token');
  lastfm.removePendingAuthorization(userId, 'waiting-token');
});

test('Last.fm login sends the authorization button by DM and stores a pending token', async () => {
  const originalFetch = global.fetch;
  let directMessage;
  let reply;
  global.fetch = async (url) => {
    assert.equal(new URL(url).searchParams.get('method'), 'auth.getToken');
    return response({ token: 'dm-token' });
  };
  const message = {
    author: { id: 'login-user', async send(payload) { directMessage = payload; } },
    async reply(payload) { reply = payload; },
  };
  try {
    await command.execute(message, ['login'], { prefix: ',' });
  } finally {
    global.fetch = originalFetch;
  }
  const button = directMessage.components[0].components[0].toJSON();
  assert.equal(button.label, 'Authorize on Last.fm');
  assert.match(button.url, /last\.fm\/api\/auth/);
  assert.equal(db.global().lastfm.pending['login-user'].token, 'dm-token');
  assert.match(reply.embeds[0].data.description, /private Last\.fm authorization link/);
  lastfm.removePendingAuthorization('login-user', 'dm-token');
});
