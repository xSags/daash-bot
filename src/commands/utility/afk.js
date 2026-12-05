const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { displayReason } = require('../../utils/afk');

module.exports = {
  name: 'afk',
  description: 'Set an AFK status until your next message',
  usage: 'afk [reason]',
  async execute(message, args) {
    const reason = args.join(' ').trim() || 'AFK';
    if (reason.length > 250) return message.reply({ embeds: [embeds.error('The AFK reason must be at most 250 characters.')] });
    const cfg = db.guild(message.guild.id);
    cfg.afk ||= {};
    const previous = cfg.afk[message.author.id];
    cfg.afk[message.author.id] = { reason, since: Date.now() };
    try {
      db.save();
    } catch (error) {
      if (previous) cfg.afk[message.author.id] = previous;
      else delete cfg.afk[message.author.id];
      throw error;
    }
    return message.reply({
      embeds: [embeds.info(`✅ <@${message.author.id}>: You're now AFK with the status: **${displayReason(reason)}**`)],
      allowedMentions: { parse: [] },
    });
  },
};
