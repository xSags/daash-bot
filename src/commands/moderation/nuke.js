const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ComponentType,
} = require('discord.js');
const db = require('../../utils/db');
const { notice } = require('../../utils/presentation');
const { recordCommand } = require('../../utils/antinukeEngine');
const embeds = require('../../utils/embeds');
const { canManageAntinuke } = require('../../utils/perms');

module.exports = {
  name: 'nuke',
  description: 'Recreate this channel and permanently delete its messages',
  usage: 'nuke',
  async execute(message) {
    if (!canManageAntinuke(message.guild, message.author.id)) {
      return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can use this.')] });
    }
    if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(message.channel.type)) {
      return message.reply(notice(message, 'Only text and announcement channels can be recreated.', { warning: true }));
    }
    const voice = db.global().vc[message.guild.id];
    if (voice && [voice.panel, voice.join, ...Object.keys(voice.temp || {})].includes(message.channel.id)) {
      return message.reply(notice(message, 'VoiceMaster channels cannot be nuked.', { warning: true }));
    }
    const prompt = notice(message, 'Are you sure you want to **nuke** this channel?', { warning: true });
    prompt.components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('nuke_approve').setLabel('Approve').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('nuke_decline').setLabel('Decline').setStyle(ButtonStyle.Danger),
    ));
    const sent = await message.reply(prompt);
    const collector = sent.createMessageComponentCollector({
      componentType: ComponentType.Button,
      time: 30_000,
      filter: (component) => ['nuke_approve', 'nuke_decline'].includes(component.customId),
    });
    collector.on('collect', async (interaction) => {
      try {
        if (interaction.user.id !== message.author.id
            || !canManageAntinuke(message.guild, interaction.user.id)) {
          return await interaction.reply({ content: 'You cannot confirm this action.', ephemeral: true });
        }
        collector.stop('answered');
        if (interaction.customId === 'nuke_decline') {
          return await interaction.update(notice(message, 'Channel nuke cancelled.'));
        }
        if (interaction.customId !== 'nuke_approve') return;
        await interaction.deferUpdate();
        const replacement = await message.channel.clone({ reason: `Nuked by ${message.author.tag}` });
        await recordCommand(message, 'channel');
        try {
          await message.channel.delete(`Nuked by ${message.author.tag}`);
        } catch (error) {
          console.error('Could not delete original channel:', error);
          try {
            await replacement.delete('Rollback failed channel nuke');
          } catch (rollbackError) {
            console.error('Could not remove replacement channel:', rollbackError);
            return await sent.edit(notice(message, `Nuke failed. The original remains; remove the extra channel <#${replacement.id}> manually.`, { warning: true }));
          }
          return await sent.edit(notice(message, 'Nuke failed; the original channel was not deleted.', { warning: true }));
        }
        const cfg = db.guild(message.guild.id);
        let changed = false;
        if (cfg.logChannel === message.channel.id) {
          cfg.logChannel = replacement.id;
          changed = true;
        }
        if (cfg.welcome?.channel === message.channel.id) {
          cfg.welcome.channel = replacement.id;
          changed = true;
        }
        if (cfg.welcomeChannels?.[message.channel.id]) {
          cfg.welcomeChannels[replacement.id] = cfg.welcomeChannels[message.channel.id];
          delete cfg.welcomeChannels[message.channel.id];
          changed = true;
        }
        if (changed) db.save();
        await recordCommand(message, 'channel');
      } catch (error) {
        console.error('Channel nuke failed:', error);
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content: 'Nuke could not be completed. Check the bot logs.', ephemeral: true })
            .catch((replyError) => console.error('Could not report nuke failure:', replyError));
        } else {
          await interaction.reply({ content: 'Nuke could not be completed. Check the bot logs.', ephemeral: true })
            .catch((replyError) => console.error('Could not report nuke failure:', replyError));
        }
      }
    });
    collector.on('end', async (_, reason) => {
      if (reason !== 'answered') {
        await sent.edit(notice(message, 'Channel nuke cancelled.')).catch((error) => console.error('Could not expire nuke confirmation:', error));
      }
    });
  },
};
