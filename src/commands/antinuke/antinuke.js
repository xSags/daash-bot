const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { canManageAntinuke } = require('../../utils/perms');
const { MODULES, PUNISHMENTS, WATCHED_PERMISSIONS } = require('../../utils/antinukeConfig');
const whitelist = require('./whitelist');
const admin = require('./antinukeadmin');
const { helpMenu } = require('../../utils/helpMenu');

const PUNISH = [...PUNISHMENTS, 'strip'];

function help(message, client, initial) {
  const prefix = client.prefix;
  const moduleDescriptions = {
    ban: 'Protect the server from mass bans.',
    kick: 'Protect the server from mass kicks.',
    role: 'Protect server roles from mass creation or deletion.',
    emoji: 'Protect server emojis from mass creation or deletion.',
    botadd: 'Protect the server from unauthorized bot additions.',
    vanity: 'Protect the server vanity URL from unauthorized changes.',
    webhook: 'Protect the server from mass webhook creation.',
    channel: 'Protect server channels from mass creation or deletion.',
    permissions: 'Monitor dangerous permission changes and configure grant/removal watches.',
  };
  const pages = [
    { value: 'antinuke', label: 'antinuke', title: 'Group Command: antinuke',
      description: 'Protect the server against nukes, raids and dangerous permission changes.',
      permission: '⚠️ Server Owner or Antinuke Admin', aliases: 'an',
      syntax: `${prefix}antinuke <subcommand> <args>`,
      example: `${prefix}antinuke ban setting:on punishment:ban` },
    ...MODULES.map((name) => ({
      value: name, label: `antinuke ${name}`, title: `Command: antinuke ${name}`,
      description: moduleDescriptions[name], permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke ${name} setting:on punishment:ban`,
      example: `${prefix}antinuke ${name} setting:on punishment:ban`,
    })),
    { value: 'whitelist', label: 'antinuke whitelist', title: 'Command: antinuke whitelist',
      description: 'Add users to or remove users from the antinuke whitelist.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke whitelist <add|remove|list> [user]`,
      example: `${prefix}antinuke whitelist add @user` },
    { value: 'admin', label: 'antinuke admin', title: 'Command: antinuke admin',
      description: 'Add or remove an antinuke admin.',
      permission: '⚠️ Server Owner',
      syntax: `${prefix}antinuke admin <user mention or ID>`,
      example: `${prefix}antinuke admin @user` },
    { value: 'settings', label: 'antinuke settings', title: 'Command: antinuke settings',
      description: 'Show the current antinuke configuration.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke settings`, example: `${prefix}antinuke settings` },
    { value: 'enable', label: 'antinuke enable', title: 'Command: antinuke enable',
      description: 'Enable antinuke protections.', permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke enable`, example: `${prefix}antinuke enable` },
    { value: 'disable', label: 'antinuke disable', title: 'Command: antinuke disable',
      description: 'Disable antinuke protections.', permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke disable`, example: `${prefix}antinuke disable` },
    { value: 'punishment', label: 'antinuke punishment', title: 'Command: antinuke punishment',
      description: 'Set the antinuke punishment to ban, kick, or strip.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke punishment <ban|kick|strip>`,
      example: `${prefix}antinuke punishment ban` },
    { value: 'logs', label: 'antinuke logs', title: 'Command: antinuke logs',
      description: 'Set or remove the antinuke log channel.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke logs [#channel]`, example: `${prefix}antinuke logs #mod-logs` },
    { value: 'limit', label: 'antinuke limit', title: 'Command: antinuke limit',
      description: 'Set the number of actions allowed every ten seconds.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke limit <${Object.keys(db.guild(message.guild.id).limits).join('|')}> <number>`,
      example: `${prefix}antinuke limit channelDelete 2` },
    { value: 'permissions-watch', label: 'antinuke permissions watch', title: 'Command: antinuke permissions watch',
      description: 'Watch dangerous permission grants or removals and choose a punishment.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke permissions watch <grant|remove> <permission> <${PUNISHMENTS.join('|')}>`,
      example: `${prefix}antinuke permissions watch grant administrator ban` },
    { value: 'permissions-unwatch', label: 'antinuke permissions unwatch', title: 'Command: antinuke permissions unwatch',
      description: 'Stop watching a dangerous permission grant or removal.',
      permission: '⚠️ Server Owner or Antinuke Admin',
      syntax: `${prefix}antinuke permissions unwatch <grant|remove> <permission>`,
      example: `${prefix}antinuke permissions unwatch grant administrator` },
  ];
  return helpMenu(message, { id: 'antinuke_help', pages, initial, module: 'antinuke' });
}

function options(args, names) {
  const result = {};
  const positional = [];
  for (const arg of args) {
    const match = /^([a-z_]+):(.+)$/i.exec(arg);
    if (match) result[match[1].toLowerCase()] = match[2].toLowerCase();
    else positional.push(arg.toLowerCase());
  }
  for (const name of names) if (result[name] === undefined && positional.length) result[name] = positional.shift();
  return result;
}

function boolean(value) {
  if (['on', 'true', 'yes'].includes(value)) return true;
  if (['off', 'false', 'no'].includes(value)) return false;
  return null;
}

function activate(cfg) {
  cfg.modules ||= {};
  if (!cfg.enabled) {
    for (const name of MODULES) {
      cfg.modules[name] ||= { enabled: false, punishment: 'ban', threshold: 1, commandDetection: false };
    }
  }
  cfg.enabled = true;
}

module.exports = {
  name: 'antinuke',
  aliases: ['an'],
  description: 'Configure antinuke',
  usage: 'antinuke <module|permissions|whitelist|admin|enable|disable|settings>',
  async execute(message, args, client) {
    if (!canManageAntinuke(message.guild, message.author.id))
      return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can use this.')] });

    const cfg = db.guild(message.guild.id);
    if (!args.length || args[0].toLowerCase() === 'help' ||
        (args[0].toLowerCase() === 'admins' && args.length === 1)) {
      return help(message, client, 'antinuke');
    }
    const sub = args[0].toLowerCase();
    const reply = (e) => message.reply({ embeds: [e] });

    if (sub === 'whitelist' || sub === 'admin') {
      const nestedArgs = args.slice(1);
      if (sub === 'admin' && !nestedArgs.length) {
        return help(message, client, 'admin');
      }
      if (sub === 'admin' && nestedArgs[0] && !['list', 'add', 'remove', 'toggle'].includes(nestedArgs[0].toLowerCase())) {
        nestedArgs[0] = nestedArgs[0].replace(/^user:/i, '');
        nestedArgs.unshift('toggle');
      }
      if (nestedArgs[1]) nestedArgs[1] = nestedArgs[1].replace(/^user:/i, '');
      return (sub === 'whitelist' ? whitelist : admin).execute(message, nestedArgs, client);
    }

    if (sub === 'permissions' && args[1]?.toLowerCase() === 'unwatch') {
      if (args.length < 4) return help(message, client, 'permissions-unwatch');
      const input = options(args.slice(2), ['direction', 'permission']);
      if (!['grant', 'remove'].includes(input.direction) || !Object.hasOwn(WATCHED_PERMISSIONS, input.permission)) {
        return reply(embeds.error(`Use \`${client.prefix}antinuke permissions unwatch <grant|remove> <permission>\`.`));
      }
      if (!cfg.permissionWatches?.[input.direction]?.[input.permission]) {
        return reply(embeds.warn('That permission is not being watched.'));
      }
      delete cfg.permissionWatches[input.direction][input.permission];
      db.save();
      return reply(embeds.success(`Stopped watching ${input.direction} of ${input.permission}.`));
    }

    if (sub === 'permissions' && args[1]?.toLowerCase() === 'watch') {
      if (args.length < 5) return help(message, client, 'permissions-watch');
      const input = options(args.slice(2), ['direction', 'permission', 'punishment']);
      if (!['grant', 'remove'].includes(input.direction) ||
          !Object.hasOwn(WATCHED_PERMISSIONS, input.permission) ||
          !PUNISHMENTS.includes(input.punishment)) {
        return reply(embeds.error(`Use \`${client.prefix}antinuke permissions watch <grant|remove> <permission> <${PUNISHMENTS.join('|')}>\`.`));
      }
      if (input.punishment === 'jail' && !cfg.jailRole) return reply(embeds.error('Configure a jail role first with settings jail set.'));
      cfg.permissionWatches ||= {};
      cfg.permissionWatches[input.direction] ||= {};
      cfg.permissionWatches[input.direction][input.permission] = input.punishment;
      activate(cfg);
      cfg.modules.permissions ||= { enabled: true, threshold: 1, punishment: input.punishment, commandDetection: false };
      cfg.modules.permissions.enabled = true;
      db.save();
      return reply(embeds.success(`Watching ${input.direction} of ${input.permission}: ${input.punishment}.`));
    }

    if (MODULES.includes(sub)) {
      const input = options(args.slice(1), ['setting', 'punishment', 'threshold', 'command_detection']);
      if (!Object.keys(input).length) {
        const existing = cfg.modules?.[sub];
        return reply(embeds.info(existing
          ? `${sub}: ${existing.enabled ? 'On' : 'Off'}, punishment ${existing.punishment}, threshold ${existing.threshold}, command detection ${existing.commandDetection}.`
          : `${sub} uses the previous antinuke configuration.`));
      }
      const current = cfg.modules?.[sub] || { enabled: false, punishment: 'ban', threshold: 1, commandDetection: false };
      const setting = input.setting === undefined ? current.enabled : boolean(input.setting);
      const detection = input.command_detection === undefined ? current.commandDetection : boolean(input.command_detection);
      const threshold = input.threshold === undefined ? current.threshold : Number(input.threshold);
      const punishment = input.punishment || current.punishment;
      if (setting === null || detection === null || !Number.isInteger(threshold) || threshold < 1 || threshold > 100 ||
          !PUNISHMENTS.includes(punishment)) {
        return reply(embeds.error('Use setting:on|off punishment:ban|kick|jail|stripstaff threshold:1-100 command_detection:true|false.'));
      }
      if (punishment === 'jail' && !cfg.jailRole) return reply(embeds.error('Configure a jail role first with settings jail set.'));
      cfg.modules ||= {};
      if (setting) activate(cfg);
      cfg.modules[sub] = { enabled: setting, punishment, threshold, commandDetection: detection };
      db.save();
      return reply(embeds.success(`${sub}: ${setting ? 'On' : 'Off'}, punishment ${punishment}, threshold ${threshold}, command detection ${detection}.`));
    }

    switch (sub) {
      case 'enable': case 'on':
        cfg.enabled = true; db.save();
        return reply(embeds.success('Antinuke is enabled.'));
      case 'disable': case 'off':
        cfg.enabled = false; db.save();
        return reply(embeds.success('Antinuke is disabled.'));
      case 'punishment': {
        const p = (args[1] || '').toLowerCase();
        if (!PUNISH.includes(p)) return reply(embeds.error(`Options: ${PUNISH.join(', ')}`));
        cfg.punishment = p; db.save();
        return reply(embeds.success(`Punishment set to **${p}**.`));
      }
      case 'logs': {
        const ch = message.mentions.channels.first();
        cfg.logChannel = ch?.id || null; db.save();
        return reply(embeds.success(ch ? `Logs will be sent to ${ch}.` : 'The log channel was removed.'));
      }
      case 'limit': {
        const key = args[1], n = parseInt(args[2], 10);
        if (!(key in cfg.limits) || !(n > 0))
          return reply(embeds.error(`Use: \`${client.prefix}antinuke limit <${Object.keys(cfg.limits).join('|')}> <number>\``));
        cfg.limits[key] = n; db.save();
        return reply(embeds.success(`The **${key}** limit is now **${n}** every 10 seconds.`));
      }
      default: {
        const limits = Object.entries(cfg.limits).map(([k, v]) => `\`${k}\`: ${v}`).join('\n');
        const modules = Object.entries(cfg.modules || {}).map(([name, value]) =>
          `\`${name}\`: ${value.enabled ? 'On' : 'Off'}, ${value.punishment}, ${value.threshold}, commands ${value.commandDetection ? 'On' : 'Off'}`).join('\n') || 'No custom modules.';
        const watches = Object.entries(cfg.permissionWatches || {}).flatMap(([direction, entries]) =>
          Object.entries(entries).map(([permission, punishment]) => `\`${direction} ${permission}\`: ${punishment}`)).join('\n') || 'None';
        return reply(
          embeds.custom().setTitle('Antinuke')
            .addFields(
              { name: 'Status', value: cfg.enabled ? 'Enabled' : 'Disabled', inline: true },
              { name: 'Punishment', value: cfg.punishment, inline: true },
              { name: 'Logs', value: cfg.logChannel ? `<#${cfg.logChannel}>` : 'None', inline: true },
              { name: 'Whitelist', value: `${cfg.whitelist.length} user(s)`, inline: true },
              { name: 'Admins', value: `${cfg.admins.length} user(s)`, inline: true },
              { name: 'Limits (10s)', value: limits },
              { name: 'Modules (10s)', value: modules },
              { name: 'Permission Watches', value: watches },
              { name: 'Jail Role', value: cfg.jailRole ? `<@&${cfg.jailRole}>` : 'Not configured', inline: true },
            ),
        );
      }
    }
  },
};