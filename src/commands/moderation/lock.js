const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { recordCommand } = require('../../utils/antinukeEngine');

module.exports = {
  name: 'lock',
  description: 'Lock the current channel',
  usage: 'lock',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message) {
    try {
      await message.channel.permissionOverwrites.edit(message.guild.roles.everyone, { SendMessages: false });
      await recordCommand(message, 'channel');
      if (message.isSlash) return message.reply({ embeds: [embeds.success('Channel locked.')] });
      await message.react('🔒');
    } catch {
      await message.reply({ embeds: [embeds.error('I could not modify the channel.')] });
    }
  },
};