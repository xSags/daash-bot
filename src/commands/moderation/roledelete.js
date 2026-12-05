const { PermissionFlagsBits } = require('discord.js');
const role = require('./role');

module.exports = {
  name: 'roledelete',
  description: 'Delete a role after confirmation',
  usage: 'roledelete <role>',
  permissions: PermissionFlagsBits.ManageRoles,
  async execute(message, args, client) {
    return role.execute(message, ['delete', ...args], client);
  },
};
