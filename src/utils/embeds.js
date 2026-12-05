const { EmbedBuilder } = require('discord.js');
const COLORS = { main: 0x2b2d31, success: 0x57f287, error: 0xed4245, warn: 0xfee75c };
const base = (color, description) => new EmbedBuilder().setColor(color).setDescription(description);

module.exports = {
  COLORS,
  success: (m) => base(COLORS.success, m),
  error: (m) => base(COLORS.error, m),
  warn: (m) => base(COLORS.warn, m),
  info: (m) => base(COLORS.main, m),
  custom: () => new EmbedBuilder().setColor(COLORS.main),
};