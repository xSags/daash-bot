const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, ApplicationCommandOptionType, REST, Routes } = require('discord.js');
const { PermissionFlagsBits } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'slash-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const handler = require('../src/events/interactionCreate');
const purge = require('../src/commands/moderation/purge');
const drag = require('../src/commands/moderation/drag');
const antiping = require('../src/commands/moderation/antiping');
const autotag = require('../src/commands/utility/autotag');
const sx = require('../src/commands/moderation/sx');
const rolecreate = require('../src/commands/moderation/rolecreate');
const say = require('../src/commands/utility/say');
const ping = require('../src/commands/utility/ping');
const quote = require('../src/commands/utility/quote');
const afk = require('../src/commands/utility/afk');
const ig = require('../src/commands/utility/ig');
const roblox = require('../src/commands/utility/roblox');
const ban = require('../src/commands/moderation/ban');
const lastfm = require('../src/commands/utility/lastfm');
const { categorizedSlashCommands, categorizedRoute, interactionContext, registerSlashCommands, toSlashCommand } = require('../src/utils/slash');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

function fixture(command, values = {}) {
  const client = {
    prefix: ',',
    user: { id: 'bot' },
    users: { fetch: async () => null },
    commands: new Collection([[command.name, command]]),
    ws: { ping: 42 },
  };
  const interaction = {
    commandName: command.name,
    isChatInputCommand: () => true,
    guild: { id: 'guild', ownerId: 'owner' },
    user: { id: 'owner', tag: 'Owner' },
    member: { permissions: { has: () => true } },
    channel: {},
    options: {
      getSubcommand: () => null,
      getSubcommandGroup: () => null,
      get: (name) => values[name] === undefined ? null : { type: ApplicationCommandOptionType.String, value: values[name] },
    },
    async deferReply() { this.deferred = true; },
    async editReply(payload) { this.response = payload; this.replied = true; return payload; },
    async followUp(payload) { this.followup = payload; },
  };
  return { client, interaction };
}

test('slash ping completes its deferred response', async () => {
  const { client, interaction } = fixture(ping);
  await handler.execute(client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /42ms/);
});

test('missing role and administrator permissions use warning containers', async () => {
  for (const [command, permission] of [[rolecreate, 'manage_roles'], [say, 'administrator']]) {
    const { client, interaction } = fixture(command);
    interaction.member.permissions.has = () => false;
    await handler.execute(client, interaction);
    const text = JSON.stringify(interaction.response.components[0].toJSON());
    assert.match(text, /missing/);
    assert.match(text, new RegExp(permission));
    assert.deepEqual(interaction.response.allowedMentions, { parse: [] });
  }
});

test('slash purge completes its deferred response after deleting messages', async () => {
  const { client, interaction } = fixture(purge, { amount: 3 });
  interaction.channel.bulkDelete = async (count) => {
    assert.equal(count, 3);
    return new Collection([['1', {}], ['2', {}], ['3', {}]]);
  };
  await handler.execute(client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /Deleted 3 message/);
});

test('slash drag requires Move Members and maps comma-separated members to a voice channel', () => {
  const command = toSlashCommand(drag);
  assert.equal(command.default_member_permissions, PermissionFlagsBits.MoveMembers.toString());
  assert.deepEqual(command.options.map((option) => option.name), ['members', 'channel']);
  const interaction = {
    commandName: 'drag',
    options: {
      getSubcommand: () => null,
      getSubcommandGroup: () => null,
      get: (name) => {
        if (name === 'members') return { type: ApplicationCommandOptionType.String, value: '12345678901234567, 12345678901234568' };
        if (name === 'channel') return { type: ApplicationCommandOptionType.Channel, value: '22345678901234567', channel: { id: '22345678901234567' } };
        return null;
      },
      getChannel: () => ({ id: '22345678901234567' }),
      getUser: () => null,
      getMember: () => null,
      getRole: () => null,
    },
  };
  const { args } = interactionContext(interaction, { commands: new Collection([['drag', drag]]) });
  assert.deepEqual(args, ['12345678901234567', '12345678901234568', '22345678901234567']);
});

test('slash antiping exposes state controls and sx maps whitelist actions', () => {
  const antipingSchema = toSlashCommand(antiping);
  assert.equal(antipingSchema.options[0].name, 'state');
  assert.equal(antipingSchema.default_member_permissions, PermissionFlagsBits.ManageGuild.toString());
  const sxSchema = toSlashCommand(sx);
  assert.deepEqual(sxSchema.options.map((option) => option.name), ['add', 'remove', 'list', 'clear']);

  const interaction = {
    commandName: 'sx',
    options: {
      getSubcommand: () => 'add',
      getSubcommandGroup: () => null,
      get: (name) => name === 'user'
        ? { type: ApplicationCommandOptionType.User, value: '12345678901234567', user: { id: '12345678901234567' } }
        : null,
      getUser: () => ({ id: '12345678901234567' }),
      getMember: () => ({ id: '12345678901234567' }),
      getChannel: () => null,
      getRole: () => null,
    },
  };
  const { args } = interactionContext(interaction, { commands: new Collection([['sx', sx]]) });
  assert.deepEqual(args, ['add', '12345678901234567']);
  interaction.options.getSubcommand = () => 'clear';
  assert.deepEqual(interactionContext(interaction, { commands: new Collection([['sx', sx]]) }).args, ['clear']);
});

test('slash autotag exposes all-member mentions and an optional channel', () => {
  const schema = toSlashCommand(autotag);
  assert.ok(schema.options[0].choices.some((choice) => choice.value === 'all'));
  assert.ok(schema.options[0].choices.some((choice) => choice.value === 'stop'));
  assert.equal(schema.options[1].name, 'channel');
  assert.equal(schema.options[2].name, 'message');
  const interaction = {
    commandName: 'autotag',
    options: {
      getSubcommand: () => null,
      getSubcommandGroup: () => null,
      get: (name) => {
        if (name === 'state') return { type: ApplicationCommandOptionType.String, value: 'all' };
        if (name === 'channel') return {
          type: ApplicationCommandOptionType.Channel,
          value: 'channel-id',
          channel: { id: 'channel-id' },
        };
        if (name === 'message') return { type: ApplicationCommandOptionType.String, value: 'Welcome, {user}!' };
        return null;
      },
      getChannel: () => ({ id: 'channel-id' }),
    },
  };
  assert.deepEqual(interactionContext(interaction, { commands: new Collection([['autotag', autotag]]) }).args,
    ['all', 'channel-id', 'Welcome, {user}!']);
});

test('slash rolecreate passes the role name and color to role creation', async () => {
  const { client, interaction } = fixture(rolecreate, { name: 'New role', color: '#000000' });
  let created;
  interaction.guild.roles = {
    async create(options) { created = options; return { name: options.name }; },
  };
  await handler.execute(client, interaction);
  assert.equal(created.name, 'New role');
  assert.equal(created.color, '#000000');
  assert.deepEqual(created.permissions, []);
  assert.match(interaction.response.components[0].toJSON().components[0].content, /Created role/);
  assert.equal(toSlashCommand(rolecreate).options[0].name, 'name');
});

test('slash failures resolve the deferred response rather than leaving it loading', async () => {
  const command = { name: 'broken', async execute() { throw new Error('test failure'); } };
  const { client, interaction } = fixture(command);
  await handler.execute(client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /error occurred/i);
  assert.equal(interaction.followup, undefined);
});

test('slash quote uses the message ID in the current channel', async () => {
  const { client, interaction } = fixture(quote, { message_id: '123456789012345678' });
  interaction.channel.permissionsFor = () => ({ has: () => true });
  interaction.channel.messages = { fetch: async (id) => {
    assert.equal(id, '123456789012345678');
    return {
      content: 'A quoted message', createdTimestamp: 1700000000000,
      author: { username: 'Author', displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/2.png' },
    };
  } };
  const { createCanvas } = require('@napi-rs/canvas');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(createCanvas(2, 2).toBuffer('image/png'));
  try {
    await handler.execute(client, interaction);
    assert.equal(interaction.response.files[0].name, 'quote.png');
  } finally {
    global.fetch = originalFetch;
  }
});

test('slash AFK preserves a multiword reason', async () => {
  const { client, interaction } = fixture(afk, { reason: 'away for lunch' });
  await handler.execute(client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /away for lunch/);
});

test('slash Instagram without a username displays the help card', async () => {
  const { client, interaction } = fixture(ig);
  const collector = { on() {} };
  interaction.editReply = async function (payload) {
    this.response = payload;
    this.replied = true;
    return { createMessageComponentCollector: () => collector };
  };
  await handler.execute(client, interaction);
  assert.match(JSON.stringify(interaction.response.components[0].toJSON()), /Group Command: instagram/);
  assert.notEqual(toSlashCommand(ig).options[0].required, true);
});

test('slash Roblox accepts an optional username and retains the rblx alias', () => {
  const command = toSlashCommand(roblox);
  assert.equal(command.name, 'roblox');
  assert.equal(command.options[0].name, 'username');
  assert.notEqual(command.options[0].required, true);
  assert.deepEqual(roblox.aliases, ['rblx']);
});

test('slash ban exposes categorized add, recent and purge actions with correct arguments', () => {
  const command = toSlashCommand(ban);
  assert.deepEqual(command.options.map((option) => option.name), ['add', 'recent', 'purge']);
  assert.equal(command.default_member_permissions, PermissionFlagsBits.BanMembers.toString());

  const interaction = {
    commandName: 'ban',
    options: {
      getSubcommand: () => 'purge',
      getSubcommandGroup: () => null,
      get: (name) => name === 'duration' ? { type: ApplicationCommandOptionType.String, value: '1d' } : null,
      getUser: () => null,
      getMember: () => null,
      getChannel: () => null,
      getRole: () => null,
    },
  };
  const { args } = interactionContext(interaction, { commands: new Collection([['ban', ban]]) });
  assert.deepEqual(args, ['purge', '1d']);

  interaction.options.getSubcommand = () => 'add';
  interaction.options.get = (name) => {
    if (name === 'user') return { type: ApplicationCommandOptionType.User, value: '12345678901234567', user: { id: '12345678901234567' } };
    if (name === 'reason') return { type: ApplicationCommandOptionType.String, value: 'Repeated spam' };
    return null;
  };
  interaction.options.getUser = () => ({ id: '12345678901234567' });
  interaction.options.getMember = () => null;
  const { args: addArgs } = interactionContext(interaction, { commands: new Collection([['ban', ban]]) });
  assert.deepEqual(addArgs, ['add', '12345678901234567', 'Repeated', 'spam']);
});

test('slash Last.fm commands include explicit now-playing, login and logout actions', () => {
  assert.deepEqual(toSlashCommand(lastfm).options.map((option) => option.name), ['nowplaying', 'login', 'logout']);
  assert.deepEqual(lastfm.aliases, ['fm']);
});

test('every command module has a complete slash command definition', () => {
  const commands = [];
  const commandRoot = path.join(__dirname, '..', 'src', 'commands');
  for (const directory of fs.readdirSync(commandRoot)) {
    const directoryPath = path.join(commandRoot, directory);
    for (const file of fs.readdirSync(directoryPath).filter((entry) => entry.endsWith('.js'))) {
      commands.push({ ...require(path.join(directoryPath, file)), category: directory });
    }
  }

  const slashCommands = commands.map(toSlashCommand);
  assert.equal(new Set(slashCommands.map((command) => command.name)).size, commands.length);
  for (const command of slashCommands) {
    assert.ok(command.description);
    assert.ok(Array.isArray(command.options));
  }
  assert.throws(() => toSlashCommand({ name: 'missing-definition' }), /Missing slash command definition/);

  const grouped = categorizedSlashCommands(commands);
  assert.deepEqual(grouped.commands.map((command) => command.name),
    ['antinuke', 'moderacion', 'utilidades', 'antiping', 'antilink']);
  for (const root of grouped.commands) {
    assert.ok(root.options.length <= 25);
    for (const option of root.options) {
      if (option.type === ApplicationCommandOptionType.SubcommandGroup) {
        assert.ok(option.options.length <= 25);
      }
    }
  }
  const originalCount = slashCommands.reduce((total, command) => total + (command.options.some(
    (option) => option.type === ApplicationCommandOptionType.Subcommand || option.type === ApplicationCommandOptionType.SubcommandGroup,
  ) ? command.options.reduce((count, option) => count + (option.type === ApplicationCommandOptionType.SubcommandGroup ? option.options.length : 1), 0) : 1), 0);
  assert.equal(grouped.routes.size, originalCount);
});

test('slash registration replaces global and guild commands with current definitions', async () => {
  const originalPut = REST.prototype.put;
  const originalToken = process.env.TOKEN;
  const calls = [];
  process.env.TOKEN = 'test-token';
  REST.prototype.put = async function (route, options) {
    calls.push({ route, body: options.body });
  };
  try {
    const commands = [];
    const commandRoot = path.join(__dirname, '..', 'src', 'commands');
    for (const directory of fs.readdirSync(commandRoot)) {
      const directoryPath = path.join(commandRoot, directory);
      for (const file of fs.readdirSync(directoryPath).filter((entry) => entry.endsWith('.js'))) {
        commands.push({ ...require(path.join(directoryPath, file)), category: directory });
      }
    }
    const client = {
      user: { id: 'bot' },
      commands: new Collection(commands.map((command) => [command.name, command])),
      guilds: { cache: new Collection([['guild', {}]]) },
    };
    await registerSlashCommands(client);
    assert.deepEqual(calls.map(({ route }) => route), [
      Routes.applicationCommands('bot'),
      Routes.applicationGuildCommands('bot', 'guild'),
    ]);
    const expectedNames = commands.map(({ name }) => name).sort();
    assert.deepEqual(calls.map(({ body }) => body.map(({ name }) => name).sort()), [expectedNames, expectedNames]);
    assert.ok(calls[0].body.length <= 100);
    assert.ok(calls[0].body.some(({ name }) => name === 'ping'));
  } finally {
    REST.prototype.put = originalPut;
    if (originalToken === undefined) delete process.env.TOKEN;
    else process.env.TOKEN = originalToken;
  }
});

test('categorized routes preserve original nested arguments and permissions', async () => {
  const categorizedBan = { ...ban, category: 'moderation' };
  const categorizedRole = { ...rolecreate, category: 'moderation' };
  const categorizedTiktok = { ...require('../src/commands/utility/tiktok'), category: 'utility' };
  const commands = new Collection([
    ['ban', categorizedBan], ['rolecreate', categorizedRole], ['tiktok', categorizedTiktok],
  ]);
  const { client, interaction } = fixture(categorizedBan, { duration: '1d' });
  client.commands = commands;
  interaction.commandName = 'moderacion';
  interaction.options.getSubcommandGroup = () => 'ban';
  interaction.options.getSubcommand = () => 'purge';
  interaction.options.getUser = () => null;
  interaction.options.getMember = () => null;
  interaction.options.getChannel = () => null;
  interaction.options.getRole = () => null;
  let route = categorizedRoute(interaction, client);
  assert.equal(route.command.name, 'ban');
  assert.deepEqual(interactionContext(interaction, client, route).args, ['purge', '1d']);

  interaction.commandName = 'utilidades';
  interaction.options.getSubcommandGroup = () => 'tiktok';
  interaction.options.getSubcommand = () => 'message-view';
  interaction.options.get = (name) => name === 'username'
    ? { type: ApplicationCommandOptionType.String, value: 'testuser' } : null;
  route = categorizedRoute(interaction, client);
  assert.deepEqual(interactionContext(interaction, client, route).args, ['message', 'view', 'testuser']);

  interaction.commandName = 'moderacion';
  interaction.options.getSubcommandGroup = () => null;
  interaction.options.getSubcommand = () => 'rolecreate';
  interaction.member.permissions.has = () => false;
  await handler.execute(client, interaction);
  assert.match(JSON.stringify(interaction.response.components[0].toJSON()), /manage_roles/);
});

test('categorized simple slash commands dispatch to their original implementation', async () => {
  const command = { ...ping, category: 'utility' };
  const { client, interaction } = fixture(command);
  interaction.commandName = 'utilidades';
  interaction.options.getSubcommand = () => 'ping';
  interaction.options.getUser = () => null;
  interaction.options.getMember = () => null;
  interaction.options.getChannel = () => null;
  interaction.options.getRole = () => null;
  await handler.execute(client, interaction);
  assert.match(interaction.response.embeds[0].data.description, /42ms/);
});

