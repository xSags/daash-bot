const embeds = require('../../utils/embeds');

module.exports = {
  name: 'ping',
  description: 'Show bot latency',
  usage: 'ping',
  async execute(message, args, client) {
    return message.reply({ embeds: [embeds.info(`Latency: **${client.ws.ping}ms**`)] });
  },
};