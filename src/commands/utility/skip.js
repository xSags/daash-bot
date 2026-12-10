const { skipSong } = require('../../utils/music');

module.exports = {
  name: 'skip',
  description: 'Skip the current track',
  usage: 'skip',
  async execute(message, args, client) {
    if (!message.isSlash) await message.react('⏭️').catch(() => {});
    return skipSong(message, client);
  },
};
