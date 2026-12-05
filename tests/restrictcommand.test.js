const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, PermissionFlagsBits } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const db = require('../src/utils/db');
const rc = require('../src/commands/moderation/restrictcommand');
const onMessage = require('../src/events/messageCreate');
const onInteraction = require('../src/events/interactionCreate');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

function fixture(id) {
  const replies = [];
  let executions = 0;
  const role = { id: '123456789012345678', name: 'Photo Role' };
  const commands = [
    rc,
    { name: 'purge', aliases: ['c'], permissions: PermissionFlagsBits.ManageMessages, async execute() { executions++; } },
    { name: 'ban', permissions: PermissionFlagsBits.BanMembers, async execute() { executions++; } },
  ];
  const client = {
    prefix: ',',
    commands: new Collection(commands.map((command) => [command.name, command])),
    aliases: new Collection(commands.flatMap((command) => (command.aliases || []).map((alias) => [alias, command.name]))),
  };
  const message = {
    client,
    content: '',
    author: { id: 'caller', bot: false },
    guild: { id, ownerId: 'owner', roles: { cache: new Collection([[role.id, role]]) } },
    member: { permissions: { has: () => true }, roles: { cache: new Collection() } },
    channel: {
      async send(payload) {
        replies.push(payload);
        return { createMessageComponentCollector() { return { on() {} }; } };
      },
    },
  };
  return { client, message, replies, role, get executions() { return executions; } };
}

test('rc help, assignment, listing, persistence and removal work through prefix aliases', async () => {
  const f = fixture('rc-setup');
  f.message.content = ',rc';
  await onMessage.execute(f.client, f.message);
  assert.match(JSON.stringify(f.replies.at(-1).components[0].toJSON()), /Group Command: restrictcommand/);

  f.message.content = ',rc c Photo Role';
  await onMessage.execute(f.client, f.message);
  assert.deepEqual(db.guild('rc-setup').restrictedCommands.purge, [f.role.id]);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE))['rc-setup'].restrictedCommands.purge, [f.role.id]);
  assert.match(JSON.stringify(f.replies.at(-1).components[0].toJSON()), /Allowing users with/);

  f.message.content = ',rc list';
  await onMessage.execute(f.client, f.message);
  assert.equal(f.replies.at(-1).embeds[0].data.title, 'Restricted Commands');
  assert.match(f.replies.at(-1).embeds[0].data.description, /can use \*\*purge\*\*/);

  f.message.content = ',rc remove purge Photo Role';
  await onMessage.execute(f.client, f.message);
  assert.equal(db.guild('rc-setup').restrictedCommands.purge, undefined);
});

test('restricted purge grants only the selected role; sensitive commands also require admin or antinuke', async () => {
  const f = fixture('rc-access');
  const cfg = db.guild('rc-access');
  cfg.restrictedCommands = { purge: [f.role.id], ban: [f.role.id] };
  f.message.member.permissions.has = () => false;
  f.message.content = ',c 5';
  await onMessage.execute(f.client, f.message);
  assert.equal(f.executions, 0);
  assert.match(f.replies.at(-1).embeds[0].data.description, /Only members/);

  f.message.member.roles.cache.set(f.role.id, f.role);
  await onMessage.execute(f.client, f.message);
  assert.equal(f.executions, 1);
  f.message.content = ',ban target';
  await onMessage.execute(f.client, f.message);
  assert.equal(f.executions, 1);
  assert.match(f.replies.at(-1).embeds[0].data.description, /administrator or an antinuke admin/);
  cfg.admins.push('caller');
  await onMessage.execute(f.client, f.message);
  assert.equal(f.executions, 2);
});

test('slash commands cannot bypass a restriction', async () => {
  const f = fixture('rc-slash');
  db.guild('rc-slash').restrictedCommands = { purge: [f.role.id] };
  const interaction = {
    commandName: 'purge',
    isChatInputCommand: () => true,
    guild: f.message.guild,
    member: f.message.member,
    user: f.message.author,
    async deferReply() {},
    async editReply(payload) { this.response = payload; },
  };
  await onInteraction.execute(f.client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /Only members/);
  assert.equal(f.executions, 0);
});

test('media cannot claim to grant Discord attachment permissions', async () => {
  const f = fixture('rc-media');
  f.message.content = ',rc media Photo Role';
  await onMessage.execute(f.client, f.message);
  assert.match(f.replies.at(-1).embeds[0].data.description, /Attach Files/);
  assert.equal(db.guild('rc-media').restrictedCommands, undefined);
});
