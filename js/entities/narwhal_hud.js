// Narwhal Overhead HUD Tag Formatting (Pure simulation helper — rendered via DOM in PixiEntityManager)
Narwhal.prototype.getTagText = function() {
    const integrityPct = Math.round(this.getBodyIntegrityRatio() * 100);
    const integritySuffix = (!this.isMothership && advShowIntegrityHUD && integrityPct < 100) ? ` [${integrityPct}% Body]` : '';

    let tagText;
    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') {
        const teamLabel = (this.team === 1 ? 'Team 1' : 'Team 2');
        const numLabel = this.jerseyNumber ? ` #${this.jerseyNumber}` : '';
        tagText = (this.isPlayer ? `You [${teamLabel}${numLabel}]` : `${this.name} [${teamLabel}${numLabel}]`) + integritySuffix;
    } else {
        tagText = (this.isPlayer ? (currentMode === 'TDM' ? "You [Team 1]" : "You") : `${this.name} [${this.archetype.label}]`) + integritySuffix;
    }
    if (this.isTransforming || this.isZombie) {
        tagText = (this.isPlayer ? "You" : this.name) + ` (Lv ${this.level})` + integritySuffix;
    } else if (this.isMothership) {
        let activeRobos = 0;
        if (typeof entities !== 'undefined') {
            for (let i = 0; i < entities.length; i++) {
                const e = entities[i];
                if (e && e.isRobo && !e.isDead && e.parentMothership === this) activeRobos++;
            }
        }
        tagText = `MOTHERSHIP [${this.health}/${this.maxHealth} HP • ${activeRobos}/${advMothershipActiveCap} Active Drones]`;
    } else if (this.isRobo) {
        const tierStr = this.tier ? `(T${this.tier})` : `(T1)`;
        const hpStr = this.maxHealth > 1 ? ` [${this.health}/${this.maxHealth} HP]` : '';
        if (this.isNoAI) {
            tagText = `[ROBOWHALE (No AI)] ${tierStr}${hpStr}`;
        } else if (this.aiRole === 'ROBO_DEFEND') {
            tagText = `[ROBO-DEFENDER] ${tierStr}${hpStr}` + integritySuffix;
        } else {
            tagText = `[ROBOWHALE] ${tierStr}${hpStr}` + integritySuffix;
        }
    } else if (this.isReinforcementAI) {
        tagText = `${this.name} [reinforcmentAI • ${Math.ceil(this.despawnTimer)}s] (Lv ${this.level})` + integritySuffix;
    } else if (this.isNoAI) {
        tagText = `${this.name} [No AI] (Lv ${this.level})` + integritySuffix;
    } else if (this.team === 1 && !this.isPlayer) {
        tagText = `${this.name} [Ally] (Lv ${this.level})` + integritySuffix;
    } else if (this.team === 2) {
        tagText = `${this.name} [Enemy] (Lv ${this.level})` + integritySuffix;
    } else if (!this.isPlayer) {
        tagText = `${this.name} (Lv ${this.level})` + integritySuffix;
    }
    return tagText;
};
