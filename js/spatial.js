/**
 * spatial.js - High-Performance 2D Spatial Indexing
 * Tusks
 *
 * Uses:
 * - Flatbush: Packed Hilbert R-tree for static scene obstacles (O(log N) lookup)
 * - RBush: Dynamic 2D R-tree for live entities & collision broadphase
 * Fallback: Pure array iteration if libraries unavailable.
 */

let obstacleIndex = null;
let obstacleIndexedList = [];
let entityIndex = null;
let _cachedFlatbushClass = undefined;
let _cachedRBushClass = undefined;

function getFlatbushClass() {
    if (_cachedFlatbushClass !== undefined) return _cachedFlatbushClass;
    if (typeof Flatbush !== 'undefined') return (_cachedFlatbushClass = Flatbush);
    if (typeof window !== 'undefined' && window.Flatbush) return (_cachedFlatbushClass = window.Flatbush);
    if (typeof globalThis !== 'undefined' && globalThis.Flatbush) return (_cachedFlatbushClass = globalThis.Flatbush);
    if (typeof global !== 'undefined' && global.Flatbush) return (_cachedFlatbushClass = global.Flatbush);
    if (typeof require !== 'undefined') {
        try { return (_cachedFlatbushClass = require('./lib/flatbush.min.js')); } catch (e) {}
    }
    return (_cachedFlatbushClass = null);
}

function getRBushClass() {
    if (_cachedRBushClass !== undefined) return _cachedRBushClass;
    if (typeof RBush !== 'undefined') return (_cachedRBushClass = RBush);
    if (typeof window !== 'undefined' && window.RBush) return (_cachedRBushClass = window.RBush);
    if (typeof globalThis !== 'undefined' && globalThis.RBush) return (_cachedRBushClass = globalThis.RBush);
    if (typeof global !== 'undefined' && global.RBush) return (_cachedRBushClass = global.RBush);
    if (typeof require !== 'undefined') {
        try { return (_cachedRBushClass = require('./lib/rbush.min.js')); } catch (e) {}
    }
    return (_cachedRBushClass = null);
}

/**
 * Rebuilds the static Flatbush index whenever arena obstacles are generated.
 */
function rebuildObstacleSpatialIndex() {
    const isHarvest = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
    const isOff = (typeof obstacleSetting !== 'undefined' && obstacleSetting === 'off' && !isHarvest);
    const rawObs = (typeof obstacles !== 'undefined' && obstacles) ? obstacles : [];
    const obs = !isOff ? rawObs : rawObs.filter(o => o && o.isManual);
    if (!obs || obs.length === 0) {
        obstacleIndex = null;
        obstacleIndexedList = [];
        return;
    }

    obstacleIndexedList = obs.slice();
    const FlatbushClass = getFlatbushClass();
    if (FlatbushClass) {
        try {
            obstacleIndex = new FlatbushClass(obs.length);
            for (let i = 0; i < obs.length; i++) {
                const o = obs[i];
                const r = (o.radius || Math.max(o.width || 60, o.height || 60) * 0.5) + 6;
                obstacleIndex.add(o.x - r, o.y - r, o.x + r, o.y + r);
            }
            obstacleIndex.finish();
        } catch (err) {
            obstacleIndex = null;
        }
    } else {
        obstacleIndex = null;
    }
}

// Reusable scratch objects to eliminate per-query GC allocations
const _nearbyObsResults = [];
const _entitySearchBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
const _nearbyEntityResults = [];
const _rbushItemPool = [];
const _rbushActiveItems = [];

/**
 * Queries obstacles within a 2D bounding radius using Flatbush.
 * Returns a reusable array of candidate obstacles.
 */
function getNearbyObstacles(x, y, radius) {
    const isHarvest = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
    const isOff = (typeof obstacleSetting !== 'undefined' && obstacleSetting === 'off' && !isHarvest);
    if (typeof obstacles === 'undefined' || !obstacles || obstacles.length === 0) {
        _nearbyObsResults.length = 0;
        return _nearbyObsResults;
    }
    if (isOff && (!obstacleIndex || obstacleIndexedList.length === 0)) {
        _nearbyObsResults.length = 0;
        return _nearbyObsResults;
    }
    if (!obstacleIndex || obstacleIndexedList.length === 0) {
        return (typeof obstacles !== 'undefined') ? obstacles : [];
    }

    const minX = x - radius;
    const minY = y - radius;
    const maxX = x + radius;
    const maxY = y + radius;

    const indices = obstacleIndex.search(minX, minY, maxX, maxY);
    _nearbyObsResults.length = 0;
    for (let i = 0; i < indices.length; i++) {
        const obs = obstacleIndexedList[indices[i]];
        if (obs) _nearbyObsResults.push(obs);
    }
    return _nearbyObsResults;
}

/**
 * Rebuilds dynamic RBush index for live entities during frame collision phase.
 */
function rebuildEntitySpatialIndex(aliveEntities) {
    if (!aliveEntities || aliveEntities.length === 0) {
        if (entityIndex && typeof entityIndex.clear === 'function') entityIndex.clear();
        else entityIndex = null;
        return;
    }

    const RBushClass = getRBushClass();
    if (RBushClass) {
        try {
            if (!entityIndex) {
                entityIndex = new RBushClass(9);
            } else if (typeof entityIndex.clear === 'function') {
                entityIndex.clear();
            }
            const count = aliveEntities.length;
            _rbushActiveItems.length = count;
            for (let i = 0; i < count; i++) {
                const e = aliveEntities[i];
                const r = (e.baseWidth || 28) * 1.6 + 45;
                let poolItem = _rbushItemPool[i];
                if (!poolItem) {
                    poolItem = { minX: 0, minY: 0, maxX: 0, maxY: 0, entity: null };
                    _rbushItemPool[i] = poolItem;
                }
                poolItem.minX = e.x - r;
                poolItem.minY = e.y - r;
                poolItem.maxX = e.x + r;
                poolItem.maxY = e.y + r;
                poolItem.entity = e;
                _rbushActiveItems[i] = poolItem;
            }
            entityIndex.load(_rbushActiveItems);
        } catch (err) {
            entityIndex = null;
        }
    } else {
        entityIndex = null;
    }
}

/**
 * Queries candidate entities near (x, y) within radius.
 */
function getNearbyEntities(x, y, radius) {
    _nearbyEntityResults.length = 0;
    if (!entityIndex) {
        if (typeof entities !== 'undefined' && entities) {
            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (ent && !ent.isDead) _nearbyEntityResults.push(ent);
            }
        }
        return _nearbyEntityResults;
    }

    _entitySearchBox.minX = x - radius;
    _entitySearchBox.minY = y - radius;
    _entitySearchBox.maxX = x + radius;
    _entitySearchBox.maxY = y + radius;

    const hits = entityIndex.search(_entitySearchBox);
    for (let i = 0; i < hits.length; i++) {
        const ent = hits[i].entity;
        if (ent && !ent.isDead) {
            _nearbyEntityResults.push(ent);
        }
    }
    return _nearbyEntityResults;
}

// Expose globals across window and globalThis
if (typeof window !== 'undefined') {
    window.rebuildObstacleSpatialIndex = rebuildObstacleSpatialIndex;
    window.getNearbyObstacles = getNearbyObstacles;
    window.rebuildEntitySpatialIndex = rebuildEntitySpatialIndex;
    window.getNearbyEntities = getNearbyEntities;
}
if (typeof globalThis !== 'undefined') {
    globalThis.rebuildObstacleSpatialIndex = rebuildObstacleSpatialIndex;
    globalThis.getNearbyObstacles = getNearbyObstacles;
    globalThis.rebuildEntitySpatialIndex = rebuildEntitySpatialIndex;
    globalThis.getNearbyEntities = getNearbyEntities;
}
