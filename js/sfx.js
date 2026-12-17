/**
 * js/sfx.js
 * Global SoundFX singleton initialization (methods loaded via js/sfx/sfx_*.js).
 */
const sfx = new SoundFX();
if (typeof window !== 'undefined') {
    ['pointerdown', 'keydown', 'click'].forEach(evt => window.addEventListener(evt, () => sfx.init(), { once: true }));
}
