const embeds = require('../../utils/embeds');
const { memberQueue } = require('../../utils/music');

module.exports = {
  name: 'leave',
  description: 'Leave the voice channel and clear the queue',
  usage: 'leave',
  async execute(message, args, client) {
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    await context.queue.stop();
    return message.reply({ embeds: [embeds.success('Disconnected from the voice channel.')] });
  },
};
