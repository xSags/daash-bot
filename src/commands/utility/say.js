const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { commandHelp } = require('../../utils/presentation');

module.exports = {
  name: 'say',
  description: 'Send an embedded message',
  usage: 'say <message>',
  permissions: PermissionFlagsBits.Administrator,
  async execute(message, args, client) {
    const text = args.join(' ');
    if (!text) {
      return message.reply(commandHelp({
        title: 'Command: say',
        description: 'Send an embedded message',
        permission: '⚠️ Administrator',
        aliases: 'n/a',
        syntax: `${client.prefix}say <message>`,
        example: `${client.prefix}say Hello everyone`,
        module: 'utility',
      }));
    }
    await message.channel.send({ embeds: [embeds.info(text.slice(0, 4000))] });
    if (message.isSlash) await message.reply({ embeds: [embeds.success('Message sent.')] });
  },
};
