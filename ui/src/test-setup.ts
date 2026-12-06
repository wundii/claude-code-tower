// The test DOM (happy-dom) rejects the `finished` promise of an animation that is cancelled and
// reports it as an unhandled error. A browser marks that promise as handled, as the Web
// Animations standard says. This does the same, so Svelte's transitions can run in tests.

const cancel = Animation.prototype.cancel;

Animation.prototype.cancel = function cancelQuietly(this: Animation) {
  this.finished.catch(() => undefined);
  cancel.call(this);
};
