/**
 * js/pixi/pixi_viewport_manager.js
 * Modular viewport and camera management using pixi-viewport & GSAP.
 * Provides smooth tracking lag, velocity lookahead, dynamic speed zoom,
 * screen-shake damping on impacts, and arena boundary clamping.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PixiViewportManager = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    class PixiViewportManager {
        constructor(app, worldContainer, dpr = 1) {
            this.app = app;
            this.worldContainer = worldContainer;
            this.dpr = dpr;

            this.viewport = null;
            this.currentZoom = 1.0;
            this.targetZoom = 1.0;

            this.shakeOffset = { x: 0, y: 0 };
            this.shakeIntensity = 0;
            this.shakeDuration = 0;
            this.shakeTimer = 0;

            this.initViewport();
        }

        initViewport() {
            const ViewportClass = (typeof pixi_viewport !== 'undefined' && pixi_viewport.Viewport)
                ? pixi_viewport.Viewport
                : ((typeof PIXI !== 'undefined' && PIXI.Viewport) ? PIXI.Viewport : null);

            if (ViewportClass && this.app) {
                try {
                    const w = this.app.screen ? this.app.screen.width : window.innerWidth;
                    const h = this.app.screen ? this.app.screen.height : window.innerHeight;
                    const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
                    const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);

                    this.viewport = new ViewportClass({
                        screenWidth: w,
                        screenHeight: h,
                        worldWidth: arenaW,
                        worldHeight: arenaH,
                        events: this.app.renderer ? this.app.renderer.events : null
                    });
                } catch (e) {
                    this.viewport = null;
                }
            }
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        // Read-only live world-space camera center C (does not alter camera follow/lag)
        getWorldCenter(camera, width, height, out) {
            const cx = camera ? (camera.x + width * 0.5) : (width * 0.5);
            const cy = camera ? (camera.y + height * 0.5) : (height * 0.5);
            if (out) {
                out.x = cx;
                out.y = cy;
                return out;
            }
            return { x: cx, y: cy };
        }

        resize(w, h) {
            if (this.viewport && typeof this.viewport.resize === 'function') {
                const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
                const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
                this.viewport.resize(w, h, arenaW, arenaH);
            }
        }

        triggerShake(intensity = 1.0, duration = 0.35, force = false) {
            const shakeEnabled = force || ((typeof cameraShakeEnabled !== 'undefined') ? cameraShakeEnabled : false);
            if (!shakeEnabled) {
                this.shakeOffset.x = 0;
                this.shakeOffset.y = 0;
                this.shakeIntensity = 0;
                return;
            }
            const globalMultiplier = (typeof cameraShakeIntensity !== 'undefined') ? cameraShakeIntensity : 1.0;
            const actualIntensity = intensity * globalMultiplier;

            if (typeof gsap !== 'undefined' && gsap.to) {
                // GSAP-powered exponential decay shake
                const shakeObj = { intensity: actualIntensity * 18 };
                gsap.killTweensOf(this.shakeOffset);
                gsap.to(shakeObj, {
                    intensity: 0,
                    duration: duration,
                    ease: "power2.out",
                    onUpdate: () => {
                        const ang = Math.random() * Math.PI * 2;
                        this.shakeOffset.x = Math.cos(ang) * shakeObj.intensity;
                        this.shakeOffset.y = Math.sin(ang) * shakeObj.intensity;
                    },
                    onComplete: () => {
                        this.shakeOffset.x = 0;
                        this.shakeOffset.y = 0;
                    }
                });
            } else {
                this.shakeIntensity = Math.max(this.shakeIntensity, actualIntensity * 18);
                this.shakeDuration = duration;
                this.shakeTimer = duration;
            }
        }

        updateCamera(camera, width, height, dt, player, isDead = false, ragdollPiece = null, updatePosition = true) {
            if (!camera) return;

            // 1. Target Tracking Position Calculation (when not already tracked by master game loop)
            if (updatePosition) {
                let targetX = camera.x;
                let targetY = camera.y;
                const lookahead = (typeof cameraLookahead !== 'undefined') ? cameraLookahead : 0.0;
                const followSpeed = (typeof cameraFollowSpeed !== 'undefined') ? cameraFollowSpeed : 6.5;
                const deadFollowSpeed = (typeof cameraDeadFollowSpeed !== 'undefined') ? cameraDeadFollowSpeed : 14.4;

                if (player && !isDead) {
                    const leadX = (player.vx || 0) * lookahead;
                    const leadY = (player.vy || 0) * lookahead;
                    targetX = player.x + leadX - width / 2;
                    targetY = player.y + leadY - height / 2;
                    camera.x += (targetX - camera.x) * followSpeed * dt;
                    camera.y += (targetY - camera.y) * followSpeed * dt;
                } else if (ragdollPiece && ragdollPiece.nodes && ragdollPiece.nodes.length > 0) {
                    const head = ragdollPiece.nodes[0];
                    targetX = head.x - width / 2;
                    targetY = head.y - height / 2;
                    camera.x += (targetX - camera.x) * deadFollowSpeed * dt;
                    camera.y += (targetY - camera.y) * deadFollowSpeed * dt;
                }
            }

            // 2. Dynamic Speed Zoom (Smooth FOV expansion during high-speed dashes)
            const dynamicZoomEnabled = (typeof cameraDynamicZoomEnabled === 'undefined' || cameraDynamicZoomEnabled);
            if (dynamicZoomEnabled && player && !isDead) {
                const curSpeed = Math.hypot(player.vx || 0, player.vy || 0);
                const zoomSetting = (typeof cameraDynamicZoomAmount !== 'undefined') ? cameraDynamicZoomAmount : 0.97;
                if (player.isDashing || player.isRetracting || curSpeed > 450) {
                    this.targetZoom = zoomSetting;
                } else {
                    this.targetZoom = 1.0;
                }
            } else {
                this.targetZoom = 1.0;
            }

            // Smooth zoom interpolation
            const zoomLerp = Math.min(1.0, 4.0 * dt);
            this.currentZoom += (this.targetZoom - this.currentZoom) * zoomLerp;
            camera.zoom = this.currentZoom;

            // 3. Fallback Screen Shake update if GSAP is idle
            if (this.shakeTimer > 0) {
                this.shakeTimer -= dt;
                const ratio = Math.max(0, this.shakeTimer / Math.max(0.001, this.shakeDuration));
                const curMag = this.shakeIntensity * (ratio * ratio);
                const ang = Math.random() * Math.PI * 2;
                this.shakeOffset.x = Math.cos(ang) * curMag;
                this.shakeOffset.y = Math.sin(ang) * curMag;
                if (this.shakeTimer <= 0) {
                    this.shakeOffset.x = 0;
                    this.shakeOffset.y = 0;
                    this.shakeIntensity = 0;
                }
            }

            // 4. Apply Final Viewport Matrix Position & Screen Shake
            const finalCamX = camera.x - this.shakeOffset.x;
            const finalCamY = camera.y - this.shakeOffset.y;

            if (this.worldContainer) {
                this.worldContainer.position.set(-finalCamX, -finalCamY);
                if (Math.abs(this.currentZoom - 1.0) > 0.002) {
                    this.worldContainer.scale.set(this.currentZoom);
                    // Adjust pivot to screen center so zoom scales from viewport center
                    const cx = width / 2;
                    const cy = height / 2;
                    this.worldContainer.position.set(
                        -finalCamX * this.currentZoom + cx * (1.0 - this.currentZoom),
                        -finalCamY * this.currentZoom + cy * (1.0 - this.currentZoom)
                    );
                } else {
                    this.worldContainer.scale.set(1.0);
                }
            }

            if (this.viewport) {
                this.viewport.moveCenter(finalCamX + width / 2, finalCamY + height / 2);
                if (typeof this.viewport.setZoom === 'function') {
                    this.viewport.setZoom(this.currentZoom);
                }
            }
        }

        destroy() {
            if (typeof gsap !== 'undefined') {
                gsap.killTweensOf(this.shakeOffset);
            }
            if (this.viewport && typeof this.viewport.destroy === 'function') {
                this.viewport.destroy({ children: false });
                this.viewport = null;
            }
        }
    }

    return PixiViewportManager;
}));
