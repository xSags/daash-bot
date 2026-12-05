const { PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const { safeRole } = require('../../utils/autorole');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, roles, initial = 'autorole') {
  const prefix = client.prefix;
  const currentRoles = roles.map((id) => `<@&${id}>`).join(', ') || 'None';
  const pages = [
    { value: 'autorole', label: 'autorole', title: 'Group Command: autorole',
      description: 'Manage roles assigned automatically to new members.',
      syntax: `${prefix}autorole <add|remove|list> [role]`, example: `${prefix}autorole add Member` },
    { value: 'add', label: 'autorole add', title: 'Command: autorole add',
      description: 'Add a safe, manageable role to assign when members join.',
      aliases: 'create', syntax: `${prefix}autorole add <role>`, example: `${prefix}autorole add Member` },
    { value: 'remove', label: 'autorole remove', title: 'Command: autorole remove',
      description: 'Stop assigning a role to new members.',
      syntax: `${prefix}autorole remove <role>`, example: `${prefix}autorole remove Member` },
    { value: 'list', label: 'autorole list', title: 'Command: autorole list',
      description: `Current autoroles: ${currentRoles}`, syntax: `${prefix}autorole list`,
      example: `${prefix}autorole list` },
  ].map((page) => ({ permission: 'Manage Server & Manage Roles', ...page }));
  return helpMenu(message, { id: 'autorole_help', pages, initial, module: 'autorole', usePageLabel: true });
}

module.exports = {
  name: 'autorole',
  description: 'Manage roles assigned to new members',
  usage: 'autorole <add|remove|list> [role]',
  permissions: PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageRoles,
  async execute(message, args, client) {
    const action = (args[0] || 'help').toLowerCase();
    const cfg = db.guild(message.guild.id);
    cfg.autoroles ||= [];
    if (action === 'help') return help(message, client, cfg.autoroles, args[1] || 'autorole');
    if (action === 'list') {
      return message.reply(notice(message, `Autoroles: ${cfg.autoroles.map((id) => `<@&${id}>`).join(', ') || 'None'}`));
    }
    if (['add', 'create'].includes(action) && !args[1]) return help(message, client, cfg.autoroles, 'add');
    if (action === 'remove' && !args[1]) return help(message, client, cfg.autoroles, 'remove');
    const name = args.slice(1).join(' ').toLowerCase();
    const role = message.mentions.roles.first() || message.guild.roles.cache.get(args[1]) ||
      message.guild.roles.cache.find((item) => item.name.toLowerCase() === name);
    if (action === 'remove' && !role && cfg.autoroles.includes(args[1])) {
      cfg.autoroles = cfg.autoroles.filter((id) => id !== args[1]);
      db.save();
      return message.reply(notice(message, 'Removed the unavailable autorole.', { success: true }));
    }
    if (!role || !['add', 'create', 'remove'].includes(action)) {
      return message.reply(notice(message, `Use \`${client.prefix}autorole add|remove <role>\`.`));
    }
    if (action === 'remove') {
      if (!cfg.autoroles.includes(role.id)) return message.reply(notice(message, 'That role is not an autorole.'));
      cfg.autoroles = cfg.autoroles.filter((id) => id !== role.id);
      db.save();
      return message.reply(notice(message, `${role} will no longer be assigned to **new members**`, { success: true }));
    }
    if (!safeRole(message.guild, role) ||
        (message.author.id !== message.guild.ownerId && role.position >= message.member.roles.highest.position)) {
      return message.reply(notice(message, 'That role must be manageable, below your highest role, and have no dangerous permissions.', { warning: true }));
    }
    if (cfg.autoroles.includes(role.id)) return message.reply(notice(message, 'That role is already an autorole.'));
    cfg.autoroles.push(role.id);
    db.save();
    return message.reply(notice(message, `${role} will now be assigned to **new members**`, { success: true }));
  },
};
