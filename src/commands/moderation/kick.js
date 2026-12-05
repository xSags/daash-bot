const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { recordCommand } = require('../../utils/antinukeEngine');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial) {
  const prefix = client.prefix;
  const unavailable = 'Kick streaming notifications are not available.';
  const pages = [
    { value: 'kick', label: 'kick', title: 'Group Command: kick', description: `Kick a member from the server.\n\n${unavailable}`,
      syntax: `${prefix}kick <user> [reason]`, example: `${prefix}kick @user Reason` },
    { value: 'add', label: 'kick add', title: 'Command: kick add', description: unavailable,
      syntax: `${prefix}kick add <channel> <streamer>`, example: `${prefix}kick add #streams streamer` },
    { value: 'remove', label: 'kick remove', title: 'Command: kick remove', description: unavailable,
      syntax: `${prefix}kick remove <channel> <streamer>`, example: `${prefix}kick remove #streams streamer` },
    { value: 'message', label: 'kick message', title: 'Command: kick message', description: unavailable,
      syntax: `${prefix}kick message <channel> <message>`, example: `${prefix}kick message #streams A stream is live!` },
    { value: 'message-view', label: 'kick message view', title: 'Command: kick message view', description: unavailable,
      syntax: `${prefix}kick message view <channel>`, example: `${prefix}kick message view #streams` },
    { value: 'list', label: 'kick list', title: 'Command: kick list', description: unavailable,
      syntax: `${prefix}kick list`, example: `${prefix}kick list` },
  ].map((page) => ({ permission: 'Kick Members', ...page }));
  return helpMenu(message, { id: 'kick_help', pages, initial, module: 'kick' });
}

module.exports = {
  name: 'kick',
  description: 'Kick a member',
  usage: 'kick <user> [reason]',
  permissions: PermissionFlagsBits.KickMembers,
  async execute(message, args, client) {
    if (!args[0]) return help(message, client, 'kick');
    const action = args[0].toLowerCase();
    if (['add', 'remove', 'list', 'message'].includes(action)) {
      return help(message, client, action === 'message' && args[1]?.toLowerCase() === 'view' ? 'message-view' : action);
    }
    const member = message.mentions.members.first() || (await message.guild.members.fetch(args[0]).catch(() => null));
    if (!member) return message.reply({ embeds: [embeds.error('Use `kick <user> [reason]`.')] });
    if (member.roles.highest.position >= message.member.roles.highest.position && message.guild.ownerId !== message.author.id)
      return message.reply({ embeds: [embeds.error('You cannot kick someone with an equal or higher role.')] });
    const reason = args.slice(1).join(' ') || 'No reason provided';
    await member.kick(`${message.author.tag}: ${reason}`)
      .then(async () => {
        await recordCommand(message, 'kick');
        return message.reply({ embeds: [embeds.success(`**${member.user.tag}** was kicked. ${reason}`)] });
      })
      .catch(() => message.reply({ embeds: [embeds.error('I could not kick that user.')] }));
  },
};