const embeds = require('../../utils/embeds');
const db = require('../../utils/db');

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
      return message.reply({
        embeds: [embeds.custom().setTitle(`${c.category} Command: ${c.name}`)
          .setDescription(c.description || 'No description')
          .addFields(
            { name: 'Aliases', value: c.aliases?.join(', ') || 'None' },
            { name: 'Syntax', value: `\`${p}${c.usage || c.name}\`` },
            { name: 'Example', value: `\`${p}${c.usage || c.name}\`` },
          )],
      });
    }
    return message.reply({
      content: `<@${message.author.id}>: ***join the discord server*** @ https://discord.gg/daash`,
      allowedMentions: { parse: [], users: [message.author.id] },
    });
  },
};