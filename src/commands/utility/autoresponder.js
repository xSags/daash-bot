const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, PermissionFlagsBits } = require('discord.js');
const { randomUUID } = require('node:crypto');
const db = require('../../utils/db');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial) {
  const prefix = client.prefix;
  const pages = [
    { value: 'autoresponder', label: 'autoresponder', title: 'Command: autoresponder',
      description: 'Set up automatic replies to messages matching a trigger',
      aliases: 'ar', syntax: `${prefix}autoresponder (subcommand) (args)`,
      example: `${prefix}autoresponder add hi Hello {user.mention}!` },
    { value: 'add', label: 'autoresponder add', title: 'Command: autoresponder add',
      description: 'Create a reply for a trigger word',
      syntax: `${prefix}autoresponder add (trigger) (response)`,
      example: `${prefix}autoresponder add hi Hello {user.mention}!` },
    { value: 'remove', label: 'autoresponder remove', title: 'Command: autoresponder remove',
      description: 'Remove a reply for a trigger',
      syntax: `${prefix}autoresponder remove (trigger)`,
      example: `${prefix}autoresponder remove hi` },
    { value: 'list', label: 'autoresponder list', title: 'Command: autoresponder list',
      description: 'List configured auto responses',
      syntax: `${prefix}autoresponder list`, example: `${prefix}autoresponder list` },
    { value: 'clear', label: 'autoresponder clear', title: 'Command: autoresponder clear',
      description: 'Remove all auto responses after confirmation',
      syntax: `${prefix}autoresponder clear`, example: `${prefix}autoresponder clear` },
  ].map((page) => ({ permission: '⚠️ Manage Channels', ...page }));
  return helpMenu(message, { id: 'autoresponder_help', pages, initial, module: 'autoresponder', usePageLabel: true });
}

async function clearResponses(message) {
  const id = `autoresponder-clear:${randomUUID()}`;
  const prompt = notice(message, 'Are you sure that you would like to remove every **auto response**?', { warning: true });
  prompt.components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${id}:approve`).setLabel('Approve').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${id}:decline`).setLabel('Decline').setStyle(ButtonStyle.Danger),
  ));
  const sent = await message.reply(prompt);
  const collector = sent.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30000,
    filter: (component) => component.customId.startsWith(`${id}:`),
  });
  let finished = false;
  let cleared = false;
  collector.on('collect', async (component) => {
    try {
      if (component.user.id !== message.author.id) {
        return await component.reply({ content: 'Only the command author can confirm this action.', ephemeral: true });
      }
      if (finished) return;
      finished = true;
      if (component.customId === `${id}:decline`) {
        await component.update(notice(message, 'Automatic response removal cancelled.'));
      } else if (!component.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
        await component.update(notice(message, 'You no longer have Manage Channels.', { warning: true }));
      } else {
        const cfg = db.guild(message.guild.id);
        const previous = cfg.autoResponses;
        cfg.autoResponses = {};
        try {
          db.save();
          cleared = true;
        } catch (error) {
          cfg.autoResponses = previous;
          throw error;
        }
        await component.update(notice(message, 'Removed all **auto responses**', { success: true }));
      }
      collector.stop('finished');
    } catch (error) {
      console.error('Could not complete auto response confirmation:', error);
      if (!component.replied && !component.deferred) {
        await component.reply({ content: cleared
          ? 'The auto responses were removed, but the confirmation could not be updated.'
          : 'The confirmation could not be completed. Check the bot logs.', ephemeral: true })
          .catch((replyError) => console.error('Could not report auto response confirmation failure:', replyError));
      }
      collector.stop('error');
    }
  });
  collector.on('end', (_collected, reason) => {
    if (reason === 'time') {
      sent.edit(notice(message, 'Confirmation expired. No auto responses were removed.', { warning: true }))
        .catch((error) => console.error('Could not expire auto response confirmation:', error));
    }
  });
}

module.exports = {
  name: 'autoresponder',
  aliases: ['ar'],
  description: 'Manage exact-match automatic text responses',
  usage: 'autoresponder <add|remove|list|clear> <trigger> , <response>',
  permissions: PermissionFlagsBits.ManageChannels,
  async execute(message, args, client) {
    const cfg = db.guild(message.guild.id);
    const action = args.shift()?.toLowerCase();
    if (!action || (action === 'add' && !args.length)) {
      return help(message, client, action || 'autoresponder');
    }
    if (action === 'clear') return clearResponses(message);
    cfg.autoResponses ||= {};
    if (action === 'list') {
      const triggers = Object.keys(cfg.autoResponses).map((trigger) => `\`${trigger.replace(/`/g, '')}\``).join(', ') || 'None';
      return message.reply(notice(message, `Auto responses: ${triggers.slice(0, 1700)}`));
    }
    if (action === 'remove') {
      const trigger = args.join(' ').trim().toLowerCase();
      if (!Object.hasOwn(cfg.autoResponses, trigger)) return message.reply(notice(message, 'That auto response does not exist.'));
      delete cfg.autoResponses[trigger];
      db.save();
      return message.reply(notice(message, `Removed auto response **${trigger}**.`));
    }
    if (message.isSlash && args[0]?.includes(',')) {
      return message.reply(notice(message, 'The trigger cannot contain a comma.'));
    }
    const input = !message.isSlash && message.content
      ? message.content.match(/^\S+\s+\S+\s+([\s\S]*)$/)?.[1] || ''
      : args.join(' ');
    const separator = input.indexOf(',');
    const simple = separator < 0 ? input.match(/^(\S+)\s+([\s\S]+)$/) : null;
    const trigger = (separator < 0 ? simple?.[1] || '' : input.slice(0, separator)).trim().toLowerCase();
    const response = (separator < 0 ? simple?.[2] || '' : input.slice(separator + 1)).trim();
    if (action !== 'add' || !trigger || trigger.length > 100 || trigger.startsWith(client.prefix) || !response || response.length > 2000) {
      return message.reply(notice(message, `Use \`${client.prefix}autoresponder add <trigger> , <response>\`.`));
    }
    if (Object.hasOwn(cfg.autoResponses, trigger)) return message.reply(notice(message, `Auto response **${trigger}** already exists.`));
    Object.defineProperty(cfg.autoResponses, trigger, { value: response, enumerable: true, configurable: true, writable: true });
    db.save();
    return message.reply(notice(message, `Created auto response **${trigger}** with a **text response** (strict match)`));
  },
};
