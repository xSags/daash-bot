const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { container } = require('../../utils/presentation');
const { escapeMarkdown } = require('discord.js');

module.exports = {
  name: 'names',
  description: 'Show recorded username and nickname history',
  usage: 'names [user]',
  async execute(message, args) {
    const user = args[0] ? await resolveUser(message, args[0]) : message.author;
    if (!user) return message.reply({ embeds: [embeds.error('User not found.')] });
    const history = db.guild(message.guild.id).nameHistory?.[user.id];
    const format = (entries) => entries?.length ? entries.map((item) => escapeMarkdown(item)).join(', ').slice(0, 1700) : 'None recorded';
    return message.reply(container(`## Name history: ${escapeMarkdown(user.username)}\n\n**Usernames:** ${format(history?.usernames)}\n\n**Nicknames:** ${format(history?.nicknames)}\n\n-# Only changes observed by the bot are recorded.`));
  },
};
