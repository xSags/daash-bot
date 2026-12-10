const embeds = require('../../utils/embeds');
const { memberQueue } = require('../../utils/music');

module.exports = {
  name: 'resume',
  description: 'Resume the paused track',
  usage: 'resume',
  async execute(message, args, client) {
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    if (!context.queue.paused) {
      return message.reply({ embeds: [embeds.warn('The music is not paused.')] });
    }
    await context.queue.resume();
    return message.reply({ embeds: [embeds.success('Music resumed.')] });
  },
};
