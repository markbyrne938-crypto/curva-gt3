// The website version has no server, so there is no shared lap board and no live session here. The game asks this
// object about them and always hears "nobody there"; ghost codes (Ghosts in the menu) work without any of it.
export class Online {
  constructor() { this.db = this.uid = this.room = this.mine = this.live = null; this.names = {}; this.others = new Map(); this.onStart = this.onChange = this.onGone = null; }
  connect() { return Promise.resolve(this); }
  board() { return Promise.resolve(null); }
  rating() { return Promise.resolve(); }
  post() { return Promise.reject(new Error('not available')); }
  remove() { return Promise.resolve(); }
  ghost() { return Promise.reject(new Error('not available')); }
  join() { return Promise.resolve(false); }
  leave() {}
  start() { return Promise.resolve(); }
  myPeer() { return ''; }
  nameOf() { return 'Driver'; }
  send() {}
  step() {}
}
