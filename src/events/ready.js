const { registerSlashCommands } = require('../utils/slash');
const { initializePanels, loadEmojis } = require('../utils/voiceMaster');
const { loadInstagramEmoji } = require('../utils/instagramEmoji');
const { loadTikTokEmoji } = require('../utils/tiktokEmoji');
const { startTikTokPoller } = require('../utils/tiktokPoller');
const { startAuthorizationPoller } = require('../utils/lastfm');
const { initializeTicketPanels } = require('../utils/tickets');

module.exports = {
  name: 'clientReady',
  once: true,
  async execute(client) {
    console.log(`Connected as ${client.user.tag}`);
    client.user.setPresence({ activities: [] });
    await loadEmojis(client).catch((error) => {
      console.error('Could not load VoiceMaster emojis:', error);
    });
    await loadInstagramEmoji(client).catch((error) => {
      console.error('Could not load Instagram emoji:', error);
    });
    await loadTikTokEmoji(client).catch((error) => {
      console.error('Could not load TikTok emoji:', error);
    });
    startTikTokPoller(client);
    if (process.env.DISABLE_LASTFM?.toLowerCase() !== 'true') {
      startAuthorizationPoller(client);
    }
    await initializePanels(client).catch((error) => {
      console.error('Could not initialize VoiceMaster panels:', error);
    });
    await initializeTicketPanels(client).catch((error) => {
      console.error('Could not initialize ticket panels:', error);
    });
    await registerSlashCommands(client).catch((error) => {
      console.error('Could not register slash commands:', error);
    });
  },
};