const { spawn } = require('child_process');
const http = require('http');

async function test() {
    const proc = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
        '--headless=new',
        '--remote-debugging-port=9224',
        '--disable-web-security',
        '--allow-file-access-from-files',
        'file:///c:/Users/yassi/Downloads/Narwhale%201.4.4/index.html'
    ]);

    await new Promise(r => setTimeout(r, 1500));

    const targets = await new Promise((res, rej) => {
        http.get('http://127.0.0.1:9224/json', r => {
            let d = '';
            r.on('data', c => d += c);
            r.on('end', () => res(JSON.parse(d)));
        }).on('error', rej);
    });

    const page = targets.find(t => t.type === 'page');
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
            console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
        } else if (msg.id === 1) {
            console.log('Shader test result:', msg.result.result.value || msg.result.result.description);
            ws.close();
            proc.kill();
            process.exit(0);
        }
    });
}

test().catch(e => {
    console.error(e);
    process.exit(1);
});
