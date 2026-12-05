const { ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { interfacePayload } = require('../../utils/voiceMaster');
const { recordCommand } = require('../../utils/antinukeEngine');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'vc') {
  const prefix = client.prefix;
  const pages = [
    { value: 'vc', label: 'vc', title: 'Group Command: vc',
      description: 'Set up or reset the VoiceMaster voice channel system.',
      permission: 'Manage Channels', syntax: `${prefix}vc <setup|reset>`,
      example: `${prefix}vc setup` },
    { value: 'setup', label: 'vc setup', title: 'Command: vc setup',
      description: 'Create a VoiceMaster category, join-to-create channel, and control panel.',
      permission: 'Manage Channels', syntax: `${prefix}vc setup`,
      example: `${prefix}vc setup` },
    { value: 'reset', label: 'vc reset', title: 'Command: vc reset',
      description: 'Remove the VoiceMaster channels and saved configuration.',
      permission: 'Manage Channels', syntax: `${prefix}vc reset`,
      example: `${prefix}vc reset` },
  ];
  return helpMenu(message, { id: 'vc_help', pages, initial, module: 'vc', usePageLabel: true });
}

async function reset(message, cfg) {
  if (message.channel.id === cfg.panel) {
    return message.reply({ embeds: [embeds.error('Run this command in a channel outside the VoiceMaster interface.')] });
  }

  const hadResetting = Object.hasOwn(cfg, 'resetting');
  const previousResetting = cfg.resetting;
  const restoreResetting = () => {
    if (hadResetting) cfg.resetting = previousResetting;
    else delete cfg.resetting;
    db.save();
  };
  cfg.resetting = true;
  db.save();
  const guild = message.guild;
  let destructive = false;
  try {
    if (cfg.category) {
      const channels = await guild.channels.fetch();
      const managed = new Set([...Object.keys(cfg.temp), cfg.join, cfg.panel, cfg.category].filter(Boolean));
      const unrelated = channels.filter((channel) =>
        channel && channel.parentId === cfg.category && !managed.has(channel.id));
      if (unrelated.size) {
        restoreResetting();
        return message.reply({
          embeds: [embeds.error('The category contains other channels. Move them elsewhere and run vc reset again.')],
        });
      }
      const botMember = guild.members?.me;
      if (botMember && !botMember.permissions?.has(PermissionFlagsBits.Administrator)) {
        const inaccessible = [...managed]
          .map((id) => channels.get(id))
          .filter((channel) => channel
            && !channel.permissionsFor(botMember)?.has(PermissionFlagsBits.ManageChannels));
        if (inaccessible.length) {
          restoreResetting();
          return message.reply({
            embeds: [embeds.error(`The bot needs Manage Channels permission for ${inaccessible.map((channel) => `#${channel.name}`).join(', ')} before VoiceMaster can be reset.`)],
          });
        }
      }
    }

    destructive = true;
    const remove = async (id) => {
      if (!id) return;
      try {
        const channel = await guild.channels.fetch(id, { force: true });
        if (channel) {
          await channel.delete('VoiceMaster reset');
          await recordCommand(message, 'channel');
        }
      } catch (error) {
        if (error.code !== 10003) throw error;
      }
    };

    for (const id of Object.keys(cfg.temp)) {
      await remove(id);
      delete cfg.temp[id];
      db.save();
    }
    for (const key of ['join', 'panel']) {
      await remove(cfg[key]);
      delete cfg[key];
      db.save();
    }
    if (cfg.category) {
      const channels = await guild.channels.fetch();
      const children = channels.filter((channel) => channel && channel.parentId === cfg.category);
      if (children.size) {
        return message.reply({
          embeds: [embeds.error('The category contains other channels. Move them elsewhere and run vc reset again.')],
        });
      }
      await remove(cfg.category);
    }
    delete db.global().vc[guild.id];
    db.save();
  } catch (error) {
    console.error('VoiceMaster reset failed:', error);
    if (!destructive) restoreResetting();
    const code = Number(error.code);
    const reason = code === 50013
      ? 'The bot is missing Manage Channels permission for one of the VoiceMaster channels.'
      : code === 50001
        ? 'The bot cannot access one of the VoiceMaster channels.'
        : 'Discord could not remove one of the VoiceMaster channels.';
    const errorCode = Number.isFinite(code) ? ` (Discord error ${code})` : '';
    return message.reply({ embeds: [embeds.error(`Reset incomplete. ${reason}${errorCode}`)] });
  }
  return message.reply(notice(message, 'Reset the **VoiceMaster** configuration', { success: true }));
}

module.exports = {
  name: 'vc',
  description: 'Configure the VoiceMaster system',
  usage: 'vc <setup|reset>',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message, args, client) {
    const guild = message.guild;
    const previous = db.global().vc[guild.id];
    const action = args[0]?.toLowerCase();
    if (!action || action === 'help') return help(message, client, args[1] || 'vc');
    if (action === 'reset') {
      if (!previous) return message.reply({ embeds: [embeds.warn('VoiceMaster is not configured for this server.')] });
      return reset(message, previous);
    }
    if (action !== 'setup') {
      return help(message, client, 'vc');
    }
    if (previous) {
      return message.reply({ embeds: [embeds.warn('VoiceMaster is already configured for this server.')] });
    }
    const cfg = { temp: {} };
    db.global().vc[guild.id] = cfg;
    db.save();
    try {
      const category = await guild.channels.create({ name: 'Voice Channels', type: ChannelType.GuildCategory });
      cfg.category = category.id;
      db.save();
      await recordCommand(message, 'channel');
      const join = await guild.channels.create({ name: 'Join To Create', type: ChannelType.GuildVoice, parent: category.id });
      cfg.join = join.id;
      db.save();
      await recordCommand(message, 'channel');
      const panel = await guild.channels.create({
        name: 'interface',
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: [
          { id: guild.id, deny: [PermissionFlagsBits.SendMessages] },
          { id: message.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        ],
      });
      cfg.panel = panel.id;
      db.save();
      await recordCommand(message, 'channel');
      const panelMessage = await panel.send(interfacePayload());
      cfg.panelMessage = panelMessage.id;
      cfg.panelVersion = 2;
      db.save();
    } catch (error) {
      console.error('VoiceMaster setup failed:', error);
      return message.reply({
        embeds: [embeds.error('Setup incomplete. Check channel permissions and run vc reset before trying again.')],
      });
    }
    return message.reply(notice(message, 'Finished setting up the **VoiceMaster** channels. A category and two channels have been created, you can move the channels or rename them if you want.', { success: true }));
  },
};
