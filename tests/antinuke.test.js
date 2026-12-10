const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, AuditLogEvent, PermissionFlagsBits } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'antinuke-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const db = require('../src/utils/db');
const command = require('../src/commands/antinuke/antinuke');
const { recordAction, handleAudit, punish } = require('../src/utils/antinukeEngine');
const { toSlashCommand, interactionContext } = require('../src/utils/slash');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

function fixture(id) {
  const bans = [];
  const guild = {
    id,
    ownerId: 'owner',
    channels: { cache: new Collection() },
    members: { ban: async (user) => bans.push(user) },
    roles: { cache: new Collection() },
  };
  const client = { user: { id: 'bot' }, prefix: ',', commands: new Collection([['antinuke', command]]) };
  const replies = [];
  const message = {
    guild, client, author: { id: 'owner' },
    mentions: { channels: new Collection(), roles: new Collection() },
    reply: async (payload) => {
      if (payload.embeds) return replies.push(payload.embeds[0].data.description);
      replies.push(JSON.stringify(payload.components[0].toJSON()));
      return { createMessageComponentCollector: () => ({ on() {} }) };
    },
  };
  return { guild, client, message, bans, replies };
}

test('antinuke denial uses the antinuke admin warning without requiring Discord administrator', async () => {
  const { guild, client, message } = fixture('access-notice');
  let payload;
  message.reply = async (value) => { payload = value; };
  message.author.id = 'discord-admin';
  message.member = { permissions: { has: () => true } };
  await command.execute(message, [], client);
  assert.match(JSON.stringify(payload.components[0].toJSON()), /You must be an \*\*antinuke admin\*\*/);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
  db.guild(guild.id).admins.push(message.author.id);
  await command.execute(message, ['enable'], client);
  assert.equal(db.guild(guild.id).enabled, true);
});

test('module settings validate threshold and persist without enabling other modules', async () => {
  const { guild, client, message, replies } = fixture('config');
  await command.execute(message, ['ban', 'setting:on', 'punishment:stripstaff', 'threshold:3', 'command_detection:true'], client);
  assert.deepEqual(db.guild(guild.id).modules.ban, { enabled: true, punishment: 'stripstaff', threshold: 3, commandDetection: true });
  assert.equal(db.guild(guild.id).modules.kick.enabled, false);
  await command.execute(message, ['ban', 'on', 'ban', '101', 'false'], client);
  assert.match(replies.at(-1), /threshold:1-100/);
  assert.equal(db.guild(guild.id).modules.ban.threshold, 3);
});

test('successful command detection counts only when enabled and respects whitelist', async () => {
  const { guild, client, bans } = fixture('commands');
  const cfg = db.guild(guild.id);
  cfg.enabled = true;
  cfg.modules = { ban: { enabled: true, punishment: 'ban', threshold: 2, commandDetection: true } };
  cfg.whitelist.push('trusted');
  await recordAction(client, guild, 'trusted', 'ban', { command: true });
  await recordAction(client, guild, 'actor', 'ban', { command: true });
  assert.deepEqual(bans, []);
  await recordAction(client, guild, 'actor', 'ban', { command: true });
  assert.deepEqual(bans, ['actor']);
  cfg.modules.ban.commandDetection = false;
  await recordAction(client, guild, 'second', 'ban', { command: true });
  await recordAction(client, guild, 'second', 'ban', { command: true });
  assert.deepEqual(bans, ['actor']);
});

test('permission watches detect role grants and ignore the bot audit executor', async () => {
  const { guild, client, message, bans } = fixture('watch');
  await command.execute(message, ['permissions', 'watch', 'direction:grant', 'permission:administrator', 'punishment:ban'], client);
  const change = { key: 'permissions', old: '0', new: PermissionFlagsBits.Administrator.toString() };
  await handleAudit(client, { action: AuditLogEvent.RoleUpdate, executorId: 'bot', changes: [change] }, guild);
  assert.deepEqual(bans, []);
  await handleAudit(client, { action: AuditLogEvent.RoleUpdate, executorId: 'moderator', changes: [change] }, guild);
  assert.deepEqual(bans, ['moderator']);
});

test('permission removal watches detect channel overwrite changes', async () => {
  const { guild, client, message, bans } = fixture('overwrite');
  await command.execute(message, ['permissions', 'watch', 'remove', 'administrator', 'ban'], client);
  await handleAudit(client, {
    action: AuditLogEvent.ChannelOverwriteUpdate,
    executorId: 'moderator',
    changes: [{ key: 'allow', old: PermissionFlagsBits.Administrator.toString(), new: '0' }],
  }, guild);
  assert.deepEqual(bans, ['moderator']);
});

test('stripstaff removes dangerous and configured staff roles but not ordinary roles', async () => {
  const { guild } = fixture('strip');
  const role = (id, bits) => ({ id, editable: true, permissions: { bitfield: bits } });
  const roles = new Collection([
    ['danger', role('danger', PermissionFlagsBits.ManageChannels)],
    ['staff', role('staff', 0n)],
    ['ordinary', role('ordinary', 0n)],
  ]);
  let removed;
  guild.members.fetch = async () => ({ roles: { cache: roles, remove: async (value) => { removed = [...value.keys()]; } } });
  await punish(guild, 'actor', 'stripstaff', 'test', { staffRoles: ['staff'] });
  assert.deepEqual(removed, ['danger', 'staff']);
});

test('stripstaff removes manageable roles and reports unmanageable roles', async () => {
  const { guild } = fixture('strip-partial');
  const roles = new Collection([
    ['manageable', { id: 'manageable', editable: true, permissions: { bitfield: PermissionFlagsBits.ManageRoles } }],
    ['higher', { id: 'higher', editable: false, permissions: { bitfield: PermissionFlagsBits.Administrator } }],
  ]);
  let removed;
  guild.members.fetch = async () => ({ roles: { cache: roles, remove: async (value) => { removed = [...value.keys()]; } } });
  await assert.rejects(() => punish(guild, 'actor', 'stripstaff', 'test', {}), /could not be removed/);
  assert.deepEqual(removed, ['manageable']);
});

test('jail fails explicitly without a suitable role', async () => {
  const { guild } = fixture('jail');
  guild.members.fetch = async () => ({ roles: { cache: new Collection() } });
  await assert.rejects(() => punish(guild, 'actor', 'jail', 'test', {}), /jail role/);
});

test('jail removes existing roles and assigns the configured jail role', async () => {
  const { guild } = fixture('jail-success');
  const jail = { id: 'jailed', editable: true, permissions: { bitfield: 0n } };
  const staff = { id: 'staff', editable: true, permissions: { bitfield: 0n } };
  guild.roles.cache.set(jail.id, jail);
  const steps = [];
  guild.members.fetch = async () => ({
    roles: {
      cache: new Collection([[staff.id, staff]]),
      remove: async (roles) => steps.push([...roles.keys()]),
      add: async (role) => steps.push(role.id),
    },
  });
  await punish(guild, 'actor', 'jail', 'test', { jailRole: jail.id });
  assert.deepEqual(steps, [['staff'], 'jailed']);
});

test('slash groups map permission watch options to prefix arguments', () => {
  const { client } = fixture('slash');
  const schema = toSlashCommand(command);
  assert.ok(schema.options.find((item) => item.name === 'permissions').options.find((item) => item.name === 'watch'));
  const values = { direction: 'grant', permission: 'administrator', punishment: 'ban' };
  const interaction = {
    commandName: 'antinuke',
    options: {
      getSubcommand: () => 'watch',
      getSubcommandGroup: () => 'permissions',
      get: (name) => values[name] ? { value: values[name] } : null,
    },
  };
  assert.deepEqual(interactionContext(interaction, client).args, [
    'permissions', 'watch', 'direction:grant', 'permission:administrator', 'punishment:ban',
  ]);
});
