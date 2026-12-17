// In-process event bus. Services emit domain events; Socket.IO (Phase 7) subscribes and broadcasts.
const { EventEmitter } = require('events');

const bus = new EventEmitter();
bus.setMaxListeners(20);
module.exports = bus;
