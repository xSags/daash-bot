const path = require('node:path');

let tiktokEmoji = '🎵';

async function loadTikTokEmoji(client) {
  const name = 'tiktok_profile_logo';
  const emojis = await client.application.emojis.fetch();
  const emoji = emojis.find((item) => item.name === name) || await client.application.emojis.create({
    name,
    attachment: path.join(__dirname, '..', 'emojis', 'tiktok_icon.png'),
  });
  tiktokEmoji = `<:${emoji.name}:${emoji.id}>`;
}

function getTikTokEmoji() {
  return tiktokEmoji;
}

module.exports = { getTikTokEmoji, loadTikTokEmoji };
