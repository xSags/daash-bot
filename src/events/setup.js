const {
  ChannelType,
  EmbedBuilder,
  AuditLogEvent,
} = require('discord.js');

const JAIL_LOG_CHANNEL = 'jail-log';

module.exports = {
  name: 'guildMemberUpdate',
  async execute(client, oldMember, newMember) {
    try {
      const jailedRole = newMember.guild.roles.cache.find(
        (role) => role.name.toLowerCase() === 'jailed',
      );

      if (!jailedRole) return;

      const wasJailed = oldMember.roles.cache.has(jailedRole.id);
      const isJailed = newMember.roles.cache.has(jailedRole.id);
      if (wasJailed === isJailed) return;

      const jailLog = newMember.guild.channels.cache.find(
        (channel) =>
          channel.name === JAIL_LOG_CHANNEL &&
          channel.type === ChannelType.GuildText,
      );
      if (!jailLog) return;

      let moderator = 'Unknown';
      try {
        const auditLogs = await newMember.guild.fetchAuditLogs({
          type: AuditLogEvent.MemberRoleUpdate,
          limit: 10,
        });
        const entry = auditLogs.entries.find((log) => {
          if (log.target?.id !== newMember.id) return false;
          if (Date.now() - log.createdTimestamp > 15_000) return false;
          return log.changes?.some((change) =>
            ['$add', '$remove'].includes(change.key),
          );
        });

        if (entry?.executor) moderator = `<@${entry.executor.id}>`;
      } catch (error) {
        console.log('[DAASH AUDIT LOG]', error.message);
      }

      const logEmbed = new EmbedBuilder()
        .setColor(isJailed ? '#E74C3C' : '#2ECC71')
        .setTitle(isJailed ? '🔒 Member Jailed' : '🔓 Member Released')
        .setThumbnail(newMember.user.displayAvatarURL())
        .addFields(
          {
            name: 'Member',
            value: `${newMember.user.tag}\n${newMember.id}`,
          },
          {
            name: 'Action',
            value: isJailed ? 'Jailed' : 'Unjailed',
            inline: true,
          },
          {
            name: 'Moderator',
            value: moderator,
            inline: true,
          },
        )
        .setFooter({ text: 'Daash Jail Logs' })
        .setTimestamp();

      await jailLog.send({
        embeds: [logEmbed],
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      console.error('[DAASH JAIL LOG ERROR]', error);
    }
  },
};
