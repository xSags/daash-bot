const embeds = require('../../utils/embeds');
const { memberQueue } = require('../../utils/music');

module.exports = {
  name: 'stop',
  description: 'Stop music and clear the queue',
  usage: 'stop',
  async execute(message, args, client) {
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    await context.queue.stop();
    return message.reply({ embeds: [embeds.success('Music stopped and the queue was cleared.')] });
  },
};
