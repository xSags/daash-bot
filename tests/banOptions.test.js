const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { AuditLogEvent, PermissionFlagsBits } = require('discord.js');

const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ban-options-test-'));
process.env.DATA_FILE = path.join(temporaryDirectory, 'data.json');
const db = require('../src/utils/db');
const ban = require('../src/commands/moderation/ban');
after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));

function fixture({ canViewAudit = true, botCanViewAudit = true } = {}) {
  let payload;
  let auditOptions;
  const message = {
    guild: {
      id: 'ban-options-guild',
      members: {
        me: { permissions: { has: (permission) => botCanViewAudit && permission === PermissionFlagsBits.ViewAuditLog } },
      },
      async fetchAuditLogs(options) {
        auditOptions = options;
        return { entries: new Map([['1', {
          target: { id: '12345678901234567' },
          executor: { id: '22345678901234567' },
          createdTimestamp: 1700000000000,
          reason: 'Repeated spam',
        }]]) };
      },
    },
    author: { id: 'actor', tag: 'Actor' },
    member: { permissions: { has: (permission) => canViewAudit && permission === PermissionFlagsBits.ViewAuditLog } },
    async reply(value) {
      payload = value;
      return {
        createMessageComponentCollector() { return { on() {} }; },
        async edit() {},
      };
    },
  };
  return {
    message,
    client: { prefix: ',' },
    getPayload: () => payload,
    getAuditOptions: () => auditOptions,
  };
}

test('ban help groups the ban, recent and purge actions', async () => {
  const { message, client, getPayload } = fixture();
  await ban.execute(message, [], client);
  const components = getPayload().components[0].toJSON().components;
  const selector = components.find((component) => component.type === 1).components[0];
  assert.deepEqual(selector.options.map((option) => option.value), ['ban', 'recent', 'purge']);
});

test('ban purge accepts supported durations, off, and rejects values beyond seven days', async () => {
  const { message, client, getPayload } = fixture();
  await ban.execute(message, ['purge', '1d'], client);
  assert.equal(db.guild(message.guild.id).banPurgeSeconds, 86400);

  await ban.execute(message, ['purge', '604801'], client);
  assert.equal(db.guild(message.guild.id).banPurgeSeconds, 86400);
  assert.match(getPayload().embeds[0].data.description, /Use/);

  await ban.execute(message, ['purge', 'off'], client);
  assert.equal(db.guild(message.guild.id).banPurgeSeconds, 0);
});

test('ban recent reads five ban audit entries only when the caller and bot can view audit logs', async () => {
  const allowed = fixture();
  await ban.execute(allowed.message, ['recent'], allowed.client);
  assert.deepEqual(allowed.getAuditOptions(), { type: AuditLogEvent.MemberBanAdd, limit: 5 });
  assert.match(allowed.getPayload().embeds[0].data.description, /Repeated spam/);

  const denied = fixture({ botCanViewAudit: false });
  await ban.execute(denied.message, ['recent'], denied.client);
  assert.equal(denied.getAuditOptions(), undefined);
  assert.match(denied.getPayload().embeds[0].data.description, /I need View Audit Log/);
});

test('ban applies the configured message deletion window', async () => {
  const guildId = 'ban-purge-behavior-guild';
  db.guild(guildId).banPurgeSeconds = 86400;
  let banOptions;
  let responsePayload;
  const target = { id: '12345678901234567', tag: 'Target#0001' };
  const client = {
    prefix: ',',
    user: { id: 'bot' },
    users: { async fetch(id) { assert.equal(id, target.id); return target; } },
  };
  const message = {
    guild: {
      id: guildId,
      ownerId: 'owner',
      members: {
        async fetch() { return null; },
        async ban(id, options) { assert.equal(id, target.id); banOptions = options; },
      },
    },
    client,
    author: { id: 'actor', tag: 'Actor#0001' },
    member: { roles: { highest: { position: 5 } } },
    async reply(payload) { responsePayload = payload; },
  };
  await ban.execute(message, ['add', target.id, 'Repeated', 'spam'], client);
  assert.equal(banOptions.deleteMessageSeconds, 86400);
  assert.match(responsePayload.embeds[0].data.description, /was banned/);
});
