/**
 * js/event_bus.js
 * Lightweight Pub/Sub Event Bus for decoupled gameplay/telemetry events.
 * Used by collisions.js, navalMine.js, projectiles.js, dodgeball_helpers.js.
 */

class EventBus {
    constructor() {
        this._listeners = new Map();
    }

    on(eventName, fn) {
        if (typeof fn !== 'function') return () => {};
        let list = this._listeners.get(eventName);
        if (!list) {
            list = [];
            this._listeners.set(eventName, list);
        }
        list.push(fn);
        return () => this.off(eventName, fn);
    }

    off(eventName, fn) {
        const list = this._listeners.get(eventName);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx !== -1) list.splice(idx, 1);
    }

    emit(eventName, payload) {
        const list = this._listeners.get(eventName);
        if (!list || list.length === 0) return;
        for (let i = 0; i < list.length; i++) {
            try {
                list[i](payload);
            } catch (err) {
                console.error(`[EventBus] Error in listener for "${eventName}":`, err);
            }
        }
    }

    clear(eventName) {
        if (eventName) this._listeners.delete(eventName);
        else this._listeners.clear();
    }
}

const GameEvents = new EventBus();
if (typeof window !== 'undefined') {
    window.EventBus = EventBus;
    window.GameEvents = GameEvents;
}
if (typeof global !== 'undefined') {
    global.EventBus = EventBus;
    global.GameEvents = GameEvents;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { EventBus, GameEvents };
}
