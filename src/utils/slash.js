const {
  ApplicationCommandOptionType,
  ChannelType,
  Collection,
  PermissionFlagsBits,
  REST,
  Routes,
} = require('discord.js');
const { MODULES, PUNISHMENTS, WATCHED_PERMISSIONS } = require('./antinukeConfig');

const choice = (values) => values.map((value) => ({ name: value, value }));
const moduleOptions = [
  { type: ApplicationCommandOptionType.Boolean, name: 'setting', description: 'Enable or disable the module' },
  { type: ApplicationCommandOptionType.String, name: 'punishment', description: 'Punishment to apply', choices: choice(PUNISHMENTS) },
  { type: ApplicationCommandOptionType.Integer, name: 'threshold', description: 'Actions in 10 seconds before punishment', min_value: 1, max_value: 100 },
  { type: ApplicationCommandOptionType.Boolean, name: 'command_detection', description: 'Count successful bot commands' },
];
const roleOption = {
  type: ApplicationCommandOptionType.Role,
  name: 'role',
  description: 'Role to configure',
  required: true,
};

const userOption = (required = true) => ({
  type: ApplicationCommandOptionType.User,
  name: 'user',
  description: 'User targeted by the command',
  required,
});

const reasonOption = {
  type: ApplicationCommandOptionType.String,
  name: 'reason',
  description: 'Reason for the action',
};

const definitions = {
  play: {
    options: [{
      type: ApplicationCommandOptionType.String,
      name: 'query',
      description: 'Spotify link or song search text',
      required: true,
    }],
  },
  skip: { options: [] },
  stop: { options: [] },
  pause: { options: [] },
  resume: { options: [] },
  volume: {
    options: [{
      type: ApplicationCommandOptionType.Integer,
      name: 'volume',
      description: 'Volume from 0 to 100',
      required: true,
      min_value: 0,
      max_value: 100,
    }],
  },
  queue: { options: [] },
  leave: { options: [] },
  language: { options: [] },
  quote: {
    options: [{ type: ApplicationCommandOptionType.String, name: 'message_id', description: 'Message ID in this channel' }],
  },
  afk: { options: [{ ...reasonOption, max_length: 250 }] },
  ig: {
    options: [{ type: ApplicationCommandOptionType.String, name: 'username', description: 'Instagram username' }],
  },
  lastfm: {
    subcommands: [
      { name: 'nowplaying', description: 'Show the connected Last.fm account and current track', options: [] },
      { name: 'login', description: 'Connect a Last.fm account by direct message', options: [] },
      { name: 'logout', description: 'Disconnect the Last.fm account', options: [] },
    ],
  },
  roblox: {
    options: [{ type: ApplicationCommandOptionType.String, name: 'username', description: 'Roblox username' }],
  },
  tiktok: {
    subcommands: [
      {
        name: 'profile',
        description: 'View a TikTok profile',
        options: [{ type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true }],
      },
      {
        name: 'add',
        description: 'Add a TikTok feed',
        options: [
          { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Notification channel', required: true },
          { type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true },
        ],
      },
      {
        name: 'live',
        description: 'Toggle live notifications',
        options: [
          { type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true },
          {
            type: ApplicationCommandOptionType.String,
            name: 'state',
            description: 'Turn live notifications on or off',
            required: true,
            choices: [{ name: 'on', value: 'on' }, { name: 'off', value: 'off' }],
          },
        ],
      },
      { name: 'list', description: 'List TikTok feeds', options: [] },
      {
        name: 'remove',
        description: 'Remove a TikTok feed',
        options: [
          { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Notification channel', required: true },
          { type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true },
        ],
      },
    ],
    groups: [{
      name: 'message',
      description: 'Configure TikTok post notifications',
      subcommands: [
        {
          name: 'set',
          description: 'Set the message for new posts',
          options: [
            { type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true },
            { type: ApplicationCommandOptionType.String, name: 'message', description: 'Notification message', required: true, max_length: 1800 },
            {
              type: ApplicationCommandOptionType.String,
              name: 'pingable',
              description: 'Allow user and role mentions',
              choices: [{ name: 'on', value: 'on' }, { name: 'off', value: 'off' }],
            },
          ],
        },
        {
          name: 'view',
          description: 'View the post notification message',
          options: [{ type: ApplicationCommandOptionType.String, name: 'username', description: 'TikTok username', required: true }],
        },
      ],
    }],
  },
  setup: {
    options: [],
    permissions: PermissionFlagsBits.Administrator,
  },
  ticket: {
    permissions: PermissionFlagsBits.ManageChannels,
    subcommands: [{ name: 'setup', description: 'Create the ticket panel', options: [] }],
  },
  set: {
    permissions: PermissionFlagsBits.ManageGuild,
    subcommands: [{ name: 'welcome', description: 'Set up welcome messages', options: [] }],
  },
  config: {
    groups: [{
      name: 'customize',
      description: "Customize the bot's server profile",
      subcommands: ['avatar', 'banner'].map((name) => ({
        name,
        description: `Change the bot's server ${name}`,
        options: [
          { type: ApplicationCommandOptionType.String, name: 'url', description: 'HTTPS image URL' },
          { type: ApplicationCommandOptionType.Attachment, name: 'attachment', description: 'Image attachment' },
        ],
      })),
    }],
  },
  restrictcommand: {
    permissions: PermissionFlagsBits.ManageGuild,
    options: [
      { type: ApplicationCommandOptionType.String, name: 'command', description: 'Command to restrict, or list' },
      { type: ApplicationCommandOptionType.Role, name: 'role', description: 'Role allowed to use the command' },
    ],
  },
  antinuke: {
    subcommands: [
      ...MODULES.filter((name) => name !== 'permissions').map((name) => ({
        name, description: `Configure the ${name} antinuke module`, options: moduleOptions,
      })),
      { name: 'settings', description: 'Show the current configuration', options: [] },
      { name: 'enable', description: 'Enable antinuke', options: [] },
      { name: 'disable', description: 'Disable antinuke', options: [] },
      {
        name: 'punishment',
        description: 'Change the antinuke punishment',
        options: [{
          type: ApplicationCommandOptionType.String,
          name: 'punishment',
          description: 'Punishment to apply',
          required: true,
          choices: ['ban', 'kick', 'strip'].map((value) => ({ name: value, value })),
        }],
      },
      {
        name: 'logs',
        description: 'Configure the log channel',
        options: [{
          type: ApplicationCommandOptionType.Channel,
          name: 'channel',
          description: 'Log channel; omit it to remove the current channel',
        }],
      },
      {
        name: 'limit',
        description: 'Configure an action limit',
        options: [
          {
            type: ApplicationCommandOptionType.String,
            name: 'action',
            description: 'Action to limit',
            required: true,
            choices: ['ban', 'kick', 'channelDelete', 'channelCreate', 'roleDelete', 'roleCreate', 'webhook', 'botAdd', 'perms']
              .map((value) => ({ name: value, value })),
          },
          {
            type: ApplicationCommandOptionType.Integer,
            name: 'amount',
            description: 'Actions allowed every 10 seconds',
            required: true,
            min_value: 1,
          },
        ],
      },
    ],
    groups: [
      {
        name: 'permissions', description: 'Configure permission monitoring',
        subcommands: [
          { name: 'configure', description: 'Configure the permissions module', options: moduleOptions },
          {
            name: 'watch', description: 'Watch a permission grant or removal',
            options: [
              { type: ApplicationCommandOptionType.String, name: 'direction', description: 'Change direction', required: true, choices: choice(['grant', 'remove']) },
              { type: ApplicationCommandOptionType.String, name: 'permission', description: 'Permission to watch', required: true, choices: choice(Object.keys(WATCHED_PERMISSIONS)) },
              { type: ApplicationCommandOptionType.String, name: 'punishment', description: 'Punishment to apply', required: true, choices: choice(PUNISHMENTS) },
            ],
          },
          {
            name: 'unwatch', description: 'Stop watching a permission change',
            options: [
              { type: ApplicationCommandOptionType.String, name: 'direction', description: 'Change direction', required: true, choices: choice(['grant', 'remove']) },
              { type: ApplicationCommandOptionType.String, name: 'permission', description: 'Permission to stop watching', required: true, choices: choice(Object.keys(WATCHED_PERMISSIONS)) },
            ],
          },
        ],
      },
      ...['whitelist', 'admin'].map((name) => ({
        name, description: `Manage antinuke ${name}`,
        subcommands: [
          { name: 'list', description: `List antinuke ${name}`, options: [] },
          { name: 'add', description: `Add a user to antinuke ${name}`, options: [userOption()] },
          { name: 'remove', description: `Remove a user from antinuke ${name}`, options: [userOption()] },
        ],
      })),
    ],
  },
  antinukeadmin: {
    subcommands: [
      { name: 'list', description: 'List antinuke administrators', options: [] },
      { name: 'add', description: 'Add an antinuke administrator', options: [userOption()] },
      { name: 'remove', description: 'Remove an antinuke administrator', options: [userOption()] },
    ],
  },
  whitelist: {
    subcommands: [
      { name: 'list', description: 'List whitelisted users', options: [] },
      { name: 'add', description: 'Add a user to the whitelist', options: [userOption()] },
      { name: 'remove', description: 'Remove a user from the whitelist', options: [userOption()] },
    ],
  },
  ban: {
    subcommands: [
      { name: 'add', description: 'Ban a user', options: [userOption(), reasonOption] },
      { name: 'recent', description: 'View the most recent bans', options: [] },
      {
        name: 'purge',
        description: 'Set the default message history deleted by a ban',
        options: [{ type: ApplicationCommandOptionType.String, name: 'duration', description: '0-7d, or off to disable' }],
      },
    ],
    permissions: PermissionFlagsBits.BanMembers,
  },
  hardban: {
    subcommands: [
      { name: 'add', description: 'Hardban a user', options: [userOption(), reasonOption] },
      { name: 'remove', description: 'Remove a hardban and unban a user', options: [userOption()] },
    ],
  },
  alias: {
    subcommands: [
      { name: 'add', description: 'Add a custom command alias', options: [
        { type: ApplicationCommandOptionType.String, name: 'alias', description: 'New alias', required: true },
        { type: ApplicationCommandOptionType.String, name: 'command', description: 'Existing command', required: true },
      ] },
      { name: 'remove', description: 'Remove a custom alias', options: [
        { type: ApplicationCommandOptionType.String, name: 'alias', description: 'Alias to remove', required: true },
      ] },
      { name: 'list', description: 'List custom aliases', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  autoresponder: {
    subcommands: [
      { name: 'add', description: 'Add an exact-match auto response', options: [
        { type: ApplicationCommandOptionType.String, name: 'trigger', description: 'Exact trigger', required: true, max_length: 100 },
        { type: ApplicationCommandOptionType.String, name: 'response', description: 'Response text', required: true, max_length: 2000 },
      ] },
      { name: 'remove', description: 'Remove an auto response', options: [
        { type: ApplicationCommandOptionType.String, name: 'trigger', description: 'Exact trigger', required: true },
      ] },
      { name: 'list', description: 'List auto responses', options: [] },
      { name: 'clear', description: 'Remove all auto responses after confirmation', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageChannels,
  },
  kick: { options: [userOption(), reasonOption], permissions: PermissionFlagsBits.KickMembers },
  lock: { options: [], permissions: PermissionFlagsBits.ManageChannels },
  purge: {
    options: [
      {
        type: ApplicationCommandOptionType.Integer,
        name: 'amount',
        description: 'Number of messages to delete',
        required: true,
        min_value: 1,
        max_value: 100,
      },
      userOption(false),
    ],
    permissions: PermissionFlagsBits.ManageMessages,
  },
  drag: {
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'members',
        description: 'Member mentions, IDs, or usernames separated by commas',
        required: true,
        max_length: 500,
      },
      {
        type: ApplicationCommandOptionType.Channel,
        name: 'channel',
        description: 'Voice channel to move them to',
        required: true,
        channel_types: [ChannelType.GuildVoice, ChannelType.GuildStageVoice],
      },
    ],
    permissions: PermissionFlagsBits.MoveMembers,
  },
  antiping: {
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'state',
        description: 'Configure antiping',
        choices: choice(['on', 'off', 'status', 'action', 'duration', 'nickname']),
      },
      { type: ApplicationCommandOptionType.String, name: 'value', description: 'Punishment, duration in minutes, or custom nickname' },
    ],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  antilink: {
    options: [{
      type: ApplicationCommandOptionType.String,
      name: 'state',
      description: 'Enable, disable, or view antilink',
      choices: choice(['on', 'off', 'status']),
    }],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  autotag: {
    options: [
      {
        type: ApplicationCommandOptionType.String,
        name: 'state',
        description: 'Configure new-member auto tag or run/stop auto tag all',
        choices: choice(['channel', 'all', 'stop', 'off', 'status']),
      },
      { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Text channel for welcome or all-member mentions', channel_types: [ChannelType.GuildText, ChannelType.GuildAnnouncement] },
      { type: ApplicationCommandOptionType.String, name: 'message', description: 'Message for autotag all; use {user} for each mention', max_length: 2000 },
    ],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  sx: {
    subcommands: [
      { name: 'add', description: 'Exempt a member from antiping and antilink', options: [userOption()] },
      { name: 'remove', description: 'Remove a member from the shared filter whitelist', options: [userOption()] },
      { name: 'list', description: 'List shared antiping and antilink exemptions', options: [] },
      { name: 'clear', description: 'Clear shared antiping and antilink exemptions', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  timeout: {
    options: [
      userOption(),
      {
        type: ApplicationCommandOptionType.String,
        name: 'duration',
        description: 'Duration, for example 10m, 2h, or 1d',
      },
      reasonOption,
    ],
    permissions: PermissionFlagsBits.ModerateMembers,
  },
  unban: { options: [userOption(), reasonOption], permissions: PermissionFlagsBits.BanMembers },
  unlock: { options: [], permissions: PermissionFlagsBits.ManageChannels },
  untimeout: { options: [userOption()], permissions: PermissionFlagsBits.ModerateMembers },
  avatar: { options: [userOption(false)] },
  help: {
    options: [{
      type: ApplicationCommandOptionType.String,
      name: 'command',
      description: 'Command to show help for',
    }],
  },
  ping: { options: [] },
  serverinfo: { options: [] },
  userinfo: { options: [userOption(false)] },
  names: { options: [userOption(false)] },
  clearnames: { options: [] },
  nuke: { options: [] },
  snipe: { options: [], permissions: PermissionFlagsBits.ManageMessages },
  cs: { options: [], permissions: PermissionFlagsBits.ManageMessages },
  autorole: {
    subcommands: [
      { name: 'add', description: 'Add a role to assign on join', options: [roleOption] },
      { name: 'remove', description: 'Stop assigning a role', options: [roleOption] },
      { name: 'list', description: 'List autoroles', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageRoles,
  },
  welcome: {
    subcommands: [
      { name: 'add', description: 'Add or update a channel welcome message', options: [
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel', required: true },
        { type: ApplicationCommandOptionType.String, name: 'text', description: 'Welcome text', required: true, max_length: 1800 },
        { type: ApplicationCommandOptionType.Integer, name: 'self_destruct', description: 'Delete after this many seconds', min_value: 1, max_value: 86400 },
      ] },
      { name: 'list', description: 'List welcome channels', options: [] },
      { name: 'remove', description: 'Remove a channel welcome message', options: [
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel', required: true },
      ] },
      { name: 'variables', description: 'Show welcome message variables', options: [] },
      { name: 'view', description: 'View a channel welcome message', options: [
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel' },
      ] },
      { name: 'channel', description: 'Set the welcome channel', options: [
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel', required: true },
      ] },
      { name: 'message', description: 'Set welcome text; use {user} and {server}', options: [
        { type: ApplicationCommandOptionType.String, name: 'text', description: 'Welcome text', required: true, max_length: 1800 },
      ] },
      { name: 'thumbnail', description: 'Set an image URL or enter remove', options: [
        { type: ApplicationCommandOptionType.String, name: 'url', description: 'Image URL or remove', required: true },
      ] },
      { name: 'button-add', description: 'Add a link button', options: [
        { type: ApplicationCommandOptionType.String, name: 'label', description: 'Button label', required: true, max_length: 80 },
        { type: ApplicationCommandOptionType.String, name: 'url', description: 'Button URL', required: true },
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel to configure' },
      ] },
      { name: 'button-remove', description: 'Remove a link button', options: [
        { type: ApplicationCommandOptionType.String, name: 'label', description: 'Button label', required: true },
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel to configure' },
      ] },
      { name: 'test', description: 'Send a test welcome message', options: [
        { type: ApplicationCommandOptionType.Channel, name: 'channel', description: 'Welcome channel to test' },
      ] },
      { name: 'disable', description: 'Disable and clear welcome settings', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageGuild,
  },
  settings: {
    groups: [
      { name: 'staff', description: 'Manage antinuke staff roles', subcommands: [{
        name: 'set', description: 'Set a staff role', options: [
          roleOption,
          { type: ApplicationCommandOptionType.Boolean, name: 'setting', description: 'Add or remove the staff role', required: true },
        ],
      }] },
      { name: 'jail', description: 'Configure the jail role', subcommands: [{
        name: 'set', description: 'Set the jail role', options: [roleOption],
      }] },
    ],
  },
  forcenick: {
    options: [
      userOption(),
      {
        type: ApplicationCommandOptionType.String,
        name: 'nickname',
        description: 'New nickname; omit to reset it',
        max_length: 32,
      },
    ],
    permissions: PermissionFlagsBits.ManageNicknames,
  },
  role: {
    options: [
      userOption(),
      {
        type: ApplicationCommandOptionType.Role,
        name: 'role',
        description: 'Role to toggle',
        required: true,
      },
    ],
    permissions: PermissionFlagsBits.ManageRoles,
  },
  rolecreate: {
    options: [
      { type: ApplicationCommandOptionType.String, name: 'name', description: 'Name of the role', required: true, max_length: 100 },
      { type: ApplicationCommandOptionType.String, name: 'color', description: 'Optional hex color, for example #000000' },
    ],
    permissions: PermissionFlagsBits.ManageRoles,
  },
  roledelete: { options: [roleOption], permissions: PermissionFlagsBits.ManageRoles },
  roleicon: {
    options: [
      { type: ApplicationCommandOptionType.String, name: 'emoji', description: 'Unicode or custom Discord emoji', required: true },
      roleOption,
    ],
    permissions: PermissionFlagsBits.ManageRoles,
  },
  roles: { options: [] },
  slowmode: {
    options: [{
      type: ApplicationCommandOptionType.Integer,
      name: 'seconds',
      description: 'Slowmode duration in seconds',
      required: true,
      min_value: 0,
      max_value: 21600,
    }],
    permissions: PermissionFlagsBits.ManageChannels,
  },
  hide: { options: [], permissions: PermissionFlagsBits.ManageChannels },
  unhide: { options: [], permissions: PermissionFlagsBits.ManageChannels },
  say: {
    options: [{
      type: ApplicationCommandOptionType.String,
      name: 'message',
      description: 'Message to send',
      required: true,
      max_length: 4000,
    }],
    permissions: PermissionFlagsBits.Administrator,
  },
  vc: {
    subcommands: [
      { name: 'setup', description: 'Create the VoiceMaster channels and interface', options: [] },
      { name: 'reset', description: 'Remove the VoiceMaster setup', options: [] },
    ],
    permissions: PermissionFlagsBits.ManageChannels,
  },
};

function toSlashCommand(command) {
  const definition = definitions[command.name];
  if (!definition) {
    throw new Error(`Missing slash command definition for "${command.name}".`);
  }
  const result = {
    name: command.name,
    description: (command.description || 'Run the command').slice(0, 100),
    dm_permission: false,
  };

  if (definition.permissions) result.default_member_permissions = definition.permissions.toString();
  if (definition.options) result.options = definition.options;
  if (definition.subcommands || definition.groups) {
    result.options = (definition.subcommands || []).map((subcommand) => ({
      type: ApplicationCommandOptionType.Subcommand,
      ...subcommand,
    }));
    result.options.push(...(definition.groups || []).map((group) => ({
      type: ApplicationCommandOptionType.SubcommandGroup,
      name: group.name,
      description: group.description,
      options: group.subcommands.map((subcommand) => ({
        type: ApplicationCommandOptionType.Subcommand,
        ...subcommand,
      })),
    })));
  }
  return result;
}

function categorizedSlashCommands(commands) {
  const categories = new Map([
    ['antinuke', { name: 'antinuke', description: 'Antinuke configuration', dm_permission: false, options: [] }],
    ['moderation', { name: 'moderacion', description: 'Moderation commands', dm_permission: false, options: [] }],
    ['utility', { name: 'utilidades', description: 'Utility commands', dm_permission: false, options: [] }],
    ['antiping', { name: 'antiping', description: 'Antiping and shared exemptions', dm_permission: false, options: [] }],
    ['antilink', { name: 'antilink', description: 'Antilink configuration', dm_permission: false, options: [] }],
  ]);
  const routes = new Map();
  const musicCommands = new Set(['play', 'skip', 'stop', 'pause', 'resume', 'volume', 'queue', 'leave']);
  for (const command of commands) {
    const category = ['antiping', 'sx'].includes(command.name) ? 'antiping'
      : command.name === 'antilink' ? 'antilink' : command.category;
    const root = categories.get(category);
    if (!root) throw new Error(`Unknown slash category for "${command.name}": ${category}`);
    const original = toSlashCommand(command);
    const definition = definitions[command.name];
    if (musicCommands.has(command.name)) {
      let musicGroup = root.options.find((option) =>
        option.type === ApplicationCommandOptionType.SubcommandGroup && option.name === 'music');
      if (!musicGroup) {
        musicGroup = {
          type: ApplicationCommandOptionType.SubcommandGroup,
          name: 'music',
          description: 'Music playback commands',
          options: [],
        };
        root.options.push(musicGroup);
      }
      musicGroup.options.push({
        type: ApplicationCommandOptionType.Subcommand,
        name: command.name,
        description: original.description,
        options: original.options,
      });
      const key = `${root.name}:music:${command.name}`;
      if (routes.has(key)) throw new Error(`Duplicate categorized slash route: ${key}`);
      routes.set(key, { command, group: null, subcommand: null, permissions: definition.permissions });
      continue;
    }
    const grouped = Boolean(definition.subcommands || definition.groups);
    const name = ['antiping', 'antilink'].includes(command.name) ? 'configurar' : command.name;
    const addRoute = (group, subcommand, originalGroup, originalSubcommand) => {
      const key = `${root.name}:${group || ''}:${subcommand}`;
      if (routes.has(key)) throw new Error(`Duplicate categorized slash route: ${key}`);
      routes.set(key, { command, group: originalGroup, subcommand: originalSubcommand,
        permissions: definition.permissions });
    };
    if (!grouped) {
      root.options.push({ type: ApplicationCommandOptionType.Subcommand, name, description: original.description, options: original.options });
      addRoute(null, name, null, null);
      continue;
    }
    const options = [];
    for (const entry of original.options) {
      if (entry.type === ApplicationCommandOptionType.Subcommand) {
        options.push(entry);
        addRoute(name, entry.name, null, entry.name);
      } else {
        for (const subcommand of entry.options) {
          const flatName = `${entry.name}-${subcommand.name}`;
          options.push({ ...subcommand, name: flatName });
          addRoute(name, flatName, entry.name, subcommand.name);
        }
      }
    }
    if (options.length > 25) throw new Error(`Too many subcommands in "${root.name} ${name}".`);
    root.options.push({ type: ApplicationCommandOptionType.SubcommandGroup, name, description: original.description, options });
  }
  const result = [...categories.values()].filter((category) => category.options.length);
  for (const category of result) {
    if (category.options.length > 25) throw new Error(`Too many commands in slash category "${category.name}".`);
    if (new Set(category.options.map((option) => option.name)).size !== category.options.length) {
      throw new Error(`Duplicate command name in slash category "${category.name}".`);
    }
  }
  return { commands: result, routes };
}

function categorizedRoute(interaction, client) {
  if (!['antinuke', 'moderacion', 'utilidades', 'antiping', 'antilink'].includes(interaction.commandName)) return null;
  const group = interaction.options.getSubcommandGroup(false);
  const subcommand = interaction.options.getSubcommand(false);
  if (!subcommand) return null;
  const { routes } = categorizedSlashCommands(client.commands.values());
  return routes.get(`${interaction.commandName}:${group || ''}:${subcommand}`) || null;
}

function optionValue(interaction, name) {
  const option = interaction.options.get(name);
  if (!option || option.value === undefined || option.value === null) return null;
  if (option.type === ApplicationCommandOptionType.Boolean) return String(option.value);
  if (option.type === ApplicationCommandOptionType.User) return option.user.id;
  if (option.type === ApplicationCommandOptionType.Channel) return option.channel.id;
  if (option.type === ApplicationCommandOptionType.Role) return option.role.id;
  return String(option.value);
}

function interactionContext(interaction, client, route) {
  const command = route?.command || client.commands.get(interaction.commandName);
  const definition = definitions[command.name] || { options: [] };
  const subcommand = route ? route.subcommand : interaction.options.getSubcommand(false);
  const group = route ? route.group : interaction.options.getSubcommandGroup(false);
  const args = [];

  if (group) args.push(group);
  if (subcommand) args.push(subcommand);
  if (command.name === 'tiktok') {
    args.length = 0;
    if (group === 'message' && subcommand === 'set') {
      args.push('message', 'set', optionValue(interaction, 'username'), optionValue(interaction, 'message'));
      const pingable = optionValue(interaction, 'pingable');
      if (pingable !== null) args.push('--pingable', pingable);
    } else if (group === 'message' && subcommand === 'view') {
      args.push('message', 'view', optionValue(interaction, 'username'));
    } else if (subcommand === 'profile') {
      args.push('profile', optionValue(interaction, 'username'));
    } else if (subcommand === 'add' || subcommand === 'remove') {
      args.push(subcommand, optionValue(interaction, 'channel'), optionValue(interaction, 'username'));
    } else if (subcommand === 'live') {
      args.push('live', optionValue(interaction, 'username'), optionValue(interaction, 'state'));
    } else if (subcommand === 'list') {
      args.push('list');
    }
  } else if (command.name === 'drag') {
    const members = optionValue(interaction, 'members') || '';
    args.push(...members.split(',').map((member) => member.trim()).filter(Boolean));
    args.push(optionValue(interaction, 'channel'));
  } else if (command.name === 'sx') {
    args.length = 0;
    if (subcommand === 'list' || subcommand === 'clear') {
      args.push(subcommand);
    } else {
      args.push(subcommand, optionValue(interaction, 'user'));
    }
  } else if (command.name === 'antinuke' && group === 'permissions' && subcommand === 'configure') {
    args.pop();
    for (const key of ['setting', 'punishment', 'threshold', 'command_detection']) {
      const value = optionValue(interaction, key);
      if (value !== null) args.push(`${key}:${value}`);
    }
  } else if (command.name === 'antinuke' && group === 'permissions' && subcommand === 'watch') {
    for (const key of ['direction', 'permission', 'punishment']) args.push(`${key}:${optionValue(interaction, key)}`);
  } else if (command.name === 'antinuke' && group === 'permissions' && subcommand === 'unwatch') {
    for (const key of ['direction', 'permission']) args.push(`${key}:${optionValue(interaction, key)}`);
  } else if (command.name === 'antinuke' && ['whitelist', 'admin'].includes(group) && subcommand !== 'list') {
    args.push(optionValue(interaction, 'user'));
  } else if (command.name === 'config') {
    const url = optionValue(interaction, 'url');
    if (url !== null) args.push(url);
  } else if (command.name === 'settings') {
    args.push(optionValue(interaction, 'role'));
    const setting = optionValue(interaction, 'setting');
    if (setting !== null) args.push(setting);
  } else if (command.name === 'antinuke' && MODULES.includes(subcommand)) {
    for (const key of ['setting', 'punishment', 'threshold', 'command_detection']) {
      const value = optionValue(interaction, key);
      if (value !== null) args.push(`${key}:${value}`);
    }
  } else if (subcommand === 'punishment') args.push(optionValue(interaction, 'punishment'));
  else if (subcommand === 'limit') {
    args.push(optionValue(interaction, 'action'), optionValue(interaction, 'amount'));
  } else if (subcommand === 'logs') {
    args.push(optionValue(interaction, 'channel') || '');
  } else if (command.name === 'ban') {
    if (subcommand === 'add') {
      args.push(optionValue(interaction, 'user'));
      args.push(...(optionValue(interaction, 'reason') || '').split(/\s+/).filter(Boolean));
    } else if (subcommand === 'purge') {
      const duration = optionValue(interaction, 'duration');
      if (duration !== null) args.push(duration);
    }
  } else if (command.name === 'kick') {
    args.push(optionValue(interaction, 'user'), ...(optionValue(interaction, 'reason') || '').split(/\s+/).filter(Boolean));
  } else if (command.name === 'timeout') {
    args.push(
      optionValue(interaction, 'user'),
      optionValue(interaction, 'duration') || '5m',
      ...(optionValue(interaction, 'reason') || '').split(/\s+/).filter(Boolean),
    );
  } else if (command.name === 'hardban') {
    args.push(optionValue(interaction, 'user'));
    if (optionValue(interaction, 'reason')) args.push(optionValue(interaction, 'reason'));
  } else if (command.name === 'alias' && subcommand !== 'list') {
    args.push(optionValue(interaction, 'alias'));
    if (subcommand === 'add') args.push(optionValue(interaction, 'command'));
  } else if (command.name === 'autoresponder' && ['add', 'remove'].includes(subcommand)) {
    args.push(optionValue(interaction, 'trigger'));
    if (subcommand === 'add') args.push(',', optionValue(interaction, 'response'));
  } else if (command.name === 'autorole' && subcommand !== 'list') {
    args.push(optionValue(interaction, 'role'));
  } else if (command.name === 'welcome') {
    if (subcommand.startsWith('button-')) {
      args[0] = 'button';
      args.push(subcommand.slice('button-'.length));
      const channel = optionValue(interaction, 'channel');
      if (channel !== null) args.push(channel);
      args.push(optionValue(interaction, 'label'));
      if (subcommand === 'button-add') args.push(optionValue(interaction, 'url'));
    } else if (subcommand === 'add') {
      args.push(optionValue(interaction, 'channel'), optionValue(interaction, 'text'));
      const seconds = optionValue(interaction, 'self_destruct');
      if (seconds !== null) args.push('--self_destruct', seconds);
    } else {
      const key = { channel: 'channel', message: 'text', thumbnail: 'url', remove: 'channel', view: 'channel', test: 'channel' }[subcommand];
      const value = key ? optionValue(interaction, key) : null;
      if (value !== null) args.push(value);
    }
  } else if (['whitelist', 'antinukeadmin'].includes(command.name) && subcommand !== 'list') {
    args.push(optionValue(interaction, 'user'));
  } else {
    for (const option of definition.options || []) {
      const value = optionValue(interaction, option.name);
      if (value !== null) args.push(value);
    }
  }

  const mentionedMembers = new Collection();
  const mentionedChannels = new Collection();
  const mentionedUsers = new Collection();
  const mentionedRoles = new Collection();
  const userId = optionValue(interaction, 'user');
  const channelId = optionValue(interaction, 'channel');
  const roleId = optionValue(interaction, 'role');
  if (userId) {
    const user = interaction.options.getUser('user');
    const member = interaction.options.getMember('user');
    if (user) mentionedUsers.set(user.id, user);
    if (member) mentionedMembers.set(member.id, member);
  }
  if (channelId) {
    const channel = interaction.options.getChannel('channel');
    if (channel) mentionedChannels.set(channel.id, channel);
  }
  if (roleId) {
    const role = interaction.options.getRole('role');
    if (role) mentionedRoles.set(role.id, role);
  }

  const message = {
    isSlash: true,
    author: interaction.user,
    member: interaction.member,
    guild: interaction.guild,
    client,
    channel: interaction.channel,
    attachments: command.name === 'config'
      ? new Collection(interaction.options.getAttachment('attachment')
        ? [['attachment', interaction.options.getAttachment('attachment')]]
        : [])
      : new Collection(),
    mentions: {
      members: mentionedMembers,
      users: mentionedUsers,
      channels: mentionedChannels,
      roles: mentionedRoles,
    },
    delete: async () => {},
    reply: async (payload) => {
      if (interaction.replied || interaction.deferred) {
        const sent = await interaction.editReply(payload);
        if (sent?.createMessageComponentCollector) return sent;
        if (typeof interaction.fetchReply === 'function') {
          return await interaction.fetchReply();
        }
        return null;
      }
      const sent = await interaction.reply(payload);
      if (sent?.createMessageComponentCollector) return sent;
      if (typeof interaction.fetchReply === 'function') {
        return await interaction.fetchReply();
      }
      return null;
    },
    fetchReply: () => typeof interaction.fetchReply === 'function'
      ? interaction.fetchReply()
      : null,
  };
  return { message, args };
}

async function registerSlashCommands(client) {
  const commands = [...client.commands.values()].map(toSlashCommand);
  const token = process.env.DISCORD_TOKEN || process.env.TOKEN;
  if (!token) throw new Error('Set DISCORD_TOKEN or TOKEN to register slash commands.');
  const rest = new REST({ version: '10' }).setToken(token);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
  await Promise.all(
    [...client.guilds.cache.keys()].map((guildId) =>
      rest.put(Routes.applicationGuildCommands(client.user.id, guildId), { body: commands })),
  );
  console.log(`Registered ${commands.length} slash commands in ${client.guilds.cache.size} server(s).`);
}

module.exports = { categorizedSlashCommands, categorizedRoute, interactionContext, registerSlashCommands, toSlashCommand };
