const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { canManageAntinuke } = require('../../utils/perms');
const { DANGEROUS } = require('../../utils/antinukeConfig');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'settings') {
  const prefix = client.prefix;
  const pages = [
    { value: 'settings', label: 'settings', title: 'Group Command: settings',
      description: 'Configure antinuke staff and jail roles.',
      permission: 'Server Owner or Antinuke Admin',
      syntax: `${prefix}settings <staff|jail> set <role> [on|off]`,
      example: `${prefix}settings staff set @Moderator on` },
    { value: 'staff', label: 'settings staff', title: 'Command: settings staff',
      description: 'Add or remove a role from antinuke staff protection.',
      permission: 'Server Owner or Antinuke Admin',
      syntax: `${prefix}settings staff set <role> [on|off]`,
      example: `${prefix}settings staff set @Moderator on` },
    { value: 'jail', label: 'settings jail', title: 'Command: settings jail',
      description: 'Configure the safe jail role used by antinuke punishments.',
      permission: 'Server Owner or Antinuke Admin',
      syntax: `${prefix}settings jail set <role>`,
      example: `${prefix}settings jail set @Jailed` },
  ];
  return helpMenu(message, { id: 'antinuke_settings_help', pages, initial, module: 'settings', usePageLabel: true });
}

module.exports = {
  name: 'settings',
  description: 'Configure antinuke staff and jail roles',
  usage: 'settings <staff|jail> set <role> [on|off]',
  async execute(message, args, client) {
    if (!canManageAntinuke(message.guild, message.author.id)) {
      return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can use this.')] });
    }
    const kind = args[0]?.toLowerCase();
    if (!kind || kind === 'help') return help(message, client, args[1] || 'settings');
    const action = args[1]?.toLowerCase();
    const roleId = args[2]?.replace(/^role:/i, '').replace(/[<@&>]/g, '');
    const role = message.mentions.roles?.first() || message.guild.roles.cache.get(roleId);
    if (!['staff', 'jail'].includes(kind)) return help(message, client, 'settings');
    if (action !== 'set' || !role) return help(message, client, kind);
    if (role.id === message.guild.id) {
      return message.reply({ embeds: [embeds.error('Use settings <staff|jail> set <role> [on|off].')] });
    }
    const cfg = db.guild(message.guild.id);
    if (kind === 'jail') {
      if (!role.editable || (role.permissions.bitfield & DANGEROUS) !== 0n) {
        return message.reply({ embeds: [embeds.error('The jail role must be manageable and cannot have dangerous permissions.')] });
      }
      cfg.jailRole = role.id;
      db.save();
      return message.reply({ embeds: [embeds.success(`Jail role set to ${role}. Configure its channel restrictions in Discord.`)] });
    }
    const setting = (args[3] || 'on').replace(/^setting:/i, '').toLowerCase();
    if (!['on', 'off', 'true', 'false'].includes(setting)) {
      return message.reply({ embeds: [embeds.error('Setting must be on or off.')] });
    }
    cfg.staffRoles ||= [];
    cfg.staffRoles = cfg.staffRoles.filter((id) => id !== role.id);
    if (setting === 'on' || setting === 'true') cfg.staffRoles.push(role.id);
    db.save();
    return message.reply({ embeds: [embeds.success(`${role} staff protection setting: ${setting}.`)] });
  },
};
