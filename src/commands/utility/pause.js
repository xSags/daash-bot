const embeds = require('../../utils/embeds');
const { memberQueue } = require('../../utils/music');

module.exports = {
  name: 'pause',
  description: 'Pause the current track',
  usage: 'pause',
  async execute(message, args, client) {
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    if (context.queue.paused) {
      return message.reply({ embeds: [embeds.warn('The music is already paused.')] });
    }
    await context.queue.pause();
    return message.reply({ embeds: [embeds.success('Music paused.')] });
  },
};
