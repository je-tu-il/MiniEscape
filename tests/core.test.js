const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { cp, mkdtemp, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const test = require('node:test');

test('the server opens the player and admin screens and returns the initial game state', { timeout: 15000 }, async () => {
    const root = path.resolve(__dirname, '..');
    const fixture = await mkdtemp(path.join(tmpdir(), 'miniescape-'));
    let server;
    try {
        for (const module of ['server.js', 'state-storage.js']) {
            await cp(path.join(root, module), path.join(fixture, module));
        }
        for (const page of ['index.html', 'admin.html']) {
            await cp(path.join(root, 'public', page), path.join(fixture, 'public', page));
        }
        server = spawn(process.execPath, ['server.js'], {
            cwd: fixture,
            env: { ...process.env, NODE_PATH: path.join(root, 'node_modules'), PORT: '0', MINIESCAPE_HOST: '127.0.0.1' },
            stdio: ['ignore', 'pipe', 'pipe'],
        });

        const url = await new Promise((resolve, reject) => {
            let output = '';
            const timer = setTimeout(() => reject(new Error('MiniEscape startup timed out: ' + output)), 8000);
            server.once('error', reject);
            server.once('exit', code => {
                clearTimeout(timer);
                reject(new Error('MiniEscape exited with ' + code + ': ' + output));
            });
            server.stderr.on('data', chunk => { output += chunk; });
            server.stdout.on('data', chunk => {
                output += chunk;
                const match = output.match(/http:\/\/localhost:(\d+)/);
                if (match) {
                    clearTimeout(timer);
                    resolve('http://127.0.0.1:' + match[1]);
                }
            });
        });

        const [player, admin, state] = await Promise.all(
            ['/', '/admin.html', '/api/state'].map(route => fetch(url + route, { signal: AbortSignal.timeout(3500) })),
        );
        for (const response of [player, admin]) {
            assert.equal(response.status, 200);
            assert.match(response.headers.get('content-type'), /^text\/html/);
            assert.match(await response.text(), /<title[^>]*>[^<]+<\/title>/i);
        }
        assert.equal(state.status, 200);
        const initial = await state.json();
        assert.equal(initial.isRunning, false);
        assert.equal(initial.timeRemaining, initial.initialDurationMinutes * 60);
        assert.ok(initial.codes.length > 0);
    } finally {
        if (server?.pid && server.exitCode === null && server.signalCode === null) {
            const closed = once(server, 'close');
            server.kill();
            await closed;
        }
        await rm(fixture, { recursive: true, force: true });
    }
});
