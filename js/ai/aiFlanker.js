// ============================================================================
// AI FLANKER MODULE (js/ai/aiFlanker.js)
// Forwarding wrapper / alias to AIDefault (js/ai/aiDefault.js)
// Preserves complete backward compatibility across all legacy callers
// ============================================================================

if (typeof AIDefault !== 'undefined') {
    var AIFlanker = AIDefault;
} else if (typeof window !== 'undefined' && window.AIDefault) {
    var AIFlanker = window.AIDefault;
}

if (typeof window !== 'undefined') {
    window.AIFlanker = (typeof AIDefault !== 'undefined' ? AIDefault : (window.AIDefault || AIFlanker));
}
if (typeof global !== 'undefined') {
    global.AIFlanker = (typeof AIDefault !== 'undefined' ? AIDefault : (global.AIDefault || AIFlanker));
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = (typeof AIDefault !== 'undefined' ? AIDefault : AIFlanker);
}
