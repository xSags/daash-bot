const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { recordCommand } = require('../../utils/antinukeEngine');

module.exports = {
  name: 'hide',
  description: 'Hide the current channel from everyone',
  usage: 'hide',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message) {
    await message.channel.permissionOverwrites.edit(message.guild.id, { ViewChannel: false });
    await recordCommand(message, 'channel');
    await message.reply({ embeds: [embeds.success(`${message.channel} is hidden from everyone.`)] });
  },
};
