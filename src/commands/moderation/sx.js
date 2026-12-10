const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, PermissionFlagsBits } = require('discord.js');
const { randomUUID } = require('node:crypto');
const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { commandHelp, notice } = require('../../utils/presentation');

const USER_ID_PATTERN = /^\d{15,22}$/;

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Group Command: sx',
    description: 'Manage members exempt from both antiping and antilink.',
    permission: 'Server Owner',
    aliases: 'n/a',
    information: 'Mention a member or use their ID.',
    syntax: `${client.prefix}sx <member> | ${client.prefix}sx remove <member> | ${client.prefix}sx list | ${client.prefix}sx clear`,
    example: `${client.prefix}sx @member`,
    module: 'moderation',
  }));
}

async function resolveMember(message, value) {
  const mention = /^<@!?(\d+)>$/.exec(value);
  const id = mention?.[1] || (USER_ID_PATTERN.test(value) ? value : null);
  if (!id) return null;
  const cached = message.mentions.members?.get(id) || message.guild.members.cache.get(id);
  if (cached) return cached;
  try {
    return await message.guild.members.fetch(id);
  } catch (error) {
    if (error.code === 10007) return null;
    throw error;
  }
}

async function confirmClear(message) {
  const id = `sx-clear:${randomUUID()}`;
  const prompt = notice(message, 'Are you sure that you want to clear the **antiping and antilink whitelist**?', { warning: true });
  prompt.components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${id}:approve`).setLabel('Approve').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${id}:decline`).setLabel('Decline').setStyle(ButtonStyle.Danger),
  ));
  const sent = await message.reply(prompt);
  const collector = sent.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (component) => component.customId === `${id}:approve` || component.customId === `${id}:decline`,
  });
  let finished = false;
  collector.on('collect', async (component) => {
    try {
      if (component.user.id !== message.author.id) {
        return await component.reply({ content: 'Only the command author can confirm this action.', ephemeral: true });
      }
      if (finished) return;
      finished = true;
      if (component.customId === `${id}:decline`) {
        await component.update(notice(message, 'Whitelist clearing cancelled.'));
      } else if (component.user.id !== message.guild.ownerId) {
        await component.update(notice(message, 'Only the server owner can clear the whitelist.', { warning: true }));
      } else {
        const config = db.guild(message.guild.id).antiping;
        const previous = config.whitelist;
        config.whitelist = [];
        try {
          db.save();
        } catch (error) {
          config.whitelist = previous;
          throw error;
        }
        await component.update(notice(message, 'Cleared the **antiping and antilink whitelist**.', { success: true }));
      }
      collector.stop('finished');
    } catch (error) {
      console.error('Could not complete sx clear confirmation:', error);
      const payload = notice(message, 'Could not complete the whitelist confirmation. Check the bot logs.', { warning: true });
      if (component.replied || component.deferred) {
        await component.editReply(payload).catch((replyError) => console.error('Could not report sx clear failure:', replyError));
      } else {
        await component.update(payload).catch((replyError) => console.error('Could not report sx clear failure:', replyError));
      }
      collector.stop('error');
    }
  });
  collector.on('end', (_collected, reason) => {
    if (reason === 'time') {
      sent.edit(notice(message, 'Confirmation expired. The whitelist was not cleared.', { warning: true }))
        .catch((error) => console.error('Could not expire sx clear confirmation:', error));
    }
  });
}

module.exports = {
  name: 'sx',
  description: 'Manage the shared antiping and antilink whitelist',
  usage: 'sx <member|remove|list|clear>',
  permissions: PermissionFlagsBits.ManageGuild,
  async execute(message, args, client) {
    if (message.author.id !== message.guild.ownerId) {
      return message.reply({ embeds: [embeds.error('Only the server owner can manage the antiping whitelist.')] });
    }
    if (!args.length || args[0].toLowerCase() === 'help') return help(message, client);

    const first = args[0].toLowerCase();
    const action = ['add', 'remove', 'list', 'clear'].includes(first) ? first : 'add';
    const config = db.guild(message.guild.id).antiping;
    if (action === 'clear') {
      if (args.length > 1) return help(message, client);
      return confirmClear(message);
    }
    if (action === 'list') {
      if (args.length > 1) return help(message, client);
      const members = config.whitelist.map((id) => `<@${id}>`).join('\n') || 'No members are whitelisted.';
      return message.reply({
        embeds: [embeds.custom().setTitle('Antiping and antilink whitelist').setDescription(members)],
        allowedMentions: { parse: [] },
      });
    }

    const value = (action === 'add' && first !== 'add' ? args : args.slice(1)).join(' ');
    if (!value) return help(message, client);
    let member;
    try {
      member = await resolveMember(message, value);
    } catch (error) {
      console.error('Could not resolve antiping whitelist member:', error);
      return message.reply({ embeds: [embeds.error('I could not look up that member.')] });
    }
    if (!member) return message.reply({ embeds: [embeds.error('Mention a server member or provide their ID.')] });

    if (action === 'add') {
      if (config.whitelist.includes(member.id)) {
        return message.reply({ embeds: [embeds.warn(`${member} is already in the antiping whitelist.`)] });
      }
      config.whitelist.push(member.id);
      db.save();
      return message.reply({
        embeds: [embeds.success(`Added ${member} to the antiping whitelist.`)],
        allowedMentions: { parse: [] },
      });
    }

    if (!config.whitelist.includes(member.id)) {
      return message.reply({ embeds: [embeds.warn(`${member} is not in the antiping whitelist.`)] });
    }
    config.whitelist = config.whitelist.filter((id) => id !== member.id);
    db.save();
    return message.reply({
      embeds: [embeds.success(`Removed ${member} from the antiping whitelist.`)],
      allowedMentions: { parse: [] },
    });
  },
};
