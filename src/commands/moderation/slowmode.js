const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { recordCommand } = require('../../utils/antinukeEngine');

module.exports = {
  name: 'slowmode',
  aliases: ['slow'],
  description: 'Set channel slowmode in seconds',
  usage: 'slowmode <0-21600>',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message, args) {
    const seconds = Number.parseInt(args[0], 10);
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 21600) {
      return message.reply({ embeds: [embeds.error('Use a value from 0 to 21600 seconds.')] });
    }
    await message.channel.setRateLimitPerUser(seconds, 'Slowmode command');
    await recordCommand(message, 'channel');
    await message.reply({
      embeds: [embeds.success(seconds ? `Slowmode set to ${seconds} seconds.` : 'Slowmode disabled.')],
    });
  },
};
