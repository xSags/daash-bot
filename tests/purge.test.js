const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Collection } = require('discord.js');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'purge-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');
const purge = require('../src/commands/moderation/purge');

after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

function makeMessage(messages, boundaries = new Map()) {
  const deleted = [];
  const sent = [];
  const author = { id: '111111111111111', username: 'Moderator', tag: 'Moderator' };
  const targetUser = { id: '222222222222222', username: 'Target', bot: false };
  const client = {
    prefix: ',',
    users: { fetch: async (id) => (id === targetUser.id ? targetUser : null) },
  };
  const channel = {
    id: '333333333333333',
    type: 0,
    messages: {
      async fetch(options) {
        if (typeof options === 'string') return boundaries.get(options);
        return new Collection(messages.map((message) => [message.id, message]));
      },
    },
    async bulkDelete(selected) {
      const items = typeof selected === 'number' ? messages.slice(0, selected) : [...selected.values?.() || selected];
      deleted.push(...items.map((message) => message.id));
      return new Collection(items.map((message) => [message.id, message]));
    },
    async send(payload) {
      sent.push(payload);
      return { async delete() {} };
    },
  };
  const message = {
    guild: { id: '444444444444444' },
    channel,
    client,
    author,
    content: ',c',
    isSlash: false,
    mentions: { users: new Collection(), members: new Collection() },
    async delete() {},
    async reply(payload) {
      sent.push(payload);
      return payload;
    },
  };
  return { message, client, deleted, sent, targetUser };
}

function chatMessage(id, content, createdTimestamp = 100) {
  return {
    id,
    content,
    createdTimestamp,
    author: { id: `user-${id}`, bot: false },
    webhookId: null,
    activity: null,
    activityType: null,
    reactions: { cache: new Collection(), async removeAll() {} },
    stickers: new Collection(),
    mentions: { users: new Collection() },
    embeds: [],
    attachments: new Collection(),
  };
}

test('contains filter deletes matching messages case-insensitively and only in the current channel', async () => {
  const messages = [
    chatMessage('match', 'This is an ADVERTISEMENT'),
    chatMessage('keep', 'Regular conversation'),
  ];
  const { message, client, deleted } = makeMessage(messages);
  message.content = ',c contains advertisement';
  await purge.execute(message, ['contains', 'advertisement'], client);
  assert.deepEqual(deleted, ['match']);
});

test('after filter uses a message reference from the current channel as its boundary', async () => {
  const boundaryId = '555555555555555';
  const messages = [
    chatMessage('older', 'keep', 99),
    chatMessage('boundary', 'keep', 100),
    chatMessage('newer', 'remove', 101),
  ];
  const boundary = chatMessage(boundaryId, 'boundary', 100);
  const { message, client, deleted } = makeMessage(messages, new Map([[boundaryId, boundary]]));
  message.content = `,c after ${boundaryId}`;
  await purge.execute(message, ['after', boundaryId], client);
  assert.deepEqual(deleted, ['newer']);
});

test('reactions filter removes reactions without deleting the messages', async () => {
  let removeCount = 0;
  const withReaction = chatMessage('reacted', 'hello');
  withReaction.reactions.cache.set('reaction', {});
  withReaction.reactions.removeAll = async () => { removeCount++; };
  const { message, client, deleted } = makeMessage([withReaction]);
  message.content = ',c reactions';
  await purge.execute(message, ['reactions'], client);
  assert.equal(removeCount, 1);
  assert.deepEqual(deleted, []);
});

test('mention filter targets only messages mentioning the selected member', async () => {
  const mentioned = chatMessage('mentioned', 'hello');
  mentioned.mentions.users.set('222222222222222', {});
  const { message, client, deleted } = makeMessage([
    mentioned,
    chatMessage('other', 'hello'),
  ]);
  message.content = ',c mentions <@222222222222222>';
  await purge.execute(message, ['mentions', '<@222222222222222>'], client);
  assert.deepEqual(deleted, ['mentioned']);
});
