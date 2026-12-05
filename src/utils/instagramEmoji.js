const path = require('path');

let instagramEmoji = '📸';

async function loadInstagramEmoji(client) {
  const name = 'ig_profile_logo';
  const emojis = await client.application.emojis.fetch();
  const emoji = emojis.find((item) => item.name === name) || await client.application.emojis.create({
    name,
    attachment: path.join(__dirname, '..', 'emojis', 'instagram_icon.png'),
  });
  instagramEmoji = `<:${emoji.name}:${emoji.id}>`;
}

function getInstagramEmoji() {
  return instagramEmoji;
}

module.exports = { getInstagramEmoji, loadInstagramEmoji };
