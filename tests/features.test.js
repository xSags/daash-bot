const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Collection, ChannelType, PermissionFlagsBits, MessageFlags, ApplicationCommandOptionType } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'features-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const db = require('../src/utils/db');
const nameHistory = require('../src/utils/nameHistory');
const memberUpdate = require('../src/events/guildMemberUpdate');
const userUpdate = require('../src/events/userUpdate');
const names = require('../src/commands/utility/names');
const clearnames = require('../src/commands/utility/clearnames');
const deleted = require('../src/utils/deletedMessages');
const snipe = require('../src/commands/moderation/snipe');
const clearSnipe = require('../src/commands/moderation/cs');
const autorole = require('../src/commands/utility/autorole');
const autoroleJoin = require('../src/events/autoroleMemberAdd');
const welcome = require('../src/commands/utility/welcome');
const set = require('../src/commands/utility/set');
const welcomeJoin = require('../src/events/welcomeMemberAdd');
const onMessage = require('../src/events/messageCreate');
const roleCommand = require('../src/commands/moderation/role');
const unhide = require('../src/commands/moderation/unhide');
const roleIcon = require('../src/commands/moderation/roleicon');
const rolesCommand = require('../src/commands/moderation/roles');
const nuke = require('../src/commands/moderation/nuke');
const serverinfo = require('../src/commands/utility/serverinfo');
const forcenick = require('../src/commands/moderation/forcenick');
const kick = require('../src/commands/moderation/kick');
const help = require('../src/commands/utility/help');
const purge = require('../src/commands/moderation/purge');
const interactionHandler = require('../src/events/interactionCreate');
const slash = require('../src/utils/slash');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

function content(payload) {
  return payload.components[0].toJSON().components[0].content;
}

function fixture(id) {
  const replies = [];
  const roles = new Collection();
  const channels = new Collection();
  const author = { id: '123456789012345678', username: 'Owner', tag: 'Owner' };
  const actor = { id: author.id, roles: { highest: { position: 100 } }, permissions: { has: () => true } };
  const guild = {
    id, ownerId: author.id, name: 'Test',
    roles: { cache: roles },
    channels: { cache: channels },
    members: { me: { roles: { highest: { position: 200 } } }, cache: new Collection(), fetch: async () => actor },
  };
  const client = { user: { id: 'bot' }, prefix: ',', guilds: { cache: new Collection([[id, guild]]) } };
  const message = {
    guild, client, author, member: actor,
    mentions: { everyone: false, users: new Collection(), roles: new Collection(), channels: new Collection() },
    channel: { id: 'general' },
    async reply(payload) { replies.push(payload); return payload; },
  };
  return { guild, client, message, replies, roles, channels, actor, author };
}

test('name history records observed changes per server and clears only the caller', async () => {
  const { guild, client, message, replies, author } = fixture('names');
  guild.members.cache.set(author.id, {});
  await memberUpdate.execute(client, { nickname: 'Old' }, { guild, id: author.id, nickname: 'New' });
  await userUpdate.execute(client, { username: 'before' }, { id: author.id, username: 'after' });
  nameHistory.record(guild.id, 'other', 'usernames', 'a', 'b');
  await names.execute(message, []);
  assert.match(content(replies.at(-1)), /before, after/);
  assert.match(content(replies.at(-1)), /Old, New/);
  await clearnames.execute(message);
  assert.equal(db.guild(guild.id).nameHistory[author.id], undefined);
  assert.deepEqual(db.guild(guild.id).nameHistory.other.usernames, ['a', 'b']);
});

test('snipe sends channel-scoped deleted content in the channel instead of a DM', async () => {
  const { message, author, replies } = fixture('snipe');
  let dmSent = false;
  let shown;
  const collector = new EventEmitter();
  author.send = async () => { dmSent = true; };
  message.reply = async (payload) => { replies.push(payload); shown = payload; return { createMessageComponentCollector: () => collector }; };
  message.channel.permissionsFor = () => ({ has: () => true });
  deleted.add({ guildId: message.guild.id, channelId: 'other', author: { username: 'Other' }, content: 'private other' });
  deleted.add({ guildId: message.guild.id, channelId: 'general', author: { username: 'Alice' }, content: 'deleted text' });
  await snipe.execute(message);
  assert.equal(dmSent, false);
  assert.match(content(shown), /deleted text/);
  assert.doesNotMatch(content(shown), /private other/);
  assert.deepEqual(shown.allowedMentions, { parse: [] });
  message.channel.permissionsFor = () => ({ has: () => false });
  await snipe.execute(message);
  assert.match(content(replies.at(-1)), /permission/);
});

test('cs clears only this channel snipe history and reacts without sending another message', async () => {
  const { message, replies } = fixture('clear-snipe');
  const reactions = [];
  message.react = async (emoji) => { reactions.push(emoji); };
  deleted.add({ guildId: message.guild.id, channelId: 'general', author: { username: 'Alice' }, content: 'deleted here' });
  deleted.add({ guildId: message.guild.id, channelId: 'other', author: { username: 'Bob' }, content: 'deleted there' });

  await clearSnipe.execute(message);

  assert.deepEqual(reactions, ['✅']);
  assert.deepEqual(deleted.list(message.guild.id, 'general'), []);
  assert.equal(deleted.list(message.guild.id, 'other').length, 1);
  assert.deepEqual(replies, []);
});

test('unhide explicitly allows everyone to view the channel', async () => {
  const { message, replies } = fixture('unhide');
  let overwrite;
  message.channel.permissionOverwrites = {
    edit: async (target, permissions) => {
      overwrite = { target, permissions };
    },
  };
  await unhide.execute(message);
  assert.deepEqual(overwrite, {
    target: message.guild.id,
    permissions: { ViewChannel: true },
  });
  assert.match(replies[0].embeds[0].data.description, /is visible/);
});

test('cs preserves snipe history if adding the confirmation reaction fails', async () => {
  const { message } = fixture('clear-snipe-reaction-failure');
  message.react = async () => { throw new Error('Missing Add Reactions permission'); };
  deleted.add({ guildId: message.guild.id, channelId: 'general', author: { username: 'Alice' }, content: 'deleted here' });

  await assert.rejects(clearSnipe.execute(message), /Missing Add Reactions permission/);
  assert.equal(deleted.list(message.guild.id, 'general').length, 1);
});

test('slash cs clears the current channel history and completes the interaction', async () => {
  const { message, replies } = fixture('clear-snipe-slash');
  message.isSlash = true;
  deleted.add({ guildId: message.guild.id, channelId: 'general', author: { username: 'Alice' }, content: 'deleted here' });

  await clearSnipe.execute(message);

  assert.deepEqual(replies[0], { content: 'Snipe history cleared.', allowedMentions: { parse: [] } });
  assert.deepEqual(deleted.list(message.guild.id, 'general'), []);
});

test('help sends the public help and server links without DMs or categories', async () => {
  const { message, client, replies, author } = fixture('help-categories');
  client.commands = new Collection([
    ['snipe', { name: 'snipe', category: 'moderation' }],
    ['help', { name: 'help', category: 'utility' }],
    ['antinuke', { name: 'antinuke', category: 'antinuke' }],
  ]);
  let dmSent = false;
  author.send = async () => { dmSent = true; };
  await help.execute(message, [], client);
  assert.equal(dmSent, false);
  assert.match(replies[0].content, new RegExp(`<@${author.id}>`));
  assert.match(replies[0].content, /\*\*\*join the discord server\*\*\*/);
  assert.match(replies[0].content, /https:\/\/discord\.gg\/daash/);
  assert.doesNotMatch(replies[0].content, /bleed\.bot/);
  assert.deepEqual(replies[0].allowedMentions, { parse: [], users: [author.id] });
  assert.equal(replies[0].embeds, undefined);
  assert.equal(replies[0].components, undefined);
});

test('slash help sends the public links without using direct messages', async () => {
  const { guild, client, message, actor, author } = fixture('help-slash');
  client.commands = new Collection([['help', { ...help, category: 'utility' }], ['snipe', { ...snipe, category: 'moderation' }]]);
  let dmSent = false;
  author.send = async () => { dmSent = true; };
  const interaction = {
    commandName: 'help', isChatInputCommand: () => true, guild, channel: message.channel,
    user: message.author, member: actor,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null, get: () => null },
    async deferReply() { this.deferred = true; },
    async editReply(value) { this.response = value; },
  };
  await interactionHandler.execute(client, interaction);
  assert.equal(dmSent, false);
  assert.match(interaction.response.content, /https:\/\/discord\.gg\/daash/);
  assert.doesNotMatch(interaction.response.content, /bleed\.bot/);
  assert.equal(interaction.response.components, undefined);
});

test('c is silent after successful deletion but reports failure or no deletions', async () => {
  const { message, client, replies } = fixture('clear-silent');
  const sent = [];
  message.content = ',c 5';
  message.delete = async () => {};
  message.channel.send = async (payload) => { sent.push(payload); };
  message.channel.bulkDelete = async () => new Collection([['1', {}]]);
  await purge.execute(message, ['5'], client);
  assert.equal(sent.length, 0);
  message.channel.bulkDelete = async () => new Collection();
  await purge.execute(message, ['5'], client);
  assert.match(sent.at(-1).embeds[0].data.description, /No messages/);
  message.channel.bulkDelete = async () => { throw new Error('test failure'); };
  await purge.execute(message, ['5'], client);
  assert.match(sent.at(-1).embeds[0].data.description, /could not delete/);
  await purge.execute(message, ['0'], client);
  assert.match(replies.at(-1).embeds[0].data.description, /1-100/);
});

test('slash snipe defers a private response', async () => {
  const { guild, client, message, actor } = fixture('snipe-slash');
  client.commands = new Collection([['snipe', snipe]]);
  message.channel.permissionsFor = () => ({ has: () => true });
  const interaction = {
    commandName: 'snipe',
    isChatInputCommand: () => true,
    guild, channel: message.channel, user: message.author, member: actor,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null, get: () => null },
    async deferReply(options) { this.deferred = true; this.flags = options.flags; },
    async editReply(payload) { this.response = payload; },
  };
  await interactionHandler.execute(client, interaction);
  assert.equal(interaction.flags, MessageFlags.Ephemeral);
  assert.match(content(interaction.response), /No \*\*deleted messages\*\*/);
});

test('autorole persists safe roles and rechecks permissions on each join', async () => {
  const { guild, client, message, roles } = fixture('autorole');
  const role = { id: 'role', name: 'Member', editable: true, managed: false, position: 1, permissions: { bitfield: 0n }, toString: () => '<@&role>' };
  roles.set(role.id, role);
  await autorole.execute(message, ['add', role.id], client);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.DATA_FILE)).autorole.autoroles, ['role']);
  const assigned = [];
  const member = { id: 'new', guild, roles: { add: async (item) => assigned.push(item.id) } };
  await autoroleJoin.execute(client, member);
  assert.deepEqual(assigned, ['role']);
  db.guild(guild.id).hardbans = { blocked: 'reason' };
  await autoroleJoin.execute(client, { ...member, id: 'blocked' });
  assert.deepEqual(assigned, ['role']);
  role.permissions.bitfield = PermissionFlagsBits.Administrator;
  await autoroleJoin.execute(client, member);
  assert.deepEqual(assigned, ['role']);
  await autorole.execute(message, ['remove', role.id], client);
  assert.deepEqual(db.guild(guild.id).autoroles, []);
});

test('welcome configuration persists and renders greeting, text, thumbnail and links', async () => {
  const { guild, client, message, channels } = fixture('welcome');
  const sent = [];
  const channel = { id: 'welcome-channel', type: ChannelType.GuildText, isTextBased: () => true, send: async (payload) => sent.push(payload) };
  channels.set(channel.id, channel);
  message.isSlash = true;
  await welcome.execute(message, ['channel', channel.id], client);
  await welcome.execute(message, ['message', 'Welcome {user} to {server}!'], client);
  await welcome.execute(message, ['thumbnail', 'https://example.com/image.png'], client);
  await welcome.execute(message, ['button', 'add', 'Events', 'https://example.com/events'], client);
  await welcomeJoin.execute(client, { id: 'new', guild });
  assert.equal(sent[0].content, 'hi, <@new>!');
  assert.deepEqual(sent[0].allowedMentions, { parse: [], users: ['new'] });
  const embed = sent[0].embeds[0].toJSON();
  assert.equal(embed.description, 'Welcome <@new> to Test!');
  assert.equal(embed.thumbnail.url, 'https://example.com/image.png');
  assert.equal(sent[0].components[0].toJSON().components[0].url, 'https://example.com/events');
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE)).welcome.welcome.buttons.length, 1);
  message.member.guild = guild;
  await welcome.execute(message, ['test'], client);
  assert.equal(sent.length, 2);
  await welcome.execute(message, ['disable'], client);
  await welcomeJoin.execute(client, { id: 'other', guild });
  assert.equal(sent.length, 2);
});

test('welcome supports multiple channels without losing the legacy configuration', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-multiple');
  const sent = [];
  for (const id of ['old', 'new']) {
    channels.set(id, { id, type: ChannelType.GuildText, isTextBased: () => true,
      send: async (payload) => { sent.push({ id, payload }); return { delete: async () => {} }; } });
  }
  db.guild(guild.id).welcome = { channel: 'old', message: 'Legacy {user}', buttons: [{ label: 'Link', url: 'https://example.com/' }] };
  await welcome.execute(message, ['add', '<#new>', 'Hello', '{user.mention}', 'in', '{server}'], client);
  await welcomeJoin.execute(client, { id: 'member', guild });
  assert.deepEqual(sent.map((item) => item.id).sort(), ['new', 'old']);
  assert.equal(sent.find((item) => item.id === 'new').payload.embeds[0].toJSON().description, 'Hello <@member> in Test');
  assert.equal(db.guild(guild.id).welcome.buttons[0].label, 'Link');
  assert.equal(JSON.parse(fs.readFileSync(process.env.DATA_FILE))['welcome-multiple'].welcomeChannels.new.message, 'Hello {user.mention} in {server}');
  await welcome.execute(message, ['set', 'old', 'Updated'], client);
  assert.equal(db.guild(guild.id).welcome.message, 'Updated');
  assert.equal(db.guild(guild.id).welcome.buttons.length, 1);
  message.member.guild = guild;
  await welcome.execute(message, ['view', 'new'], client);
  assert.equal(replies.at(-1).embeds[0].toJSON().description, 'Hello <@123456789012345678> in Test');
  await welcome.execute(message, ['del', 'new'], client);
  assert.equal(db.guild(guild.id).welcomeChannels.new, undefined);
  assert.equal(db.guild(guild.id).welcome.message, 'Updated');
  await welcome.execute(message, ['disable'], client);
  assert.equal(db.guild(guild.id).welcomeChannels, undefined);
});

test('welcome view previews the saved welcome in the invoking channel', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-view');
  const channel = { id: '123456789012345670', type: ChannelType.GuildText };
  const other = { id: '123456789012345671', type: ChannelType.GuildText };
  channels.set(channel.id, channel);
  channels.set(other.id, other);
  message.channel = channel;
  message.member.guild = guild;
  message.member.displayAvatarURL = () => 'https://example.com/avatar.png';
  const config = {
    greeting: 'hi, {user.mention}', message: '**Welcome to {server}**\nVisit [boost](https://example.com/boost)',
    thumbnail: '{user.avatar}', color: '#2b2d31',
    buttons: [{ label: 'Own', url: 'https://example.com/own' }, { label: 'events', url: 'https://example.com/events' }],
    selfDestruct: 1,
  };
  db.guild(guild.id).welcomeChannels = { [channel.id]: config, [other.id]: { message: 'Other welcome' } };
  await welcome.execute(message, ['view'], client);
  const preview = replies.at(-1);
  const embed = preview.embeds[0].toJSON();
  assert.equal(preview.content, 'hi, <@123456789012345678>');
  assert.equal(embed.description, '**Welcome to Test**\nVisit [boost](https://example.com/boost)');
  assert.equal(embed.thumbnail.url, 'https://example.com/avatar.png');
  assert.equal(embed.color, 0x2b2d31);
  assert.deepEqual(preview.components[0].toJSON().components.map(({ label }) => label), ['Own', 'events']);
  assert.deepEqual(preview.allowedMentions, { parse: [], users: [message.member.id] });
  await welcome.execute(message, ['check', `<#${other.id}>`], client);
  assert.equal(replies.at(-1).embeds[0].toJSON().description, 'Other welcome');
  const extraPreviews = [];
  message.channel = { id: 'not-configured', send: async (preview) => extraPreviews.push(preview) };
  await welcome.execute(message, ['view'], client);
  const firstPreview = replies.at(-1);
  const secondPreview = extraPreviews[0];
  assert.equal(firstPreview.content, `-# Welcome for <#${channel.id}>\nhi, <@123456789012345678>`);
  assert.equal(firstPreview.components[0].toJSON().components[0].label, 'Own');
  assert.match(secondPreview.content, new RegExp(`Welcome for <#${other.id}>`));
  assert.equal(secondPreview.embeds[0].toJSON().description, 'Other welcome');
  await welcome.execute(message, ['view', 'missing'], client);
  assert.match(content(replies.at(-1)), /Select a text/);
  delete db.guild(guild.id).welcomeChannels[other.id];
  await welcome.execute(message, ['view'], client);
  assert.equal(replies.at(-1).content, 'hi, <@123456789012345678>');
  assert.equal(db.guild(guild.id).welcomeChannels[channel.id], config);
  delete db.guild(guild.id).welcomeChannels[channel.id];
  await welcome.execute(message, ['view'], client);
  assert.match(content(replies.at(-1)), /No welcome messages are configured/);
});

test('welcome template supports the supplied syntax, avatar, links and later button setup', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-template');
  const sent = [];
  const welcomeChannel = { id: '123456789012345670', type: ChannelType.GuildText, isTextBased: () => true,
    send: async (payload) => { sent.push(payload); return payload; } };
  const target = { id: '123456789012345671', type: ChannelType.GuildText };
  channels.set(welcomeChannel.id, welcomeChannel);
  channels.set(target.id, target);
  client.commands = new Collection([['welcome', welcome]]);
  client.aliases = new Collection([['welc', 'welcome']]);
  message.channel = welcomeChannel;
  message.content = ',welcome add {embed}$v{message: hi, {user.mention}}$v{description: **Welcome to {server.name}**; join us at @ rep}$v{footer: $v{thumbnail: {user.avatar}}$v{color: #2b2d31}$v{button: ⁠ && Own && && enabled}$v{button: && events && && enabled}$v{button: && && && enabled}';
  await onMessage.execute(client, message);
  const saved = db.guild(guild.id).welcomeChannels[welcomeChannel.id];
  assert.equal(saved.greeting, 'hi, {user.mention}');
  assert.equal(saved.message, '**Welcome to {server.name}**; join us at @ rep');
  assert.deepEqual(saved.buttons, []);
  assert.match(JSON.stringify(sent.at(-1).components[0].toJSON()), /3 incomplete button/);
  await welcome.execute(message, ['button', 'add', `<#${welcomeChannel.id}>`, 'Own', `<#${target.id}>`], client);
  await welcome.execute(message, ['button', 'add', `<#${welcomeChannel.id}>`, 'events', 'https://example.com/events'], client);
  assert.equal(saved.buttons.length, 2);
  assert.doesNotMatch(content(replies.at(-1)), /Set both a channel and a message/);
  const joining = { id: '123456789012345679', guild, displayAvatarURL: () => 'https://cdn.discordapp.com/avatars/1/2.png' };
  await welcomeJoin.execute(client, joining);
  const payload = sent.at(-1);
  const embed = payload.embeds[0].toJSON();
  const buttons = payload.components[0].toJSON().components;
  assert.equal(payload.content, 'hi, <@123456789012345679>');
  assert.equal(embed.color, 0x2b2d31);
  assert.equal(embed.description, '**Welcome to Test**; join us at @ rep');
  assert.equal(embed.thumbnail.url, 'https://cdn.discordapp.com/avatars/1/2.png');
  assert.equal(buttons[0].url, `https://discord.com/channels/${guild.id}/${target.id}`);
  assert.equal(buttons[1].url, 'https://example.com/events');
  assert.deepEqual(payload.allowedMentions, { parse: [], users: [joining.id] });
  assert.equal(replies.length, 2);
});

test('welcome accepts the supplied parenthesized button syntax with channel mentions', async () => {
  const { guild, client, message, channels } = fixture('123456789012345678');
  const sent = [];
  const channel = { id: '123456789012345670', type: ChannelType.GuildText, isTextBased: () => true,
    send: async (payload) => { sent.push(payload); return payload; } };
  const targets = ['123456789012345671', '123456789012345672', '123456789012345673'];
  channels.set(channel.id, channel);
  for (const id of targets) channels.set(id, { id, type: ChannelType.GuildText });
  client.commands = new Collection([['welcome', welcome]]);
  client.aliases = new Collection();
  message.channel = channel;
  message.content = `,welcome add {embed}$v{message: hi, {user.mention}}$v{description: Welcome to ; join us at GAFE rep /; join us at GAFE for pic & pg boost and invite for roles }$v{footer: $v{thumbnail: {user.avatar}}$v{color: #2b2d31}$v{button:<#${targets[0]}> && Own && && enabled}$v{button:<#${targets[1]}> && events && && enabled}$v{button(<#${targets[2]}>)&& GAFE && && enabled}`;
  await onMessage.execute(client, message);
  const config = db.guild(guild.id).welcomeChannels[channel.id];
  assert.equal(config.buttons.length, 3);
  await welcomeJoin.execute(client, { id: '123456789012345679', guild, displayAvatarURL: () => 'https://example.com/avatar.png' });
  const preview = sent.at(-1);
  assert.equal(preview.content, 'hi, <@123456789012345679>');
  assert.match(preview.embeds[0].toJSON().description, /Welcome to ; join us at GAFE/);
  assert.deepEqual(preview.components[0].toJSON().components.map(({ label, url }) => ({ label, url })), targets.map((id, index) => ({
    label: ['Own', 'events', 'GAFE'][index], url: `https://discord.com/channels/${guild.id}/${id}`,
  })));
  const { parseTemplate } = require('../src/utils/welcome');
  const urlTemplate = '{embed}$v{description: Hello}$v{button(https://discord.com/channels/1/2)&& GAFE && && enabled}';
  assert.equal(parseTemplate(urlTemplate, guild).config.buttons[0].url, 'https://discord.com/channels/1/2');
  assert.throws(() => parseTemplate('{embed}$v{description: Hello}$v{button(javascript:bad)&& GAFE && && enabled}', guild), /HTTP/);
});

test('welcome template accepts a selected channel, button emoji and rejects invalid templates without overwriting', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-template-selected');
  const channel = { id: '123456789012345670', type: ChannelType.GuildText };
  channels.set(channel.id, channel);
  message.isSlash = true;
  const template = '{embed}$v{message: Welcome {user}}$v{description: Hello {guild.name}}$v{footer: Have fun}$v{button: https://example.com && Events && 🎫 && disabled}';
  await welcome.execute(message, ['add', channel.id, template], client);
  const config = db.guild(guild.id).welcomeChannels[channel.id];
  assert.equal(config.footer, 'Have fun');
  assert.equal(config.buttons[0].disabled, true);
  assert.equal(config.buttons[0].emoji.name, '🎫');
  message.member.guild = guild;
  const { payload } = require('../src/utils/welcome');
  const rendered = payload(message.member, config);
  assert.equal(rendered.embeds[0].toJSON().description, 'Hello Test');
  assert.equal(rendered.embeds[0].toJSON().footer.text, 'Have fun');
  assert.equal(rendered.components[0].toJSON().components[0].disabled, true);
  assert.equal(rendered.components[0].toJSON().components[0].emoji.name, '🎫');
  await welcome.execute(message, ['add', channel.id, '{embed}$v{description: {unknown}}'], client);
  assert.match(content(replies.at(-1)), /Invalid variable/);
  assert.equal(db.guild(guild.id).welcomeChannels[channel.id], config);
  await welcome.execute(message, ['add', channel.id, '{embed}$v{description: Hello}$v{button: javascript:bad && Bad && && enabled}'], client);
  assert.match(content(replies.at(-1)), /HTTP/);
  assert.equal(db.guild(guild.id).welcomeChannels[channel.id], config);
});

test('slash welcome button supports selecting the configured welcome channel', () => {
  const { client } = fixture('slash-welcome-button-channel');
  client.commands = new Collection([['welcome', welcome]]);
  const selected = { id: '123456789012345670' };
  const values = {
    channel: { type: ApplicationCommandOptionType.Channel, value: selected.id, channel: selected },
    label: { type: ApplicationCommandOptionType.String, value: 'Own' },
    url: { type: ApplicationCommandOptionType.String, value: 'https://example.com/' },
  };
  const interaction = { commandName: 'welcome', options: {
    getSubcommand: () => 'button-add', getSubcommandGroup: () => null,
    get: (name) => values[name] || null, getChannel: () => selected,
  } };
  assert.deepEqual(slash.interactionContext(interaction, client).args,
    ['button', 'add', selected.id, 'Own', 'https://example.com/']);
});

test('welcome test supports configurations added with welcome add', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-add-test');
  const sent = [];
  channels.set('new', { id: 'new', type: ChannelType.GuildText, isTextBased: () => true,
    send: async (payload) => { sent.push(payload); } });
  message.member.guild = guild;
  await welcome.execute(message, ['add', '<#new>', 'Hello', '{user.mention}!'], client);
  await welcome.execute(message, ['test'], client);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].embeds[0].toJSON().description, 'Hello <@123456789012345678>!');
  assert.match(content(replies.at(-1)), /Welcome test sent/);
  assert.equal(db.guild(guild.id).welcome, undefined);
  channels.set('other', { id: 'other', type: ChannelType.GuildText, isTextBased: () => true,
    send: async (payload) => { sent.push(payload); } });
  await welcome.execute(message, ['add', '<#other>', 'Second'], client);
  await welcome.execute(message, ['test'], client);
  assert.match(content(replies.at(-1)), /Choose a channel/);
  assert.equal(sent.length, 1);
  await welcome.execute(message, ['test', '<#other>'], client);
  assert.equal(sent.length, 2);
});

test('set welcome creates a default setup and preserves existing welcome configurations', async () => {
  const { guild, client, message, channels, replies } = fixture('set-welcome');
  guild.members.me.permissions = { has: () => true };
  let created = 0;
  guild.channels.create = async (options) => {
    created++;
    const channel = { id: 'created', name: options.name, type: options.type, isTextBased: () => true };
    channels.set(channel.id, channel);
    return channel;
  };
  await set.execute(message, ['welcome'], client);
  assert.equal(created, 1);
  assert.equal(db.guild(guild.id).welcome.message, 'Welcome {user.mention} to {server}!');
  db.guild(guild.id).welcome.message = 'Existing custom text';
  await set.execute(message, ['welcome'], client);
  assert.equal(created, 1);
  assert.equal(db.guild(guild.id).welcome.message, 'Existing custom text');
  assert.match(content(replies.at(-1)), /already configured/);
});

test('welcome self-destruct validates the delay and deletes the sent message', async () => {
  const { guild, client, message, channels, replies } = fixture('welcome-expiry');
  let deleted = 0;
  channels.set('new', { id: 'new', type: ChannelType.GuildText, isTextBased: () => true,
    send: async () => ({ delete: async () => { deleted++; } }) });
  await welcome.execute(message, ['add', 'new', 'Hi', '--self_destruct', '0'], client);
  assert.match(content(replies.at(-1)), /between 1 and 86400/);
  assert.equal(db.guild(guild.id).welcomeChannels, undefined);
  await welcome.execute(message, ['add', 'new', 'Hi', '--self_destruct', '10'], client);
  assert.equal(db.guild(guild.id).welcomeChannels.new.selfDestruct, 10);
  const original = global.setTimeout;
  let callback;
  let delay;
  global.setTimeout = (fn, ms) => { callback = fn; delay = ms; return { unref() {} }; };
  try {
    await welcomeJoin.execute(client, { id: 'member', guild });
    assert.equal(delay, 10000);
    callback();
    assert.equal(deleted, 1);
  } finally {
    global.setTimeout = original;
  }
});

test('welcome and kick help selectors update the original message and restrict other users', async () => {
  for (const [command, selected, title] of [[welcome, 'add', /welcome add/], [kick, 'message-view', /kick message view/]]) {
    const { message, client, author } = fixture(`help-${selected}`);
    const collector = new EventEmitter();
    let updated;
    let expired;
    message.reply = async () => ({ createMessageComponentCollector: () => collector, edit: async (payload) => { expired = payload; } });
    await command.execute(message, [], client);
    let rejected;
    await collector.listeners('collect')[0]({ user: { id: 'other' }, values: [selected], reply: async (payload) => { rejected = payload; } });
    assert.equal(rejected.ephemeral, true);
    await collector.listeners('collect')[0]({ user: author, values: [selected], update: async (payload) => { updated = payload; } });
    assert.match(content(updated), title);
    if (command === kick) assert.match(content(updated), /not available/);
    collector.emit('end');
    assert.equal(expired.components[0].toJSON().components.some((component) => component.type === 1), false);
  }
});

test('kick streaming subcommands show unavailable help instead of kicking a member', async () => {
  const { message, client } = fixture('kick-help');
  const collector = new EventEmitter();
  let shown;
  message.reply = async (payload) => { shown = payload; return { createMessageComponentCollector: () => collector }; };
  message.guild.members.fetch = async () => assert.fail('Streaming help must not kick a member');
  await kick.execute(message, ['message', 'view', 'channel'], client);
  assert.match(content(shown), /kick message view/);
  assert.match(content(shown), /not available/);
});

test('kick still removes a member with a reason', async () => {
  const { message, client, replies } = fixture('kick-member');
  let reason;
  const member = { roles: { highest: { position: 1 } }, user: { tag: 'Member' },
    kick: async (value) => { reason = value; } };
  message.mentions.members = new Collection();
  message.guild.members.fetch = async () => member;
  await kick.execute(message, ['member', 'reason'], client);
  assert.equal(reason, 'Owner: reason');
  assert.match(replies.at(-1).embeds[0].data.description, /was kicked/);
});

test('role deletion edits a single confirmation after yes and respects hierarchy', async () => {
  const { guild, client, message, roles, actor } = fixture('role-delete');
  let deletedRole = false;
  const role = {
    id: 'role', name: 'Member', position: 1, managed: false,
    toString: () => '<@&role>', delete: async () => { deletedRole = true; },
  };
  roles.set(role.id, role);
  db.guild(guild.id).autoroles = [role.id];
  let initial;
  let edited;
  message.reply = async (payload) => { initial = payload; return { edit: async (result) => { edited = result; } }; };
  message.channel.awaitMessages = async () => new Collection([['yes', { content: 'Yes' }]]);
  await roleCommand.execute(message, ['delete', role.id], client);
  assert.equal(deletedRole, true);
  assert.match(content(initial), /type \*\*Yes\*\*/);
  assert.match(content(edited), /Deleted \*\*role\*\*/);
  assert.deepEqual(db.guild(guild.id).autoroles, []);
  deletedRole = false;
  guild.ownerId = 'different-owner';
  actor.roles.highest.position = 1;
  message.reply = async () => {};
  await roleCommand.execute(message, ['delete', role.id], client);
  assert.equal(deletedRole, false);
});

test('role deletion changes the existing confirmation on cancellation', async () => {
  const { message, client, roles } = fixture('role-cancel');
  const role = { id: 'role', name: 'Member', position: 1, managed: false, toString: () => '@Member', delete: async () => assert.fail('Deleted without confirmation') };
  roles.set(role.id, role);
  let edited;
  message.reply = async () => ({ edit: async (payload) => { edited = payload; } });
  message.channel.awaitMessages = async () => new Collection();
  await roleCommand.execute(message, ['delete', role.id], client);
  assert.match(content(edited), /cancelled/);
});

test('role deletion without a role displays its help and del alias deletes after confirmation', async () => {
  const { message, client, roles, replies } = fixture('role-delete-help');
  const originalReply = message.reply;
  message.reply = async (payload) => {
    replies.push(payload);
    return { createMessageComponentCollector: () => ({ on() {} }) };
  };
  await roleCommand.execute(message, ['delete'], client);
  assert.match(replies.at(-1).embeds[0].data.description, /`,r delete <role>`/);
  assert.match(replies.at(-1).embeds[0].data.description, /alias: del/);
  message.reply = originalReply;
  let removed = false;
  const role = { id: 'role', name: 'Test Role', position: 1, managed: false,
    toString: () => '<@&role>', delete: async () => { removed = true; } };
  roles.set(role.id, role);
  let confirmation;
  let result;
  message.reply = async (payload) => { confirmation = payload; return { edit: async (value) => { result = value; } }; };
  message.channel.awaitMessages = async () => new Collection([['yes', { content: 'yes' }]]);
  await roleCommand.execute(message, ['del', 'Test', 'Role'], client);
  assert.equal(removed, true);
  assert.match(content(confirmation), /type \*\*Yes\*\*/);
  assert.match(content(result), /Deleted \*\*role\*\* `Test Role`/);
});

test('role icon applies unicode and custom emoji, while rejecting invalid targets and input', async () => {
  const { guild, client, message, roles, replies, actor } = fixture('role-icon');
  guild.features = ['ROLE_ICONS'];
  const updates = [];
  const role = { id: 'role', name: 'Test Role', position: 1, managed: false,
    toString: () => '<@&role>', edit: async (options) => updates.push(options) };
  roles.set(role.id, role);
  const originalReply = message.reply;
  message.reply = async (payload) => {
    replies.push(payload);
    return { createMessageComponentCollector: () => ({ on() {} }) };
  };
  await roleCommand.execute(message, ['icon'], client);
  assert.match(JSON.stringify(replies.at(-1)), /`,role icon <emoji> <role>`/);
  message.reply = originalReply;
  await roleCommand.execute(message, ['icon', '🚀', 'Test', 'Role'], client);
  assert.equal(updates[0].unicodeEmoji, '🚀');
  assert.equal(updates[0].icon, null);
  assert.match(content(replies.at(-1)), /Updated <@&role> \*\*role icon\*\* to 🚀/);
  await roleCommand.execute(message, ['icon', '<a:rocket:123456789012345678>', 'role'], client);
  assert.equal(updates[1].unicodeEmoji, null);
  assert.equal(updates[1].icon, 'https://cdn.discordapp.com/emojis/123456789012345678.png?size=128');
  await roleCommand.execute(message, ['icon', 'not-an-emoji', 'role'], client);
  assert.match(content(replies.at(-1)), /Provide one Unicode or custom Discord emoji/);
  guild.features = [];
  await roleCommand.execute(message, ['icon', '🚀', 'role'], client);
  assert.match(content(replies.at(-1)), /does not have the role icons feature/);
  guild.features = ['ROLE_ICONS'];
  role.managed = true;
  await roleCommand.execute(message, ['icon', '🚀', 'role'], client);
  assert.match(content(replies.at(-1)), /cannot manage that role/);
  role.managed = false;
  role.position = 200;
  await roleCommand.execute(message, ['icon', '🚀', 'role'], client);
  assert.match(content(replies.at(-1)), /cannot manage that role/);
  role.position = 100;
  guild.ownerId = 'different-owner';
  actor.roles.highest.position = 100;
  await roleCommand.execute(message, ['icon', '🚀', 'role'], client);
  assert.match(content(replies.at(-1)), /cannot manage that role/);
  assert.equal(updates.length, 2);
});

test('slash role icon maps and applies its emoji and selected role', async () => {
  const { guild, client, message, actor, roles } = fixture('role-icon-slash');
  guild.features = ['ROLE_ICONS'];
  let updated;
  const role = { id: 'role', name: 'Member', position: 1, managed: false,
    toString: () => '<@&role>', edit: async (options) => { updated = options; } };
  roles.set(role.id, role);
  client.commands = new Collection([['roleicon', roleIcon]]);
  const values = {
    emoji: { type: ApplicationCommandOptionType.String, value: '🚀' },
    role: { type: ApplicationCommandOptionType.Role, value: role.id, role },
  };
  const interaction = { commandName: 'roleicon', isChatInputCommand: () => true, guild, channel: message.channel,
    user: message.author, member: actor,
    options: { getSubcommand: () => null, getSubcommandGroup: () => null,
      get: (name) => values[name] || null, getRole: () => role },
    async deferReply() { this.deferred = true; },
    async editReply(value) { this.response = value; },
  };
  await interactionHandler.execute(client, interaction);
  assert.equal(updated.unicodeEmoji, '🚀');
  assert.match(content(interaction.response), /role icon/);
  assert.deepEqual(slash.toSlashCommand(roleIcon).options.map((option) => option.name), ['emoji', 'role']);
});

test('role creation uses no permissions', async () => {
  const { guild, client, message } = fixture('role-create-prefix');
  let options;
  guild.roles.create = async (value) => { options = value; return { name: value.name }; };
  await roleCommand.execute(message, ['create', 'Member'], client);
  assert.equal(options.name, 'Member');
  assert.deepEqual(options.permissions, []);
});

test('roles list paginates ten roles, reverses order and closes without additional messages', async () => {
  const { message, client, roles, author } = fixture('roles-list');
  for (let i = 1; i <= 23; i++) roles.set(String(i), { id: String(i), position: i, toString: () => `<@&${i}>` });
  const collector = new EventEmitter();
  let stopReason;
  let closed = false;
  collector.stop = (reason) => { stopReason = reason; };
  let initial;
  let updated;
  message.reply = async (payload) => { initial = payload; return {
    createMessageComponentCollector: () => collector,
    delete: async () => { closed = true; },
  }; };
  await rolesCommand.execute(message, [], client);
  assert.match(content(initial), /Page 1\/3 \(23 entries\)/);
  assert.match(content(initial), /`1` <@&23>/);
  let rejected;
  await collector.listeners('collect')[0]({ user: { id: 'other' }, customId: 'roles_next', reply: async (value) => { rejected = value; } });
  assert.equal(rejected.ephemeral, true);
  await collector.listeners('collect')[0]({ user: author, customId: 'roles_next', update: async (value) => { updated = value; } });
  assert.match(content(updated), /`11` <@&13>/);
  await collector.listeners('collect')[0]({ user: author, customId: 'roles_order', update: async (value) => { updated = value; } });
  assert.match(content(updated), /`1` <@&1>/);
  await collector.listeners('collect')[0]({ user: author, customId: 'roles_close', deferUpdate: async () => {} });
  assert.equal(stopReason, 'closed');
  assert.equal(closed, true);
});

test('nuke rejects non-admins and recreates the channel only after approval', async () => {
  const { guild, client, message, replies } = fixture('nuke');
  const order = [];
  const collector = new EventEmitter();
  collector.stop = () => {};
  message.member.permissions.has = () => true;
  message.channel = {
    id: 'general', type: ChannelType.GuildText,
    async clone() { order.push('clone'); return { id: 'replacement', async send() { order.push('send'); } }; },
    async delete() { order.push('delete'); },
  };
  message.author.id = 'not-admin';
  await nuke.execute(message);
  assert.match(replies.at(-1).embeds[0].data.description, /server owner or an antinuke administrator/);
  assert.deepEqual(order, []);
  message.author.id = 'role-admin';
  db.guild(guild.id).admins.push(message.author.id);
  db.guild(guild.id).logChannel = 'general';
  db.guild(guild.id).welcome = { channel: 'general' };
  db.guild(guild.id).welcomeChannels = { general: { message: 'Hello' } };
  let prompt;
  message.reply = async (payload) => { prompt = payload; return { createMessageComponentCollector: () => collector }; };
  await nuke.execute(message);
  assert.match(content(prompt), /Are you sure you want to \*\*nuke\*\* this channel\?/);
  assert.doesNotMatch(content(prompt), /permanently deleted/);
  assert.equal(prompt.components[0].toJSON().components.length, 1);
  assert.deepEqual(prompt.components[1].toJSON().components.map((button) => button.custom_id), ['nuke_approve', 'nuke_decline']);
  assert.deepEqual(order, []);
  await collector.listeners('collect')[0]({
    user: message.author, memberPermissions: { has: () => false },
    customId: 'nuke_approve',
    async deferUpdate() { order.push('confirm'); },
  });
  assert.deepEqual(order, ['confirm', 'clone', 'delete']);
  assert.equal(db.guild(guild.id).logChannel, 'replacement');
  assert.equal(db.guild(guild.id).welcome.channel, 'replacement');
  assert.equal(db.guild(guild.id).welcomeChannels.replacement.message, 'Hello');
  assert.equal(db.guild(guild.id).welcomeChannels.general, undefined);
});

test('nickname help offers working set and reset pages', async () => {
  const { message, client, author } = fixture('nickname-help');
  const collector = new EventEmitter();
  let initial;
  let updated;
  message.reply = async (payload) => { initial = payload; return { createMessageComponentCollector: () => collector }; };
  await forcenick.execute(message, [], client);
  assert.ok(JSON.stringify(initial.components[0].toJSON()).includes('Page 1/2'));
  await collector.listeners('collect')[0]({
    user: author, values: ['reset'],
    async update(payload) { updated = payload; },
  });
  assert.ok(JSON.stringify(updated.components[0].toJSON()).includes('Page 2/2'));
});

test('server info renders counts and available asset buttons', async () => {
  const { guild, client, message, replies } = fixture('server');
  guild.createdTimestamp = 1700000000000;
  guild.memberCount = 2;
  guild.verificationLevel = 1;
  guild.premiumTier = 1;
  guild.premiumSubscriptionCount = 2;
  guild.iconURL = () => 'https://example.com/icon.png';
  guild.splashURL = () => null;
  guild.bannerURL = () => null;
  guild.emojis = { cache: new Collection() };
  guild.members.fetch = async () => new Collection([
    ['human', { user: { bot: false }, premiumSinceTimestamp: 1 }],
    ['bot', { user: { bot: true } }],
  ]);
  guild.channels.cache.set('text', { type: ChannelType.GuildText });
  client.ws = { shards: new Collection([[0, {}]]) };
  await serverinfo.execute(message, [], client);
  const json = JSON.stringify(replies[0].components[0].toJSON());
  assert.match(json, /Humans:\*\* 1/);
  assert.match(json, /Bots:\*\* 1/);
  assert.match(json, /example.com\/icon.png/);
  assert.match(json, /serverinfo_splash/);
});

test('slash welcome button and autorole arguments map correctly', () => {
  const { client } = fixture('slash-mapping');
  client.commands = new Collection([['welcome', welcome], ['autorole', autorole]]);
  const values = { label: 'Events', url: 'https://example.com/' };
  const interaction = {
    commandName: 'welcome',
    options: {
      getSubcommand: () => 'button-add', getSubcommandGroup: () => null,
      get: (name) => values[name] ? { type: ApplicationCommandOptionType.String, value: values[name] } : null,
    },
  };
  assert.deepEqual(slash.interactionContext(interaction, client).args, ['button', 'add', 'Events', 'https://example.com/']);
  assert.ok(slash.toSlashCommand(autorole).options.some((item) => item.name === 'add'));
});

test('slash welcome add maps text and self-destruct to the prefix command', () => {
  const { client } = fixture('slash-welcome-add');
  client.commands = new Collection([['welcome', welcome]]);
  const values = {
    channel: { type: ApplicationCommandOptionType.Channel, value: 'channel', channel: { id: 'channel' } },
    text: { type: ApplicationCommandOptionType.String, value: 'Hi {user.mention}!' },
    self_destruct: { type: ApplicationCommandOptionType.Integer, value: 10 },
  };
  const interaction = { commandName: 'welcome', options: {
    getSubcommand: () => 'add', getSubcommandGroup: () => null,
    get: (name) => values[name] || null, getChannel: () => values.channel.channel,
  } };
  assert.deepEqual(slash.interactionContext(interaction, client).args, ['add', 'channel', 'Hi {user.mention}!', '--self_destruct', '10']);
  const options = slash.toSlashCommand(welcome).options;
  assert.ok(['add', 'list', 'remove', 'variables', 'view'].every((name) => options.some((item) => item.name === name)));
});

test('slash welcome add saves its channel configuration through the interaction handler', async () => {
  const { guild, client, message, actor, channels } = fixture('slash-welcome-save');
  const channel = { id: 'channel', type: ChannelType.GuildText };
  channels.set(channel.id, channel);
  client.commands = new Collection([['welcome', welcome]]);
  const values = {
    channel: { type: ApplicationCommandOptionType.Channel, value: channel.id, channel },
    text: { type: ApplicationCommandOptionType.String, value: 'Hi {user.mention}!' },
    self_destruct: { type: ApplicationCommandOptionType.Integer, value: 10 },
  };
  const interaction = {
    commandName: 'welcome', isChatInputCommand: () => true, guild, channel: message.channel,
    user: message.author, member: actor,
    options: { getSubcommand: () => 'add', getSubcommandGroup: () => null,
      get: (name) => values[name] || null, getChannel: () => channel },
    async deferReply() { this.deferred = true; },
    async editReply(payload) { this.response = payload; },
  };
  await interactionHandler.execute(client, interaction);
  assert.equal(db.guild(guild.id).welcomeChannels.channel.message, 'Hi {user.mention}!');
  assert.equal(db.guild(guild.id).welcomeChannels.channel.selfDestruct, 10);
  assert.match(content(interaction.response), /updated/);
});
