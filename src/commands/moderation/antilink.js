const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { commandHelp } = require('../../utils/presentation');

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: antilink',
    description: 'Delete messages containing links, with exemptions shared with antiping.',
    permission: 'Server Owner',
    aliases: 'n/a',
    syntax: `${client.prefix}antilink <on|off|status>`,
    example: `${client.prefix}antilink on`,
    module: 'moderation',
  }));
}

module.exports = {
  name: 'antilink',
  description: 'Configure link filtering',
  usage: 'antilink <on|off|status>',
  async execute(message, args, client) {
    if (message.author.id !== message.guild.ownerId) {
      return message.reply({ embeds: [embeds.error('Only the server owner can configure antilink.')] });
    }

    const config = db.guild(message.guild.id).antilink;
    const state = args[0]?.toLowerCase();
    if (state === 'on' || state === 'enable') {
      config.enabled = true;
      db.save();
      return message.reply({ embeds: [embeds.success('Antilink is enabled. Messages containing links will be deleted.')] });
    }
    if (state === 'off' || state === 'disable') {
      config.enabled = false;
      db.save();
      return message.reply({ embeds: [embeds.success('Antilink is disabled.')] });
    }
    if (state === 'status') {
      return message.reply({ embeds: [embeds.info(`Antilink is **${config.enabled ? 'enabled' : 'disabled'}**. Shared antiping/antilink whitelist: **${db.guild(message.guild.id).antiping.whitelist.length}**.`)] });
    }
    return help(message, client);
  },
};
