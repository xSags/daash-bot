const db = require('../utils/db');
const { configurations, sendWelcome } = require('../utils/welcome');

module.exports = {
  name: 'guildMemberAdd',
  async execute(client, member) {
    const cfg = db.guild(member.guild.id);
    if (cfg.hardbans?.[member.id]) return;
    if (cfg.autoTag.channel) {
      const channel = member.guild.channels.cache.get(cfg.autoTag.channel);
      if (!channel?.isTextBased()) {
        console.error(`Auto-tag channel ${cfg.autoTag.channel} is unavailable in ${member.guild.id}.`);
      } else {
        try {
          const sent = await channel.send({
            content: `Welcome <@${member.id}>!`,
            allowedMentions: { parse: [], users: [member.id] },
          });
          await sent.delete();
        } catch (error) {
          console.error(`Could not send or delete auto tag in ${member.guild.id}, channel ${cfg.autoTag.channel}:`, error);
        }
      }
    }
    for (const [channelId, config] of Object.entries(configurations(cfg))) {
      const channel = member.guild.channels.cache.get(channelId);
      if (!channel?.isTextBased()) {
        console.error(`Welcome channel ${channelId} is unavailable in ${member.guild.id}.`);
        continue;
      }
      try {
        await sendWelcome(channel, member, config);
      } catch (error) {
        console.error(`Could not send welcome message in ${member.guild.id}, channel ${channelId}:`, error);
      }
    }
  },
};
