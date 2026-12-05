const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');

module.exports = {
  name: 'say',
  description: 'Send an embedded message',
  usage: 'say <message>',
  permissions: PermissionFlagsBits.Administrator,
  async execute(message, args) {
    const text = args.join(' ');
    if (!text) return message.reply({ embeds: [embeds.error('Provide a message.')] });
    await message.channel.send({ embeds: [embeds.info(text.slice(0, 4000))] });
    if (message.isSlash) await message.reply({ embeds: [embeds.success('Message sent.')] });
  },
};
