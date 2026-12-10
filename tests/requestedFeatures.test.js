const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const {
  ApplicationCommandOptionType, Collection, ChannelType, MessageFlags, PermissionFlagsBits, ButtonStyle,
} = require('discord.js');
const { createCanvas, loadImage } = require('@napi-rs/canvas');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'requested-features-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const db = require('../src/utils/db');
const onMessage = require('../src/events/messageCreate');
const quote = require('../src/commands/utility/quote');
const afk = require('../src/commands/utility/afk');
const roles = require('../src/commands/moderation/roles');
const unban = require('../src/commands/moderation/unban');
const tickets = require('../src/utils/tickets');
const instagram = require('../src/utils/instagram');
const ig = require('../src/commands/utility/ig');
const tiktok = require('../src/commands/utility/tiktok');
const tiktokApi = require('../src/utils/tiktok');
const { getTikTokEmoji, loadTikTokEmoji } = require('../src/utils/tiktokEmoji');
const { pollTikTokFeeds } = require('../src/utils/tiktokPoller');
const { interactionContext, toSlashCommand } = require('../src/utils/slash');
const { renderQuote, wrapText } = require('../src/utils/quoteImage');
const { getInstagramEmoji, loadInstagramEmoji } = require('../src/utils/instagramEmoji');
const robloxApi = require('../src/utils/roblox');
const roblox = require('../src/commands/utility/roblox');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

function messageFixture(id = 'guild') {
  const sent = [];
  const client = {
    prefix: ',', commands: new Collection([[quote.name, quote], [afk.name, afk], [roblox.name, roblox]]),
    aliases: new Collection(), user: { id: '999999999999999999' },
  };
  const guild = { id, ownerId: 'owner' };
  const message = {
    content: '', guild, client,
    author: { id: '111111111111111111', username: 'Alice', bot: false },
    member: { permissions: { has: () => true } },
    mentions: { users: new Collection() },
    channel: { id: 'channel', send: async (payload) => { sent.push(payload); return payload; }, permissionsFor: () => ({ has: () => true }) },
    reply: async (payload) => { sent.push(payload); return payload; },
  };
  return { message, client, guild, sent };
}

function instagramPage(username, name = 'Profile Name', image = '') {
  return new Response(`<html><head><meta content="${name} (&#064;${username}) &#x2022; Instagram photos and videos" property="og:title"><meta property="og:description" content="89K Followers, 229 Following, 1 Posts - See Instagram photos and videos from ${name} (&#064;${username})">${image ? `<meta property="og:image" content="${image}">` : ''}</head></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function tiktokPage(username = 'creator', latestVideoId = '12345', isLive = false) {
  const state = {
    __DEFAULT_SCOPE__: {
      'webapp.user-detail': {
        userInfo: {
          user: {
            uniqueId: username, nickname: 'Creator Name', avatarLarger: 'https://p16-sign.tiktokcdn.com/avatar.jpg',
            roomId: isLive ? '98765' : '0',
          },
          stats: { followerCount: 9541, followingCount: 21, heartCount: 75300, videoCount: 56 },
        },
      },
    },
    ItemModule: {
      [latestVideoId]: { id: latestVideoId, createTime: 1700000000, desc: 'A new post' },
    },
  };
  return new Response(`<html><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify(state)}</script></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function robloxFetch(url, options) {
  const parsed = new URL(url);
  if (parsed.pathname === '/v1/usernames/users' && options.method === 'POST') {
    return new Response(JSON.stringify({ data: [{ id: 123, name: 'Builderman' }] }));
  }
  if (parsed.pathname === '/v1/users/123') {
    return new Response(JSON.stringify({ id: 123, name: 'Builderman', created: '2006-02-27T00:00:00.000Z' }));
  }
  if (parsed.pathname.endsWith('/followings/count')) return new Response(JSON.stringify({ count: 7 }));
  if (parsed.pathname.endsWith('/followers/count')) return new Response(JSON.stringify({ count: 89 }));
  if (parsed.pathname === '/v1/users/avatar') {
    return new Response(JSON.stringify({ data: [{ targetId: 123, imageUrl: 'https://tr.rbxcdn.com/avatar.png' }] }));
  }
  if (parsed.pathname === '/v1/users/123/badges') {
    return new Response(JSON.stringify({ data: [{ id: 456, name: 'Welcome', displayName: 'Welcome Badge' }] }));
  }
  throw new Error(`Unexpected Roblox request: ${parsed.href}`);
}

test('prefix quote renders a replied-to message into a PNG and checks history permission', async () => {
  const { message, client, sent } = messageFixture('quote');
  const avatar = createCanvas(2, 2).toBuffer('image/png');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(avatar);
  try {
    message.content = ',quote';
    message.reference = { messageId: '123456789012345678', channelId: 'channel' };
    message.fetchReference = async () => ({
      content: 'Hello, world!', createdTimestamp: 1700000000000,
      author: { username: 'Bob', displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/2.png' },
    });
    await onMessage.execute(client, message);
    assert.deepEqual([...sent[0].files[0].attachment.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    message.channel.permissionsFor = () => ({ has: () => false });
    await onMessage.execute(client, message);
    assert.match(sent[1].embeds[0].data.description, /Read Message History/);
    message.reference.channelId = 'another-channel';
    await onMessage.execute(client, message);
    assert.match(sent[2].embeds[0].data.description, /this channel/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('prefix quote renders text entered with the command as the invoking user', async () => {
  const { message, client, sent } = messageFixture('quote-text');
  const avatar = createCanvas(2, 2).toBuffer('image/png');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(avatar);
  try {
    message.content = ',quote Jaja un día';
    message.member = null;
    message.author.displayAvatarURL = () => 'https://cdn.discordapp.com/avatars/1/2.png';
    await onMessage.execute(client, message);
    assert.deepEqual([...sent[0].files[0].attachment.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  } finally {
    global.fetch = originalFetch;
  }
});

test('quote uses the selected member avatar, display name and tag in the requested layout', async () => {
  const avatar = createCanvas(16, 16);
  const avatarContext = avatar.getContext('2d');
  avatarContext.fillStyle = '#ff0000';
  avatarContext.fillRect(0, 0, 16, 16);
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    assert.equal(url.hostname, 'cdn.discordapp.com');
    assert.match(url.pathname, /guilds/);
    return new Response(avatar.toBuffer('image/png'));
  };
  const selected = {
    content: 'hello world', author: { username: 'account', tag: 'account', globalName: 'Profile' },
    member: { displayName: 'Display Name', displayAvatarURL: () => 'https://cdn.discordapp.com/guilds/1/users/2/avatars/3.png' },
  };
  const context = createCanvas(200, 200).getContext('2d');
  context.font = '30px sans-serif';
  const spaced = 'hello  world  from  Discord';
  assert.equal(wrapText(context, spaced, 100).join(''), spaced);
  async function pixels(message) {
    const png = await renderQuote(message);
    const image = await loadImage(png);
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    return { image, context };
  }
  try {
    const first = await pixels(selected);
    assert.equal(first.image.width, 1200);
    assert.equal(first.image.height, 630);
    const red = (x) => first.context.getImageData(x, 300, 1, 1).data[0];
    assert.ok(red(100) > 240);
    assert.ok(red(300) < red(100) && red(400) < red(300));
    assert.ok(red(500) < red(400) && red(540) < red(500));
    assert.ok(red(560) < 5);
    const firstAttribution = first.context.getImageData(610, 300, 540, 130).data;
    const changed = await pixels({
      ...selected, author: { ...selected.author, tag: 'different_account' },
      member: { ...selected.member, displayName: 'Another Name' },
    });
    const changedAttribution = changed.context.getImageData(610, 300, 540, 130).data;
    assert.notDeepEqual(firstAttribution, changedAttribution);
    const long = await pixels({ ...selected, content: Array(30).fill('Long message').join('\n') });
    assert.equal(long.image.height, 630);
  } finally {
    global.fetch = originalFetch;
  }
});

test('quote fails instead of producing an image without the selected avatar', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(null, { status: 404 });
  try {
    await assert.rejects(renderQuote({
      content: 'hello',
      author: { username: 'account', displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/2.png' },
    }), /Avatar download failed/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('quote renders transparent avatars on a visible background instead of black', async () => {
  const avatar = createCanvas(2, 2).toBuffer('image/png');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(avatar);
  try {
    const png = await renderQuote({
      content: 'hello',
      author: {
        username: 'account',
        displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/2.png',
      },
    });
    const image = await loadImage(png);
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const pixel = context.getImageData(100, 300, 1, 1).data;
    assert.ok(pixel[0] > 0 || pixel[1] > 0 || pixel[2] > 0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('roles is available to members in both prefix and slash metadata', () => {
  assert.equal(roles.permissions, undefined);
  assert.equal(toSlashCommand(roles).default_member_permissions, undefined);
  assert.equal(toSlashCommand(quote).options[0].name, 'message_id');
});

test('AFK persists, notifies once for mention and reply, and clears on return', async () => {
  const { message, client, guild, sent } = messageFixture('afk');
  message.content = ',afk eating lunch';
  await onMessage.execute(client, message);
  const saved = JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8'));
  assert.equal(saved.afk.afk[message.author.id].reason, 'eating lunch');
  message.content = ',afk still away';
  await onMessage.execute(client, message);
  assert.equal(db.guild(guild.id).afk[message.author.id].reason, 'still away');
  const awayId = message.author.id;
  message.author = { id: '222222222222222222', bot: false };
  message.mentions.users.set(awayId, { id: awayId });
  message.mentions.repliedUser = { id: awayId };
  message.reference = { messageId: '123456789012345678', channelId: 'channel' };
  message.content = 'hello';
  await onMessage.execute(client, message);
  const description = sent.at(-1).embeds[0].data.description;
  assert.match(description, /still away.*<t:\d+:R>/);
  assert.equal(description.split(awayId).length - 1, 1);
  assert.deepEqual(sent.at(-1).allowedMentions, { parse: [] });
  message.author.id = awayId;
  message.mentions.users.clear();
  message.mentions.repliedUser = null;
  message.reference = null;
  await onMessage.execute(client, message);
  assert.match(sent.at(-1).embeds[0].data.description, /Welcome back/);
  assert.equal(db.guild(guild.id).afk[awayId], undefined);
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8')).afk.afk[awayId], undefined);
});

test('Instagram validates usernames and uses Meta without exposing the token in the URL', async () => {
  assert.throws(() => instagram.normalizeUsername('bad..name'), instagram.InstagramError);
  await assert.rejects(instagram.getProfile('user', { accessToken: '', accountId: '' }), /configure/);
  const profile = await instagram.getProfile('@User', {
    accessToken: 'test-token', accountId: '123',
    fetchImpl: async (url, options) => {
      assert.equal(url.hostname, 'graph.facebook.com');
      assert.equal(url.href.includes('test-token'), false);
      assert.equal(options.headers.authorization, 'Bearer test-token');
      assert.equal(options.redirect, 'error');
      assert.match(url.searchParams.get('fields'), /profile_picture_url/);
      return { ok: true, json: async () => ({ business_discovery: { username: 'user', followers_count: 7 } }) };
    },
  });
  assert.equal(profile.followers_count, 7);
  await assert.rejects(instagram.getProfile('user', {
    accessToken: 'x', accountId: '123',
    fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 190 } }) }),
  }), /invalid or expired/);
});

test('Roblox profile lookup validates usernames and combines public profile details', async () => {
  assert.throws(() => robloxApi.normalizeUsername('bad..name'), robloxApi.RobloxError);
  let requests = 0;
  const profile = await robloxApi.getProfile('@Builderman', {
    fetchImpl: async (url, options) => {
      requests += 1;
      assert.equal(options.redirect, 'error');
      return robloxFetch(url, options);
    },
  });
  assert.equal(requests, 6);
  assert.deepEqual(profile, {
    id: 123,
    username: 'Builderman',
    created: new Date('2006-02-27T00:00:00.000Z'),
    followingCount: 7,
    followersCount: 89,
    avatarUrl: 'https://tr.rbxcdn.com/avatar.png',
    badges: [{ id: 456, name: 'Welcome', displayName: 'Welcome Badge' }],
  });
});

test('Roblox profile stays available when badges require authentication', async () => {
  const profile = await robloxApi.getProfile('Builderman', {
    fetchImpl: async (url, options) => new URL(url).hostname === 'badges.roblox.com'
      ? new Response('{"errors":[{"message":"Authentication token is missing"}]}', { status: 401 })
      : robloxFetch(url, options),
  });
  assert.equal(profile.badges, null);
  assert.match(JSON.stringify(roblox.profileCard(profile)), /Badges:\*\* Unavailable from Roblox/);
});

test('Roblox alias returns a profile card and enforces the four-second cooldown', async () => {
  const { message, client, sent } = messageFixture('roblox');
  const originalFetch = global.fetch;
  let requests = 0;
  global.fetch = async (url, options) => {
    requests += 1;
    return robloxFetch(url, options);
  };
  client.aliases.set('rblx', 'roblox');
  message.content = ',rblx Builderman';
  try {
    await onMessage.execute(client, message);
    const card = JSON.stringify(sent[0].components[0].toJSON());
    assert.match(card, /https:\/\/www\.roblox\.com\/users\/123\/profile/);
    assert.match(card, /Following:\*\* 7/);
    assert.match(card, /Followers:\*\* 89/);
    assert.match(card, /Welcome Badge/);
    assert.match(card, /Last Online:\*\* N\/A/);
    assert.match(card, /https:\/\/tr\.rbxcdn\.com\/avatar\.png/);
    assert.deepEqual(sent[0].allowedMentions, { parse: [] });

    await onMessage.execute(client, message);
    assert.equal(requests, 6);
    assert.match(sent[1].embeds[0].data.description, /Wait 4 seconds/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Roblox help shows the requested command metadata and cooldown', async () => {
  const { message, client, sent } = messageFixture('roblox-help');
  const collector = new EventEmitter();
  client.aliases.set('rblx', 'roblox');
  message.channel.send = async (payload) => {
    sent.push(payload);
    return { createMessageComponentCollector: () => collector, edit: async (value) => sent.push(value) };
  };
  message.content = ',roblox';
  await onMessage.execute(client, message);
  const help = JSON.stringify(sent[0].components[0].toJSON());
  assert.match(help, /Group Command: roblox/);
  assert.match(help, /,roblox \(username\)/);
  assert.match(help, /,roblox Hi1/);
  assert.match(help, /rblx/);
  assert.match(help, /Cooldown:\*\* <:cooldown:743092875939807302> 4 seconds/);
  assert.match(help, /Module: information/);
});

test('Instagram public profile metadata is parsed without inventing exact counts or privacy', async () => {
  const profile = await instagram.getPublicProfile('user', {
    fetchImpl: async (url, options) => {
      assert.equal(url.hostname, 'www.instagram.com');
      assert.equal(options.redirect, 'error');
      return instagramPage('user', 'Sagss &amp; R');
    },
  });
  assert.deepEqual(profile, { username: 'user', name: 'Sagss & R', followers_count: '89K', follows_count: '229', media_count: '1' });
  const withImage = await instagram.getPublicProfile('user', {
    fetchImpl: async () => instagramPage('user', 'Name', 'https://cdn.example/avatar.jpg?a=1&amp;b=2'),
  });
  assert.equal(withImage.profile_picture_url, 'https://cdn.example/avatar.jpg?a=1&b=2');
  await assert.rejects(instagram.getPublicProfile('user', { fetchImpl: async () => instagramPage('other') }), /did not provide public details/);
  await assert.rejects(instagram.getPublicProfile('user', { fetchImpl: async () => new Response('rate limited', { status: 429 }) }), /rate-limited/);
  await assert.rejects(instagram.getPublicProfile('user', { fetchImpl: async () => new Response('<html><head></head></html>', { headers: { 'content-type': 'text/html' } }) }), /did not provide public details/);
});

test('Instagram profile card uses an available profile image and rejects unsafe image URLs', async () => {
  const { message, sent } = messageFixture('instagram-images');
  const originalFetch = global.fetch;
  const originalToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const originalAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  process.env.INSTAGRAM_ACCESS_TOKEN = 'test-token';
  process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '123';
  try {
    global.fetch = async (url) => url.hostname === 'www.instagram.com'
      ? instagramPage('user', 'Name', 'https://cdn.example/public.jpg')
      : { ok: true, json: async () => ({ business_discovery: {
        username: 'user', profile_picture_url: 'https://cdn.example/meta.jpg',
      } }) };
    await ig.execute(message, ['user']);
    assert.equal(sent.at(-1).components[0].toJSON().components[2].accessory.media.url, 'https://cdn.example/meta.jpg');
    assert.equal(sent.at(-1).files, undefined);

    global.fetch = async (url) => url.hostname === 'www.instagram.com'
      ? instagramPage('user', 'Name', 'https://cdn.example/public.jpg')
      : { ok: true, json: async () => ({ business_discovery: {
        username: 'user', profile_picture_url: 'http://example.com/unsafe.jpg',
      } }) };
    await ig.execute(message, ['user']);
    assert.equal(sent.at(-1).components[0].toJSON().components[2].accessory.media.url, 'https://cdn.example/public.jpg');

    delete process.env.INSTAGRAM_ACCESS_TOKEN;
    delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    global.fetch = async () => instagramPage('user', 'Name', 'http://example.com/unsafe.jpg');
    await ig.execute(message, ['user']);
    assert.equal(sent.at(-1).components[0].toJSON().components[2].accessory.media.url, 'attachment://instagram-placeholder.png');
    assert.equal(sent.at(-1).files[0].name, 'instagram-placeholder.png');
  } finally {
    global.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN;
    else process.env.INSTAGRAM_ACCESS_TOKEN = originalToken;
    if (originalAccount === undefined) delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    else process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = originalAccount;
  }
});

test('Instagram embed combines public profile details and verified Meta counts without inventing privacy', async () => {
  const { message, sent } = messageFixture('instagram');
  const originalFetch = global.fetch;
  const originalToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const originalAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  process.env.INSTAGRAM_ACCESS_TOKEN = 'test-token';
  process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '123';
  global.fetch = async (url) => url.hostname === 'www.instagram.com'
    ? instagramPage('user', 'Sagss R')
    : { ok: true, json: async () => ({ business_discovery: { username: 'user', followers_count: 7, media_count: 2 } }) };
  try {
    await ig.execute(message, ['user']);
    const card = sent[0].components[0].toJSON();
    assert.match(card.components[0].content, /Sagss R \(@user\).*https:\/\/www\.instagram\.com\/user\//);
    assert.doesNotMatch(card.components[0].content, /❔|🔒|🔓/);
    assert.match(card.components[2].components[0].content, /Posts:\*\* 2/);
    assert.match(card.components[2].components[0].content, /Following:\*\* 229/);
    assert.match(card.components[2].components[0].content, /Followers:\*\* 7/);
    assert.match(card.components[3].content, /^-# .* Instagram$/);
    assert.equal(card.components[2].accessory.media.url, 'attachment://instagram-placeholder.png');
    assert.equal(sent[0].files[0].name, 'instagram-placeholder.png');
    assert.deepEqual([...sent[0].files[0].attachment.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.deepEqual(sent[0].allowedMentions, { parse: [] });
  } finally {
    global.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN;
    else process.env.INSTAGRAM_ACCESS_TOKEN = originalToken;
    if (originalAccount === undefined) delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    else process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = originalAccount;
  }
});

test('Instagram shows public details without credentials and surfaces unavailable profiles', async () => {
  const { message, sent } = messageFixture('instagram-fallback');
  const originalFetch = global.fetch;
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => warnings.push(args.join(' '));
  const originalToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const originalAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  delete process.env.INSTAGRAM_ACCESS_TOKEN;
  delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  try {
    global.fetch = async () => instagramPage('person_name');
    await ig.execute(message, ['@person_name']);
    let card = JSON.stringify(sent.at(-1).components[0].toJSON());
    assert.match(card, /https:\/\/www\.instagram\.com\/person_name\//);
    assert.match(card, /@person_name/);
    assert.doesNotMatch(card, /person\\\\_name/);
    assert.match(card, /Posts:\*\* 1/);
    assert.match(card, /Following:\*\* 229/);
    assert.match(card, /Followers:\*\* 89K/);
    assert.doesNotMatch(card, /❔|🔒|🔓/);
    process.env.INSTAGRAM_ACCESS_TOKEN = 'test-token';
    process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '123';
    global.fetch = async (url) => url.hostname === 'www.instagram.com'
      ? new Response('rate limited', { status: 429 })
      : { ok: false, status: 400, json: async () => ({ error: { code: 190 } }) };
    await ig.execute(message, ['person']);
    assert.match(sent.at(-1).embeds[0].data.description, /rate-limited/);
    assert.match(warnings.at(-1), /invalid or expired/);
    await ig.execute(message, ['bad..name']);
    const embed = sent.at(-1).embeds[0].data;
    assert.match(embed.description, /valid Instagram username/);
    assert.equal(embed.url, undefined);
  } finally {
    global.fetch = originalFetch;
    console.warn = originalWarn;
    if (originalToken === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN;
    else process.env.INSTAGRAM_ACCESS_TOKEN = originalToken;
    if (originalAccount === undefined) delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    else process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = originalAccount;
  }
});

test('Instagram uses the supplied application emoji in the profile card', async () => {
  let uploaded;
  await loadInstagramEmoji({ application: { emojis: {
    fetch: async () => new Collection(),
    create: async (data) => { uploaded = data; return { name: data.name, id: '123456789012345678' }; },
  } } });
  assert.equal(path.basename(uploaded.attachment), 'instagram_icon.png');
  assert.equal(getInstagramEmoji(), '<:ig_profile_logo:123456789012345678>');
  const { message, sent } = messageFixture('instagram-emoji');
  const originalToken = process.env.INSTAGRAM_ACCESS_TOKEN;
  const originalAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  const originalWarn = console.warn;
  const originalFetch = global.fetch;
  delete process.env.INSTAGRAM_ACCESS_TOKEN;
  delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
  console.warn = () => {};
  global.fetch = async () => instagramPage('person');
  try {
    await ig.execute(message, ['person']);
    assert.match(JSON.stringify(sent[0].components[0].toJSON()), /<:ig_profile_logo:123456789012345678>/);
  } finally {
    console.warn = originalWarn;
    global.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.INSTAGRAM_ACCESS_TOKEN;
    else process.env.INSTAGRAM_ACCESS_TOKEN = originalToken;
    if (originalAccount === undefined) delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    else process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = originalAccount;
  }
});

test('prefix Instagram help displays a working single-page selector', async () => {
  const { message, client, sent } = messageFixture('instagram-help');
  const collector = new EventEmitter();
  client.commands.set('ig', ig);
  message.content = ',ig';
  message.channel.send = async (payload) => {
    sent.push(payload);
    return { createMessageComponentCollector: () => collector, edit: async (value) => sent.push(value) };
  };
  await onMessage.execute(client, message);
  const help = JSON.stringify(sent[0].components[0].toJSON());
  assert.match(help, /Group Command: instagram/);
  assert.match(help, /,instagram \(username\)/);
  assert.match(help, /Page 1\/1/);
  assert.match(help, /instagram_help/);
  let updated;
  await collector.listeners('collect')[0]({
    user: message.author, values: ['instagram'], update: async (payload) => { updated = payload; },
  });
  assert.match(JSON.stringify(updated.components[0].toJSON()), /Group Command: instagram/);
  collector.emit('end');
});

test('TikTok profiles render the requested card and load the supplied emoji', async () => {
  let uploaded;
  await loadTikTokEmoji({ application: { emojis: {
    fetch: async () => new Collection(),
    create: async (data) => { uploaded = data; return { name: data.name, id: '987654321098765432' }; },
  } } });
  assert.equal(path.basename(uploaded.attachment), 'tiktok_icon.png');
  assert.equal(getTikTokEmoji(), '<:tiktok_profile_logo:987654321098765432>');
  assert.equal(tiktokApi.normalizeUsername('https://www.tiktok.com/@creator'), 'creator');
  assert.throws(() => tiktokApi.normalizeUsername('bad..name'), tiktokApi.TikTokError);

  const { message, client, sent } = messageFixture('tiktok-profile');
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    assert.equal(String(url), 'https://www.tiktok.com/@creator');
    return tiktokPage();
  };
  try {
    const profile = await tiktokApi.getPublicProfile('@creator');
    assert.deepEqual(profile, {
      username: 'creator',
      name: 'Creator Name',
      avatarUrl: 'https://p16-sign.tiktokcdn.com/avatar.jpg',
      followers: 9541,
      following: 21,
      likes: 75300,
      videoCount: 56,
      isLive: false,
      latestVideo: { id: '12345', description: 'A new post', url: 'https://www.tiktok.com/@creator/video/12345' },
    });
    await tiktok.execute(message, ['creator'], client);
    const card = sent[0].components[0].toJSON();
    assert.match(card.components[0].content, /Creator Name \(@creator\).*https:\/\/www\.tiktok\.com\/@creator/);
    assert.match(card.components[2].components[0].content, /Likes:\*\* 75,300/);
    assert.match(card.components[2].components[0].content, /Followers:\*\* 9,541/);
    assert.match(card.components[2].components[0].content, /Following:\*\* 21/);
    assert.equal(card.components[2].accessory.media.url, 'https://p16-sign.tiktokcdn.com/avatar.jpg');
    assert.match(card.components[3].content, /<:tiktok_profile_logo:987654321098765432> TikTok/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('prefix `,tt` opens TikTok help and profile lookup', async () => {
  const { message, client, sent } = messageFixture('tiktok-help');
  const collector = new EventEmitter();
  client.commands.set('tiktok', tiktok);
  client.aliases.set('tt', 'tiktok');
  message.content = ',tt';
  message.channel.send = async (payload) => {
    sent.push(payload);
    return { createMessageComponentCollector: () => collector, edit: async (value) => sent.push(value) };
  };
  await onMessage.execute(client, message);
  const help = JSON.stringify(sent[0].components[0].toJSON());
  assert.match(help, /Group Command: tiktok/);
  assert.match(help, /Page 1\/7 \(7 entries\)/);
  assert.match(help, /tiktok message view/);
  let updated;
  await collector.listeners('collect')[0]({
    user: message.author, values: ['live'], update: async (payload) => { updated = payload; },
  });
  assert.match(JSON.stringify(updated.components[0].toJSON()), /Command: tiktok live/);
  const slash = toSlashCommand(tiktok);
  assert.equal(slash.name, 'tiktok');
  assert.ok(slash.options.some((option) => option.name === 'profile'));
  const slashContext = interactionContext({
    commandName: 'tiktok',
    options: {
      getSubcommand: () => 'profile',
      getSubcommandGroup: () => null,
      get: (name) => name === 'username'
        ? { type: ApplicationCommandOptionType.String, value: 'creator' }
        : null,
    },
  }, client);
  assert.deepEqual(slashContext.args, ['profile', 'creator']);
});

test('TikTok lookup reports invalid, unavailable, and malformed profiles', async () => {
  await assert.rejects(tiktokApi.getPublicProfile('bad..name'), tiktokApi.TikTokError);
  await assert.rejects(
    tiktokApi.getPublicProfile('creator', { fetchImpl: async () => new Response('rate limited', { status: 429 }) }),
    /rate-limited/,
  );
  await assert.rejects(
    tiktokApi.getPublicProfile('creator', { fetchImpl: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }),
    /did not provide profile details/,
  );
});

test('TikTok feed setup, message controls, live alerts, and removal work', async () => {
  const { message, client, guild, sent } = messageFixture('tiktok-feeds');
  const channelId = '123456789012345678';
  const notifications = [];
  const channel = {
    id: channelId,
    isTextBased: () => true,
    async send(payload) { notifications.push(payload); },
  };
  guild.channels = { cache: new Collection([[channelId, channel]]) };
  client.guilds = { cache: new Collection([[guild.id, guild]]) };
  let videoId = 'initial';
  let isLive = false;
  const originalFetch = global.fetch;
  global.fetch = async () => tiktokPage('creator', videoId, isLive);
  try {
    await tiktok.execute(message, ['add', `<#${channelId}>`, '@creator'], client);
    const config = db.guild(guild.id).tiktokFeeds.creator;
    assert.equal(config.channels[0].lastVideoId, 'initial');
    message.content = ',tt message set creator New video: {url} --pingable on';
    await tiktok.execute(message, ['message', 'set', 'creator', 'New', 'video:', '{url}', '--pingable', 'on'], client);
    assert.equal(config.message, 'New video: {url}');
    assert.equal(config.pingable, true);
    await tiktok.execute(message, ['message', 'view', 'creator'], client);
    assert.match(sent.at(-1).embeds[0].data.description, /New video: \{url\}/);
    await tiktok.execute(message, ['live', 'creator', 'on'], client);
    assert.equal(config.live, true);

    videoId = 'new-video';
    isLive = true;
    await pollTikTokFeeds(client);
    assert.equal(notifications.length, 2);
    assert.match(notifications[0].content, /New video: https:\/\/www\.tiktok\.com\/@creator\/video\/new-video/);
    assert.deepEqual(notifications[0].allowedMentions, { parse: ['users', 'roles'] });
    assert.match(notifications[1].content, /is live on TikTok/);

    await tiktok.execute(message, ['remove', `<#${channelId}>`, 'creator'], client);
    assert.equal(db.guild(guild.id).tiktokFeeds.creator, undefined);
  } finally {
    global.fetch = originalFetch;
  }
});

test('ticket setup creates private tickets, closes them, and allows reopening', async () => {
  const { message, guild } = messageFixture('tickets');
  const channels = new Map();
  const created = [];
  guild.channels = {
    create: async (options) => {
      const channel = {
        id: String(created.length + 1), type: options.type, parentId: options.parent, options,
        send: async (payload) => { channel.payload = payload; return { id: 'panel-message' }; },
        permissionOverwrites: { edit: async (id, changes) => { channel.edit = { id, changes }; } },
        setName: async (name) => { channel.name = name; },
      };
      created.push(channel);
      channels.set(channel.id, channel);
      return channel;
    },
    fetch: async (id) => channels.get(id),
  };
  await tickets.setupTickets(message);
  const config = db.guild(guild.id).tickets;
  assert.equal(created[0].type, ChannelType.GuildCategory);
  assert.equal(created[1].parentId, created[0].id);
  const panel = created[1].payload;
  assert.equal(panel.flags, MessageFlags.IsComponentsV2);
  const components = panel.components[0].toJSON().components;
  assert.match(components[0].content, /Premium.*open a ticket/);
  assert.deepEqual(components[1].components.map((button) => [button.label, button.style, button.emoji.name]), [
    ['Open', ButtonStyle.Success, '🎫'], ['Question', ButtonStyle.Primary, '🔀'], ['Other', ButtonStyle.Secondary, '📎'],
  ]);
  assert.equal(config.panelVersion, 2);
  const replies = [];
  const interaction = {
    guild, client: message.client, user: message.author, channel: created[1], message: { id: config.panelMessage },
    member: { permissions: { has: () => false } }, customId: 'ticket_question',
    isButton: () => true, deferReply: async () => {}, editReply: async (payload) => replies.push(payload),
  };
  await Promise.all([tickets.handleInteraction(interaction), tickets.handleInteraction(interaction)]);
  assert.equal(created.length, 3);
  const ticket = created[2];
  assert.equal(ticket.parentId, created[0].id);
  assert.ok(ticket.options.permissionOverwrites[0].deny.includes(PermissionFlagsBits.ViewChannel));
  assert.equal(ticket.options.permissionOverwrites[1].id, message.author.id);
  interaction.channel = ticket;
  interaction.customId = 'ticket_close';
  interaction.user = { id: '333333333333333333' };
  await tickets.handleInteraction(interaction);
  assert.match(replies.at(-1).content, /creator or an administrator/);
  interaction.user = message.author;
  await tickets.handleInteraction(interaction);
  assert.deepEqual(ticket.edit, { id: message.author.id, changes: { ViewChannel: false } });
  assert.equal(ticket.name, 'ticket-close');
  assert.equal(config.open[message.author.id], undefined);
  interaction.channel = created[1];
  interaction.customId = 'ticket_open';
  await tickets.handleInteraction(interaction);
  assert.equal(created.length, 4);
});

test('existing ticket panels are updated without changing other messages', async () => {
  const { guild, client } = messageFixture('ticket-migration');
  const config = db.guild(guild.id);
  config.tickets = { panel: 'panel', panelMessage: 'message', open: {} };
  let edited;
  let authorId = client.user.id;
  const oldPanel = { get author() { return { id: authorId }; }, edit: async (payload) => { edited = payload; } };
  guild.channels = { fetch: async (id) => {
    assert.equal(id, 'panel');
    return { type: ChannelType.GuildText, messages: { fetch: async (messageId) => {
      assert.equal(messageId, 'message');
      return oldPanel;
    } } };
  } };
  client.guilds = { cache: new Collection([[guild.id, guild]]) };
  await tickets.initializeTicketPanels(client);
  assert.equal(edited.flags, MessageFlags.IsComponentsV2);
  assert.equal(edited.content, null);
  assert.deepEqual(edited.embeds, []);
  assert.equal(config.tickets.panelVersion, 2);
  edited = null;
  await tickets.initializeTicketPanels(client);
  assert.equal(edited, null);
  delete config.tickets.panelVersion;
  authorId = 'another-bot';
  const originalError = console.error;
  let logged = false;
  console.error = () => { logged = true; };
  try {
    await tickets.initializeTicketPanels(client);
    assert.equal(edited, null);
    assert.equal(config.tickets.panelVersion, undefined);
    assert.equal(logged, true);
  } finally {
    console.error = originalError;
  }
});

test('unban distinguishes an absent ban from other Discord errors', async () => {
  const { message, guild, sent, client } = messageFixture('unban');
  client.users = { fetch: async () => ({ id: '123456789012345678', username: 'Target' }) };
  guild.members = { unban: async () => { const error = new Error('Unknown Ban'); error.code = 10026; throw error; } };
  await unban.execute(message, ['123456789012345678'], client);
  assert.match(sent[0].embeds[0].data.description, /Couldn't find a ban.*Target/);
  assert.deepEqual(sent[0].allowedMentions, { parse: [] });
});
