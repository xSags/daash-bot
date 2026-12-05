const { PermissionFlagsBits } = require('discord.js');
const { clear } = require('../../utils/deletedMessages');

module.exports = {
  name: 'cs',
  aliases: ['clearsnipe', 'clearsnipers'],
  description: 'Clear deleted-message snipe history for this channel',
  usage: 'cs',
  permissions: PermissionFlagsBits.ManageMessages,
  async execute(message) {
    if (message.isSlash) {
      await message.reply({ content: 'Snipe history cleared.', allowedMentions: { parse: [] } });
      clear(message.guild.id, message.channel.id);
      return;
    }
    await message.react('✅');
    clear(message.guild.id, message.channel.id);
  },
};
