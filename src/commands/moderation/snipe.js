const { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, escapeMarkdown } = require('discord.js');
const { list } = require('../../utils/deletedMessages');
const { notice, container } = require('../../utils/presentation');

module.exports = {
  name: 'snipe',
  aliases: ['s'],
  description: 'View recently deleted messages in this channel',
  usage: 'snipe',
  permissions: PermissionFlagsBits.ManageMessages,
  async execute(message) {
    const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages];
    if (!message.channel.permissionsFor(message.member)?.has(required)) {
      return message.reply(notice(message, 'You need permission to view, read and manage messages in this channel.'));
    }
    const entries = list(message.guild.id, message.channel.id);
    if (!entries.length) return message.reply(notice(message, 'No **deleted messages** found in the past **2 hours**!'));
    let index = 0;
    const payload = () => {
      const entry = entries[index];
      const result = container(`**${escapeMarkdown(entry.author)}**\n\n${entry.content}\n\n-# Deleted <t:${Math.floor(entry.deletedAt / 1000)}:R> • ${index + 1}/${entries.length} messages`);
      result.components[0].addActionRowComponents(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('snipe_prev').setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(index === 0),
        new ButtonBuilder().setCustomId('snipe_next').setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(index === entries.length - 1),
        new ButtonBuilder().setCustomId('snipe_order').setLabel('Reverse').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId('snipe_close').setLabel('Close').setStyle(ButtonStyle.Danger),
      ));
      return result;
    };
    const sent = await message.reply(payload());
    const collector = sent.createMessageComponentCollector({ time: 120_000 });
    collector.on('collect', async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        return interaction.reply({ content: 'You cannot control this message.', ephemeral: true });
      }
      let member;
      try {
        member = await message.guild.members.fetch({ user: interaction.user.id, force: true });
      } catch (error) {
        console.error('Could not verify snipe permissions:', error);
        return interaction.reply({ content: 'Could not verify your permissions.', ephemeral: true });
      }
      if (!message.channel.permissionsFor(member)?.has(required)) {
        return interaction.reply({ content: 'You cannot control this message.', ephemeral: true });
      }
      if (interaction.customId === 'snipe_close') {
        await interaction.deferUpdate();
        collector.stop('closed');
        return sent.delete();
      }
      if (interaction.customId === 'snipe_prev') index--;
      if (interaction.customId === 'snipe_next') index++;
      if (interaction.customId === 'snipe_order') {
        entries.reverse();
        index = entries.length - 1 - index;
      }
      index = Math.max(0, Math.min(entries.length - 1, index));
      await interaction.update(payload());
    });
    collector.on('end', async (_, reason) => {
      if (reason !== 'closed') {
        const result = container(`**${escapeMarkdown(entries[index].author)}**\n\n${entries[index].content}\n\n-# Deleted <t:${Math.floor(entries[index].deletedAt / 1000)}:R> • ${index + 1}/${entries.length} messages`);
        await sent.edit(result).catch((error) => console.error('Could not expire snipe controls:', error));
      }
    });
  },
};
