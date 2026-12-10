const { ContainerBuilder, MessageFlags, PermissionFlagsBits, SeparatorBuilder, TextDisplayBuilder } = require('discord.js');

function container(...components) {
  const box = new ContainerBuilder();
  for (const component of components) box.addTextDisplayComponents(new TextDisplayBuilder().setContent(component));
  return { flags: MessageFlags.IsComponentsV2, components: [box], allowedMentions: { parse: [] } };
}

function notice(message, text, { success = false, warning = false } = {}) {
  return container(`${success ? '✅ ' : warning ? '⚠️ ' : ''}<@${message.author.id}>: ${text}`);
}

function permissionDenied(message, permission) {
  const name = permission === PermissionFlagsBits.ManageRoles ? 'manage_roles'
    : permission === PermissionFlagsBits.Administrator ? 'administrator' : null;
  return name ? notice(message, `You're **missing** permission:\n\`${name}\``, { warning: true }) : null;
}

function commandHelp({ title, description, permission, aliases, cooldown, information, syntax, example, module, page }) {
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${title}\n\n${description}`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${permission ? `**Permission:** ${permission}\n` : ''}**Aliases:** ${aliases || 'n/a'}${cooldown ? `\n**Cooldown:** ${cooldown}` : ''}${information ? `\n**Information:** ${information}` : ''}\n\n**Syntax:** \`${syntax}\`\n**Example:** \`${example}\`\n\n-# ${page ? `${page} · ` : ''}Module: ${module}`,
    ));
  return { flags: MessageFlags.IsComponentsV2, components: [box], allowedMentions: { parse: [] } };
}

module.exports = { container, notice, permissionDenied, commandHelp };
