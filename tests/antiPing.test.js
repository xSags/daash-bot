const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Collection, ChannelType } = require('discord.js');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'antiping-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');
const db = require('../src/utils/db');
const onMessage = require('../src/events/messageCreate');
const antiping = require('../src/commands/moderation/antiping');
const antilink = require('../src/commands/moderation/antilink');
const autotag = require('../src/commands/utility/autotag');
const welcomeMemberAdd = require('../src/events/welcomeMemberAdd');
const sx = require('../src/commands/moderation/sx');
const role = require('../src/commands/moderation/role');
const say = require('../src/commands/utility/say');
let guildNumber = 333333333333333;

after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

function fixture() {
  const ownerId = '111111111111111';
  const userId = '222222222222222';
  const member = { id: userId, displayName: 'Member', toString: () => `<@${userId}>` };
  const replies = [];
  const guild = {
    id: String(guildNumber++),
    ownerId,
    members: {
      cache: new Collection([[userId, member]]),
      async fetch(id) { return id === userId ? member : null; },
    },
  };
  const client = {
    prefix: ',',
    commands: new Collection(),
    aliases: new Collection(),
  };
  const message = {
    guild,
    client,
    author: { id: ownerId, bot: false, tag: 'Owner' },
    member: { permissions: { has: () => true } },
    mentions: { everyone: false, users: new Collection(), members: new Collection(), roles: new Collection() },
    content: '',
    channel: { async send(payload) { replies.push(payload); } },
    async reply(payload) { replies.push(payload); },
  };
  return { ownerId, userId, member, guild, client, message, replies };
}

test('antiping deletes unauthorized @everyone and @here messages but permits whitelisted users', async () => {
  const f = fixture();
  const config = db.guild(f.guild.id).antiping;
  config.enabled = true;
  config.whitelist.push('allowed-user');
  let deleted = 0;
  const nicknames = [];
  f.message.member.nickname = null;
  f.message.member.permissions.has = () => false;
  f.message.member.setNickname = async (nickname) => { nicknames.push(nickname); };
  f.message.content = '@everyone';
  f.message.mentions.everyone = true;
  f.message.author.id = 'blocked-user';
  f.message.delete = async () => { deleted++; };
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);
  assert.deepEqual(nicknames, ['Me di a Valentino']);

  f.message.author.id = 'allowed-user';
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);
  assert.deepEqual(nicknames, ['Me di a Valentino']);

  f.message.author.id = 'blocked-user';
  f.message.mentions.everyone = false;
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);
});

test('antiping ignores ordinary member and role mentions', async () => {
  const f = fixture();
  db.guild(f.guild.id).antiping.enabled = true;
  f.message.author.id = 'blocked-user';
  const nicknames = [];
  f.message.member.setNickname = async (nickname) => { nicknames.push(nickname); };
  let deleted = 0;
  f.message.delete = async () => { deleted++; };

  f.message.mentions.users.set('mentioned-user', { id: 'mentioned-user' });
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 0);

  f.message.mentions.users.clear();
  f.message.mentions.roles.set('mentioned-role', { id: 'mentioned-role' });
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 0);
  assert.deepEqual(nicknames, []);
});

test('antiping applies the configured kick or timeout only to @everyone and @here', async () => {
  const f = fixture();
  const config = db.guild(f.guild.id).antiping;
  config.enabled = true;
  const punishments = [];
  f.message.member.kick = async (reason) => punishments.push(['kick', reason]);
  f.message.member.timeout = async (duration, reason) => punishments.push(['timeout', duration, reason]);
  f.message.member.setNickname = async (nickname) => punishments.push(['nickname', nickname]);
  let deleted = 0;
  f.message.delete = async () => { deleted++; };

  config.action = 'kick';
  f.message.mentions.everyone = true;
  await onMessage.execute(f.client, f.message);
  assert.equal(punishments[0][0], 'kick');

  config.action = 'timeout';
  config.timeoutMinutes = 7;
  await onMessage.execute(f.client, f.message);
  assert.deepEqual(punishments[1], ['timeout', 420_000, 'Antiping: unauthorized @everyone/@here ping']);

  f.message.mentions.everyone = false;
  f.message.mentions.users.set('mentioned-user', { id: 'mentioned-user' });
  await onMessage.execute(f.client, f.message);
  assert.equal(punishments.length, 2);
  assert.equal(deleted, 2);
});

test('antiping does not set a nickname when message deletion fails', async () => {
  const f = fixture();
  db.guild(f.guild.id).antiping.enabled = true;
  f.message.mentions.everyone = true;
  f.message.member.nickname = null;
  const nicknames = [];
  f.message.member.setNickname = async (nickname) => { nicknames.push(nickname); };
  f.message.delete = async () => { throw new Error('Missing permissions'); };

  await onMessage.execute(f.client, f.message);

  assert.deepEqual(nicknames, []);
});

test('server owner can configure antiping punishment, timeout and nickname', async () => {
  const f = fixture();
  await antiping.execute(f.message, ['action', 'timeout'], f.client);
  await antiping.execute(f.message, ['duration', '15'], f.client);
  await antiping.execute(f.message, ['nickname', 'Custom name'], f.client);
  const config = db.guild(f.guild.id).antiping;
  assert.equal(config.action, 'timeout');
  assert.equal(config.timeoutMinutes, 15);
  assert.equal(config.nickname, 'Custom name');
});

test('antilink deletes URLs only while enabled and only the owner can configure it', async () => {
  const f = fixture();
  let deleted = 0;
  f.message.delete = async () => { deleted++; };
  await antilink.execute(f.message, ['on'], f.client);
  f.message.content = 'example.com';
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);

  f.message.content = 'replying to <@12345678901234567>';
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);

  await antilink.execute(f.message, ['off'], f.client);
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);

  f.message.author.id = 'not-owner';
  await antilink.execute(f.message, ['on'], f.client);
  assert.equal(db.guild(f.guild.id).antilink.enabled, false);
});

test('antiping and antilink stay independently enabled and share whitelist exemptions', async () => {
  const f = fixture();
  const config = db.guild(f.guild.id);
  config.antiping.enabled = true;
  config.antilink.enabled = true;
  await sx.execute(f.message, [`<@${f.userId}>`], f.client);
  assert.ok(config.antiping.whitelist.includes(f.userId));
  let deleted = 0;
  f.message.delete = async () => { deleted++; };
  f.message.author.id = f.userId;
  f.message.content = 'https://example.com';
  await onMessage.execute(f.client, f.message);
  f.message.mentions.everyone = true;
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 0);

  f.message.author.id = 'blocked-user';
  f.message.content = 'https://example.com';
  await onMessage.execute(f.client, f.message);
  assert.equal(deleted, 1);
  assert.equal(config.antiping.enabled, true);
  assert.equal(config.antilink.enabled, true);
});

test('antiping and antilink can be toggled independently', async () => {
  const f = fixture();
  await antiping.execute(f.message, ['on'], f.client);
  await antilink.execute(f.message, ['on'], f.client);
  await antilink.execute(f.message, ['off'], f.client);
  assert.equal(db.guild(f.guild.id).antiping.enabled, true);
  assert.equal(db.guild(f.guild.id).antilink.enabled, false);
  await antiping.execute(f.message, ['off'], f.client);
  assert.equal(db.guild(f.guild.id).antiping.enabled, false);
  assert.equal(db.guild(f.guild.id).antilink.enabled, false);
});

test('server owner configures auto tag independently and new-member mentions are restricted to that user', async () => {
  const f = fixture();
  const sends = [];
  const deleted = [];
  const channel = {
    id: '444444444444444',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    async send(payload) {
      sends.push(payload);
      return { async delete() { deleted.push(payload); } };
    },
  };
  f.guild.channels = { cache: new Collection([[channel.id, channel]]) };
  await autotag.execute(f.message, ['channel', `<#${channel.id}>`], f.client);
  assert.equal(db.guild(f.guild.id).autoTag.channel, channel.id);

  await welcomeMemberAdd.execute(f.client, {
    id: f.userId,
    guild: f.guild,
  });
  assert.deepEqual(sends, [{
    content: `Welcome <@${f.userId}>!`,
    allowedMentions: { parse: [], users: [f.userId] },
  }]);
  assert.deepEqual(deleted, sends);

  f.message.author.id = 'not-owner';
  await autotag.execute(f.message, ['off'], f.client);
  assert.equal(db.guild(f.guild.id).autoTag.channel, channel.id);

  f.message.author.id = f.ownerId;
  await autotag.execute(f.message, ['off'], f.client);
  assert.equal(db.guild(f.guild.id).autoTag.channel, null);
});

test('autotag all requires owner confirmation and mentions human members individually', async () => {
  const f = fixture();
  const sends = [];
  const deleted = [];
  const channel = {
    id: '555555555555555',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    async send(payload) {
      sends.push(payload);
      return { async delete() { deleted.push(payload); } };
    },
  };
  f.guild.channels = { cache: new Collection([[channel.id, channel]]) };
  f.guild.members.list = async () => new Collection([
    [f.userId, { id: f.userId, user: { bot: false } }],
    ['333333333333333', { id: '333333333333333', user: { bot: true } }],
  ]);
  db.guild(f.guild.id).autoTag.channel = channel.id;
  let collect;
  let confirmation;
  f.message.reply = async (payload) => {
    if (payload.components) confirmation = payload;
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
      },
      async edit(payload) { confirmation = payload; },
    };
  };

  await autotag.execute(f.message, ['all', 'Welcome, {user}!'], f.client);
  assert.equal(sends.length, 0);
  assert.match(JSON.stringify(confirmation.components[0].toJSON()), /every human member/);
  const approve = confirmation.components[1].toJSON().components[0].custom_id;
  await collect({
    user: f.message.author,
    customId: approve,
    async update(payload) { confirmation = payload; },
    async editReply() {},
  });
  assert.deepEqual(sends, [{
    content: `Welcome, <@${f.userId}>!`,
    allowedMentions: { parse: [], users: [f.userId] },
  }]);
  assert.deepEqual(deleted, sends);
  assert.match(JSON.stringify(confirmation.components[0].toJSON()), /mentioned \*\*1\*\* members/);
});

test('autotag all off stops an active run without disabling new-member autotag', async () => {
  const f = fixture();
  const sends = [];
  const deleted = [];
  let firstSend;
  const firstTagSent = new Promise((resolve) => { firstSend = resolve; });
  const channel = {
    id: '666666666666666',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    async send(payload) {
      sends.push(payload);
      firstSend();
      return { async delete() { deleted.push(payload); } };
    },
  };
  f.guild.channels = { cache: new Collection([[channel.id, channel]]) };
  f.guild.members.list = async () => new Collection([
    [f.userId, { id: f.userId, user: { bot: false } }],
    ['333333333333333', { id: '333333333333333', user: { bot: false } }],
  ]);
  db.guild(f.guild.id).autoTag.channel = channel.id;
  let collect;
  let confirmation;
  f.message.reply = async (payload) => {
    if (payload.components) confirmation = payload;
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
      },
      async edit(payload) { confirmation = payload; },
    };
  };

  await autotag.execute(f.message, ['all'], f.client);
  const approve = confirmation.components[1].toJSON().components[0].custom_id;
  const running = collect({
    user: f.message.author,
    customId: approve,
    async update(payload) { confirmation = payload; },
    async editReply() {},
  });
  await firstTagSent;
  await autotag.execute(f.message, ['all', 'off'], f.client);
  await running;

  assert.equal(db.guild(f.guild.id).autoTag.channel, channel.id);
  assert.equal(sends.length, 1);
  assert.deepEqual(deleted, sends);
  assert.match(JSON.stringify(confirmation.components[0].toJSON()), /Auto tag all stopped/);
});

test('the autotag all Stop button cancels sending immediately', async () => {
  const f = fixture();
  const sends = [];
  const deleted = [];
  let firstSend;
  const firstTagSent = new Promise((resolve) => { firstSend = resolve; });
  const channel = {
    id: '888888888888888',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    async send(payload) {
      sends.push(payload);
      firstSend();
      return { async delete() { deleted.push(payload); } };
    },
  };
  f.guild.channels = { cache: new Collection([[channel.id, channel]]) };
  f.guild.members.list = async () => new Collection([
    [f.userId, { id: f.userId, user: { bot: false } }],
    ['333333333333333', { id: '333333333333333', user: { bot: false } }],
  ]);
  db.guild(f.guild.id).autoTag.channel = channel.id;
  let collect;
  let confirmation;
  f.message.reply = async (payload) => {
    if (payload.components) confirmation = payload;
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
      },
      async edit(payload) { confirmation = payload; },
    };
  };

  await autotag.execute(f.message, ['all'], f.client);
  const approve = confirmation.components[1].toJSON().components[0].custom_id;
  const running = collect({
    user: f.message.author,
    customId: approve,
    async update(payload) { confirmation = payload; },
  });
  await firstTagSent;
  const stop = confirmation.components[1].toJSON().components[0].custom_id;
  await collect({
    user: f.message.author,
    customId: stop,
    async update(payload) { confirmation = payload; },
  });
  await running;

  assert.equal(sends.length, 1);
  assert.deepEqual(deleted, sends);
  assert.match(JSON.stringify(confirmation.components[0].toJSON()), /Auto tag all stopped/);
});

test('autotag all off retries deleting a mention left by a completed autotag all', async () => {
  const f = fixture();
  const sends = [];
  const deleted = [];
  let deleteAttempts = 0;
  const channel = {
    id: '777777777777777',
    type: ChannelType.GuildText,
    isTextBased: () => true,
    async send(payload) {
      sends.push(payload);
      return {
        async delete() {
          deleteAttempts++;
          if (deleteAttempts < 3) throw new Error('Temporary delete failure');
          deleted.push(payload);
        },
      };
    },
  };
  f.guild.channels = { cache: new Collection([[channel.id, channel]]) };
  f.guild.members.list = async () => new Collection([
    [f.userId, { id: f.userId, user: { bot: false } }],
  ]);
  db.guild(f.guild.id).autoTag.channel = channel.id;
  let collect;
  let confirmation;
  f.message.reply = async (payload) => {
    if (payload.components) confirmation = payload;
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
      },
      async edit(payload) { confirmation = payload; },
    };
  };

  await autotag.execute(f.message, ['all'], f.client);
  const approve = confirmation.components[1].toJSON().components[0].custom_id;
  await collect({
    user: f.message.author,
    customId: approve,
    async update(payload) { confirmation = payload; },
    async editReply() {},
  });
  await autotag.execute(f.message, ['all', 'off'], f.client);

  assert.equal(deleteAttempts, 3);
  assert.deepEqual(deleted, sends);
  assert.equal(db.guild(f.guild.id).autoTag.channel, channel.id);
});

test('server owner can enable antiping and manage the member whitelist', async () => {
  const f = fixture();
  await antiping.execute(f.message, [], f.client);
  assert.equal(db.guild(f.guild.id).antiping.enabled, true);

  f.message.mentions.members.set(f.userId, f.member);
  await sx.execute(f.message, [`<@${f.userId}>`], f.client);
  assert.deepEqual(db.guild(f.guild.id).antiping.whitelist, [f.userId]);

  await sx.execute(f.message, ['remove', `<@${f.userId}>`], f.client);
  assert.deepEqual(db.guild(f.guild.id).antiping.whitelist, []);
});

test('non-owners cannot enable antiping or modify the whitelist', async () => {
  const f = fixture();
  f.message.author.id = 'not-owner';
  await antiping.execute(f.message, [], f.client);
  await sx.execute(f.message, ['list'], f.client);
  assert.equal(db.guild(f.guild.id).antiping.enabled, false);
  assert.deepEqual(db.guild(f.guild.id).antiping.whitelist, []);
  assert.equal(f.replies.length, 2);
});

test('sx lists shared exemptions and clears them only after the owner approves', async () => {
  const f = fixture();
  const config = db.guild(f.guild.id).antiping;
  config.whitelist.push(f.userId);
  await sx.execute(f.message, ['list'], f.client);
  assert.match(f.replies.at(-1).embeds[0].data.description, new RegExp(f.userId));

  const collector = new EventEmitter();
  collector.stop = () => {};
  let prompt;
  f.message.reply = async (payload) => {
    prompt = payload;
    return { createMessageComponentCollector: () => collector, edit: async (value) => { prompt = value; } };
  };
  await sx.execute(f.message, ['clear'], f.client);
  const buttons = prompt.components[1].toJSON().components;
  assert.deepEqual(buttons.map((button) => button.label), ['Approve', 'Decline']);
  const collect = collector.listeners('collect')[0];
  let rejected;
  await collect({ user: { id: f.userId }, customId: buttons[0].custom_id, reply: async (value) => { rejected = value; } });
  assert.equal(rejected.ephemeral, true);
  assert.deepEqual(config.whitelist, [f.userId]);
  await collect({ user: f.message.author, customId: buttons[0].custom_id, update: async (value) => { prompt = value; } });
  assert.deepEqual(config.whitelist, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE, 'utf8'))[f.guild.id].antiping.whitelist, []);
  assert.match(JSON.stringify(prompt.components[0].toJSON()), /Cleared/);
});

test('sx clear leaves the whitelist intact when declined, expired, or ownership changes', async () => {
  for (const outcome of ['decline', 'time', 'owner-change']) {
    const f = fixture();
    const config = db.guild(f.guild.id).antiping;
    config.whitelist.push(f.userId);
    const collector = new EventEmitter();
    collector.stop = () => {};
    let prompt;
    f.message.reply = async (payload) => {
      prompt = payload;
      return { createMessageComponentCollector: () => collector, edit: async (value) => { prompt = value; } };
    };
    await sx.execute(f.message, ['clear'], f.client);
    const buttons = prompt.components[1].toJSON().components;
    if (outcome === 'time') {
      collector.emit('end', null, 'time');
    } else {
      if (outcome === 'owner-change') f.guild.ownerId = f.userId;
      await collector.listeners('collect')[0]({
        user: f.message.author,
        customId: buttons[outcome === 'decline' ? 1 : 0].custom_id,
        update: async (value) => { prompt = value; },
      });

    }
    assert.deepEqual(config.whitelist, [f.userId]);
    assert.match(JSON.stringify(prompt.components[0].toJSON()), /cancelled|expired|server owner/i);
  }
});

test('prefix role and administrator permission failures mention the missing permission', async () => {
  for (const [command, permission] of [[role, 'manage_roles'], [say, 'administrator']]) {
    const f = fixture();
    f.client.commands.set(command.name, command);
    f.message.member.permissions.has = () => false;
    f.message.content = `,${command.name}`;
    await onMessage.execute(f.client, f.message);
    const payload = f.replies.at(-1);
    assert.match(JSON.stringify(payload.components[0].toJSON()), new RegExp(`missing.*${permission}`));
    assert.deepEqual(payload.allowedMentions, { parse: [] });
  }
});
