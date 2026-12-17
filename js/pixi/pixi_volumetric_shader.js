/**
 * pixi_volumetric_shader.js - 3D Accelerated Volumetric Normal Mapping & Specular Shading
 * Narwhale 1.4.4
 *
 * Provides real-time 3D GPU acceleration for Whale Bodies, Pectoral Flippers, and Tusks:
 * - Algorithmic spherical/cylindrical normal reconstruction from silhouette alpha & surface relief
 * - Directional surface sunlight with Half-Lambert diffuse scattering
 * - Dynamic Blinn-Phong specular reflections responsive to whale facing angle, turning, and Z-breach elevation
 * - Faction-specific physical material tuning (Organic wet skin sheen, Robo brushed metal, Zombie necrotic decay, Mothership titan armor)
 * - Hydrofoil subsurface scattering along thin pectoral fin and fluke edges
 * - Zero-allocation per-frame uniform updates
 */

(function (global) {
    'use strict';

    const VOLUMETRIC_FRAGMENT_SHADER = `
        precision mediump float;
        varying vec2 vTextureCoord;
        uniform sampler2D uSampler;
        uniform vec2 uResolution;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uAmbientColor;
        uniform vec3 uSeaFloorColor;
        uniform float uShininess;
        uniform float uSpecularIntensity;
        uniform float uCurvature;
        uniform float uBreachZ;
        uniform float uFacing;
        uniform float uTime;
        uniform int uMaterialType;

        void main(void) {
            vec4 baseCol = texture2D(uSampler, vTextureCoord);
            if (baseCol.a < 0.005) {
                gl_FragColor = vec4(0.0);
                return;
            }

            // High-precision texel stepping for continuous gradient reconstruction
            vec2 texel = 1.0 / max(vec2(1.0), uResolution);
            vec2 step1X = vec2(texel.x * 1.5, 0.0);
            vec2 step1Y = vec2(0.0, texel.y * 1.5);
            vec2 step2X = vec2(texel.x * 4.5, 0.0);
            vec2 step2Y = vec2(0.0, texel.y * 4.5);

            vec4 sL1 = texture2D(uSampler, vTextureCoord - step1X);
            vec4 sR1 = texture2D(uSampler, vTextureCoord + step1X);
            vec4 sT1 = texture2D(uSampler, vTextureCoord - step1Y);
            vec4 sB1 = texture2D(uSampler, vTextureCoord + step1Y);

            vec4 sL2 = texture2D(uSampler, vTextureCoord - step2X);
            vec4 sR2 = texture2D(uSampler, vTextureCoord + step2X);
            vec4 sT2 = texture2D(uSampler, vTextureCoord - step2Y);
            vec4 sB2 = texture2D(uSampler, vTextureCoord + step2Y);

            float lumL1 = dot(sL1.rgb, vec3(0.299, 0.587, 0.114));
            float lumR1 = dot(sR1.rgb, vec3(0.299, 0.587, 0.114));
            float lumT1 = dot(sT1.rgb, vec3(0.299, 0.587, 0.114));
            float lumB1 = dot(sB1.rgb, vec3(0.299, 0.587, 0.114));

            // Multi-scale alpha gradient reconstructs smooth cylindrical hull; luminance provides surface micro-relief
            float dAlphaX = (sR2.a - sL2.a) * 0.70 + (sR1.a - sL1.a) * 0.50;
            float dAlphaY = (sB2.a - sT2.a) * 0.70 + (sB1.a - sT1.a) * 0.50;
            float dLumX = (lumR1 - lumL1) * 0.65;
            float dLumY = (lumB1 - lumT1) * 0.65;

            float dx = dAlphaX * 1.8 + dLumX;
            float dy = dAlphaY * 1.8 + dLumY;

            float nx = -dx * uCurvature;
            float ny = -dy * uCurvature;
            float rSq = nx * nx + ny * ny;
            float nz = sqrt(max(0.04, 1.0 - clamp(rSq, 0.0, 0.96)));
            vec3 N = normalize(vec3(nx, ny, nz));

            // Directional oceanic sunlight tilted by Z-breach elevation
            vec3 L = normalize(vec3(uSunDir.x, uSunDir.y + uBreachZ * 0.40, max(0.28, uSunDir.z + uBreachZ * 0.65)));
            vec3 V = vec3(0.0, 0.0, 1.0);
            vec3 H = normalize(L + V);

            // Half-Lambert volumetric diffuse factor
            float NdotL = dot(N, L);
            float halfLambert = clamp(NdotL * 0.5 + 0.5, 0.0, 1.0);
            vec3 ambientSky = mix(uSeaFloorColor, uAmbientColor, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
            vec3 diffuseMod = mix(vec3(1.0), (ambientSky * 0.40 + uSunColor * halfLambert * 0.85), 0.32);

            // Blinn-Phong specular glint
            float NdotH = max(0.0, dot(N, H));
            float spec = pow(NdotH, uShininess) * uSpecularIntensity;

            // Thin hydrofoil subsurface edge scattering along flippers and flukes
            float rim = pow(1.0 - N.z, 2.2);
            float sss = rim * max(0.0, NdotL) * 0.25;

            vec3 lit;
            if (uMaterialType == 1) {
                // Robo: Crisp brushed metallic alloy + icy cyan specular sheen
                vec3 metalSpec = vec3(0.85, 0.95, 1.0) * spec * 1.5;
                lit = baseCol.rgb * diffuseMod + metalSpec;
            } else if (uMaterialType == 2) {
                // Zombie: Decayed necrotic tissue + sickly pale green glint + putrid subsurface tint
                vec3 zombieSpec = vec3(0.75, 0.90, 0.65) * spec * 0.65;
                vec3 zombieSss = vec3(0.12, 0.36, 0.15) * sss * 0.60;
                lit = baseCol.rgb * diffuseMod + zombieSpec + zombieSss;
            } else if (uMaterialType == 3) {
                // Mothership: Armored titan hull + warm golden-amber glints
                vec3 armorSpec = vec3(1.0, 0.88, 0.50) * spec * 1.25;
                lit = baseCol.rgb * diffuseMod + armorSpec;
            } else {
                // Organic: Wet glistening marine epidermis + fin hydrofoil translucency
                vec3 wetSpec = vec3(1.0, 1.0, 0.98) * spec * 1.0;
                vec3 finSss = baseCol.rgb * sss;
                lit = baseCol.rgb * diffuseMod + wetSpec + finSss;
            }

            gl_FragColor = vec4(clamp(lit, 0.0, 1.0) * baseCol.a, baseCol.a);
        }
    `;

    class WhaleVolumetricFilter {
        constructor() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') {
                this.filter = null;
                return;
            }

            try {
                this.filter = new PIXI.Filter(null, VOLUMETRIC_FRAGMENT_SHADER, {
                    uResolution: [512.0, 512.0],
                    uSunDir: [-0.35, -0.70, 0.62],
                    uSunColor: [1.0, 0.98, 0.92],
                    uAmbientColor: [0.42, 0.55, 0.68],
                    uSeaFloorColor: [0.18, 0.28, 0.38],
                    uShininess: 34.0,
                    uSpecularIntensity: 0.40,
                    uCurvature: 2.4,
                    uBreachZ: 0.0,
                    uFacing: 0.0,
                    uTime: 0.0,
                    uMaterialType: 0
                });
                this.filterArray = [this.filter];
            } catch (err) {
                console.warn('[WhaleVolumetricFilter] Failed to compile volumetric shader:', err);
                this.filter = null;
                this.filterArray = null;
            }
        }

        /**
         * Update shader uniforms in-place with zero memory allocation.
         */
        update(ent, boxSize, dt, breachZ = 0) {
            if (!this.filter) return;
            const u = this.filter.uniforms;

            u.uResolution[0] = boxSize;
            u.uResolution[1] = boxSize;
            u.uBreachZ = breachZ;
            u.uFacing = ent.angle || 0;
            u.uTime = (u.uTime + dt) % 1000.0;

            if (ent.isMothership) {
                u.uMaterialType = 3;
                u.uShininess = 48.0;
                u.uSpecularIntensity = 0.50;
                u.uCurvature = 2.0;
            } else if (ent.isZombie) {
                u.uMaterialType = 2;
                u.uShininess = 12.0;
                u.uSpecularIntensity = 0.18;
                u.uCurvature = 2.2;
            } else if (ent.isRobo) {
                u.uMaterialType = 1;
                u.uShininess = 72.0;
                u.uSpecularIntensity = 0.65;
                u.uCurvature = 2.6;
            } else {
                u.uMaterialType = 0;
                u.uShininess = 34.0;
                u.uSpecularIntensity = 0.40;
                u.uCurvature = 2.4;
            }
        }

        /**
         * Update shader uniforms for a severed ragdoll piece in-place with zero allocation.
         */
        updateForRagdoll(piece, boxSize, dt) {
            if (!this.filter) return;
            const u = this.filter.uniforms;

            u.uResolution[0] = boxSize;
            u.uResolution[1] = boxSize;
            u.uBreachZ = -0.04;
            u.uFacing = (piece.nodes && piece.nodes[0] && piece.nodes[0].angle !== undefined) ? piece.nodes[0].angle : (piece.angle || 0);
            u.uTime = (u.uTime + dt) % 1000.0;

            if (piece.isMothership) {
                u.uMaterialType = 3;
                u.uShininess = 48.0;
                u.uSpecularIntensity = 0.50;
            } else if (piece.isZombiePart) {
                u.uMaterialType = 2;
                u.uShininess = 12.0;
                u.uSpecularIntensity = 0.18;
            } else if (piece.isRobo) {
                u.uMaterialType = 1;
                u.uShininess = 72.0;
                u.uSpecularIntensity = 0.65;
            } else {
                u.uMaterialType = 0;
                u.uShininess = 34.0;
                u.uSpecularIntensity = 0.40;
            }
        }
    }

    // Global exposure
    if (typeof window !== 'undefined') {
        window.WhaleVolumetricFilter = WhaleVolumetricFilter;
    }
    if (typeof globalThis !== 'undefined') {
        globalThis.WhaleVolumetricFilter = WhaleVolumetricFilter;
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = WhaleVolumetricFilter;
    }
})(typeof globalThis !== 'undefined' ? globalThis : this);
