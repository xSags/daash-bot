const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SectionBuilder,
  SeparatorBuilder,
  ThumbnailBuilder,
  TextDisplayBuilder,
  UserSelectMenuBuilder,
} = require('discord.js');
const path = require('path');
const db = require('./db');

const P = PermissionFlagsBits;
const controls = [
  ['lock', '🔒', 'Lock', 'the voice channel', 'vm2_lock'],
  ['unlock', '🔓', 'Unlock', 'the voice channel', 'vm2_unlock'],
  ['ghost', '👁️', 'Ghost', 'the voice channel', 'vm2_eye'],
  ['reveal', '👁️', 'Reveal', 'the voice channel', 'vm2_eye'],
  ['claim', '🎙️', 'Claim', 'the voice channel', 'vm2_claim'],
  ['disconnect', '🔌', 'Disconnect', 'a member', 'vm2_disconnect'],
  ['music', '🎵', 'Toggle', 'music mode', 'vm2_music'],
  ['info', 'ℹ️', 'View', 'channel information', 'vm2_info'],
  ['inc', '➕', 'Increase', 'the user limit', 'vm2_inc'],
  ['dec', '➖', 'Decrease', 'the user limit', 'vm2_dec'],
];

const emojiMap = new Map();
const emojiFiles = {
  vm2_lock: 'vm_lock.png',
  vm2_unlock: 'vm_unlock.png',
  vm2_eye: 'vm_ghost.png',
  vm2_claim: 'vm_reveal.png',
  vm2_disconnect: 'vm_claim.png',
  vm2_music: 'vm_disconnect.png',
  vm2_info: 'vm_music.png',
  vm2_inc: 'vm_info.png',
  vm2_dec: 'vm_inc.png',
  vm2_interface: 'vm_interface.png',
};

async function loadEmojis(client) {
  const existing = await client.application.emojis.fetch();
  for (const [name, file] of Object.entries(emojiFiles)) {
    let emoji = existing.find((item) => item.name === name);
    if (!emoji) {
      emoji = await client.application.emojis.create({
        attachment: path.join(__dirname, '..', 'emojis', file),
        name,
      });
    }
    emojiMap.set(name, emoji);
  }
}

const emoji = (key, fallback) => {
  const custom = emojiMap.get(key);
  return custom ? `<:${custom.name}:${custom.id}>` : fallback;
};

const response = (title, description) =>
  new EmbedBuilder().setColor(0x2b2d31).setTitle(title).setDescription(description);

const button = ([id, fallback, , , customName]) => {
  const custom = emojiMap.get(customName);
  return new ButtonBuilder()
    .setCustomId(`vm_${id}`)
    .setEmoji(custom ? { id: custom.id, name: custom.name } : fallback)
    .setStyle(ButtonStyle.Secondary);
};

const interfaceButtons = () => [
  new ActionRowBuilder().addComponents(controls.slice(0, 5).map(button)),
  new ActionRowBuilder().addComponents(controls.slice(5).map(button)),
];

const interfaceHeader = () => {
  const section = new SectionBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      '### VoiceMaster Interface',
      '-# Use the buttons below to control your voice channel.',
    ].join('\n')),
  );
  const icon = emojiMap.get('vm2_interface');
  if (icon) {
    section.setThumbnailAccessory(
      new ThumbnailBuilder().setURL(`https://cdn.discordapp.com/emojis/${icon.id}.png`),
    );
  }
  return section;
};

const interfacePayload = () => {
  const usage = [
    '**Button Usage**',
    ...controls.map(([, fallback, action, detail, customName]) =>
      `${emoji(customName, fallback)} — [\`${action}\`](https://discord.gg/zkVvHU59dr) ${detail}`),
  ].join('\n');
  const container = new ContainerBuilder()
    .addSectionComponents(interfaceHeader())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(usage))
    .addSeparatorComponents(new SeparatorBuilder())
    .addActionRowComponents(...interfaceButtons());

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2,
  };
};

const ephemeral = (embed) => ({ embeds: [embed], flags: MessageFlags.Ephemeral });

async function handleInteraction(interaction) {
  if (!interaction.guild || !(interaction.isButton() || interaction.isUserSelectMenu())) return false;
  if (!interaction.customId.startsWith('vm_')) return false;

  const cfg = db.global().vc[interaction.guild.id];
  const channel = interaction.member.voice?.channel;
  if (!cfg || cfg.resetting || !channel || !cfg.temp?.[channel.id]) {
    await interaction.reply(ephemeral(response('Unavailable', 'Join your temporary voice channel first.')));
    return true;
  }

  const ownerId = cfg.temp[channel.id];
  const everyone = interaction.guild.id;

  if (interaction.customId === 'vm_claim') {
    if (ownerId === interaction.user.id) {
      await interaction.reply(ephemeral(response('Claim', 'You already own this channel.')));
      return true;
    }
    if (channel.members.has(ownerId)) {
      await interaction.reply(ephemeral(response('Claim', 'The current owner is still in the channel.')));
      return true;
    }
    cfg.temp[channel.id] = interaction.user.id;
    db.save();
    await channel.permissionOverwrites.edit(interaction.user.id, {
      Connect: true,
      ViewChannel: true,
      Speak: true,
      MoveMembers: true,
    });
    await interaction.reply(ephemeral(response('Claim', `You now own ${channel}.`)));
    return true;
  }

  if (interaction.customId === 'vm_info') {
    const info = [
      `**Channel:** ${channel}`,
      `**Owner:** <@${ownerId}>`,
      `**Members:** ${channel.members.size}`,
      `**Limit:** ${channel.userLimit || 'Unlimited'}`,
      `**Locked:** ${channel.permissionsFor(everyone)?.has(P.Connect) === false ? 'Yes' : 'No'}`,
      `**Hidden:** ${channel.permissionsFor(everyone)?.has(P.ViewChannel) === false ? 'Yes' : 'No'}`,
    ].join('\n');
    await interaction.reply(ephemeral(response('Channel Information', info)));
    return true;
  }

  if (interaction.customId === 'vm_dc_select') {
    const target = channel.members.get(interaction.values[0]);
    if (!target || target.id === interaction.user.id) {
      await interaction.update({ content: 'Invalid member.', components: [] });
      return true;
    }
    await target.voice.setChannel(null).catch(() => {});
    await interaction.update({ content: `${target} was disconnected.`, components: [] });
    return true;
  }

  if (ownerId !== interaction.user.id) {
    await interaction.reply(ephemeral(response('Permission denied', 'Only the channel owner can use this control.')));
    return true;
  }

  switch (interaction.customId) {
    case 'vm_lock':
      await channel.permissionOverwrites.edit(everyone, { Connect: false });
      await interaction.reply(ephemeral(response('Lock', 'The channel is locked.')));
      break;
    case 'vm_unlock':
      await channel.permissionOverwrites.edit(everyone, { Connect: null });
      await interaction.reply(ephemeral(response('Unlock', 'The channel is unlocked.')));
      break;
    case 'vm_ghost':
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: false });
      await interaction.reply(ephemeral(response('Ghost', 'The channel is hidden.')));
      break;
    case 'vm_reveal':
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: null });
      await interaction.reply(ephemeral(response('Reveal', 'The channel is visible.')));
      break;
    case 'vm_music': {
      const muted = channel.permissionsFor(everyone)?.has(P.Speak) === false;
      await channel.permissionOverwrites.edit(everyone, { Speak: muted ? null : false });
      await interaction.reply(ephemeral(response('Music Mode', muted ? 'Music mode is disabled.' : 'Music mode is enabled.')));
      break;
    }
    case 'vm_inc':
    case 'vm_dec': {
      const next = Math.min(99, Math.max(0, channel.userLimit + (interaction.customId === 'vm_inc' ? 1 : -1)));
      await channel.setUserLimit(next);
      await interaction.reply(ephemeral(response('User Limit', next ? `The limit is now ${next}.` : 'The channel has no user limit.')));
      break;
    }
    case 'vm_disconnect':
      await interaction.reply({
        content: 'Choose a member to disconnect.',
        components: [
          new ActionRowBuilder().addComponents(
            new UserSelectMenuBuilder().setCustomId('vm_dc_select').setPlaceholder('Member').setMinValues(1).setMaxValues(1),
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
      break;
    default:
      return false;
  }
  return true;
}

async function initializePanels(client) {
  const guildConfigs = db.global().vc;
  for (const [guildId, cfg] of Object.entries(guildConfigs)) {
    if (cfg.resetting) continue;
    const guild = client.guilds.cache.get(guildId);
    if (!guild || !cfg.panel) continue;
    const channel = guild.channels.cache.get(cfg.panel);
    if (!channel?.isTextBased()) continue;
    let panelMessage = cfg.panelMessage
      ? await channel.messages.fetch(cfg.panelMessage).catch(() => null)
      : null;
    if (!panelMessage) {
      const existing = (await channel.messages.fetch({ limit: 20 }).catch(() => null))
        ?.find((message) => message.author.id === client.user.id && message.components.length > 0);
      panelMessage = existing || null;
    }
    if (panelMessage && cfg.panelVersion === 2) {
      await panelMessage.edit(interfacePayload());
    } else {
      const sent = await channel.send(interfacePayload());
      cfg.panelMessage = sent.id;
      cfg.panelVersion = 2;
      db.save();
      if (panelMessage) await panelMessage.delete().catch((error) => console.error('Could not remove the old VoiceMaster panel:', error));
    }
  }
}

module.exports = { handleInteraction, initializePanels, interfacePayload, loadEmojis };
