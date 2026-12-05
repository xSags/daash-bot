const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder, MessageFlags,
  PermissionFlagsBits, TextDisplayBuilder,
} = require('discord.js');
const db = require('./db');
const embeds = require('./embeds');
const { recordCommand } = require('./antinukeEngine');

const locks = new Set();
const openIds = new Set(['ticket_open', 'ticket_question', 'ticket_other']);

function panelPayload() {
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      'If you are interested in purchasing a **Premium** service of your choice, open a ticket to buy it or to transfer a service you have already purchased.\n\n' +
      '**All payment elements and prices when creating a ticket**',
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_open').setLabel('Open').setEmoji('🎫').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('ticket_question').setLabel('Question').setEmoji('🔀').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ticket_other').setLabel('Other').setEmoji('📎').setStyle(ButtonStyle.Secondary),
    ));
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [box],
    allowedMentions: { parse: [] },
  };
}

async function initializeTicketPanels(client) {
  let updated = 0;
  for (const guild of client.guilds.cache.values()) {
    const tickets = db.guild(guild.id).tickets;
    if (!tickets?.panel || !tickets.panelMessage || tickets.panelVersion === 2) continue;
    try {
      const channel = await guild.channels.fetch(tickets.panel);
      if (!channel || channel.type !== ChannelType.GuildText) throw new Error('Configured ticket panel channel is unavailable.');
      const panel = await channel.messages.fetch(tickets.panelMessage);
      if (panel.author.id !== client.user.id) throw new Error('Configured ticket panel was not sent by this bot.');
      await panel.edit({ ...panelPayload(), content: null, embeds: [] });
      tickets.panelVersion = 2;
      db.save();
      updated++;
    } catch (error) {
      console.error(`Could not update ticket panel in guild ${guild.id}:`, error);
    }
  }
  if (updated) console.log(`Updated ${updated} ticket panel(s).`);
}

function ticketPayload(userId, kind) {
  return {
    embeds: [embeds.custom().setTitle('Ticket').setDescription(`<@${userId}> opened a **${kind}** ticket. An administrator will assist you here.`)],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('ticket_close').setLabel('Close ticket').setStyle(ButtonStyle.Danger),
    )],
    allowedMentions: { parse: [] },
  };
}

async function setupTickets(message) {
  const key = `setup:${message.guild.id}`;
  if (locks.has(key)) return message.reply({ embeds: [embeds.warn('Ticket setup is already in progress.')] });
  locks.add(key);
  try {
    const cfg = db.guild(message.guild.id);
    cfg.tickets ||= { open: {} };
    const tickets = cfg.tickets;
    tickets.open ||= {};
    if (tickets.panelMessage) return message.reply({ embeds: [embeds.warn('Tickets are already set up in this server.')] });
    if (!tickets.category) {
      const category = await message.guild.channels.create({ name: 'tickets', type: ChannelType.GuildCategory });
      tickets.category = category.id;
      db.save();
      await recordCommand(message, 'channel');
    }
    if (!tickets.panel) {
      const panel = await message.guild.channels.create({
        name: 'open-ticket',
        type: ChannelType.GuildText,
        parent: tickets.category,
        permissionOverwrites: [
          { id: message.guild.id, deny: [PermissionFlagsBits.SendMessages] },
          { id: message.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        ],
      });
      tickets.panel = panel.id;
      db.save();
      await recordCommand(message, 'channel');
    }
    const panel = await message.guild.channels.fetch(tickets.panel);
    if (!panel || panel.type !== ChannelType.GuildText || panel.parentId !== tickets.category) {
      throw new Error('Configured ticket panel is unavailable or not in the ticket category.');
    }
    const sent = await panel.send(panelPayload());
    tickets.panelMessage = sent.id;
    tickets.panelVersion = 2;
    db.save();
    return message.reply({ embeds: [embeds.success(`Ticket panel created in <#${panel.id}>.`)], allowedMentions: { parse: [] } });
  } finally {
    locks.delete(key);
  }
}

async function openTicket(interaction, tickets, kind) {
  const userId = interaction.user.id;
  const guild = interaction.guild;
  let existing = tickets.open[userId];
  if (existing) {
    let channel;
    try {
      channel = await guild.channels.fetch(existing.channel);
    } catch (error) {
      if (error.code !== 10003) throw error;
    }
    if (channel) {
      if (!existing.ready) {
        await channel.send(ticketPayload(userId, existing.kind));
        existing.ready = true;
        db.save();
      }
      return interaction.editReply({ content: `Your ticket is <#${channel.id}>.`, allowedMentions: { parse: [] } });
    }
    delete tickets.open[userId];
    db.save();
  }
  const username = interaction.user.username.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 70) || 'user';
  const channel = await guild.channels.create({
    name: `ticket-${username}`,
    type: ChannelType.GuildText,
    parent: tickets.category,
    permissionOverwrites: [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: userId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
      { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
    ],
  });
  existing = { channel: channel.id, kind, ready: false };
  tickets.open[userId] = existing;
  db.save();
  await channel.send(ticketPayload(userId, kind));
  existing.ready = true;
  db.save();
  return interaction.editReply({ content: `Your ticket is <#${channel.id}>.`, allowedMentions: { parse: [] } });
}

async function closeTicket(interaction, tickets) {
  const ownerId = Object.keys(tickets.open).find((id) => tickets.open[id].channel === interaction.channel.id);
  if (!ownerId) return interaction.editReply({ content: 'This ticket is already closed or is not managed by the bot.' });
  if (interaction.user.id !== ownerId && !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
    return interaction.editReply({ content: 'Only the ticket creator or an administrator can close this ticket.' });
  }
  await interaction.channel.permissionOverwrites.edit(ownerId, { ViewChannel: false });
  await interaction.channel.setName('ticket-close');
  delete tickets.open[ownerId];
  db.save();
  return interaction.editReply({ content: 'Ticket closed.' });
}

async function handleInteraction(interaction) {
  if (!interaction.guild || !interaction.isButton() ||
      (!openIds.has(interaction.customId) && interaction.customId !== 'ticket_close')) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const tickets = db.guild(interaction.guild.id).tickets;
  if (!tickets?.category || !tickets?.open) return interaction.editReply({ content: 'Tickets have not been set up.' });
  if (openIds.has(interaction.customId) &&
      (interaction.channel.id !== tickets.panel || interaction.message.id !== tickets.panelMessage)) {
    return interaction.editReply({ content: 'This ticket panel is no longer active.' });
  }
  const ownerId = interaction.customId === 'ticket_close'
    ? Object.keys(tickets.open).find((id) => tickets.open[id].channel === interaction.channel.id)
    : interaction.user.id;
  const key = `${interaction.guild.id}:${ownerId || interaction.channel.id}`;
  if (locks.has(key)) return interaction.editReply({ content: 'A ticket operation is already in progress. Try again shortly.' });
  locks.add(key);
  try {
    if (interaction.customId === 'ticket_close') return await closeTicket(interaction, tickets);
    return await openTicket(interaction, tickets, interaction.customId.slice('ticket_'.length));
  } finally {
    locks.delete(key);
  }
}

module.exports = { handleInteraction, initializeTicketPanels, panelPayload, setupTickets };
