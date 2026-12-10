const {
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
} = require('discord.js');
const { commandHelp } = require('../../utils/presentation');

const JAIL_CONFIG = {
  emoji: '<a:daash_loading:1580533938894409840>',
  roleName: 'Jailed',
  jailChannel: 'jail',
  logChannel: 'jail-log',
};

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: setup',
    description: 'Configure the moderation jail role, jail channel, and jail logs.',
    permission: 'Administrator',
    aliases: 'n/a',
    syntax: `${client.prefix}setup`,
    example: `${client.prefix}setup`,
    module: 'moderation',
  }));
}

module.exports = {
  name: 'setup',
  description: 'Configure the moderation jail system',
  usage: 'setup',
  permissions: PermissionFlagsBits.Administrator,
  async execute(message, args, client) {
    if (args.length) return help(message, client);

    const guild = message.guild;
    const mention = `<@${message.author.id}>`;
    const status = await message.channel.send({
      content: `${JAIL_CONFIG.emoji} ${mention}: Working moderation setup...`,
      allowedMentions: { users: [message.author.id] },
    });

    try {
      let jailedRole = guild.roles.cache.find(
        (role) => role.name.toLowerCase() === JAIL_CONFIG.roleName.toLowerCase(),
      );

      if (!jailedRole) {
        jailedRole = await guild.roles.create({
          name: JAIL_CONFIG.roleName,
          color: '#5865F2',
          hoist: false,
          mentionable: false,
          reason: 'Daash Jail System Setup',
        });
      }

      let jail = guild.channels.cache.find(
        (channel) =>
          channel.name === JAIL_CONFIG.jailChannel &&
          channel.type === ChannelType.GuildText,
      );

      const jailOverwrites = [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel],
        },
        {
          id: jailedRole.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
          deny: [
            PermissionFlagsBits.ManageMessages,
            PermissionFlagsBits.ManageChannels,
          ],
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageMessages,
          ],
        },
      ];

      if (!jail) {
        jail = await guild.channels.create({
          name: JAIL_CONFIG.jailChannel,
          type: ChannelType.GuildText,
          permissionOverwrites: jailOverwrites,
          reason: 'Daash Jail System Setup',
        });
      } else {
        await jail.permissionOverwrites.set(jailOverwrites, 'Daash Jail System Setup');
      }

      let jailLog = guild.channels.cache.find(
        (channel) =>
          channel.name === JAIL_CONFIG.logChannel &&
          channel.type === ChannelType.GuildText,
      );

      const logOverwrites = [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.ViewChannel],
        },
        {
          id: client.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.EmbedLinks,
          ],
        },
      ];

      if (!jailLog) {
        jailLog = await guild.channels.create({
          name: JAIL_CONFIG.logChannel,
          type: ChannelType.GuildText,
          permissionOverwrites: logOverwrites,
          reason: 'Daash Jail Logs Setup',
        });
      } else {
        await jailLog.permissionOverwrites.set(logOverwrites, 'Daash Jail Logs Setup');
      }

      const welcome = new EmbedBuilder()
        .setColor('#5865F2')
        .setTitle('Daash Jail System')
        .setDescription(
          'The jail system is now configured.\n\n' +
          `**Jailed Role:** ${jailedRole}\n` +
          `**Jail Channel:** ${jail}\n` +
          `**Jail Logs:** ${jailLog}\n\n` +
          'Jailed members can access the jail channel.',
        )
        .setFooter({ text: 'Daash Security System' })
        .setTimestamp();

      await jail.send({ embeds: [welcome] });
      await status.edit({
        content: `✅ ${mention}: **Moderation system setup has been completed successfully.**`,
        allowedMentions: { users: [message.author.id] },
      });
    } catch (error) {
      console.error('[DAASH SETUP ERROR]', error);
      await status.edit({
        content: `❌ ${mention}: **Moderation system setup failed.** Check bot permissions.`,
        allowedMentions: { users: [message.author.id] },
      });
    }
  },
};
