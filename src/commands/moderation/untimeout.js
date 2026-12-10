const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { commandHelp } = require('../../utils/presentation');

module.exports = {
  name: 'untimeout',
  aliases: ['unmute'],
  description: 'Remove a timeout',
  usage: 'untimeout <user>',
  permissions: PermissionFlagsBits.ModerateMembers,
  async execute(message, args, client) {
    const member = message.mentions.members.first() || (args[0] && await message.guild.members.fetch(args[0]).catch(() => null));
    if (!member) {
      return message.reply(commandHelp({
        title: 'Command: untimeout',
        description: 'Remove a timeout',
        permission: '⚠️ Moderate Members',
        aliases: '`unmute`',
        syntax: `${client.prefix}untimeout <user>`,
        example: `${client.prefix}untimeout @user`,
        module: 'moderation',
      }));
    }
    await member.timeout(null)
      .then(() => message.reply({ embeds: [embeds.success(`**${member.user.tag}** is no longer timed out.`)] }))
      .catch(() => message.reply({ embeds: [embeds.error('I could not remove that timeout.')] }));
  },
};