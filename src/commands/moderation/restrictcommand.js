const { PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { notice } = require('../../utils/presentation');
const { DELEGATABLE } = require('../../utils/restrictedCommands');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'restrictcommand') {
  const prefix = client.prefix;
  const pages = [
    { value: 'restrictcommand', label: 'restrictcommand', title: 'Group Command: restrictcommand',
      description: 'Allow selected roles to use supported moderation commands.',
      permission: 'Manage Guild', aliases: 'restrictcmd, restrict, rc',
      syntax: `${prefix}restrictcommand <command> <role>`, example: `${prefix}rc purge @role` },
    { value: 'allow', label: 'restrictcommand allow', title: 'Command: restrictcommand allow',
      description: 'Allow a role to use purge, ban, kick, or unban.',
      permission: 'Manage Guild', syntax: `${prefix}restrictcommand <command> <role>`,
      example: `${prefix}rc purge @role` },
    { value: 'remove', label: 'restrictcommand remove', title: 'Command: restrictcommand remove',
      description: 'Remove a role from a command restriction.',
      permission: 'Manage Guild', syntax: `${prefix}restrictcommand remove <command> <role>`,
      example: `${prefix}rc remove purge @role` },
    { value: 'list', label: 'restrictcommand list', title: 'Command: restrictcommand list',
      description: 'List all restricted commands and their allowed roles.',
      permission: 'Manage Guild', syntax: `${prefix}restrictcommand list`,
      example: `${prefix}restrictcommand list` },
  ];
  return helpMenu(message, { id: 'restrictcommand_help', pages, initial, module: 'restrictcommand', usePageLabel: true });
}

function resolveRole(message, text) {
  const id = text.match(/^(?:<@&(\d+)>|(\d+))$/);
  if (id) return message.guild.roles.cache.get(id[1] || id[2]) || null;
  const name = text.replace(/^@/, '').toLowerCase();
  const matches = [...message.guild.roles.cache.values()].filter((role) => role.name.toLowerCase() === name);
  if (matches.length > 1) throw new Error('Multiple roles have that name. Use a role mention or ID.');
  return matches[0] || null;
}

module.exports = {
  name: 'restrictcommand',
  aliases: ['restrictcmd', 'restrict', 'rc'],
  description: 'Allow selected roles to use moderation commands',
  usage: 'restrictcommand <command> <role> | restrictcommand list | restrictcommand remove <command> <role>',
  permissions: PermissionFlagsBits.ManageGuild,
  async execute(message, args, client) {
    if (!args.length || args[0].toLowerCase() === 'help') return help(message, client, args[1] || 'restrictcommand');

    const cfg = db.guild(message.guild.id);
    const restrictions = cfg.restrictedCommands || {};
    if (args[0].toLowerCase() === 'list') {
      const entries = Object.entries(restrictions).flatMap(([command, stored]) =>
        (Array.isArray(stored) ? stored : [stored]).map((id) => ({ command, id })));
      const lines = [];
      for (const entry of entries) {
        const line = `\`${lines.length + 1}\` <@&${entry.id}> can use **${entry.command}**`;
        if ([...lines, line].join('\n').length > 3800) break;
        lines.push(line);
      }
      if (lines.length < entries.length) lines.push(`...and ${entries.length - lines.length} more.`);
      const embed = embeds.custom().setTitle('Restricted Commands')
        .setDescription(lines.join('\n') || 'No commands are restricted.');
      return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    }

    const removing = args[0].toLowerCase() === 'remove';
    const raw = args[removing ? 1 : 0]?.toLowerCase();
    if (!raw) return help(message, client, removing ? 'remove' : 'allow');
    if (raw === 'media') {
      return message.reply({ embeds: [embeds.error('Discord requires the Attach Files permission to send photos. Command restrictions cannot grant it without changing permissions.')] });
    }
    const command = client.commands.get(raw) || client.commands.get(client.aliases.get(raw))
      || client.commands.get(cfg.aliases?.[raw]);
    if (!command || !DELEGATABLE.has(command.name)) {
      return message.reply({ embeds: [embeds.error('Choose one of: purge, ban, kick, or unban.')] });
    }
    const roleText = args.slice(removing ? 2 : 1).join(' ');
    if (!roleText) return help(message, client, removing ? 'remove' : 'allow');
    let role;
    try {
      role = resolveRole(message, roleText);
    } catch (error) {
      return message.reply({ embeds: [embeds.error(error.message)] });
    }
    if (!role) return message.reply({ embeds: [embeds.error('Role not found. Use a role mention or ID.')] });
    const oldRoles = restrictions[command.name];
    const roles = Array.isArray(oldRoles) ? oldRoles : oldRoles ? [oldRoles] : [];
    if (removing && !roles.includes(role.id)) {
      return message.reply({ embeds: [embeds.error('That role is not in this command restriction.')] });
    }
    const updated = removing ? roles.filter((id) => id !== role.id) : [...new Set([...roles, role.id])];
    const previous = cfg.restrictedCommands;
    cfg.restrictedCommands = { ...restrictions };
    if (updated.length) cfg.restrictedCommands[command.name] = updated;
    else delete cfg.restrictedCommands[command.name];
    try {
      db.save();
    } catch (error) {
      cfg.restrictedCommands = previous;
      throw error;
    }
    return message.reply(notice(message, removing
      ? `Removed <@&${role.id}> from **${command.name}** restrictions`
      : `Allowing users with <@&${role.id}> to use **${command.name}**`, { success: true }));
  },
};
