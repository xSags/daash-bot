const { PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { commandHelp } = require('../../utils/presentation');

module.exports = {
  name: 'play',
  aliases: ['p'],
  description: 'Play a Spotify link or search for a song',
  usage: 'play <Spotify link or search text>',
  async execute(message, args, client) {
    const query = args.join(' ').trim();
    if (!query) {
      return message.reply(commandHelp({
        title: 'Command: play',
        description: 'Queue a track',
        aliases: 'p',
        syntax: `${client.prefix}play (next) (query)`,
        example: `${client.prefix}play Star Boy - XTC`,
        module: 'music',
      }));
    }
    const voiceChannel = message.member?.voice?.channel;
    if (!voiceChannel) {
      return message.reply({ embeds: [embeds.error('Join a voice channel before playing music.')] });
    }
    const queue = client.distube.getQueue(message.guild.id);
    if (queue?.voiceChannel && queue.voiceChannel.id !== voiceChannel.id) {
      return message.reply({ embeds: [embeds.error('Join my voice channel before adding more music.')] });
    }
    const permissions = voiceChannel.permissionsFor(message.guild.members.me);
    if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      return message.reply({ embeds: [embeds.error('I need View Channel, Connect, and Speak permissions in your voice channel.')] });
    }

    try {
      await client.distube.play(voiceChannel, query, {
        member: message.member,
        textChannel: message.channel,
      });
    } catch (error) {
      console.error(`Could not play music in guild ${message.guild.id}:`, error);
      await message.reply({
        embeds: [embeds.error('I could not find or play that track. Check the link or try different search text.')],
      });
    }
  },
};
