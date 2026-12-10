const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Collection, UserFlagsBitField } = require('discord.js');
const userinfo = require('../src/commands/utility/userinfo');
const { executeCommand } = require('../src/events/messageCreate');

const userId = '123456789012345678';

function fixture({ member = true, userBanner = 'https://cdn.example/user-banner.png', serverBanner = 'https://cdn.example/server-banner.png' } = {}) {
  const replies = [];
  const fetchCalls = [];
  let serverBannerCalls = 0;
  let guildBadgeCalls = 0;
  const user = {
    id: userId,
    username: 'profile_user',
    displayName: 'Profile User',
    discriminator: '0',
    bot: false,
    createdTimestamp: 1_600_000_000_000,
    flags: new UserFlagsBitField(1 | 4194304),
    displayAvatarURL: () => 'https://cdn.example/avatar.png',
    bannerURL: () => userBanner,
    avatarDecorationURL: () => 'https://cdn.example/decoration.png',
    guildTagBadgeURL: () => {
      guildBadgeCalls++;
      return 'https://cdn.example/guild-badge.png';
    },
    primaryGuild: { identityEnabled: true, tag: 'TEAM' },
    collectibles: { nameplate: { label: 'Profile nameplate' } },
  };
  const client = {
    users: {
      async fetch(id, options) {
        fetchCalls.push([id, options]);
        return user;
      },
    },
  };
  const guildMember = {
    joinedTimestamp: 1_700_000_000_000,
    premiumSinceTimestamp: 1_710_000_000_000,
    roles: {
      cache: new Collection([['everyone', {}], ['moderator', {}]]),
      highest: { name: 'Moderator' },
    },
  };
  const guild = {
    id: '987654321098765432',
    name: 'Example server',
    bannerURL: () => { serverBannerCalls++; return serverBanner; },
    members: {
      async fetch() {
        if (member) return guildMember;
        const error = new Error('Unknown member');
        error.code = 10007;
        throw error;
      },
    },
  };
  const message = {
    guild,
    client,
    author: { id: '111111111111111111' },
    async reply(payload) { replies.push(payload); return payload; },
  };
  return {
    client,
    fetchCalls,
    guild,
    guildBadgeCalls: () => guildBadgeCalls,
    message,
    replies,
    serverBannerCalls: () => serverBannerCalls,
    user,
  };
}

test('prefix user dispatches to the user profile command', async () => {
  const f = fixture();
  f.message.content = ',user';
  f.message.channel = { send: async (payload) => { f.replies.push(payload); return payload; } };
  f.client.prefix = ',';
  f.client.commands = new Collection([[userinfo.name, userinfo]]);
  f.client.aliases = new Collection(userinfo.aliases.map((alias) => [alias, userinfo.name]));
  await executeCommand(f.client, f.message);
  assert.equal(f.replies.length, 1);
  assert.match(f.replies[0].embeds[0].toJSON().description, /@profile\\_user/);
});

test('uid shows public badges, profile details, and boost tenure without sending the server banner', async () => {
  const f = fixture();
  f.user.flags.add('BotHTTPInteractions');
  f.guild.members.fetch = async () => ({
    joinedTimestamp: 1_700_000_000_000,
    premiumSinceTimestamp: Date.now() - 400 * 24 * 60 * 60 * 1000,
    roles: {
      cache: new Collection([['everyone', {}], ['moderator', {}]]),
      highest: { name: 'Moderator' },
    },
  });
  await userinfo.execute(f.message, [userId]);

  const response = f.replies[0];
  const profile = response.embeds[0].toJSON();
  const fields = profile.fields;
  assert.deepEqual(f.fetchCalls.at(-1), [userId, { force: true }]);
  assert.equal(userinfo.aliases.includes('uid'), true);
  assert.match(profile.description, /@profile\\_user · 🛡️ ⚡ 🤖/);
  assert.doesNotMatch(profile.description, /Badges|Sin insignias públicas/);
  assert.equal(profile.image.url, 'https://cdn.example/user-banner.png');
  assert.deepEqual(fields.slice(0, 3).map((field) => field.name), ['Usuario', 'ID', 'Creado']);
  assert.ok(fields.slice(0, 3).every((field) => field.inline));
  assert.match(JSON.stringify(fields), /Unido/);
  assert.match(JSON.stringify(fields), /Top 1\/1 roles/);
  assert.match(JSON.stringify(fields), /Tenencia de Boost/);
  assert.doesNotMatch(JSON.stringify(fields), /Tenencia de Nitro/);
  assert.match(JSON.stringify(fields), /Decoración/);
  assert.match(JSON.stringify(fields), /Guild Tag/);
  assert.match(JSON.stringify(fields), /Enlaces/);
  const boost = fields.find((field) => field.name === 'Tenencia de Boost');
  assert.ok(boost);
  assert.match(boost.value, /✨ \*\*12 meses\*\* · hace \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost.value, /🔒 \*\*15 meses\*\* · faltan \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost.value, /<t:\d+:F>/);
  assert.equal(response.embeds.length, 1);
  assert.equal(response.files, undefined);
  assert.equal(f.serverBannerCalls(), 0);
  assert.match(profile.author.name, /TEAM/);
  assert.match(JSON.stringify(fields), /Guild Tag/);
  assert.match(JSON.stringify(fields), /guild-badge/);
  assert.equal(f.guildBadgeCalls(), 1);
  assert.doesNotMatch(JSON.stringify(fields), /server-banner/);
  assert.deepEqual(response.allowedMentions, { parse: [] });
});

test('uid hides the guild tag and badge when the user has disabled their primary guild identity', async () => {
  const f = fixture();
  f.user.primaryGuild.identityEnabled = false;
  await userinfo.execute(f.message, [userId]);

  const profile = f.replies[0].embeds[0].toJSON();
  assert.doesNotMatch(profile.author.name, /TEAM/);
  assert.doesNotMatch(JSON.stringify(profile.fields), /Guild Tag|TEAM|guild-badge/);
  assert.equal(f.guildBadgeCalls(), 0);
});

test('uid shows the Early Supporter badge only when the member has that public flag', async () => {
  const f = fixture();
  f.user.flags.add('PremiumEarlySupporter');
  await userinfo.execute(f.message, [userId]);

  const fields = f.replies[0].embeds[0].toJSON().fields;
  assert.match(f.replies[0].embeds[0].toJSON().description, /💎/);
  assert.equal(fields.find((field) => field.name === 'Insignia de Nitro').value, '💎 Early Supporter · insignia pública');
});

test('boost tenure shows the 1-month and upcoming 2-month milestones', async () => {
  const f = fixture();
  f.guild.members.fetch = async () => ({
    joinedTimestamp: 1_700_000_000_000,
    premiumSinceTimestamp: Date.now() - 45 * 24 * 60 * 60 * 1000,
    roles: {
      cache: new Collection([['everyone', {}], ['moderator', {}]]),
      highest: { name: 'Moderator' },
    },
  });
  await userinfo.execute(f.message, [userId]);

  const boost = f.replies[0].embeds[0].data.fields.find((field) => field.name.startsWith('Tenencia de Boost')).value;
  const fields = f.replies[0].embeds[0].data.fields;
  assert.match(boost, /✨ \*\*1 mes\*\* · hace \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost, /🔒 \*\*2 meses\*\* · faltan \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost, /<t:\d+:F>/);
  assert.equal(fields.find((field) => field.name === 'Tenencia de Boost').value, boost);
});

test('boost tenure under one month does not show a badge before the first milestone', async () => {
  const f = fixture();
  f.guild.members.fetch = async () => ({
    joinedTimestamp: 1_700_000_000_000,
    premiumSinceTimestamp: Date.now() - 3 * 24 * 60 * 60 * 1000,
    roles: {
      cache: new Collection([['everyone', {}], ['moderator', {}]]),
      highest: { name: 'Moderator' },
    },
  });
  await userinfo.execute(f.message, [userId]);

  const boost = f.replies[0].embeds[0].data.fields.find((field) => field.name === 'Tenencia de Boost').value;
  assert.match(boost, /✨ \*\*impulso activo\*\* · hace 0 meses, 3 días y \d+ horas/);
  assert.match(boost, /🔒 \*\*1 mes\*\* · faltan 0 meses, \d+ días y \d+ horas/);
  assert.doesNotMatch(boost, /Starter/);
});

test('boost tenure shows the 3-month and upcoming 6-month milestones', async () => {
  const f = fixture();
  f.guild.members.fetch = async () => ({
    joinedTimestamp: 1_700_000_000_000,
    premiumSinceTimestamp: Date.now() - 100 * 24 * 60 * 60 * 1000,
    roles: {
      cache: new Collection([['everyone', {}], ['moderator', {}]]),
      highest: { name: 'Moderator' },
    },
  });
  await userinfo.execute(f.message, [userId]);

  const boost = f.replies[0].embeds[0].data.fields.find((field) => field.name.startsWith('Tenencia de Boost')).value;
  assert.match(boost, /✨ \*\*3 meses\*\* · hace \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost, /🔒 \*\*6 meses\*\* · faltan \d+ mes(?:es)?, \d+ días? y \d+ horas?/);
  assert.match(boost, /<t:\d+:F>/);
});

test('uid still displays an account profile for users outside the current server', async () => {
  const f = fixture({ member: false, userBanner: null, serverBanner: null });
  await userinfo.execute(f.message, [userId]);

  const profile = f.replies[0].embeds[0].toJSON();
  assert.equal(profile.description, '@profile\\_user');
  assert.doesNotMatch(profile.description, /🛡️|⚡|🤖/);
  assert.match(JSON.stringify(profile.fields), /No pertenece a este servidor/);
  assert.match(JSON.stringify(profile.fields), /Unido/);
  assert.doesNotMatch(JSON.stringify(profile.fields), /Tenencia de Boost|Insignia de Nitro/);
  assert.doesNotMatch(profile.author.name, /TEAM/);
  assert.doesNotMatch(JSON.stringify(profile.fields), /Guild Tag|guild-badge/);
  assert.equal(f.replies[0].embeds.length, 1);
  assert.equal(f.serverBannerCalls(), 0);
  assert.equal(f.guildBadgeCalls(), 0);
});
