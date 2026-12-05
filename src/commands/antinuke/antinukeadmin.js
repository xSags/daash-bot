const { escapeMarkdown } = require('discord.js');
const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, admins, initial = 'antinukeadmin') {
  const prefix = client.prefix;
  const members = admins.map((id) => `<@${id}>`).join(', ') || 'Empty';
  const pages = [
    { value: 'antinukeadmin', label: 'antinukeadmin', title: 'Group Command: antinukeadmin',
      description: 'Manage the users allowed to administer antinuke.',
      permission: 'Server Owner', aliases: 'nukeadmin, ana',
      syntax: `${prefix}antinukeadmin <add|remove|list> [user]`, example: `${prefix}antinukeadmin add @user` },
    { value: 'add', label: 'antinukeadmin add', title: 'Command: antinukeadmin add',
      description: 'Grant a user antinuke administrator access.', permission: 'Server Owner',
      syntax: `${prefix}antinukeadmin add <user>`, example: `${prefix}antinukeadmin add @user` },
    { value: 'remove', label: 'antinukeadmin remove', title: 'Command: antinukeadmin remove',
      description: 'Remove a user from antinuke administrators.', permission: 'Server Owner',
      syntax: `${prefix}antinukeadmin remove <user>`, example: `${prefix}antinukeadmin remove @user` },
    { value: 'list', label: 'antinukeadmin list', title: 'Command: antinukeadmin list',
      description: `Current antinuke administrators: ${members}`, permission: 'Server Owner',
      syntax: `${prefix}antinukeadmin list`, example: `${prefix}antinukeadmin list` },
    { value: 'toggle', label: 'antinukeadmin toggle', title: 'Command: antinukeadmin toggle',
      description: 'Toggle a user on or off the antinuke administrator list.',
      permission: 'Server Owner', syntax: `${prefix}antinuke admin <user>`,
      example: `${prefix}antinuke admin @user` },
  ];
  return helpMenu(message, { id: 'antinukeadmin_help', pages, initial, module: 'antinukeadmin', usePageLabel: true });
}

module.exports = {
  name: 'antinukeadmin',
  aliases: ['nukeadmin', 'ana'],
  description: 'Manage antinuke administrators',
  usage: 'antinukeadmin <add|remove|list> [user]',
  async execute(message, args, client) {
    const isOwner = message.guild.ownerId === message.author.id;
    if (!isOwner) return message.reply({ embeds: [embeds.error('Only the server owner can use this.')] });

    const cfg = db.guild(message.guild.id);
    if (!args.length || args[0].toLowerCase() === 'help') {
      return help(message, client, cfg.admins, args[1] || 'list');
    }
    if (args[0] && !['list', 'add', 'remove', 'toggle'].includes(args[0].toLowerCase())) args = ['add', ...args];
    const sub = (args[0] || 'list').toLowerCase();
    if (['add', 'remove', 'toggle'].includes(sub) && !args[1]) {
      return help(message, client, cfg.admins, sub);
    }

    if (sub === 'list') {
      const list = cfg.admins.map((id) => `<@${id}> (${id})`).join('\n') || 'Empty';
      return message.reply({ embeds: [embeds.custom().setTitle('Antinuke Administrators').setDescription(list)] });
    }
    const user = await resolveUser(message, args[1]);
    if (!user) return message.reply({ embeds: [embeds.error(`Use: \`${client.prefix}antinukeadmin <add|remove|list> <user>\``)] });

    if (sub === 'toggle') {
      if (cfg.admins.includes(user.id)) {
        cfg.admins = cfg.admins.filter((id) => id !== user.id);
        db.save();
        return message.reply(notice(message, `**${escapeMarkdown(user.username)}** is no longer an **antinuke admin**`, { success: true }));
      }
      cfg.admins.push(user.id);
      db.save();
      return message.reply(notice(message, `Added **${escapeMarkdown(user.username)}** to the **antinuke admins**`));
    }
    if (sub === 'add') {
      if (cfg.admins.includes(user.id)) return message.reply(notice(message, `**${user.username}** is already an antinuke admin.`));
      cfg.admins.push(user.id);
      db.save();
      return message.reply(notice(message, `Added **${user.username}** to the **antinuke admins**`));
    }
    if (sub === 'remove') {
      if (!cfg.admins.includes(user.id)) return message.reply(notice(message, `**${user.username}** is not an antinuke admin.`));
      cfg.admins = cfg.admins.filter((id) => id !== user.id); db.save();
      return message.reply(notice(message, `Removed **${user.username}** from the **antinuke admins**`));
    }
    return message.reply({ embeds: [embeds.error('Invalid subcommand: add, remove, list.')] });
  },
};