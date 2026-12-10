const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { commandHelp } = require('../../utils/presentation');
const { recordCommand } = require('../../utils/antinukeEngine');

module.exports = {
  name: 'slowmode',
  aliases: ['slow'],
  description: 'Set channel slowmode in seconds',
  usage: 'slowmode <0-21600>',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message, args, client) {
    const seconds = Number.parseInt(args[0], 10);
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 21600) {
      return message.reply(commandHelp({
        title: 'Command: slowmode',
        description: 'Set channel slowmode in seconds (0 disables it)',
        permission: '⚠️ Manage Channels',
        aliases: '`slow`',
        syntax: `${client.prefix}slowmode <0-21600>`,
        example: `${client.prefix}slowmode 10`,
        module: 'moderation',
      }));
    }
    await message.channel.setRateLimitPerUser(seconds, 'Slowmode command');
    await recordCommand(message, 'channel');
    await message.reply({
      embeds: [embeds.success(seconds ? `Slowmode set to ${seconds} seconds.` : 'Slowmode disabled.')],
    });
  },
};
