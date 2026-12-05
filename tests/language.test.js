const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MessageFlags } = require('discord.js');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'language-test-'));
process.env.DATA_FILE = path.join(temp, 'data.json');
const language = require('../src/commands/utility/language');
const db = require('../src/utils/db');
const { toSlashCommand } = require('../src/utils/slash');
after(() => fs.rmSync(temp, { recursive: true, force: true }));

test('language command exposes a Components V2 selection matching the supplied design', async () => {
  const sent = [];
  const message = {
    guild: { id: 'language-guild' },
    author: { id: 'author' },
    reply: async (payload) => {
      sent.push(payload);
      return payload;
    },
  };

  await language.execute(message);
  assert.equal(sent[0].flags, MessageFlags.IsComponentsV2);
  assert.equal(sent[0].components.length, 1);
  assert.equal(toSlashCommand(language).name, 'language');

  const config = db.guild('language-guild');
  config.botLanguage = 'Python 3.x';
  db.save();
});
