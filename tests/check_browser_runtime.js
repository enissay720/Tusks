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
            return await new Promise((resolve, reject) => {
                http.get(`http://127.0.0.1:${port}/json`, (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => resolve(JSON.parse(data)));
                }).on('error', reject);
            });
        } catch (err) {
            lastErr = err;
            await new Promise(r => setTimeout(r, 150));
        }
    }
    throw lastErr || new Error(`Timed out waiting for CDP port ${port}`);
}

async function run() {
    const browserPath = findBrowserExecutable();
    if (!browserPath) {
        throw new Error('No Edge/Chrome executable found. Set BROWSER_BIN env var.');
    }
    const port = Number(process.env.CDP_PORT || 9222);
    const indexUrl = pathToFileURL(path.resolve(__dirname, '..', 'index.html')).href;
    const edgeProcess = spawn(browserPath, [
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
        edgeProcess.kill();
        process.exit(1);
    }

    let exceptionCount = 0;
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    ws.addEventListener('open', () => {
        ws.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }));
        ws.send(JSON.stringify({ id: 2, method: 'Console.enable' }));
        ws.send(JSON.stringify({ id: 3, method: 'Log.enable' }));

        setTimeout(() => {
            // Trigger start game
            ws.send(JSON.stringify({
                id: 4,
                method: 'Runtime.evaluate',
                params: {
                    expression: `
                        (() => {
                            console.log('Testing start game in browser...');
                            const wizardModal = document.getElementById('bootupPreferenceModal');
                            if (wizardModal) wizardModal.classList.add('hidden');
                            const btn = document.getElementById('btnStartGame');
                            if (btn) btn.click();
                            const p = (typeof window.player !== 'undefined') ? window.player : (typeof player !== 'undefined' ? player : null);
                            const ents = (typeof window.entities !== 'undefined') ? window.entities : (typeof entities !== 'undefined' ? entities : []);
                            console.log('Player entity:', typeof p, p ? p.name : 'null', 'Entities length:', ents.length);
                            setTimeout(() => {
                                const curP = (typeof window.player !== 'undefined') ? window.player : (typeof player !== 'undefined' ? player : null);
                                const curEnts = (typeof window.entities !== 'undefined') ? window.entities : (typeof entities !== 'undefined' ? entities : []);
                                console.log('Frame check after 500ms - Player pos:', curP ? curP.x : 'null', curP ? curP.y : 'null', 'isDead:', curP ? curP.isDead : 'null', 'Entities:', curEnts.length);
                            }, 500);
                            setTimeout(() => {
                                const curP = (typeof window.player !== 'undefined') ? window.player : (typeof player !== 'undefined' ? player : null);
                                if (curP && !curP.isDead) curP.dash();
                                const sp = (typeof window.siltParticles !== 'undefined') ? window.siltParticles : (typeof siltParticles !== 'undefined' ? siltParticles : []);
                                const bp = (typeof window.bubbleParticles !== 'undefined') ? window.bubbleParticles : (typeof bubbleParticles !== 'undefined' ? bubbleParticles : []);
                                const bd = (typeof window.bloodDroplets !== 'undefined') ? window.bloodDroplets : (typeof bloodDroplets !== 'undefined' ? bloodDroplets : []);
                                console.log('Extended check after 2000ms - Active silt:', sp.length, 'Bubbles:', bp.length, 'Blood:', bd.length);
                            }, 2000);
                            setTimeout(() => {
                                console.log('Testing player respawn camera centering...');
                                const pBefore = (typeof window.player !== 'undefined') ? window.player : player;
                                if (pBefore) pBefore.die();
                                respawnPlayerInPlace();
                                const pAfter = (typeof window.player !== 'undefined') ? window.player : player;
                                const isIdx0 = (entities[0] === pAfter);
                                const expectedCamX = pAfter.x - window.innerWidth / 2;
                                const expectedCamY = pAfter.y - window.innerHeight / 2;
                                const camDist = Math.hypot(camera.x - expectedCamX, camera.y - expectedCamY);
                                console.log('Respawn check - isIdx0:', isIdx0, 'Cam offset from player center:', camDist.toFixed(2), 'px');
                                console.log('Disabled toggles check - Shake:', cameraShakeEnabled, 'Glow:', forcefieldGlowEnabled, 'Shockwave:', waterShockwavesEnabled);
                            }, 2500);
                        })()
                    `
                }
            }));
        }, 2500);

        setTimeout(() => {
            ws.close();
            edgeProcess.kill();
            process.exit(exceptionCount > 0 ? 1 : 0);
        }, 6500);
    });

    ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id === 4) {
            console.log('[EVAL RESULT]', JSON.stringify(msg.result));
        } else if (msg.method === 'Runtime.consoleAPICalled') {
            console.log('[BROWSER CONSOLE]', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
        } else if (msg.method === 'Runtime.exceptionThrown') {
            exceptionCount++;
            console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
        }
    });
}

run().catch(e => {
    console.error(e);
    process.exit(1);
});
