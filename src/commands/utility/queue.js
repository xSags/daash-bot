const embeds = require('../../utils/embeds');
const { memberQueue, trim } = require('../../utils/music');

module.exports = {
  name: 'queue',
  aliases: ['q'],
  description: 'Show the current music queue',
  usage: 'queue',
  async execute(message, args, client) {
    const context = memberQueue(message, client);
    if (context.embed) return message.reply({ embeds: [context.embed] });
    const songs = context.queue.songs;
    const upcoming = songs.slice(1, 11).map((song, index) =>
      `**${index + 1}.** ${trim(song.name || 'Unknown track', 100)} — \`${song.formattedDuration}\``);
    const remaining = songs.length - 11;
    if (remaining > 0) upcoming.push(`*...and ${remaining} more track${remaining === 1 ? '' : 's'}*`);
    const embed = embeds.custom()
      .setTitle('Music queue')
      .addFields({
        name: 'Now playing',
        value: `${trim(songs[0].name || 'Unknown track', 200)} — \`${songs[0].formattedDuration}\``,
      });
    if (upcoming.length) embed.addFields({ name: 'Up next', value: upcoming.join('\n') });
    else embed.setDescription('No more tracks are queued.');
    embed.setFooter({ text: `${songs.length} track${songs.length === 1 ? '' : 's'} • Volume ${context.queue.volume}%` });
    return message.reply({ embeds: [embed] });
  },
};
