const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection } = require('discord.js');
const { interactionContext } = require('../src/utils/slash');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'group-help-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');

const commands = [
  { command: require('../src/commands/utility/alias'), values: ['alias', 'add', 'remove', 'list'] },
  { command: require('../src/commands/utility/autoresponder'), values: ['autoresponder', 'add', 'remove', 'list', 'clear'] },
  { command: require('../src/commands/utility/autorole'), values: ['autorole', 'add', 'remove', 'list'] },
  { command: require('../src/commands/utility/config'), values: ['config', 'customize', 'avatar', 'banner'] },
  { command: require('../src/commands/moderation/hardban'), values: ['hardban', 'add', 'remove'] },
  { command: require('../src/commands/moderation/restrictcommand'), values: ['restrictcommand', 'allow', 'remove', 'list'] },
  { command: require('../src/commands/antinuke/antinukeadmin'), values: ['antinukeadmin', 'add', 'remove', 'list'] },
  { command: require('../src/commands/antinuke/whitelist'), values: ['whitelist', 'add', 'remove', 'list'] },
  { command: require('../src/commands/antinuke/settings'), values: ['settings', 'staff', 'jail'] },
  { command: require('../src/commands/utility/ticket'), values: ['ticket', 'setup'] },
  { command: require('../src/commands/utility/set'), values: ['set', 'welcome'] },
  {
    command: require('../src/commands/utility/welcome'),
    values: ['welcome', 'add', 'list', 'remove', 'variables', 'view', 'channel', 'message',
      'thumbnail', 'button-add', 'button-remove', 'test', 'disable'],
  },
  { command: require('../src/commands/utility/vc'), values: ['vc', 'setup', 'reset'] },
  {
    command: require('../src/commands/moderation/purge'),
    values: ['purge', 'startswith', 'after', 'between', 'links', 'activity', 'humans', 'endswith', 'reactions',
      'stickers', 'mentions', 'emoji', 'emotes', 'upto', 'embeds', 'files', 'images', 'contains', 'before', 'bots', 'webhooks'],
  },
  { command: require('../src/commands/moderation/kick'), values: ['kick', 'add', 'remove', 'message', 'list'] },
  { command: require('../src/commands/moderation/ban'), values: ['ban', 'recent', 'purge'] },
  {
    command: require('../src/commands/antinuke/antinuke'),
    values: ['antinuke', 'enable', 'disable', 'punishment', 'logs', 'limit', 'permissions-watch', 'permissions-unwatch'],
  },
  {
    command: require('../src/commands/utility/tiktok'),
    values: ['tiktok', 'add', 'remove', 'list', 'message', 'message-view', 'live'],
  },
];

after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

function fixture() {
  let payload;
  const client = {
    prefix: ',',
    user: { id: 'bot' },
    commands: new Collection(commands.map(({ command }) => [command.name, command])),
    aliases: new Collection(),
  };
  const message = {
    guild: {
      id: 'group-help-guild',
      ownerId: 'owner',
      roles: { cache: new Collection() },
      channels: { cache: new Collection() },
    },
    client,
    author: { id: 'owner', username: 'Owner', tag: 'Owner', bot: false },
    member: { permissions: { has: () => true }, roles: { highest: { position: 99 }, cache: new Collection() } },
    mentions: {
      users: new Collection(),
      members: new Collection(),
      channels: new Collection(),
      roles: new Collection(),
    },
    attachments: new Collection(),
    channel: { id: 'channel' },
    async reply(value) {
      payload = value;
      return {
        createMessageComponentCollector() { return { on() {} }; },
        async edit() {},
      };
    },
  };
  return { client, message, getPayload: () => payload };
}

test('commands with subcommands expose every action in a category selector', async () => {
  const { client, message, getPayload } = fixture();
  for (const { command, values } of commands) {
    await command.execute(message, [], client);
    const container = getPayload()?.components?.[0]?.toJSON();
    assert.ok(container, `${command.name} should open a help menu`);
    const row = container.components.find((component) => component.type === 1);
    assert.ok(row, `${command.name} should include a category selector`);
    const options = row.components[0].options.map((option) => option.value);
    assert.ok(options.length <= 25, `${command.name} exceeds Discord's selector limit`);
    for (const value of values) {
      assert.ok(options.includes(value), `${command.name} is missing the ${value} category`);
    }
  }
});

test('role alias help lists commands in one embed without a category selector', async () => {
  const { client, message, getPayload } = fixture();
  const role = require('../src/commands/moderation/role');
  await role.execute(message, ['help'], client);
  const payload = getPayload();
  assert.equal(payload.embeds[0].data.title, 'Role');
  assert.match(payload.embeds[0].data.description, /`,r create <name> \[hex\]`/);
  assert.match(payload.embeds[0].data.description, /`,r delete <role>`/);
  assert.deepEqual(payload.components || [], []);
});

test('role without a role only shows the missing-role warning', async () => {
  const { client, message } = fixture();
  const role = require('../src/commands/moderation/role');
  const replies = [];
  client.users = { fetch: async (id) => ({ id }) };
  message.reply = async (payload) => {
    replies.push(payload);
    return payload;
  };

  await role.execute(message, [], client);
  assert.equal(replies.length, 1);
  assert.match(JSON.stringify(replies[0]), /Missing a role to add\/remove to\/from member/);
  assert.equal(replies[0].embeds, undefined);

  await role.execute(message, ['123456789012345678'], client);
  assert.equal(replies.length, 2);
  assert.match(JSON.stringify(replies[1]), /Missing a role to add\/remove to\/from member/);
  assert.equal(replies[1].embeds, undefined);
});

test('role icon help shows its command card when arguments are missing', async () => {
  const { client, message, getPayload } = fixture();
  const role = require('../src/commands/moderation/role');
  await role.execute(message, ['icon'], client);
  const payload = JSON.stringify(getPayload());
  assert.match(payload, /Command: role icon/);
  assert.match(payload, /Set an icon for a role/);
  assert.match(payload, /Manage Roles/);
  assert.match(payload, /,role icon <emoji> <role>/);
  assert.match(payload, /,role icon 🚀 Owner/);
});

test('purge alias help includes the requested embed and all filter categories', async () => {
  const { client, message, getPayload } = fixture();
  const purge = require('../src/commands/moderation/purge');
  await purge.execute(message, [], client);
  const payload = getPayload();
  const container = payload.components[0].toJSON();
  const menu = container.components.find((component) => component.type === 1).components[0];
  assert.match(JSON.stringify(container), /Group Command: purge/);
  assert.match(JSON.stringify(container), /Delete messages by member, type, text or message link/);
  assert.deepEqual(menu.options.map((option) => option.value), [
    'purge', 'startswith', 'after', 'between', 'links', 'activity', 'humans', 'endswith', 'reactions',
    'stickers', 'mentions', 'emoji', 'emotes', 'upto', 'embeds', 'files', 'images', 'contains', 'before', 'bots', 'webhooks',
  ]);
});

test('slash help fetches the response message before creating its category collector', async () => {
  const { client, message } = fixture();
  let fetchCount = 0;
  let response;
  const sentMessage = { createMessageComponentCollector() { return { on() {} }; } };
  const interaction = {
    commandName: 'welcome',
    guild: message.guild,
    channel: message.channel,
    user: message.author,
    member: message.member,
    options: {
      getSubcommand: () => 'list',
      getSubcommandGroup: () => null,
      get: () => null,
      getUser: () => null,
      getMember: () => null,
      getChannel: () => null,
      getRole: () => null,
    },
    async reply(payload) { response = payload; return {}; },
    async fetchReply() { fetchCount++; return sentMessage; },
  };
  const { message: slashMessage, args } = interactionContext(interaction, client);
  const welcome = commands.find(({ command }) => command.name === 'welcome').command;
  await welcome.execute(slashMessage, args, client);
  assert.equal(fetchCount, 1);
  assert.ok(response.components[0].toJSON().components.some((component) => component.type === 1));
});

test('Last.fm help groups now-playing, login and logout actions', async () => {
  const { client, message, getPayload } = fixture();
  const lastfm = require('../src/commands/utility/lastfm');
  await lastfm.execute(message, ['help'], client);
  const components = getPayload().components[0].toJSON().components;
  const selector = components.find((component) => component.type === 1).components[0];
  assert.deepEqual(selector.options.map((option) => option.value), ['nowplaying', 'login', 'logout']);
});
