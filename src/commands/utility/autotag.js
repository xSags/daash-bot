const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ComponentType,
} = require('discord.js');
const { randomUUID } = require('node:crypto');
const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { commandHelp, notice } = require('../../utils/presentation');

const DEFAULT_TAG_MESSAGE = 'mensaje personalizado ¡Hola, {user}!';
const activeTagAllRuns = new Map();
const pendingTagCleanup = new Map();

function waitOrStop(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    function stop() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

async function deletePendingTags(job, guildId) {
  for (const tag of job.messages) {
    try {
      await tag.delete();
    } catch (error) {
      if (error.code !== 10008) {
        console.error(`Could not delete an auto tag message in guild ${guildId}:`, error);
        continue;
      }
    }
    job.messages.delete(tag);
  }
  return job.messages.size;
}

async function stopTagAll(guildId) {
  const runningJob = activeTagAllRuns.get(guildId);
  if (runningJob) {
    runningJob.controller.abort();
    await runningJob.done;
  }
  const jobs = new Set([
    runningJob,
    pendingTagCleanup.get(guildId),
  ].filter(Boolean));
  let undeleted = 0;
  for (const job of jobs) undeleted += await deletePendingTags(job, guildId);
  if (pendingTagCleanup.get(guildId)?.messages.size === 0) pendingTagCleanup.delete(guildId);
  return { stopped: Boolean(runningJob), attempted: jobs.size > 0, undeleted };
}

function help(message, client) {
  return message.reply(commandHelp({
    title: 'Command: autotag',
    description: 'Mention new members in one selected channel, or confirm a one-time message to all members. Use `{user}` in the message to place each member mention.',
    permission: 'Server Owner',
    aliases: 'n/a',
    syntax: `${client.prefix}autotag <channel|all|all off|off|status|stop> [#channel] [message]`,
    example: `${client.prefix}autotag all #welcome Welcome, {user}!`,
    module: 'utility',
  }));
}

async function fetchAllMembers(guild) {
  const members = new Map();
  let after;
  while (true) {
    const page = await guild.members.list({ limit: 1000, ...(after ? { after } : {}) });
    for (const [id, member] of page) members.set(id, member);
    if (page.size < 1000) break;
    after = page.last().id;
  }
  return [...members.values()].filter((member) => !member.user.bot);
}

async function confirmTagAll(message, channel, template) {
  const id = `autotag-all:${randomUUID()}`;
  const prompt = notice(message,
    `Send this message to every human member in <#${channel.id}>? Use {user} for each member's mention.\n\n${template}\n\nThis sends one message per member, with a one-second pause between messages.`,
    { warning: true });
  prompt.components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${id}:approve`).setLabel('Approve').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${id}:decline`).setLabel('Decline').setStyle(ButtonStyle.Danger),
  ));
  const sent = await message.reply(prompt);
  const collector = sent.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (component) => component.customId.startsWith(`${id}:`),
  });
  let finished = false;
  let activeJob;
  collector.on('collect', async (component) => {
    try {
      if (component.user.id !== message.author.id) {
        return await component.reply({ content: 'Only the command author can confirm this action.', ephemeral: true });
      }
      if (component.customId === `${id}:stop`) {
        if (!activeJob) return;
        activeJob.controller.abort();
        await component.update(notice(message, 'Stopping auto tag all and deleting its sent tags.', { warning: true }));
        return;
      }
      if (finished) return;
      finished = true;
      if (component.customId === `${id}:decline`) {
        await component.update(notice(message, 'Auto tag all was cancelled.'));
        collector.stop('finished');
        return;
      }
      if (component.user.id !== message.guild.ownerId) {
        await component.update(notice(message, 'Only the server owner can use auto tag all.', { warning: true }));
        collector.stop('finished');
        return;
      }
      if (activeTagAllRuns.has(message.guild.id)) {
        await component.update(notice(message, 'An auto tag all is already running. Use `autotag all off` to stop it.', { warning: true }));
        collector.stop('finished');
        return;
      }
      const previousJob = pendingTagCleanup.get(message.guild.id);
      if (previousJob) {
        const remaining = await deletePendingTags(previousJob, message.guild.id);
        if (remaining) {
          await component.update(notice(message,
            `Cannot start auto tag all: **${remaining}** previous mention message(s) still need to be deleted. Use \`autotag all off\` after fixing the bot's permissions.`,
            { warning: true }));
          collector.stop('finished');
          return;
        }
        pendingTagCleanup.delete(message.guild.id);
      }

      const progress = notice(message, 'Auto tag all is running. Click **Stop** here or use `autotag all off` to stop it.', { warning: true });
      progress.components.push(new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${id}:stop`).setLabel('Stop').setStyle(ButtonStyle.Danger),
      ));
      await component.update(progress);
      const job = { controller: new AbortController(), messages: new Set() };
      activeJob = job;
      activeTagAllRuns.set(message.guild.id, job);
      job.done = (async () => {
        let tagged = 0;
        let total = 0;
        try {
          const members = await fetchAllMembers(message.guild);
          total = members.length;
          collector.resetTimer?.({ time: 30_000 });
          for (const member of members) {
            if (job.controller.signal.aborted) break;
            collector.resetTimer?.({ time: 30_000 });
            const mention = `<@${member.id}>`;
            const content = template.includes('{user}')
              ? template.replaceAll('{user}', mention)
              : `${template.trimEnd()} ${mention}`;
            if (content.length > 2000) throw new RangeError("Auto-tag message exceeds Discord's 2000-character limit.");
            const sentTag = await channel.send({
              content,
              allowedMentions: { parse: [], users: [member.id] },
            });
            job.messages.add(sentTag);
            tagged++;
            if (!job.controller.signal.aborted) {
              await sentTag.delete();
              job.messages.delete(sentTag);
            }
            if (tagged < members.length) await waitOrStop(1000, job.controller.signal);
          }
          const undeleted = await deletePendingTags(job, message.guild.id);
          const status = job.controller.signal.aborted
            ? `Auto tag all stopped after **${tagged} of ${total}** members.${undeleted ? ` Could not delete **${undeleted}** mention message(s).` : ''}`
            : undeleted
              ? `Auto tag all stopped after **${tagged} of ${total}** members. Could not delete **${undeleted}** mention message(s).`
              : `Auto tag all completed: mentioned **${tagged}** members in <#${channel.id}>.`;
          await sent.edit(notice(message, status, { success: !undeleted && !job.controller.signal.aborted, warning: Boolean(undeleted) || job.controller.signal.aborted }));
        } catch (error) {
          console.error(`Auto tag all stopped after ${tagged} members in guild ${message.guild.id}:`, error);
          const undeleted = await deletePendingTags(job, message.guild.id);
          await sent.edit(notice(message,
            `Auto tag all stopped after **${tagged} of ${total}** members because a mention could not be sent or deleted.${undeleted ? ` **${undeleted}** mention message(s) could not be deleted.` : ''}`,
            { warning: true }))
            .catch((editError) => console.error('Could not report auto tag all failure:', editError));
        } finally {
          if (activeTagAllRuns.get(message.guild.id) === job) activeTagAllRuns.delete(message.guild.id);
          if (job.messages.size) pendingTagCleanup.set(message.guild.id, job);
          else pendingTagCleanup.delete(message.guild.id);
        }
      })();
      await job.done;
      collector.stop('finished');
    } catch (error) {
      console.error(`Could not complete auto tag all in guild ${message.guild.id}:`, error);
      const payload = notice(message, 'Auto tag all could not be completed. Check the bot logs.', { warning: true });
      if (component.deferred || component.replied) {
        await component.editReply(payload)
          .catch((replyError) => console.error('Could not report auto tag all failure:', replyError));
      } else {
        await component.reply({ content: 'Auto tag all could not be completed. Check the bot logs.', ephemeral: true })
          .catch((replyError) => console.error('Could not report auto tag all failure:', replyError));
      }
      collector.stop('error');
    }
  });
  collector.on('end', (_collected, reason) => {
    if (reason === 'time' && !finished) {
      sent.edit(notice(message, 'Confirmation expired. No members were mentioned.', { warning: true }))
        .catch((error) => console.error('Could not expire auto tag all confirmation:', error));
    }
  });
}

module.exports = {
  name: 'autotag',
  description: 'Configure welcome mentions and confirmed all-member mentions',
  usage: 'autotag <channel|all|all off|off|status|stop> [#channel] [message]',
  async execute(message, args, client) {
    if (message.author.id !== message.guild.ownerId) {
      return message.reply({ embeds: [embeds.error('Only the server owner can configure autotag.')] });
    }

    const config = db.guild(message.guild.id).autoTag;
    const action = args[0]?.toLowerCase();
    if (action === 'stop' || (action === 'all' && ['off', 'stop'].includes(args[1]?.toLowerCase()))) {
      const { stopped, attempted, undeleted } = await stopTagAll(message.guild.id);
      if (undeleted) {
        return message.reply({ embeds: [embeds.error(`Auto tag all was stopped, but ${undeleted} mention message(s) could not be deleted. Check the bot's permissions.`)] });
      }
      if (stopped) {
        return message.reply({ embeds: [embeds.success('Auto tag all was stopped and its sent tags were deleted.')] });
      }
      if (attempted) {
        return message.reply({ embeds: [embeds.success('No auto tag all was running; all pending tag messages were deleted.')] });
      }
      return message.reply({ embeds: [embeds.info('No auto tag all is running and no pending tag messages remain.')] });
    }
    if (action === 'off' || action === 'disable') {
      const { stopped, attempted, undeleted } = await stopTagAll(message.guild.id);
      config.channel = null;
      db.save();
      return message.reply({
        embeds: [undeleted
          ? embeds.error(`Auto tag is disabled and auto tag all was stopped, but ${undeleted} mention message(s) could not be deleted. Check the bot's permissions.`)
          : embeds.success(stopped
            ? 'Auto tag is disabled and the active auto tag all was stopped.'
            : attempted
              ? 'Auto tag is disabled and remaining auto tag all messages were deleted.'
              : 'Auto tag for new members is disabled.')],
      });
    }
    if (action === 'status') {
      const state = config.channel ? `enabled in <#${config.channel}>` : 'disabled';
      return message.reply({ embeds: [embeds.info(`Auto tag is **${state}**.`)] });
    }
    if (action === 'all') {
      const allArgs = args.slice(1);
      const firstArgIsChannel = /^<#\d+>$/.test(allArgs[0] || '') || /^\d{15,22}$/.test(allArgs[0] || '');
      const channelId = firstArgIsChannel
        ? allArgs.shift().replace(/^<#(\d+)>$/, '$1')
        : config.channel;
      if (!channelId) {
        return message.reply({ embeds: [embeds.error('Select a channel first with `autotag channel #channel`.')] });
      }
      const channel = message.guild.channels.cache.get(channelId) ||
        await message.guild.channels.fetch(channelId).catch((error) => {
          if (error.code === 10003) return null;
          throw error;
        });
      if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return message.reply({ embeds: [embeds.error('Select a text or announcement channel.')] });
      }
      const template = allArgs.join(' ').trim() || DEFAULT_TAG_MESSAGE;
      if (template.length > 2000) {
        return message.reply({ embeds: [embeds.error('The auto-tag message must be 2000 characters or fewer.')] });
      }
      return confirmTagAll(message, channel, template);
    }
    if (action !== 'channel' || !args[1]) return help(message, client);

    const channelId = args[1].replace(/^<#(\d+)>$/, '$1');
    const channel = message.guild.channels.cache.get(channelId);
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
      return message.reply({ embeds: [embeds.error('Select a text or announcement channel.')] });
    }
    config.channel = channel.id;
    db.save();
    return message.reply({ embeds: [embeds.success(`Auto tag for new members is enabled in <#${channel.id}>.`)] });
  },
};
