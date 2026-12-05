const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');

module.exports = {
  name: 'untimeout',
  aliases: ['unmute'],
  description: 'Remove a timeout',
  usage: 'untimeout <user>',
  permissions: PermissionFlagsBits.ModerateMembers,
  async execute(message, args) {
    const member = message.mentions.members.first() || (await message.guild.members.fetch(args[0]).catch(() => null));
    if (!member) return message.reply({ embeds: [embeds.error('Use `untimeout <user>`.')] });
    await member.timeout(null)
      .then(() => message.reply({ embeds: [embeds.success(`**${member.user.tag}** is no longer timed out.`)] }))
      .catch(() => message.reply({ embeds: [embeds.error('I could not remove that timeout.')] }));
  },
};