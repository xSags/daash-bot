const { add } = require('../utils/deletedMessages');

module.exports = {
  name: 'messageDelete',
  async execute(client, message) {
    add(message);
  },
};
