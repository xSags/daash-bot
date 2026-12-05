const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType, Collection, PermissionFlagsBits } = require('discord.js');
const drag = require('../src/commands/moderation/drag');

function fixture() {
  const moved = [];
  const permissions = { has: (permission) => permission === PermissionFlagsBits.MoveMembers };
  const destination = {
    id: '333333333333333',
    name: 'Top Floor Lol',
    type: ChannelType.GuildVoice,
    permissionsFor: () => permissions,
    toString: () => `<#333333333333333>`,
  };
  const members = [
    { id: '111111111111111', name: 'jonathan', tag: 'jonathan#0001', source: 'source-one' },
    { id: '222222222222222', name: 'jon', tag: 'jon#1337', source: 'source-two' },
  ].map(({ id, name, tag, source }) => ({
    id,
    displayName: name,
    nickname: null,
    user: { username: name, tag },
    voice: {
      channelId: source,
      channel: { permissionsFor: () => permissions },
      async setChannel(channel) { moved.push([id, channel.id]); },
    },
  }));
  const guild = {
    id: '444444444444444',
    channels: { cache: new Collection([[destination.id, destination]]) },
    members: {
      cache: new Collection(members.map((member) => [member.id, member])),
      me: { permissions },
      async fetch(id) { return members.find((member) => member.id === id) || null; },
      async search() { return new Collection(); },
    },
  };
  const replies = [];
  const message = {
    guild,
    author: { id: 'moderator', tag: 'Moderator' },
    mentions: { channels: new Collection() },
    async reply(payload) { replies.push(payload); return payload; },
  };
  return { message, members, moved, replies };
}

test('drag help matches the requested command card', async () => {
  const { message, replies } = fixture();
  await drag.execute(message, [], { prefix: ',' });
  const help = JSON.stringify(replies[0].components[0].toJSON());
  assert.match(help, /Command: drag/);
  assert.match(help, /Drag members to a voice channel/);
  assert.match(help, /Move Members/);
  assert.match(help, /Information:.*Mention members or use ID/);
  assert.match(help, /Aliases:\*\* d/);
});

test('drag resolves multiple exact member names and a multiword voice channel name', async () => {
  const { message, moved, replies } = fixture();
  await drag.execute(message, ['jonathan', 'jon#1337', 'Top', 'Floor', 'Lol'], { prefix: ',' });
  assert.deepEqual(moved, [
    ['111111111111111', '333333333333333'],
    ['222222222222222', '333333333333333'],
  ]);
  assert.match(replies[0].embeds[0].data.description, /Moved 2 member/);
});

test('drag rejects disconnected members before moving anyone', async () => {
  const { message, members, moved, replies } = fixture();
  members[1].voice.channelId = null;
  await drag.execute(message, ['jonathan', 'jon#1337', 'Top', 'Floor', 'Lol'], { prefix: ',' });
  assert.deepEqual(moved, []);
  assert.match(replies[0].embeds[0].data.description, /not connected to voice/);
});
