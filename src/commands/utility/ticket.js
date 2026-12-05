const { PermissionFlagsBits } = require('discord.js');
const { setupTickets } = require('../../utils/tickets');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'ticket') {
  const prefix = client.prefix;
  const pages = [
    { value: 'ticket', label: 'ticket', title: 'Group Command: ticket',
      description: 'Set up the server ticket panel.', permission: 'Manage Channels',
      syntax: `${prefix}ticket setup`, example: `${prefix}ticket setup` },
    { value: 'setup', label: 'ticket setup', title: 'Command: ticket setup',
      description: 'Create or update the private ticket panel.',
      permission: 'Manage Channels', syntax: `${prefix}ticket setup`,
      example: `${prefix}ticket setup` },
  ];
  return helpMenu(message, { id: 'ticket_help', pages, initial, module: 'ticket', usePageLabel: true });
}

module.exports = {
  name: 'ticket',
  description: 'Set up the private ticket panel',
  usage: 'ticket setup',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message, args, client) {
    if (!args.length || args[0]?.toLowerCase() === 'help') {
      return help(message, client, args[1] || 'ticket');
    }
    if (args.length !== 1 || args[0].toLowerCase() !== 'setup') {
      return help(message, client, 'setup');
    }
    return setupTickets(message);
  },
};
