const { PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, cfg, initial = 'alias') {
  const prefix = client.prefix;
  const aliases = Object.entries(cfg.aliases)
    .map(([alias, target]) => `\`${alias}\` -> \`${target}\``).join('\n') || 'No custom aliases.';
  const pages = [
    { value: 'alias', label: 'alias', title: 'Group Command: alias',
      description: 'Manage custom server command aliases.', syntax: `${prefix}alias <add|remove|list>`,
      example: `${prefix}alias add greet ping` },
    { value: 'add', label: 'alias add', title: 'Command: alias add',
      description: 'Create a custom alias for an existing command.', syntax: `${prefix}alias add <alias> <command>`,
      example: `${prefix}alias add greet ping` },
    { value: 'remove', label: 'alias remove', title: 'Command: alias remove',
      description: 'Remove a custom alias.', syntax: `${prefix}alias remove <alias>`,
      example: `${prefix}alias remove greet` },
    { value: 'list', label: 'alias list', title: 'Command: alias list',
      description: `View configured aliases:\n${aliases.slice(0, 3000)}`, syntax: `${prefix}alias list`,
      example: `${prefix}alias list` },
  ].map((page) => ({ permission: 'Manage Server', ...page }));
  return helpMenu(message, { id: 'alias_help', pages, initial, module: 'alias', usePageLabel: true });
}

module.exports = {
  name: 'alias',
  description: 'Manage custom server command aliases',
  usage: 'alias <add|remove|list> [alias] [command]',
  permissions: PermissionFlagsBits.ManageGuild,
  async execute(message, args, client) {
    const cfg = db.guild(message.guild.id);
    cfg.aliases ||= {};
    const action = (args[0] || 'help').toLowerCase();
    if (action === 'help') return help(message, client, cfg, args[1] || 'alias');
    const name = args[1]?.toLowerCase();
    if (action === 'list') {
      const entries = Object.entries(cfg.aliases).map(([alias, target]) => `\`${alias}\` -> \`${target}\``).join('\n') || 'No custom aliases.';
      return message.reply(notice(message, entries.slice(0, 1800)));
    }
    if (action === 'remove') {
      if (!name) return help(message, client, cfg, 'remove');
      if (!Object.hasOwn(cfg.aliases, name)) return message.reply(notice(message, 'That custom alias does not exist.'));
      delete cfg.aliases[name];
      db.save();
      return message.reply(notice(message, `Removed alias \`${name}\`.`));
    }
    if (action === 'add' && (!name || !args[2])) return help(message, client, cfg, 'add');
    if (action !== 'add' || !name || !/^[a-z0-9_-]{1,32}$/.test(name) || !args[2]) {
      return message.reply(notice(message, `Use \`${client.prefix}alias add <alias> <command>\` or \`${client.prefix}alias remove <alias>\`.`));
    }
    const targetName = args[2].toLowerCase();
    const target = client.commands.get(targetName) || client.commands.get(client.aliases.get(targetName));
    if (!target) return message.reply(notice(message, 'Command not found.'));
    if (client.commands.has(name) || client.aliases.has(name) || Object.hasOwn(cfg.aliases, name)) {
      return message.reply(notice(message, `\`${name}\` already exists.`));
    }
    Object.defineProperty(cfg.aliases, name, { value: target.name, enumerable: true, configurable: true, writable: true });
    db.save();
    return message.reply(notice(message, `Added alias \`${name}\` for **${target.name}**.`));
  },
};
