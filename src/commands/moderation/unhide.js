const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { recordCommand } = require('../../utils/antinukeEngine');

module.exports = {
  name: 'unhide',
  description: 'Make the current channel visible to everyone',
  usage: 'unhide',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message) {
    await message.channel.permissionOverwrites.edit(message.guild.id, { ViewChannel: true });
    await recordCommand(message, 'channel');
    await message.reply({ embeds: [embeds.success(`${message.channel} is visible.`)] });
  },
};
