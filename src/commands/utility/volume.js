const embeds = require('../../utils/embeds');
const { memberQueue } = require('../../utils/music');

module.exports = {
  name: 'volume',
  description: 'Set the music volume from 0 to 100',
  usage: 'volume <0-100>',
  async execute(message, args, client) {
    const raw = args[0];
    const volume = Number(raw);
    if (!/^\d+$/.test(raw || '') || !Number.isInteger(volume) || volume < 0 || volume > 100) {
      return message.reply({ embeds: [embeds.error('Volume must be a whole number from 0 to 100.')] });
    }
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    context.queue.setVolume(volume);
    return message.reply({ embeds: [embeds.success(`Volume set to **${volume}%**.`)] });
  },
};
