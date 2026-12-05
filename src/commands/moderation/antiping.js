const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { commandHelp } = require('../../utils/presentation');

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: antiping',
    description: 'Delete unauthorized @everyone and @here pings, choose a punishment, and share exemptions with antilink.',
    permission: 'Server Owner',
    aliases: 'n/a',
    syntax: `${client.prefix}antiping <on|off|status|action|duration|nickname> [value]`,
    example: `${client.prefix}antiping action timeout`,
    module: 'moderation',
  }));
}

module.exports = {
  name: 'antiping',
  description: 'Configure protection against unauthorized everyone and here pings',
  usage: 'antiping [on|off|status]',
  async execute(message, args, client) {
    if (message.author.id !== message.guild.ownerId) {
      return message.reply({ embeds: [embeds.error('Only the server owner can configure antiping.')] });
    }

    const config = db.guild(message.guild.id).antiping;
    const state = args[0]?.toLowerCase();
    if (!state || state === 'on' || state === 'enable') {
      config.enabled = true;
      db.save();
      return message.reply({ embeds: [embeds.success(`Antiping is enabled. Unauthorized @everyone and @here messages will be deleted; punishment: ${config.action}.`)] });
    }
    if (state === 'off' || state === 'disable') {
      config.enabled = false;
      db.save();
      return message.reply({ embeds: [embeds.success('Antiping is disabled.')] });
    }
    if (state === 'status') {
      return message.reply({
        embeds: [embeds.info(`Antiping is **${config.enabled ? 'enabled' : 'disabled'}**. Punishment: **${config.action}**${config.action === 'timeout' ? ` (${config.timeoutMinutes} minutes)` : ''}. Shared antiping/antilink whitelist: **${config.whitelist.length}**.`)],
      });
    }
    if (state === 'action') {
      const action = args[1]?.toLowerCase();
      if (!['nickname', 'kick', 'timeout'].includes(action)) return help(message, client);
      config.action = action;
      db.save();
      return message.reply({ embeds: [embeds.success(`Antiping punishment set to ${action}.`)] });
    }
    if (state === 'duration') {
      const minutes = Number(args[1]);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 40320) return help(message, client);
      config.timeoutMinutes = minutes;
      db.save();
      return message.reply({ embeds: [embeds.success(`Antiping timeout duration set to ${minutes} minute(s).`)] });
    }
    if (state === 'nickname') {
      const nickname = args.slice(1).join(' ').trim();
      if (!nickname || nickname.length > 32) return help(message, client);
      config.nickname = nickname;
      db.save();
      return message.reply({ embeds: [embeds.success('Antiping nickname updated.')] });
    }
    return help(message, client);
  },
};
