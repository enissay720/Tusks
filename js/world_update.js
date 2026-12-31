/**
 * js/world_update.js
 * Per-tick ragdoll, projectile/mine/dodgeball, and pooled particle compaction.
 */
function updateWorldParticlesAndEntities(dt) {
    // 1. Ragdoll Pieces Compaction
    let ragWrite = 0;
    for (let r = 0; r < ragdollPieces.length; r++) {
        const p = ragdollPieces[r];
        p.update(dt);
        if (!p.hasBurstIntoOrbs && (p.life > 0 || p.isDematerializing || p.isSwimmingToWall)) ragdollPieces[ragWrite++] = p;
    }
    ragdollPieces.length = ragWrite;
    if (ragWrite > 1 && typeof resolveRagdollPieceCollisions === 'function') {
        resolveRagdollPieceCollisions(ragdollPieces);
    }

    // 1b. XP Orbs & Dead Fish Corpses Update
    if (typeof updateXpOrbs === 'function') {
        updateXpOrbs(dt);
    }

    // 1c. Naval Mines Update
    if (typeof updateNavalMines === 'function') {
        updateNavalMines(dt);
    }

    // 1d. Dodgeballs Update
    if (typeof updateDodgeballs === 'function') {
        updateDodgeballs(dt);
    }

    // 1e. Grabbable Items (Mini Mines, etc.) Update
    if (typeof updateGrabbableItems === 'function') {
        updateGrabbableItems(dt);
    }
    if (typeof updateRubyWandSystem === 'function') {
        updateRubyWandSystem(dt);
    }

    // 2. Sparks & Particles Compaction (with Pool Recycling)
    let pWrite = 0;
    for (let r = 0; r < particles.length; r++) {
        const pt = particles[r];
        pt.update(dt);
        if (pt.life > 0) {
            particles[pWrite++] = pt;
        } else if (pt.trail && typeof recycleSliceSwoopParticle === 'function') {
            recycleSliceSwoopParticle(pt);
        } else if (pt.isHarpoonScrape && typeof recycleHarpoonScrapeFX === 'function') {
            recycleHarpoonScrapeFX(pt);
        } else if (pt.isHarpoonImpact && typeof recycleHarpoonImpactFX === 'function') {
            recycleHarpoonImpactFX(pt);
        } else if (pt.isDodgeballHitStar && typeof recycleDodgeballHitStarFX === 'function') {
            recycleDodgeballHitStarFX(pt);
        } else if (pt.isMatterSplatter && typeof recycleBodyMatterSplatter === 'function') {
            recycleBodyMatterSplatter(pt);
        } else if (pt.isShrapnelFX && typeof recycleShrapnelFX === 'function') {
            recycleShrapnelFX(pt);
        } else if (typeof recycleSpark === 'function') {
            recycleSpark(pt);
        }
    }
    particles.length = pWrite;

    // 3. Electric Sparks Compaction
    if (electricEffectEnabled) {
        let ezWrite = 0;
        for (let r = 0; r < electricSparks.length; r++) {
            const ez = electricSparks[r];
            ez.update(dt);
            if (ez.life > 0) {
                electricSparks[ezWrite++] = ez;
            } else if (typeof recycleElectricZap === 'function') {
                recycleElectricZap(ez);
            }
        }
        electricSparks.length = ezWrite;
    }

    // 4. Antenna Rays Compaction
    let rayWrite = 0;
    for (let r = 0; r < antennaRays.length; r++) {
        const ray = antennaRays[r];
        ray.update(dt);
        if (ray.life > 0) antennaRays[rayWrite++] = ray;
    }
    antennaRays.length = rayWrite;

    // 5. Blood Droplets Compaction (with Pool Recycling)
    if (bloodyEffectEnabled) {
        let blWrite = 0;
        for (let r = 0; r < bloodDroplets.length; r++) {
            const drop = bloodDroplets[r];
            drop.update(dt);
            if (drop.life > 0) {
                bloodDroplets[blWrite++] = drop;
            } else if (typeof recycleBloodDroplet === 'function') {
                recycleBloodDroplet(drop);
            }
        }
        bloodDroplets.length = blWrite;
    }

    // 6. Floating Notices Compaction
    let ftWrite = 0;
    for (let r = 0; r < floatingTexts.length; r++) {
        const ft = floatingTexts[r];
        ft.update(dt);
        if (ft.life > 0) floatingTexts[ftWrite++] = ft;
    }
    floatingTexts.length = ftWrite;

    // 7. Bubble Particles Compaction & Physical Interactions (Collisions & Surface Tension Attraction)
    if (typeof updateBubbleInteractions === 'function') {
        updateBubbleInteractions(dt);
    }
    let bWrite = 0;
    for (let r = 0; r < bubbleParticles.length; r++) {
        const b = bubbleParticles[r];
        b.update(dt);
        if (!b.dead && (b.life > 0 || b.isPopping)) {
            bubbleParticles[bWrite++] = b;
        } else if (typeof recycleBubbleParticle === 'function') {
            recycleBubbleParticle(b);
        }
    }
    bubbleParticles.length = bWrite;

    // 8. Silt Particles Compaction (with Pool Recycling)
    let sWrite = 0;
    for (let r = 0; r < siltParticles.length; r++) {
        const sp = siltParticles[r];
        sp.update(dt);
        if (sp.life > 0) {
            siltParticles[sWrite++] = sp;
        } else if (typeof recycleSiltParticle === 'function') {
            recycleSiltParticle(sp);
        }
    }
    siltParticles.length = sWrite;

    // 8b. Ink Cloud Particles Compaction (with Pool Recycling)
    if (typeof inkParticles !== 'undefined' && Array.isArray(inkParticles)) {
        let inkWrite = 0;
        for (let r = 0; r < inkParticles.length; r++) {
            const ip = inkParticles[r];
            ip.update(dt);
            if (ip.life > 0) {
                inkParticles[inkWrite++] = ip;
            } else if (typeof recycleInkCloudParticle === 'function') {
                recycleInkCloudParticle(ip);
            }
        }
        inkParticles.length = inkWrite;
    }

    if (typeof updateEnvironment === 'function') {
        updateEnvironment(dt, entities);
    }
}
