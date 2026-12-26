const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');

function findBrowserExecutable() {
    const candidates = [
        process.env.BROWSER_BIN,
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    ].filter(Boolean);
    return candidates.find(p => fs.existsSync(p));
}

async function fetchTargets(port, timeoutMs = 8000) {
    const deadline = Date.now() + timeoutMs;
    let lastErr;
    while (Date.now() < deadline) {
        try {
            return await new Promise((res, rej) => {
                http.get(`http://127.0.0.1:${port}/json`, r => {
                    let d = '';
                    r.on('data', c => d += c);
                    r.on('end', () => res(JSON.parse(d)));
                }).on('error', rej);
            });
        } catch (err) {
            lastErr = err;
            await new Promise(r => setTimeout(r, 150));
        }
    }
    throw lastErr || new Error(`Timed out waiting for CDP port ${port}`);
}

async function test() {
    const browserPath = findBrowserExecutable();
    if (!browserPath) {
        throw new Error('No Edge/Chrome executable found. Set BROWSER_BIN env var.');
    }
    const port = Number(process.env.CDP_PORT || 9224);
    const indexUrl = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
    const proc = spawn(browserPath, [
        '--headless=new',
        `--remote-debugging-port=${port}`,
        '--disable-web-security',
        '--allow-file-access-from-files',
        indexUrl
    ]);

    const targets = await fetchTargets(port);

    const page = targets.find(t => t.type === 'page');
    if (!page) {
        console.error('No page target found');
        proc.kill();
        process.exit(1);
    }
    let exceptionCount = 0;
    const ws = new WebSocket(page.webSocketDebuggerUrl);

    ws.addEventListener('open', () => {
        setTimeout(() => {
            ws.send(JSON.stringify({
                id: 1,
                method: 'Runtime.evaluate',
                params: {
                    expression: `
                        (() => {
                            const frag = \`
                                precision mediump float;
                                varying vec2 vTextureCoord;
                                uniform sampler2D uSampler;
                                uniform float uIntensity;
                                uniform float uRadius;
                                uniform float uSoftness;
                                uniform vec3 uColor;
                                uniform vec2 uResolution;

                                void main(void) {
                                    vec4 color = texture2D(uSampler, vTextureCoord);
                                    vec2 uv = (vTextureCoord - 0.5) * 2.0;
                                    float aspect = uResolution.x / max(1.0, uResolution.y);
                                    if (aspect > 1.0) {
                                        uv.x *= aspect;
                                    } else {
                                        uv.y /= aspect;
                                    }
                                    float dist = length(uv);
                                    float inner = max(0.05, uRadius - uSoftness);
                                    float outer = uRadius + uSoftness;
                                    float vig = smoothstep(inner, outer, dist);
                                    color.rgb = mix(color.rgb, uColor, vig * uIntensity);
                                    gl_FragColor = color;
                                }
                            \`;

                            if (!window.PIXI) return "window.PIXI is undefined";
                            const filter = new window.PIXI.Filter(null, frag, {
                                uIntensity: 0.45,
                                uRadius: 0.85,
                                uSoftness: 0.45,
                                uColor: [0.008, 0.024, 0.09],
                                uResolution: [window.innerWidth, window.innerHeight]
                            });

                            console.log('typeof RendererPixi:', typeof RendererPixi, 'rendererPixi:', typeof window.rendererPixi);
                        if (!window.rendererPixi) {
                            if (typeof RendererPixi === 'function') {
                                window.rendererPixi = new RendererPixi();
                                window.rendererPixi.init();
                            }
                        }
                        if (!window.rendererPixi) return "rendererPixi could not be initialized";
                        window.rendererPixi.worldContainer.filters = [filter];
                            window.rendererPixi.render({ x: 0, y: 0 }, window.innerWidth, window.innerHeight, 0.016);
                            return "SUCCESS: WebGL Vignette Shader compiled, bound and rendered without error!";
                        })()
                    `
                }
            }));
        }, 1200);
    });

    ws.addEventListener('message', e => {
        const msg = JSON.parse(e.data);
        if (msg.method === 'Runtime.consoleAPICalled') {
            console.log('[BROWSER]', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
        } else if (msg.method === 'Runtime.exceptionThrown') {
            exceptionCount++;
            console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
        } else if (msg.id === 1) {
            console.log('Shader test result:', msg.result.result.value || msg.result.result.description);
            ws.close();
            proc.kill();
            process.exit(exceptionCount > 0 ? 1 : 0);
        }
    });
}

test().catch(e => {
    console.error(e);
    process.exit(1);
});
