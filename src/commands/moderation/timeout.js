const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { notice, commandHelp } = require('../../utils/presentation');

const UNITS = { s: 1, m: 60, h: 3600, d: 86400 };

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: timeout',
    description: 'Timeout a member (for example 10m, 2h, or 1d)',
    permission: '⚠️ Moderate Members',
    aliases: '`mute`',
    syntax: `${client.prefix}timeout <user> <10m|2h|1d> [reason]`,
    example: `${client.prefix}timeout @user 10m spam`,
    module: 'moderation',
  }));
}

module.exports = {
  name: 'timeout',
  aliases: ['mute'],
  description: 'Timeout a member (for example 10m, 2h, or 1d)',
  usage: 'timeout <user> <10m> [reason]',
  permissions: PermissionFlagsBits.ModerateMembers,
  async execute(message, args, client) {
    if (!args[0]) return help(message, client);
    const member = message.mentions.members.first() || (await message.guild.members.fetch(args[0]).catch(() => null));
    const duration = args[1] || '5m';
    const m = /^(\d+)([smhd])$/.exec(duration);
    if (!member || !m) return help(message, client);
    const ms = parseInt(m[1], 10) * UNITS[m[2]] * 1000;
    if (!ms || ms > 28 * 86400 * 1000) return message.reply({ embeds: [embeds.error('Duration must be between 1 second and 28 days.')] });
    await member.timeout(ms, args.slice(2).join(' ') || 'No reason provided')
      .then(() => message.reply(notice(message, `Timed out **${member.user.tag}** for **${duration === '5m' ? '5 minutes' : duration}**`)))
      .catch(() => message.reply({ embeds: [embeds.error('I could not timeout that user.')] }));
  },
};