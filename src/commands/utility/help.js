const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { commandHelp } = require('../../utils/presentation');

module.exports = {
  name: 'help',
  aliases: ['h', 'commands'],
  description: 'Show help links or command details',
  usage: 'help [command]',
  async execute(message, args, client) {
    const p = client.prefix;
    if (args[0]) {
      const name = args[0].toLowerCase();
      const aliases = db.guild(message.guild.id).aliases;
      const c = client.commands.get(name) || client.commands.get(client.aliases.get(name)) ||
        client.commands.get(aliases && Object.hasOwn(aliases, name) ? aliases[name] : undefined);
      if (!c) return message.reply({ embeds: [embeds.error('Command not found.')] });
      return message.reply(commandHelp({
        title: `Command: ${c.name}`,
        description: c.description || 'No description',
        permission: c.permissions ? '⚠️ Permission required' : undefined,
        aliases: c.aliases?.map((alias) => `\`${alias}\``).join(', '),
        syntax: `${p}${c.usage || c.name}`,
        example: `${p}${c.usage || c.name}`,
        module: c.category || 'utility',
      }));
    }
    return message.reply({
      content: `<@${message.author.id}>: ***join the discord server*** @ https://discord.gg/daash`,
      allowedMentions: { parse: [], users: [message.author.id] },
    });
  },
};