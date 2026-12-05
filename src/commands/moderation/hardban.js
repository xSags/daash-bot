const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { notice } = require('../../utils/presentation');
const { recordCommand } = require('../../utils/antinukeEngine');
const { serializeBan } = require('../../utils/persistentBan');
const { canManageHardban } = require('../../utils/perms');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'hardban') {
  const prefix = client.prefix;
  const pages = [
    { value: 'hardban', label: 'hardban', title: 'Group Command: hardban',
      description: 'Keep a user banned from this server until their hardban is removed.',
      permission: 'Server Owner or Antinuke Admin', aliases: 'hb',
      syntax: `${prefix}hardban <add|remove> <user> [reason]`, example: `${prefix}hardban add @user Spamming` },
    { value: 'add', label: 'hardban add', title: 'Command: hardban add',
      description: 'Ban a user and record the hardban for automatic enforcement.',
      permission: 'Server Owner or Antinuke Admin',
      syntax: `${prefix}hardban add <user> [reason]`, example: `${prefix}hardban add @user Spamming` },
    { value: 'remove', label: 'hardban remove', title: 'Command: hardban remove',
      description: 'Remove a hardban and unban the user.',
      permission: 'Server Owner or Antinuke Admin',
      syntax: `${prefix}hardban remove <user>`, example: `${prefix}hardban remove @user` },
  ];
  return helpMenu(message, { id: 'hardban_help', pages, initial, module: 'hardban', usePageLabel: true });
}

module.exports = {
  name: 'hardban',
  aliases: ['hb'],
  description: 'Keep a user banned from this server',
  usage: 'hardban <user> [reason] | hardban remove <user>',
  async execute(message, args, client) {
    const cfg = db.guild(message.guild.id);
    if (!canManageHardban(message.guild, message.author.id)) {
      return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can use this.')] });
    }
    if (!args.length || args[0].toLowerCase() === 'help') return help(message, client, args[1] || 'hardban');
    const action = ['add', 'remove'].includes(args[0].toLowerCase()) ? args.shift().toLowerCase() : 'add';
    if (!args[0]) return help(message, client, action);
    const user = await resolveUser(message, args[0]);
    if (!user) return message.reply({ embeds: [embeds.error('User not found.')] });
    cfg.hardbans ||= {};
    return serializeBan(message.guild.id, user.id, async () => {
      if (action === 'remove') {
        if (!Object.hasOwn(cfg.hardbans, user.id)) return message.reply(notice(message, 'That user is not hardbanned.'));
        const previous = cfg.hardbans[user.id];
        delete cfg.hardbans[user.id];
        db.save();
        try {
          await message.guild.members.unban(user.id, `Hardban removed by ${message.author.tag}`);
        } catch (error) {
          if (error.code !== 10026) {
            cfg.hardbans[user.id] = previous;
            db.save();
            throw error;
          }
        }
        return message.reply(notice(message, `Removed the hardban for **${user.tag}**.`));
      }
      if ([message.guild.ownerId, client.user.id, process.env.OWNER_ID, message.author.id].includes(user.id)) {
        return message.reply({ embeds: [embeds.error('That user cannot be hardbanned.')] });
      }
      let member;
      try {
        member = await message.guild.members.fetch(user.id);
      } catch (error) {
        if (error.code !== 10007) throw error;
      }
      if (member && message.guild.ownerId !== message.author.id &&
          member.roles.highest.position >= message.member.roles.highest.position) {
        return message.reply({ embeds: [embeds.error('You cannot hardban someone with an equal or higher role.')] });
      }
      const reason = args.slice(1).join(' ') || 'No reason provided';
      await message.guild.members.ban(user.id, { reason: `${message.author.tag}: ${reason}` });
      cfg.hardbans[user.id] = reason;
      db.save();
      await recordCommand(message, 'ban');
      return message.reply(notice(message, `Hardbanned **${user.tag}**.`));
    });
  },
};
