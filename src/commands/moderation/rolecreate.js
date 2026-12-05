const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const role = require('./role');

module.exports = {
  name: 'rolecreate',
  description: 'Create a role with an optional color',
  usage: 'rolecreate <name> [hex]',
  permissions: PermissionFlagsBits.ManageRoles,
  async execute(message, args, client) {
    if (message.isSlash && args[1] && !/^#[\da-f]{6}$/i.test(args[1])) {
      return message.reply({ embeds: [embeds.error('Use a six-digit hex color, for example #000000.')] });
    }
    return role.execute(message, ['create', ...args], client);
  },
};
