const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');

module.exports = {
  name: 'avatar',
  aliases: ['av'],
  description: 'Show a user avatar',
  usage: 'avatar [user]',
  async execute(message, args) {
    const user = (await resolveUser(message, args[0])) || message.author;
    return message.reply({
      embeds: [embeds.custom().setTitle(`${user.username}'s Avatar`).setImage(user.displayAvatarURL({ size: 1024 }))],
    });
  },
};