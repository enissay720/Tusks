/**
 * js/pixi/pixi_graphics_adapter.js
 * High-performance, zero-allocation Canvas 2D Context Adapter wrapping PIXI.Graphics.
 * Enables procedural vector drawings (bezier curves, fillets, counter-shading, flukes, eyes, tusks)
 * to compile directly into native WebGL geometry without CPU software rasterization or texture re-uploads.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PixiGraphicsAdapter = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const CMD_MOVE_TO = 1;
    const CMD_LINE_TO = 2;
    const CMD_QUAD_TO = 3;
    const CMD_BEZIER_TO = 4;
    const CMD_CIRCLE = 5;
    const CMD_ARC = 6;
    const CMD_CLOSE_PATH = 7;

    const KAPPA = 0.5522847498307935; // Standard 4-bezier circle/ellipse constant: 4 * (sqrt(2) - 1) / 3

    // Global color lookup cache for 0 string parsing overhead across frames
    const _colorCache = new Map();

    function parseColor(str) {
        if (!str) return { hex: 0xffffff, alpha: 1.0 };
        if (typeof str === 'number') return { hex: str, alpha: 1.0 };
        if (typeof str.getColorAt === 'function') {
            const c = str.getColorAt(0.5);
            return { hex: c.hex, alpha: c.a };
        }
        let cached = _colorCache.get(str);
        if (cached !== undefined) return cached;

        let hex = 0xffffff;
        let alpha = 1.0;

        if (typeof str === 'string') {
            if (str.charCodeAt(0) === 35) { // '#'
                if (str.length === 7) {
                    hex = parseInt(str.substring(1), 16) || 0;
                } else if (str.length === 4) {
                    const r = str[1], g = str[2], b = str[3];
                    hex = parseInt(r + r + g + g + b + b, 16) || 0;
                }
            } else if (str.startsWith('rgba')) {
                const openIdx = str.indexOf('(');
                const closeIdx = str.lastIndexOf(')');
                if (openIdx !== -1 && closeIdx !== -1) {
                    const parts = str.substring(openIdx + 1, closeIdx).split(',');
                    const r = parseInt(parts[0], 10) || 0;
                    const g = parseInt(parts[1], 10) || 0;
                    const b = parseInt(parts[2], 10) || 0;
                    const a = parseFloat(parts[3]);
                    hex = (r << 16) | (g << 8) | b;
                    alpha = isNaN(a) ? 1.0 : Math.max(0, Math.min(1.0, a));
                }
            } else if (str.startsWith('rgb')) {
                const openIdx = str.indexOf('(');
                const closeIdx = str.lastIndexOf(')');
                if (openIdx !== -1 && closeIdx !== -1) {
                    const parts = str.substring(openIdx + 1, closeIdx).split(',');
                    const r = parseInt(parts[0], 10) || 0;
                    const g = parseInt(parts[1], 10) || 0;
                    const b = parseInt(parts[2], 10) || 0;
                    hex = (r << 16) | (g << 8) | b;
                }
            }
        }

        cached = { hex, alpha };
        _colorCache.set(str, cached);
        return cached;
    }

    class CanvasGradientStub {
        constructor(x0, y0, x1, y1) {
            this.x0 = x0;
            this.y0 = y0;
            this.x1 = x1;
            this.y1 = y1;
            this.stops = [];
        }

        addColorStop(offset, color) {
            const parsed = parseColor(color);
            const r = (parsed.hex >> 16) & 255;
            const g = (parsed.hex >> 8) & 255;
            const b = parsed.hex & 255;
            this.stops.push({
                offset: Math.max(0, Math.min(1.0, offset)),
                r, g, b, a: parsed.alpha,
                hex: parsed.hex
            });
            this.stops.sort((s1, s2) => s1.offset - s2.offset);
        }

        getColorAt(t) {
            if (this.stops.length === 0) return { r: 255, g: 255, b: 255, a: 1.0, hex: 0xffffff };
            if (t <= this.stops[0].offset) {
                const s = this.stops[0];
                return { r: s.r, g: s.g, b: s.b, a: s.a, hex: s.hex };
            }
            const last = this.stops[this.stops.length - 1];
            if (t >= last.offset) {
                return { r: last.r, g: last.g, b: last.b, a: last.a, hex: last.hex };
            }
            for (let i = 0; i < this.stops.length - 1; i++) {
                const s0 = this.stops[i];
                const s1 = this.stops[i + 1];
                if (t >= s0.offset && t <= s1.offset) {
                    const span = s1.offset - s0.offset;
                    const factor = span > 0.0001 ? (t - s0.offset) / span : 0;
                    const r = Math.round(s0.r + (s1.r - s0.r) * factor);
                    const g = Math.round(s0.g + (s1.g - s0.g) * factor);
                    const b = Math.round(s0.b + (s1.b - s0.b) * factor);
                    const a = s0.a + (s1.a - s0.a) * factor;
                    return { r, g, b, a, hex: (r << 16) | (g << 8) | b };
                }
            }
            return { r: last.r, g: last.g, b: last.b, a: last.a, hex: last.hex };
        }
    }

    class PixiGraphicsAdapter {
        constructor(graphics = null) {
            this.graphics = graphics;

            // Transform Matrix State: [a, b, c, d, tx, ty]
            this.a = 1.0;
            this.b = 0.0;
            this.c = 0.0;
            this.d = 1.0;
            this.tx = 0.0;
            this.ty = 0.0;

            // Styling States
            this.fillStyle = '#ffffff';
            this.strokeStyle = '#000000';
            this.lineWidth = 1.0;
            this.globalAlpha = 1.0;
            this.lineCap = 'round';
            this.lineJoin = 'round';
            this.lineDash = null;

            // Stubs for canvas properties that don't apply to WebGL graphics
            this.shadowBlur = 0;
            this.shadowColor = 'rgba(0,0,0,0)';
            this.font = '10px sans-serif';
            this.textAlign = 'center';
            this.textBaseline = 'middle';

            // Pre-allocated stack pools to achieve 0 memory allocations on tick loops
            this._matrixStack = new Float32Array(64 * 6);
            this._stackPtr = 0;

            this._stateStack = new Array(64);
            for (let i = 0; i < 64; i++) {
                this._stateStack[i] = {
                    fillStyle: '#ffffff',
                    strokeStyle: '#000000',
                    lineWidth: 1.0,
                    globalAlpha: 1.0,
                    lineCap: 'round',
                    lineJoin: 'round',
                    lineDash: null
                };
            }

            // Pre-allocated command and coordinate buffers
            this._cmdTypes = new Uint8Array(4096);
            this._cmdCoords = new Float32Array(16384);
            this._cmdCount = 0;
            this._coordCount = 0;
        }

        setTarget(graphics) {
            this.graphics = graphics;
        }

        reset() {
            this.a = 1.0;
            this.b = 0.0;
            this.c = 0.0;
            this.d = 1.0;
            this.tx = 0.0;
            this.ty = 0.0;

            this.fillStyle = '#ffffff';
            this.strokeStyle = '#000000';
            this.lineWidth = 1.0;
            this.globalAlpha = 1.0;
            this.lineCap = 'round';
            this.lineJoin = 'round';
            this.lineDash = null;

            this._stackPtr = 0;
            this._cmdCount = 0;
            this._coordCount = 0;
        }

        save() {
            const ptr = this._stackPtr;
            if (ptr < 63) {
                const off = ptr * 6;
                const m = this._matrixStack;
                m[off] = this.a;
                m[off + 1] = this.b;
                m[off + 2] = this.c;
                m[off + 3] = this.d;
                m[off + 4] = this.tx;
                m[off + 5] = this.ty;

                const s = this._stateStack[ptr];
                s.fillStyle = this.fillStyle;
                s.strokeStyle = this.strokeStyle;
                s.lineWidth = this.lineWidth;
                s.globalAlpha = this.globalAlpha;
                s.lineCap = this.lineCap;
                s.lineJoin = this.lineJoin;
                s.lineDash = this.lineDash;

                this._stackPtr = ptr + 1;
            }
        }

        restore() {
            if (this._stackPtr > 0) {
                this._stackPtr--;
                const ptr = this._stackPtr;
                const off = ptr * 6;
                const m = this._matrixStack;
                this.a = m[off];
                this.b = m[off + 1];
                this.c = m[off + 2];
                this.d = m[off + 3];
                this.tx = m[off + 4];
                this.ty = m[off + 5];

                const s = this._stateStack[ptr];
                this.fillStyle = s.fillStyle;
                this.strokeStyle = s.strokeStyle;
                this.lineWidth = s.lineWidth;
                this.globalAlpha = s.globalAlpha;
                this.lineCap = s.lineCap;
                this.lineJoin = s.lineJoin;
                this.lineDash = s.lineDash;
            }
        }

        translate(x, y) {
            this.tx += this.a * x + this.c * y;
            this.ty += this.b * x + this.d * y;
        }

        rotate(rad) {
            const cos = Math.cos(rad);
            const sin = Math.sin(rad);
            const a1 = this.a * cos + this.c * sin;
            const b1 = this.b * cos + this.d * sin;
            const c1 = -this.a * sin + this.c * cos;
            const d1 = -this.b * sin + this.d * cos;
            this.a = a1;
            this.b = b1;
            this.c = c1;
            this.d = d1;
        }

        scale(sx, sy) {
            this.a *= sx;
            this.b *= sx;
            this.c *= sy;
            this.d *= sy;
        }

        transform(a, b, c, d, tx, ty) {
            const a1 = this.a * a + this.c * b;
            const b1 = this.b * a + this.d * b;
            const c1 = this.a * c + this.c * d;
            const d1 = this.b * c + this.d * d;
            const tx1 = this.a * tx + this.c * ty + this.tx;
            const ty1 = this.b * tx + this.d * ty + this.ty;
            this.a = a1;
            this.b = b1;
            this.c = c1;
            this.d = d1;
            this.tx = tx1;
            this.ty = ty1;
        }

        setTransform(a, b, c, d, tx, ty) {
            this.a = a;
            this.b = b;
            this.c = c;
            this.d = d;
            this.tx = tx;
            this.ty = ty;
        }

        resetTransform() {
            this.a = 1.0;
            this.b = 0.0;
            this.c = 0.0;
            this.d = 1.0;
            this.tx = 0.0;
            this.ty = 0.0;
        }

        beginPath() {
            this._cmdCount = 0;
            this._coordCount = 0;
        }

        moveTo(x, y) {
            const px = this.a * x + this.c * y + this.tx;
            const py = this.b * x + this.d * y + this.ty;
            this._ensureCapacity(1, 2);
            this._cmdTypes[this._cmdCount++] = CMD_MOVE_TO;
            this._cmdCoords[this._coordCount++] = px;
            this._cmdCoords[this._coordCount++] = py;
        }

        lineTo(x, y) {
            const px = this.a * x + this.c * y + this.tx;
            const py = this.b * x + this.d * y + this.ty;
            this._ensureCapacity(1, 2);
            this._cmdTypes[this._cmdCount++] = CMD_LINE_TO;
            this._cmdCoords[this._coordCount++] = px;
            this._cmdCoords[this._coordCount++] = py;
        }

        quadraticCurveTo(cx, cy, x, y) {
            const pcx = this.a * cx + this.c * cy + this.tx;
            const pcy = this.b * cx + this.d * cy + this.ty;
            const px = this.a * x + this.c * y + this.tx;
            const py = this.b * x + this.d * y + this.ty;
            this._ensureCapacity(1, 4);
            this._cmdTypes[this._cmdCount++] = CMD_QUAD_TO;
            this._cmdCoords[this._coordCount++] = pcx;
            this._cmdCoords[this._coordCount++] = pcy;
            this._cmdCoords[this._coordCount++] = px;
            this._cmdCoords[this._coordCount++] = py;
        }

        bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
            const pcp1x = this.a * cp1x + this.c * cp1y + this.tx;
            const pcp1y = this.b * cp1x + this.d * cp1y + this.ty;
            const pcp2x = this.a * cp2x + this.c * cp2y + this.tx;
            const pcp2y = this.b * cp2x + this.d * cp2y + this.ty;
            const px = this.a * x + this.c * y + this.tx;
            const py = this.b * x + this.d * y + this.ty;
            this._ensureCapacity(1, 6);
            this._cmdTypes[this._cmdCount++] = CMD_BEZIER_TO;
            this._cmdCoords[this._coordCount++] = pcp1x;
            this._cmdCoords[this._coordCount++] = pcp1y;
            this._cmdCoords[this._coordCount++] = pcp2x;
            this._cmdCoords[this._coordCount++] = pcp2y;
            this._cmdCoords[this._coordCount++] = px;
            this._cmdCoords[this._coordCount++] = py;
        }

        arc(cx, cy, radius, startAngle, endAngle, anticlockwise = false) {
            const isFullCircle = (startAngle === 0 && Math.abs(endAngle - Math.PI * 2) < 0.02);
            const tcx = this.a * cx + this.c * cy + this.tx;
            const tcy = this.b * cx + this.d * cy + this.ty;
            const rEff = radius * Math.hypot(this.a, this.b);

            if (isFullCircle) {
                this._ensureCapacity(1, 3);
                this._cmdTypes[this._cmdCount++] = CMD_CIRCLE;
                this._cmdCoords[this._coordCount++] = tcx;
                this._cmdCoords[this._coordCount++] = tcy;
                this._cmdCoords[this._coordCount++] = rEff;
            } else {
                const rot = Math.atan2(this.b, this.a);
                this._ensureCapacity(1, 6);
                this._cmdTypes[this._cmdCount++] = CMD_ARC;
                this._cmdCoords[this._coordCount++] = tcx;
                this._cmdCoords[this._coordCount++] = tcy;
                this._cmdCoords[this._coordCount++] = rEff;
                this._cmdCoords[this._coordCount++] = startAngle + rot;
                this._cmdCoords[this._coordCount++] = endAngle + rot;
                this._cmdCoords[this._coordCount++] = anticlockwise ? 1 : 0;
            }
        }

        ellipse(cx, cy, rx, ry, rot, startAngle, endAngle, anticlockwise = false) {
            const isFull = (startAngle === 0 && Math.abs(endAngle - Math.PI * 2) < 0.02);
            if (isFull) {
                // High-precision 4-bezier ellipse decomposition
                const cos = Math.cos(rot);
                const sin = Math.sin(rot);
                const pt = (x, y) => ({
                    x: cx + x * cos - y * sin,
                    y: cy + x * sin + y * cos
                });

                const p0 = pt(rx, 0);
                const c1 = pt(rx, KAPPA * ry);
                const c2 = pt(KAPPA * rx, ry);
                const p1 = pt(0, ry);

                const c3 = pt(-KAPPA * rx, ry);
                const c4 = pt(-rx, KAPPA * ry);
                const p2 = pt(-rx, 0);

                const c5 = pt(-rx, -KAPPA * ry);
                const c6 = pt(-KAPPA * rx, -ry);
                const p3 = pt(0, -ry);

                const c7 = pt(KAPPA * rx, -ry);
                const c8 = pt(rx, -KAPPA * ry);

                this.moveTo(p0.x, p0.y);
                this.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p1.x, p1.y);
                this.bezierCurveTo(c3.x, c3.y, c4.x, c4.y, p2.x, p2.y);
                this.bezierCurveTo(c5.x, c5.y, c6.x, c6.y, p3.x, p3.y);
                this.bezierCurveTo(c7.x, c7.y, c8.x, c8.y, p0.x, p0.y);
                this.closePath();
            } else {
                this.arc(cx, cy, (rx + ry) * 0.5, startAngle, endAngle, anticlockwise);
            }
        }

        rect(x, y, w, h) {
            this.moveTo(x, y);
            this.lineTo(x + w, y);
            this.lineTo(x + w, y + h);
            this.lineTo(x, y + h);
            this.closePath();
        }

        roundRect(x, y, w, h, radii = 0) {
            let r = typeof radii === 'number' ? radii : (radii && radii[0] ? radii[0] : 0);
            r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
            if (r <= 0.001) {
                this.rect(x, y, w, h);
                return;
            }
            this.moveTo(x + r, y);
            this.lineTo(x + w - r, y);
            this.quadraticCurveTo(x + w, y, x + w, y + r);
            this.lineTo(x + w, y + h - r);
            this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            this.lineTo(x + r, y + h);
            this.quadraticCurveTo(x, y + h, x, y + h - r);
            this.lineTo(x, y + r);
            this.quadraticCurveTo(x, y, x + r, y);
            this.closePath();
        }

        closePath() {
            this._ensureCapacity(1, 0);
            this._cmdTypes[this._cmdCount++] = CMD_CLOSE_PATH;
        }

        fill() {
            if (!this.graphics || this._cmdCount === 0) return;
            const parsed = parseColor(this.fillStyle);
            const totalAlpha = parsed.alpha * this.globalAlpha;
            if (totalAlpha < 0.001) return;

            if (typeof this.graphics.lineStyle === 'function') {
                this.graphics.lineStyle(0);
            }
            if (typeof this.graphics.beginFill === 'function') {
                this.graphics.beginFill(parsed.hex, totalAlpha);
            }

            this._playbackRecordedCommands();

            if (typeof this.graphics.endFill === 'function') {
                this.graphics.endFill();
            }
        }

        stroke() {
            if (!this.graphics || this._cmdCount === 0 || this.lineWidth <= 0.001) return;
            const parsed = parseColor(this.strokeStyle);
            const totalAlpha = parsed.alpha * this.globalAlpha;
            if (totalAlpha < 0.001) return;

            const scale = Math.hypot(this.a, this.b);
            const effWidth = Math.max(0.5, this.lineWidth * scale);

            if (typeof this.graphics.lineStyle === 'function') {
                this.graphics.lineStyle(effWidth, parsed.hex, totalAlpha);
            }

            this._playbackRecordedCommands();

            if (typeof this.graphics.lineStyle === 'function') {
                this.graphics.lineStyle(0);
            }
        }

        fillRect(x, y, w, h) {
            this.beginPath();
            this.rect(x, y, w, h);
            this.fill();
        }

        strokeRect(x, y, w, h) {
            this.beginPath();
            this.rect(x, y, w, h);
            this.stroke();
        }

        clearRect(x, y, w, h) {
            // No-op for direct WebGL graphics as graphics.clear() is performed at frame start
        }

        clip() {
            // Shapes in Narwhale (counter-shading, flukes, eye domes) already trace exact boundary paths
        }

        createLinearGradient(x0, y0, x1, y1) {
            return new CanvasGradientStub(x0, y0, x1, y1);
        }

        createRadialGradient(x0, y0, r0, x1, y1, r1) {
            return new CanvasGradientStub(x0, y0, x1, y1);
        }

        setLineDash(pattern) {
            this.lineDash = pattern;
        }

        getLineDash() {
            return this.lineDash || [];
        }

        fillText(text, x, y) {
            // Text rendering is handled via GPU-composited DOM overlays in PixiEntityManager / PixiOverlayManager
        }

        strokeText(text, x, y) {
            // Text rendering is handled via GPU-composited DOM overlays in PixiEntityManager / PixiOverlayManager
        }

        measureText(text) {
            return { width: (text ? text.length : 0) * 7.0 };
        }

        _ensureCapacity(neededCmds, neededCoords) {
            if (this._cmdCount + neededCmds >= this._cmdTypes.length) {
                const nextCmds = new Uint8Array(this._cmdTypes.length * 2);
                nextCmds.set(this._cmdTypes);
                this._cmdTypes = nextCmds;
            }
            if (this._coordCount + neededCoords >= this._cmdCoords.length) {
                const nextCoords = new Float32Array(this._cmdCoords.length * 2);
                nextCoords.set(this._cmdCoords);
                this._cmdCoords = nextCoords;
            }
        }

        _playbackRecordedCommands() {
            const g = this.graphics;
            if (!g) return;

            const cmdTypes = this._cmdTypes;
            const coords = this._cmdCoords;
            const count = this._cmdCount;
            let c = 0;

            for (let i = 0; i < count; i++) {
                const cmd = cmdTypes[i];
                switch (cmd) {
                    case CMD_MOVE_TO:
                        if (typeof g.moveTo === 'function') g.moveTo(coords[c++], coords[c++]);
                        else c += 2;
                        break;
                    case CMD_LINE_TO:
                        if (typeof g.lineTo === 'function') g.lineTo(coords[c++], coords[c++]);
                        else c += 2;
                        break;
                    case CMD_QUAD_TO:
                        if (typeof g.quadraticCurveTo === 'function') {
                            g.quadraticCurveTo(coords[c++], coords[c++], coords[c++], coords[c++]);
                        } else {
                            c += 4;
                        }
                        break;
                    case CMD_BEZIER_TO:
                        if (typeof g.bezierCurveTo === 'function') {
                            g.bezierCurveTo(coords[c++], coords[c++], coords[c++], coords[c++], coords[c++], coords[c++]);
                        } else {
                            c += 6;
                        }
                        break;
                    case CMD_CIRCLE:
                        if (typeof g.drawCircle === 'function') {
                            g.drawCircle(coords[c++], coords[c++], coords[c++]);
                        } else {
                            c += 3;
                        }
                        break;
                    case CMD_ARC:
                        if (typeof g.arc === 'function') {
                            g.arc(coords[c++], coords[c++], coords[c++], coords[c++], coords[c++], coords[c++] === 1);
                        } else {
                            c += 6;
                        }
                        break;
                    case CMD_CLOSE_PATH:
                        if (typeof g.closePath === 'function') g.closePath();
                        break;
                }
            }
        }
    }

    return PixiGraphicsAdapter;
}));
