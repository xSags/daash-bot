const { PermissionFlagsBits } = require('discord.js');
const role = require('./role');

module.exports = {
  name: 'roleicon',
  description: 'Set a role icon using an emoji',
  usage: 'roleicon <emoji> <role>',
  permissions: PermissionFlagsBits.ManageRoles,
  async execute(message, args, client) {
    return role.execute(message, ['icon', ...args], client);
  },
};
