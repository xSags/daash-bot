const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { canManageAntinuke } = require('../../utils/perms');
const { resolveUser } = require('../../utils/resolve');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, users, initial = 'whitelist') {
  const prefix = client.prefix;
  const members = users.map((id) => `<@${id}>`).join(', ') || 'Empty';
  const pages = [
    { value: 'whitelist', label: 'whitelist', title: 'Group Command: whitelist',
      description: 'Manage the antinuke whitelist.',
      permission: 'Server Owner or Antinuke Admin', aliases: 'wl',
      syntax: `${prefix}whitelist <add|remove|list> [user]`, example: `${prefix}whitelist add @user` },
    { value: 'add', label: 'whitelist add', title: 'Command: whitelist add',
      description: 'Add a user to the antinuke whitelist.',
      permission: 'Server Owner or Antinuke Admin', syntax: `${prefix}whitelist add <user>`,
      example: `${prefix}whitelist add @user` },
    { value: 'remove', label: 'whitelist remove', title: 'Command: whitelist remove',
      description: 'Remove a user from the antinuke whitelist.',
      permission: 'Server Owner or Antinuke Admin', syntax: `${prefix}whitelist remove <user>`,
      example: `${prefix}whitelist remove @user` },
    { value: 'list', label: 'whitelist list', title: 'Command: whitelist list',
      description: `Current whitelisted users: ${members}`,
      permission: 'Server Owner or Antinuke Admin', syntax: `${prefix}whitelist list`,
      example: `${prefix}whitelist list` },
  ];
  return helpMenu(message, { id: 'whitelist_help', pages, initial, module: 'whitelist', usePageLabel: true });
}

module.exports = {
  name: 'whitelist',
  aliases: ['wl'],
  description: 'Manage the antinuke whitelist',
  usage: 'whitelist <add|remove|list> [user]',
  async execute(message, args, client) {
    if (!canManageAntinuke(message.guild, message.author.id))
      return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can use this.')] });

    const cfg = db.guild(message.guild.id);
    if (!args.length || args[0].toLowerCase() === 'help') {
      return help(message, client, cfg.whitelist, args[1] || 'list');
    }
    if (args[0] && !['list', 'add', 'remove'].includes(args[0].toLowerCase())) args = ['add', ...args];
    const sub = (args[0] || 'list').toLowerCase();
    if (['add', 'remove'].includes(sub) && !args[1]) {
      return help(message, client, cfg.whitelist, sub);
    }

    if (sub === 'list') {
      const list = cfg.whitelist.map((id) => `<@${id}> (${id})`).join('\n') || 'Empty';
      return message.reply({ embeds: [embeds.custom().setTitle('Whitelist').setDescription(list)] });
    }
    const user = await resolveUser(message, args[1]);
    if (!user) return message.reply({ embeds: [embeds.error(`Use: \`${client.prefix}whitelist <add|remove|list> <user>\``)] });

    if (sub === 'add') {
      if (cfg.whitelist.includes(user.id)) return message.reply({ embeds: [embeds.warn(`${user} is already whitelisted.`)] });
      cfg.whitelist.push(user.id); db.save();
      return message.reply(notice(message, `Added **${user.username}** to the **antinuke whitelist**`));
    }
    if (sub === 'remove') {
      cfg.whitelist = cfg.whitelist.filter((id) => id !== user.id); db.save();
      return message.reply(notice(message, `Removed **${user.username}** from the **antinuke whitelist**`));
    }
    return message.reply({ embeds: [embeds.error('Invalid subcommand: add, remove, list.')] });
  },
};