const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection, MessageFlags, PermissionFlagsBits } = require('discord.js');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'voicemaster-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');
const db = require('../src/utils/db');
const vc = require('../src/commands/utility/vc');
const { interfacePayload, loadEmojis } = require('../src/utils/voiceMaster');
const { toSlashCommand } = require('../src/utils/slash');
const interactionHandler = require('../src/events/interactionCreate');

after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

test('panel shows the interface icon and keeps ten controls in two rows', async () => {
  const created = [];
  await loadEmojis({
    application: {
      emojis: {
        async fetch() { return new Collection(); },
        async create({ name, attachment }) {
          const emoji = { name, id: `1234567890123456${created.length + 1}` };
          created.push({ ...emoji, attachment });
          return emoji;
        },
      },
    },
  });
  const payload = interfacePayload();
  const container = payload.components[0].toJSON();
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  const interfaceText = [
    container.components[0].components[0].content,
    container.components[1].content,
  ].join('\n');
  assert.match(interfaceText, /### VoiceMaster Interface/);
  assert.match(interfaceText, /-# Use the buttons below to control your voice channel\./);
  assert.match(interfaceText, /\[`Lock`\]\(https:\/\/discord\.gg\/zkVvHU59dr\) the voice channel/);
  assert.match(interfaceText, /\[`Reveal`\]\(https:\/\/discord\.gg\/zkVvHU59dr\) the voice channel/);
  assert.equal([...interfaceText.matchAll(/https:\/\/discord\.gg\/zkVvHU59dr/g)].length, 10);
  assert.equal(
    container.components[0].accessory.media.url,
    `https://cdn.discordapp.com/emojis/${created.find((emoji) => emoji.name === 'vm2_interface').id}.png`,
  );
  assert.ok(created.some(({ name, attachment }) =>
    name === 'vm2_interface' && attachment.endsWith(path.join('emojis', 'vm_interface.png'))));
  assert.equal(container.components[3].components.length, 5);
  assert.equal(container.components[4].components.length, 5);
  assert.deepEqual(container.components.slice(3).flatMap((row) => row.components.map((button) => button.custom_id)), [
    'vm_lock', 'vm_unlock', 'vm_ghost', 'vm_reveal', 'vm_claim',
    'vm_disconnect', 'vm_music', 'vm_info', 'vm_inc', 'vm_dec',
  ]);
  assert.equal(payload.files, undefined);
  assert.ok(toSlashCommand(vc).options.some((option) => option.name === 'reset'));
});

test('reset preserves unrelated channels and can be retried', async () => {
  const state = db.global().vc;
  state.guild = { category: 'category', join: 'join', panel: 'panel', temp: { temp: 'owner' } };
  const removed = [];
  const channels = new Collection();
  for (const id of ['category', 'join', 'panel', 'temp', 'unrelated']) {
    channels.set(id, {
      id,
      parentId: id === 'category' ? null : 'category',
      async delete() {
        removed.push(id);
        channels.delete(id);
      },
    });
  }
  channels.set('unavailable', null);
  const replies = [];
  const message = {
    guild: {
      id: 'guild',
      channels: {
        async fetch(id) {
          if (!id) return channels;
          if (!channels.has(id)) throw Object.assign(new Error('Unknown Channel'), { code: 10003 });
          return channels.get(id);
        },
      },
    },
    channel: { id: 'elsewhere' },
    client: { prefix: ',', user: { id: 'bot' } },
    author: { id: 'owner' },
    async reply(payload) { replies.push(payload); },
  };
  await vc.execute(message, ['reset']);
  assert.deepEqual(removed, []);
  assert.ok(channels.has('temp'));
  assert.ok(channels.has('join'));
  assert.ok(channels.has('panel'));
  assert.ok(channels.has('unrelated'));
  assert.ok(channels.has('category'));
  assert.equal(state.guild.resetting, undefined);
  assert.match(replies[0].embeds[0].data.description, /contains other channels/);

  channels.delete('unrelated');
  await vc.execute(message, ['reset']);
  assert.deepEqual(removed, ['temp', 'join', 'panel', 'category']);
  assert.equal(channels.has('category'), false);
  assert.equal(state.guild, undefined);
  assert.equal(replies[1].components[0].toJSON().components[0].content, '✅ <@owner>: Reset the **VoiceMaster** configuration');
});

test('reset explains permission failures and remains retryable after a partial deletion', async () => {
  const state = db.global().vc;
  const config = { category: 'category', join: 'join', panel: 'panel', temp: { temp: 'owner' } };
  state['retry-guild'] = config;
  const channels = new Collection();
  let isAdmin = false;
  let canManageChannels = false;
  let canDelete = false;
  for (const id of ['category', 'join', 'panel', 'temp']) {
    channels.set(id, {
      id,
      parentId: id === 'category' ? null : 'category',
      permissionsFor: () => ({ has: () => canManageChannels }),
      async delete() {
        if (!canDelete) throw Object.assign(new Error('Missing Permissions'), { code: 50013 });
        channels.delete(id);
      },
    });
  }
  const replies = [];
  const message = {
    guild: {
      id: 'retry-guild',
      members: { me: { permissions: { has: () => isAdmin } } },
      channels: {
        async fetch(id) {
          if (!id) return channels;
          if (!channels.has(id)) throw Object.assign(new Error('Unknown Channel'), { code: 10003 });
          return channels.get(id);
        },
      },
    },
    channel: { id: 'elsewhere' },
    client: { prefix: ',', user: { id: 'bot' } },
    author: { id: 'owner' },
    async reply(payload) { replies.push(payload); },
  };

  await vc.execute(message, ['reset']);
  assert.match(replies[0].embeds[0].data.description, /Manage Channels permission for #/i);
  assert.equal(config.resetting, undefined);
  assert.equal(channels.size, 4);

  isAdmin = true;
  canManageChannels = true;
  await vc.execute(message, ['reset']);
  assert.match(replies[1].embeds[0].data.description, /missing Manage Channels permission/i);
  assert.match(replies[1].embeds[0].data.description, /Discord error 50013/);
  assert.equal(config.resetting, true);
  assert.ok(config.temp.temp);

  canDelete = true;
  await vc.execute(message, ['reset']);
  assert.equal(state['retry-guild'], undefined);
  assert.equal(channels.size, 0);
});

test('slash setup and reset send the requested VoiceMaster confirmations', async () => {
  const channels = new Collection();
  const createdOptions = [];
  const client = {
    prefix: ',',
    user: { id: 'bot' },
    commands: new Collection([['vc', vc]]),
  };
  const guild = {
    id: 'slash-guild',
    ownerId: 'owner',
    channels: {
      async create(options) {
        createdOptions.push(options);
        const id = `channel-${channels.size}`;
        const channel = {
          id,
          parentId: options.parent || null,
          async send() { return { id: 'panel-message' }; },
          async delete() { channels.delete(id); },
        };
        channels.set(id, channel);
        return channel;
      },
      async fetch(id) {
        if (!id) return channels;
        if (!channels.has(id)) throw Object.assign(new Error('Unknown Channel'), { code: 10003 });
        return channels.get(id);
      },
    },
  };
  function interaction(subcommand) {
    return {
      commandName: 'vc',
      isChatInputCommand: () => true,
      guild,
      channel: { id: 'elsewhere' },
      user: { id: 'owner' },
      member: { permissions: { has: () => true } },
      options: { getSubcommand: () => subcommand, getSubcommandGroup: () => null, get: () => null },
      async deferReply() { this.deferred = true; },
      async editReply(payload) { this.response = payload; },
    };
  }
  const setup = interaction('setup');
  await interactionHandler.execute(client, setup);
  assert.equal(channels.size, 3);
  assert.deepEqual(createdOptions[2].permissionOverwrites, [
    { id: guild.id, deny: [PermissionFlagsBits.SendMessages] },
    { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
  ]);
  assert.equal(setup.response.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(setup.response.allowedMentions, { parse: [] });
  assert.equal(setup.response.components[0].toJSON().components[0].content,
    '✅ <@owner>: Finished setting up the **VoiceMaster** channels. A category and two channels have been created, you can move the channels or rename them if you want.');

  const reset = interaction('reset');
  await interactionHandler.execute(client, reset);
  assert.equal(channels.size, 0);
  assert.equal(reset.response.components[0].toJSON().components[0].content,
    '✅ <@owner>: Reset the **VoiceMaster** configuration');
});

test('reset cannot delete the channel receiving the command', async () => {
  db.global().vc.guild = { category: 'category', join: 'join', panel: 'panel', temp: {} };
  let response;
  await vc.execute({
    guild: { id: 'guild' },
    channel: { id: 'panel' },
    async reply(payload) { response = payload.embeds[0].data.description; },
  }, ['reset']);
  assert.match(response, /outside the VoiceMaster interface/);
  assert.equal(db.global().vc.guild.resetting, undefined);
});
