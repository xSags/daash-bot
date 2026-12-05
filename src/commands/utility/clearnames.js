const db = require('../../utils/db');
const { notice } = require('../../utils/presentation');

module.exports = {
  name: 'clearnames',
  description: 'Clear your recorded name history for this server',
  usage: 'clearnames',
  async execute(message) {
    const history = db.guild(message.guild.id).nameHistory;
    if (history) {
      delete history[message.author.id];
      db.save();
    }
    return message.reply(notice(message, 'Reset your **nickname** and **username** history', { success: true }));
  },
};
