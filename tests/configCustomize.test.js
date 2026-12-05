const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const dns = require('node:dns').promises;
const https = require('node:https');
const { Collection, ApplicationCommandOptionType } = require('discord.js');
const command = require('../src/commands/utility/config');
const profileImage = require('../src/utils/profileImage');
const onMessage = require('../src/events/messageCreate');
const { toSlashCommand, interactionContext } = require('../src/utils/slash');

function fixture() {
  const replies = [];
  const patches = [];
  const client = {
    prefix: ',',
    commands: new Collection([['config', command]]),
    aliases: new Collection(),
    rest: {
      async patch(route, payload) {
        patches.push({ route, payload });
        return { [Object.keys(payload.body)[0]]: 'new-image-hash' };
      },
    },
  };
  const message = {
    client,
    guild: { id: '12345678901234567', ownerId: 'owner' },
    member: { permissions: { has: () => true }, roles: { cache: new Collection() } },
    author: { id: 'owner', bot: false },
    attachments: new Collection(),
    channel: {
      async send(payload) {
        replies.push(payload);
        return { createMessageComponentCollector() { return { on() {} }; } };
      },
    },
  };
  return { client, message, replies, patches };
}

test('avatar and banner display command help in the requested format', async () => {
  const f = fixture();
  for (const kind of ['avatar', 'banner']) {
    f.message.content = `,config customize ${kind}`;
    await onMessage.execute(f.client, f.message);
    const box = JSON.stringify(f.replies.at(-1).components[0].toJSON());
    assert.match(box, new RegExp(`Command: config customize ${kind}`));
    assert.match(box, /Server Owner/);
    assert.match(box, new RegExp(`,config customize ${kind} <URL or attachment>`));
    assert.match(box, /\*\*Example:\*\*/);
  }
});

test('only the server owner can change a server profile using a URL or attachment', async (t) => {
  const f = fixture();
  const original = profileImage.downloadImage;
  const downloaded = [];
  profileImage.downloadImage = async (url) => {
    downloaded.push(url);
    return 'data:image/png;base64,abc';
  };
  t.after(() => { profileImage.downloadImage = original; });

  f.message.author.id = 'other';
  f.message.content = ',config customize avatar https://example.com/image.png';
  await onMessage.execute(f.client, f.message);
  assert.match(f.replies.at(-1).embeds[0].data.description, /Only the server owner/);
  assert.equal(f.patches.length, 0);

  f.message.author.id = 'owner';
  await onMessage.execute(f.client, f.message);
  assert.equal(f.patches[0].route, '/guilds/12345678901234567/members/@me');
  assert.deepEqual(f.patches[0].payload.body, { avatar: 'data:image/png;base64,abc' });
  assert.match(JSON.stringify(f.replies.at(-1).components[0].toJSON()), /server \*\*avatar\*\* has been changed/);

  f.message.content = ',config customize banner';
  f.message.attachments.set('image', { url: 'https://example.com/banner.png' });
  await onMessage.execute(f.client, f.message);
  assert.deepEqual(f.patches[1].payload.body, { banner: 'data:image/png;base64,abc' });
  assert.deepEqual(downloaded, ['https://example.com/image.png', 'https://example.com/banner.png']);

  f.message.content = ',config customize banner https://example.com/other.png';
  await onMessage.execute(f.client, f.message);
  assert.match(f.replies.at(-1).embeds[0].data.description, /not both/);
  assert.equal(f.patches.length, 2);
});

test('Discord failures do not produce a success notice', async (t) => {
  const f = fixture();
  const original = profileImage.downloadImage;
  profileImage.downloadImage = async () => 'data:image/png;base64,abc';
  t.after(() => { profileImage.downloadImage = original; });
  f.client.rest.patch = async () => { throw new Error('Discord rejected the change'); };
  f.message.content = ',config customize banner https://example.com/banner.png';
  await onMessage.execute(f.client, f.message);
  assert.match(f.replies.at(-1).embeds[0].data.description, /Discord could not change/);
});

test('slash customization maps the image attachment to the same command', () => {
  const f = fixture();
  const attachment = { url: 'https://example.com/image.png' };
  const interaction = {
    commandName: 'config',
    user: f.message.author,
    member: f.message.member,
    guild: f.message.guild,
    channel: f.message.channel,
    options: {
      getSubcommandGroup: () => 'customize',
      getSubcommand: () => 'avatar',
      get: (name) => name === 'attachment'
        ? { type: ApplicationCommandOptionType.Attachment, value: 'attachment-id' }
        : null,
      getAttachment: () => attachment,
    },
  };
  const { args, message } = interactionContext(interaction, f.client);
  assert.deepEqual(args, ['customize', 'avatar']);
  assert.equal(message.attachments.first(), attachment);
  const schema = toSlashCommand(command);
  assert.equal(schema.options[0].name, 'customize');
  assert.deepEqual(schema.options[0].options.map((entry) => entry.name), ['avatar', 'banner']);
});

test('profile image URLs cannot resolve to private IP addresses', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '192.168.1.1', '::1']) {
    assert.equal(profileImage.isPublicIPv4(address), false);
  }
  assert.equal(profileImage.isPublicIPv4('8.8.8.8'), true);
});

test('profile image download supports Node DNS lookups requesting all addresses', async (t) => {
  const originalLookup = dns.lookup;
  const originalGet = https.get;
  dns.lookup = async () => [{ address: '8.8.8.8', family: 4 }];
  https.get = (url, options, callback) => {
    assert.equal(url.hostname, 'images.example');
    options.lookup(url.hostname, { all: true }, (error, addresses) => {
      assert.ifError(error);
      assert.deepEqual(addresses, [{ address: '8.8.8.8', family: 4 }]);
    });
    const request = new EventEmitter();
    setImmediate(() => {
      const response = new EventEmitter();
      response.statusCode = 200;
      response.headers = {};
      callback(response);
      response.emit('data', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      response.emit('end');
    });
    return request;
  };
  t.after(() => {
    dns.lookup = originalLookup;
    https.get = originalGet;
  });

  const image = await profileImage.downloadImage('https://images.example/avatar.png');
  assert.equal(image, 'data:image/png;base64,iVBORw0KGgo=');
});
