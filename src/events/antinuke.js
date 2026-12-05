const { handleAudit } = require('../utils/antinukeEngine');

module.exports = {
  name: 'guildAuditLogEntryCreate',
  async execute(client, entry, guild) {
    try {
      await handleAudit(client, entry, guild);
    } catch (error) {
      console.error('Antinuke audit processing failed:', error);
    }
  },
};
