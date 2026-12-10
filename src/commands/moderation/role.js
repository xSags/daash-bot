const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { recordCommand } = require('../../utils/antinukeEngine');
const { commandHelp, notice } = require('../../utils/presentation');
const db = require('../../utils/db');
const { helpMenu } = require('../../utils/helpMenu');

function roleIconHelp(message, client) {
  const prefix = client.prefix;
  return message.reply(commandHelp({
    title: 'Command: role icon',
    description: 'Set an icon for a role',
    permission: '⚠️ Manage Roles',
    aliases: 'n/a',
    syntax: `${prefix}role icon <emoji> <role>`,
    example: `${prefix}role icon 🚀 Owner`,
    module: 'moderation',
  }));
}

function help(message, client, initial = 'role') {
  const prefix = client.prefix;
  const pages = [
    { value: 'role', label: 'role', title: 'Group Command: role', aliases: '`r`',
      description: 'Manage server roles. Create, delete, assign or customize roles.',
      syntax: `${prefix}r <user> <role>`, example: `${prefix}r @user Member` },
    { value: 'create', label: 'role create', title: 'Command: role create', aliases: '`make`',
      description: 'Create a role with an optional color.',
      syntax: `${prefix}r create <name> [hex]`, example: `${prefix}r create jon #ff0000` },
    { value: 'delete', label: 'role delete', title: 'Command: role delete', aliases: '`del`',
      description: 'Delete a server role.',
      syntax: `${prefix}r delete <role>`, example: `${prefix}r delete @Member` },
    { value: 'icon', label: 'role icon', title: 'Command: role icon',
      description: 'Set an icon for a role.',
      syntax: `${prefix}r icon <emoji> <role>`, example: `${prefix}r icon 🚀 Owner` },
  ].map((page) => ({ permission: '⚠️ Manage Roles', ...page }));
  return helpMenu(message, { id: 'role_help', pages, initial, module: 'moderation', usePageLabel: true });
}

function findRole(message, args) {
  const name = args.join(' ').toLowerCase();
  return message.mentions.roles.first()
    || message.guild.roles.cache.get(args[0])
    || message.guild.roles.cache.find((role) => role.name.toLowerCase() === name);
}

function canManageRole(message, role, member) {
  return !role.managed && role.id !== message.guild.id &&
    role.position < message.guild.members.me.roles.highest.position &&
    (member.id === message.guild.ownerId || role.position < member.roles.highest.position);
}

module.exports = {
  name: 'role',
  aliases: ['r'],
  description: 'Toggle a role for a member',
  usage: 'role <user> <role>',
  permissions: PermissionFlagsBits.ManageRoles,
  async execute(message, args, client) {
    if (!args.length) {
      return message.reply(notice(message, 'Missing a role to add/remove to/from member', { warning: true }));
    }
    if (args[0].toLowerCase() === 'help') {
      return help(message, client);
    }
    if (['delete', 'del'].includes(args[0].toLowerCase())) {
      if (!args[1]) return help(message, client, 'delete');
      const role = findRole(message, args.slice(1));
      if (!role) return message.reply(notice(message, 'Role not found.', { warning: true }));
      if (!canManageRole(message, role, message.member)) return message.reply(notice(message, 'You or the bot cannot manage that role.', { warning: true }));
      const sent = await message.reply(notice(message,
        `Are you sure that you would like to delete ${role}?\nPlease type **Yes** to confirm this change or type anything else to cancel`,
        { warning: true }));
      const replies = await message.channel.awaitMessages({
        filter: (reply) => reply.author.id === message.author.id,
        max: 1,
        time: 30_000,
      });
      if (replies.first()?.content.trim().toLowerCase() !== 'yes') {
        return sent.edit(notice(message, 'Role deletion cancelled.'));
      }
      const member = await message.guild.members.fetch({ user: message.author.id, force: true });
      if (!member.permissions.has(PermissionFlagsBits.ManageRoles) || !canManageRole(message, role, member)) {
        return sent.edit(notice(message, 'You or the bot can no longer manage that role.', { warning: true }));
      }
      const name = role.name.replace(/`/g, '');
      try {
        await role.delete(`Deleted by ${message.author.tag}`);
      } catch (error) {
        console.error('Role deletion failed:', error);
        return sent.edit(notice(message, 'I could not delete that role.', { warning: true }));
      }
      const cfg = db.guild(message.guild.id);
      if (cfg.autoroles?.includes(role.id)) {
        cfg.autoroles = cfg.autoroles.filter((id) => id !== role.id);
        db.save();
      }
      await recordCommand(message, 'role');
      return sent.edit(notice(message, `Deleted **role** \`${name}\``, { success: true }));
    }
    if (args[0].toLowerCase() === 'icon') {
      if (!args[1] || !args[2]) return roleIconHelp(message, client);
      const role = findRole(message, args.slice(2));
      if (!role) return message.reply(notice(message, 'Role not found.', { warning: true }));
      if (!canManageRole(message, role, message.member)) {
        return message.reply(notice(message, 'You or the bot cannot manage that role.', { warning: true }));
      }
      if (!message.guild.features.includes('ROLE_ICONS')) {
        return message.reply(notice(message, 'This server does not have the role icons feature.', { warning: true }));
      }
      const emoji = args[1];
      const custom = /^<a?:[a-zA-Z0-9_]{2,32}:(\d{15,22})>$/.exec(emoji);
      const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emoji)];
      const unicode = graphemes.length === 1 && /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Presentation}\u20e3]/u.test(emoji);
      if (!custom && !unicode) return message.reply(notice(message, 'Provide one Unicode or custom Discord emoji.', { warning: true }));
      try {
        await role.edit({
          icon: custom ? `https://cdn.discordapp.com/emojis/${custom[1]}.png?size=128` : null,
          unicodeEmoji: custom ? null : emoji,
          reason: `Role icon updated by ${message.author.tag}`,
        });
      } catch (error) {
        console.error('Role icon update failed:', error);
        return message.reply(notice(message, 'I could not update that role icon.', { warning: true }));
      }
      await recordCommand(message, 'role');
      return message.reply(notice(message, `Updated ${role} **role icon** to ${emoji}`, { success: true }));
    }
    if (['create', 'make'].includes(args[0].toLowerCase())) {
      if (!args[1]) return help(message, client, 'create');
      const parts = args.slice(1);
      const last = parts.at(-1);
      const color = /^#[\da-f]{6}$/i.test(last) ? parts.pop() : undefined;
      const name = parts.join(' ');
      if (!name || name.length > 100) return message.reply(notice(message, 'Provide a role name of up to 100 characters.'));
      const role = await message.guild.roles.create({ name, color, permissions: [], reason: `Created by ${message.author.tag}` });
      await recordCommand(message, 'role');
      return message.reply(notice(message, `Created role **${role.name}**.`));
    }
    const user = await resolveUser(message, args[0]);
    if (!user) return message.reply({ embeds: [embeds.error('User not found.')] });
    if (!args[1]) {
      return message.reply(notice(message, 'Missing a role to add/remove to/from member', { warning: true }));
    }
    const member = await message.guild.members.fetch(user.id).catch(() => null);
    const roleName = args.slice(1).join(' ').toLowerCase();
    const role = message.mentions.roles.first()
      || message.guild.roles.cache.find((item) => item.id === args[1])
      || message.guild.roles.cache.find((item) => item.name.toLowerCase() === roleName);
    if (!member || !role) return message.reply({ embeds: [embeds.error('Member or role not found.')] });
    if (role.managed || role.id === message.guild.id || role.position >= message.guild.members.me.roles.highest.position) {
      return message.reply({ embeds: [embeds.error('I cannot manage that role.')] });
    }
    if (message.author.id !== message.guild.ownerId && role.position >= message.member.roles.highest.position) {
      return message.reply({ embeds: [embeds.error('You cannot manage an equal or higher role.')] });
    }
    const hadRole = member.roles.cache.has(role.id);
    await (hadRole ? member.roles.remove(role, 'Role command') : member.roles.add(role, 'Role command'));
    await recordCommand(message, 'role', { role, removed: hadRole });
    return message.reply(notice(message, `${hadRole ? 'Removed' : 'Added'} ${role} ${hadRole ? 'from' : 'to'} ${member}`));
  },
};
