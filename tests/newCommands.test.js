const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, ApplicationCommandOptionType, MessageFlags } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'commands-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
process.env.OWNER_ID = '123456789012345679';
const db = require('../src/utils/db');
const antinuke = require('../src/commands/antinuke/antinuke');
const admin = require('../src/commands/antinuke/antinukeadmin');
const alias = require('../src/commands/utility/alias');
const autoresponder = require('../src/commands/utility/autoresponder');
const hardban = require('../src/commands/moderation/hardban');
const unban = require('../src/commands/moderation/unban');
const onMessage = require('../src/events/messageCreate');
const onMessageUpdate = require('../src/events/messageUpdate');
const onUnban = require('../src/events/hardbanUnban');
const onJoin = require('../src/events/hardbanMemberAdd');
const { interactionContext, toSlashCommand } = require('../src/utils/slash');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

const ownerId = '123456789012345678';
const userId = '1530775384935759944';

function fixture(id) {
  const messages = [];
  const bans = [];
  const unbans = [];
  const user = { id: userId, username: 'Target', tag: 'Target' };
  const client = {
    prefix: ',',
    user: { id: '123456789012345670' },
    users: { fetch: async () => user },
    commands: new Collection(),
    aliases: new Collection(),
  };
  const guild = {
    id,
    ownerId,
    members: {
      fetch: async () => { const error = new Error('Unknown member'); error.code = 10007; throw error; },
      ban: async (...args) => bans.push(args),
      unban: async (...args) => unbans.push(args),
    },
    bans: { fetch: async () => new Collection() },
  };
  const message = {
    guild, client, author: { id: ownerId, tag: 'Owner', bot: false },
    member: { permissions: { has: () => true }, roles: { highest: { position: 10 } } },
    mentions: { members: new Collection(), roles: new Collection() },
    channel: { send: async (payload) => { messages.push(payload); return payload; } },
    reply: async (payload) => { messages.push(payload); return payload; },
  };
  for (const command of [antinuke, admin, alias, autoresponder, hardban, unban]) {
    client.commands.set(command.name, command);
    for (const name of command.aliases || []) client.aliases.set(name, command.name);
  }
  return { client, guild, message, messages, bans, unbans, user };
}

test('only the server owner can add and remove antinuke admins through every entry point', async () => {
  const { client, guild, message } = fixture('admin');
  message.author.id = process.env.OWNER_ID;
  await antinuke.execute(message, ['admin', `<@${userId}>`], client);
  assert.deepEqual(db.guild(guild.id).admins, []);
  await admin.execute(message, ['add', userId], client);
  assert.deepEqual(db.guild(guild.id).admins, []);
  message.author.id = ownerId;
  await antinuke.execute(message, ['admin', `<@${userId}>`], client);
  assert.deepEqual(db.guild(guild.id).admins, [userId]);
  message.author.id = userId;
  await admin.execute(message, ['remove', userId], client);
  assert.deepEqual(db.guild(guild.id).admins, [userId]);
  message.author.id = ownerId;
  await admin.execute(message, ['remove', userId], client);
  assert.deepEqual(db.guild(guild.id).admins, []);
});

test('antinuke admin shortcut toggles access only for the server owner', async () => {
  const { client, guild, message, messages } = fixture('admin-toggle');
  const handlers = {};
  const helpUpdates = [];
  message.reply = async (payload) => {
    messages.push(payload);
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { handlers[name] = callback; } };
      },
    };
  };
  await antinuke.execute(message, ['admin'], client);
  assert.match(JSON.stringify(messages.at(-1).components[0].toJSON()), /Command: antinuke admin/);
  await antinuke.execute(message, ['admins'], client);
  const rootHelp = JSON.stringify(messages.at(-1).components[0].toJSON());
  assert.match(rootHelp, /Group Command: antinuke/);
  assert.match(rootHelp, /Page 1\/20 \(20 entries\)/);
  assert.match(rootHelp, /antinuke webhook/);
  await handlers.collect({
    user: message.author, values: ['webhook'],
    async update(payload) { helpUpdates.push(payload); },
  });
  assert.match(JSON.stringify(helpUpdates.at(-1).components[0].toJSON()), /Command: antinuke webhook/);
  await antinuke.execute(message, ['admin', `<@${userId}>`], client);
  assert.deepEqual(db.guild(guild.id).admins, [userId]);
  message.author.id = userId;
  await antinuke.execute(message, ['admin', `<@${userId}>`], client);
  assert.deepEqual(db.guild(guild.id).admins, [userId]);
  message.author.id = ownerId;
  await antinuke.execute(message, ['admin', `<@${userId}>`], client);
  assert.deepEqual(db.guild(guild.id).admins, []);
  assert.match(JSON.stringify(messages.at(-1).components[0].toJSON()), /is no longer an \*\*antinuke admin\*\*/);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE))['admin-toggle'].admins, []);
  await antinuke.execute(message, ['admin', 'add', userId], client);
  await antinuke.execute(message, ['admin', 'add', userId], client);
  assert.deepEqual(db.guild(guild.id).admins, [userId]);
});

test('custom aliases persist per guild, cannot override built-ins, and retain permissions', async () => {
  const { client, guild, message, messages } = fixture('alias');
  await alias.execute(message, ['add', 'myban', 'hardban'], client);
  await alias.execute(message, ['add', 'an', 'hardban'], client);
  assert.deepEqual(db.guild(guild.id).aliases, { myban: 'hardban' });
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE)).alias.aliases.myban, 'hardban');
  message.author.id = '123456789012345671';
  message.content = `,myban ${userId}`;
  message.reply = () => { throw new Error('Must not use Discord reply'); };
  await onMessage.execute(client, message);
  assert.match(messages.at(-1).embeds[0].data.description, /Only the server owner/);
  assert.equal(db.guild(guild.id).hardbans, undefined);
  const another = fixture('other-guild');
  another.message.content = `,myban ${userId}`;
  await onMessage.execute(client, another.message);
  assert.equal(another.messages.length, 0);
});

test('auto responses match complete messages only, ignore bots and disable mentions', async () => {
  const { client, message, messages } = fixture('responses');
  await autoresponder.execute(message, ['add', 'hola', ',', 'discord.gg/gafe', '@everyone'], client);
  messages.length = 0;
  message.content = 'Hola';
  await onMessage.execute(client, message);
  assert.deepEqual(messages[0], { content: 'discord.gg/gafe @everyone', allowedMentions: { parse: [] } });
  message.content = 'hola there';
  await onMessage.execute(client, message);
  message.author.bot = true;
  message.content = 'hola';
  await onMessage.execute(client, message);
  assert.equal(messages.length, 1);
  message.author.bot = false;
  await autoresponder.execute(message, ['remove', 'hola'], client);
  messages.length = 0;
  await onMessage.execute(client, message);
  assert.equal(messages.length, 0);
});

test('auto response keeps spacing and commas in the supplied text', async () => {
  const { client, message, messages } = fixture('response-spacing');
  message.content = ',autoresponder add hello , text  with, spaces';
  await onMessage.execute(client, message);
  message.content = 'hello';
  await onMessage.execute(client, message);
  assert.equal(messages.at(-1).content, 'text  with, spaces');
});

test('autoresponder help and the example syntax work with user mentions', async () => {
  const { client, message, messages } = fixture('response-help');
  const handlers = {};
  const originalReply = message.reply;
  message.reply = async (payload) => {
    messages.push(payload);
    return {
      createMessageComponentCollector() { return { on(name, callback) { handlers[name] = callback; } }; },
      async edit() {},
    };
  };
  await autoresponder.execute(message, [], client);
  assert.match(JSON.stringify(messages.at(-1).components[0].toJSON()), /Command: autoresponder/);
  const menu = messages.at(-1).components[0].toJSON().components.find((component) => component.type === 1).components[0];
  assert.equal(menu.placeholder, 'autoresponder');
  assert.ok(menu.options.some((option) => option.value === 'add'));
  let updated;
  await handlers.collect({
    user: message.author,
    values: ['add'],
    async update(payload) { updated = payload; },
  });
  assert.match(JSON.stringify(updated.components[0].toJSON()), /Command: autoresponder add/);
  assert.match(JSON.stringify(updated.components[0].toJSON()), /Page 2\/5/);
  await autoresponder.execute(message, ['add'], client);
  assert.match(JSON.stringify(messages.at(-1).components[0].toJSON()), /Command: autoresponder add/);
  message.reply = originalReply;
  message.content = ',autoresponder add hi Hello {user.mention}!';
  await onMessage.execute(client, message);
  message.content = 'hi';
  await onMessage.execute(client, message);
  assert.equal(messages.at(-1).content, `Hello <@${ownerId}>!`);
  assert.deepEqual(messages.at(-1).allowedMentions, { parse: [], users: [ownerId] });
});

test('autoresponder clear requires the initiator and current permissions', async () => {
  const { client, guild, message } = fixture('response-clear');
  db.guild(guild.id).autoResponses = { hello: 'hello', bye: 'bye' };
  const handlers = {};
  let prompt;
  message.reply = async (payload) => {
    prompt = payload;
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { handlers[name] = callback; }, stop() {} };
      },
    };
  };
  await autoresponder.execute(message, ['clear'], client);
  const approve = prompt.components[1].toJSON().components[0].custom_id;
  let denied;
  await handlers.collect({
    user: { id: 'other' },
    async reply(payload) { denied = payload; },
  });
  assert.match(denied.content, /Only the command author/);
  assert.equal(Object.keys(db.guild(guild.id).autoResponses).length, 2);
  let result;
  await handlers.collect({
    customId: approve,
    user: message.author,
    memberPermissions: { has: () => true },
    async update(payload) { result = payload; },
  });
  assert.deepEqual(db.guild(guild.id).autoResponses, {});
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE))['response-clear'].autoResponses, {});
  assert.match(JSON.stringify(result.components[0].toJSON()), /Removed all \*\*auto responses\*\*/);
});

test('autoresponder clear refuses approval after permissions are lost', async () => {
  const { client, guild, message } = fixture('response-clear-permission');
  db.guild(guild.id).autoResponses = { hello: 'hello' };
  let collect;
  message.reply = async () => ({
    createMessageComponentCollector() {
      return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
    },
  });
  await autoresponder.execute(message, ['clear'], client);
  let result;
  await collect({
    customId: 'approved',
    user: message.author,
    memberPermissions: { has: () => false },
    async update(payload) { result = payload; },
  });
  assert.deepEqual(db.guild(guild.id).autoResponses, { hello: 'hello' });
  assert.match(JSON.stringify(result.components[0].toJSON()), /no longer have Manage Channels/);
});

test('hardban authorization, persistence, enforcement, and removal', async () => {
  const { client, guild, message, bans, unbans, user, messages } = fixture('hardban');
  const delegatedRole = { id: 'hardban-role' };
  message.member.roles.cache = new Collection();
  message.member.roles.cache.set(delegatedRole.id, delegatedRole);
  db.guild(guild.id).restrictedCommands = { hardban: [delegatedRole.id] };
  message.author.id = 'delegated-admin';
  await hardban.execute(message, [userId], client);
  assert.equal(bans.length, 0);
  assert.equal(db.guild(guild.id).restrictedCommands.hardban, undefined);
  assert.match(messages.at(-1).embeds[0].data.description, /server owner or an antinuke administrator/);
  message.author.id = process.env.OWNER_ID;
  await hardban.execute(message, [userId], client);
  assert.equal(bans.length, 0);
  const adminId = '123456789012345672';
  db.guild(guild.id).admins.push(adminId);
  message.author.id = adminId;
  await hardban.execute(message, [userId, 'spam'], client);
  assert.equal(db.guild(guild.id).hardbans[userId], 'spam');
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE)).hardban.hardbans[userId], 'spam');
  await onUnban.execute(client, { guild, user });
  assert.equal(bans.length, 2);
  let joinedBan = false;
  await onJoin.execute(client, { id: userId, guild, ban: async () => { joinedBan = true; } });
  assert.equal(joinedBan, true);
  guild.members.unban = async () => { throw new Error('Missing permissions'); };
  await assert.rejects(hardban.execute(message, ['remove', userId], client), /Missing permissions/);
  assert.equal(db.guild(guild.id).hardbans[userId], 'spam');
  guild.members.unban = async (...args) => unbans.push(args);
  await hardban.execute(message, ['remove', userId], client);
  assert.equal(db.guild(guild.id).hardbans[userId], undefined);
  assert.equal(unbans.length, 1);
  await onUnban.execute(client, { guild, user });
  assert.equal(bans.length, 2);
});

test('unban confirms hardban removal and restricts it to antinuke admins', async () => {
  const { client, guild, message, user, unbans, messages } = fixture('hardban-unban');
  let collectorCount = 0;
  let collect;
  let prompt;
  message.reply = async (payload) => {
    messages.push(payload);
    prompt = payload;
    return {
      createMessageComponentCollector() {
        collectorCount++;
        return {
          on(name, callback) { if (name === 'collect') collect = callback; },
          stop() {},
        };
      },
    };
  };

  await unban.execute(message, [userId], client);
  assert.equal(unbans.length, 1);
  assert.equal(collectorCount, 0);

  db.guild(guild.id).hardbans = { [userId]: 'spam' };
  unbans.length = 0;
  message.author.id = 'ordinary-member';
  await unban.execute(message, [userId], client);
  assert.match(messages.at(-1).embeds[0].data.description, /server owner or an antinuke administrator/);
  assert.equal(collectorCount, 0);
  assert.equal(unbans.length, 0);
  assert.equal(db.guild(guild.id).hardbans[userId], 'spam');

  message.author.id = guild.ownerId;
  await unban.execute(message, [userId], client);
  assert.match(JSON.stringify(prompt.components[0].toJSON()), /hardbanned/);
  assert.deepEqual(prompt.components[1].toJSON().components.map((button) => button.custom_id), [
    'unban_hardban_confirm', 'unban_hardban_cancel',
  ]);
  let result;
  await collect({
    user: message.author, customId: 'unban_hardban_cancel',
    async update(payload) { result = payload; },
  });
  assert.equal(db.guild(guild.id).hardbans[userId], 'spam');
  assert.equal(unbans.length, 0);

  await unban.execute(message, [userId], client);
  await collect({
    user: message.author, customId: 'unban_hardban_confirm',
    async deferUpdate() {},
    async editReply(payload) { result = payload; },
  });
  assert.equal(db.guild(guild.id).hardbans[userId], undefined);
  assert.equal(unbans.length, 1);
  assert.match(JSON.stringify(result.components[0].toJSON()), /Removed the hardban/);
});

test('unban all is server-owner-only and confirms before removing bans and hardbans', async () => {
  const { client, guild, message, unbans, messages } = fixture('unban-all');
  let fetches = 0;
  guild.bans.fetch = async () => {
    fetches++;
    return new Collection([['active-ban', { user: { id: 'active-ban' } }]]);
  };
  db.guild(guild.id).hardbans = { 'persistent-ban': 'reason' };
  let collect;
  let prompt;
  message.reply = async (payload) => {
    prompt = payload;
    messages.push(payload);
    return {
      createMessageComponentCollector() {
        return { on(name, callback) { if (name === 'collect') collect = callback; }, stop() {} };
      },
    };
  };

  message.author.id = 'not-owner';
  await unban.execute(message, ['all'], client);
  assert.match(messages.at(-1).embeds[0].data.description, /Only the server owner/);
  assert.equal(fetches, 0);

  message.author.id = guild.ownerId;
  await unban.execute(message, ['all'], client);
  assert.match(JSON.stringify(prompt.components[0].toJSON()), /unban all/);
  assert.match(JSON.stringify(prompt.components[0].toJSON()), /2/);
  const approve = prompt.components[1].toJSON().components[0].custom_id;
  let result;
  await collect({
    user: message.author,
    customId: approve,
    async deferUpdate() {},
    async editReply(payload) { result = payload; },
  });
  assert.equal(fetches, 2);
  assert.deepEqual(unbans.map(([id]) => id).sort(), ['active-ban', 'persistent-ban']);
  assert.deepEqual(db.guild(guild.id).hardbans, {});
  assert.match(JSON.stringify(result.components[0].toJSON()), /Unbanned \*\*2\*\* users/);
});

test('edited prefix messages dispatch commands automatically', async () => {
  const { client, message } = fixture('edited-command');
  let executed = 0;
  client.commands.set('check', { name: 'check', async execute() { executed++; } });
  message.content = ',check';
  await onMessageUpdate.execute(client, { ...message, content: ',wrong' }, message);
  assert.equal(executed, 1);
  message.content = 'not a command';
  await onMessageUpdate.execute(client, message, message);
  assert.equal(executed, 1);
});

test('removing a hardban waits for an in-flight reban', async () => {
  const { client, guild, message, user } = fixture('hardban-race');
  db.guild(guild.id).hardbans = { [userId]: 'spam' };
  const order = [];
  let release;
  const started = new Promise((resolve) => {
    guild.members.ban = async () => {
      order.push('ban-start');
      resolve();
      await new Promise((done) => { release = done; });
      order.push('ban-end');
    };
  });
  guild.members.unban = async () => order.push('unban');
  const reban = onUnban.execute(client, { guild, user });
  await started;
  const remove = hardban.execute(message, ['remove', userId], client);
  release();
  await Promise.all([reban, remove]);
  assert.deepEqual(order, ['ban-start', 'ban-end', 'unban']);
  assert.equal(db.guild(guild.id).hardbans[userId], undefined);
});

test('slash schemas and argument mapping support new commands', () => {
  const { client } = fixture('slash-new');
  const options = { trigger: 'hello world', response: 'discord.gg/gafe', user: userId };
  const interaction = {
    commandName: 'autoresponder',
    options: {
      getSubcommand: () => 'add',
      getSubcommandGroup: () => null,
      get: (name) => options[name] ? { value: options[name], type: ApplicationCommandOptionType.String } : null,
      getUser: () => null,
      getMember: () => null,
    },
  };
  assert.deepEqual(interactionContext(interaction, client).args, ['add', 'hello world', ',', 'discord.gg/gafe']);
  interaction.options.getSubcommand = () => 'clear';
  assert.deepEqual(interactionContext(interaction, client).args, ['clear']);
  assert.ok(toSlashCommand(autoresponder).options.some((item) => item.name === 'clear'));
  for (const command of [alias, autoresponder, hardban]) {
    assert.ok(toSlashCommand(command).options.some((item) => item.name === 'add'));
  }
  const { notice } = require('../src/utils/presentation');
  const payload = notice({ author: { id: ownerId } }, 'Test');
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.match(JSON.stringify(payload.components[0].toJSON()), /Test/);
});
