/** Hands key presses to the game, one at a time. */
export class KeyQueue {
  constructor() {
    // Keys pressed but not used yet.
    this.pendingKeys = [];
    // Called with the next key when something is waiting for one.
    this.keyListener = null;
  }

  press(keyName) {
    if (this.keyListener) {
      const listener = this.keyListener;
      this.keyListener = null;
      listener(keyName);
    } else {
      this.pendingKeys.push(keyName);
    }
  }

  /** Forgets the keys pressed but not used yet. */
  clear() {
    this.pendingKeys = [];
  }

  waitForKey() {
    if (this.pendingKeys.length > 0) {
      return Promise.resolve(this.pendingKeys.shift());
    }

    return new Promise((resolve) => {
      this.keyListener = resolve;
    });
  }

  /** Waits for some time, or until a key is pressed. */
  pause(milliseconds) {
    // Ignore keys typed before the pause started.
    this.clear();

    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.keyListener = null;
        resolve();
      }, milliseconds);

      this.keyListener = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
}
