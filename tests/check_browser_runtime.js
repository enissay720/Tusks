const { spawn } = require('child_process');
const http = require('http');

async function run() {
    const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
    const edgeProcess = spawn(edgePath, [
        '--headless=new',
        '--remote-debugging-port=9222',
        '--disable-web-security',
        '--allow-file-access-from-files',
        'file:///c:/Users/yassi/Downloads/Narwhale%201.4.4/index.html'
    ]);

    // Wait 1.5s for Edge to start
    await new Promise(r => setTimeout(r, 1500));

    // Get websocket URL
    const targets = await new Promise((resolve, reject) => {
        http.get('http://127.0.0.1:9222/json', (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(JSON.parse(data)));
        }).on('error', reject);
    });

    const page = targets.find(t => t.type === 'page');
    if (!page) {
        console.error('No page target found');
        edgeProcess.kill();
        return;
    }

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
            process.exit(0);
        }, 6500);
    });

    ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id === 4) {
            console.log('[EVAL RESULT]', JSON.stringify(msg.result));
        } else if (msg.method === 'Runtime.consoleAPICalled') {
            console.log('[BROWSER CONSOLE]', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
        } else if (msg.method === 'Runtime.exceptionThrown') {
            console.error('[BROWSER EXCEPTION]', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description);
        }
    });
}

run().catch(e => {
    console.error(e);
    process.exit(1);
});
