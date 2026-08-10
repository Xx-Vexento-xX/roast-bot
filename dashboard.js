const express = require('express');
const { spawn, exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const { DATA_DIR } = require('./paths');
require('dotenv').config({ path: path.join(DATA_DIR, '.env') });

const app = express();
app.use(express.json());

const PORT = process.env.DASHBOARD_PORT || 3001;
// The bot script itself lives with the app code (__dirname), not DATA_DIR —
// DATA_DIR is only for persistent user data (.env, WhatsApp session).
const BOT_SCRIPT = path.join(__dirname, 'whatsapp_bot.js');
const ENV_PATH = path.join(DATA_DIR, '.env');
const MAX_LOG_LINES = 300;

// Packaged Electron builds have no guaranteed system "node" binary — spawn
// the app's own embedded Node via the ELECTRON_RUN_AS_NODE trick instead.
const isPackagedElectron = Boolean(process.versions.electron) && !process.defaultApp;
function getSpawnTarget() {
  return isPackagedElectron
    ? { cmd: process.execPath, extraEnv: { ELECTRON_RUN_AS_NODE: '1' } }
    : { cmd: 'node', extraEnv: {} };
}

let botProcess = null;
let botStatus = 'stopped'; // stopped | starting | qr_pending | ready | error
let logLines = [];
let pendingQr = null; // raw QR string awaiting scan, if any
let selectedProvider = process.env.INFERENCE_PROVIDER || 'ollama';
let selectedDecisionProvider = process.env.DECISION_PROVIDER || 'keyword';
let messagesProcessed = 0;

function pushLog(line) {
  const stamped = `[${new Date().toLocaleTimeString()}] ${line}`;
  logLines.push(stamped);
  if (logLines.length > MAX_LOG_LINES) logLines.shift();
}

function handleBotOutput(chunk) {
  const text = chunk.toString();
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line) continue;
    pushLog(line);

    if (line.startsWith('QR_DATA:')) {
      pendingQr = line.slice('QR_DATA:'.length);
      botStatus = 'qr_pending';
    } else if (line.includes('WhatsApp authenticated')) {
      pendingQr = null;
    } else if (line.includes('Bot is ready')) {
      pendingQr = null;
      botStatus = 'ready';
    } else if (line.includes('Disconnected') || line.includes('auth_failure')) {
      botStatus = 'error';
    } else if (line.startsWith('📤')) {
      messagesProcessed++;
    }
  }
}

function startBot() {
  if (botProcess) return { ok: false, error: 'Bot is already running' };

  botStatus = 'starting';
  pendingQr = null;
  logLines = [];
  pushLog(`Starting bot — reply: ${selectedProvider}, decision: ${selectedDecisionProvider}`);

  const { cmd, extraEnv } = getSpawnTarget();
  botProcess = spawn(cmd, [BOT_SCRIPT], {
    cwd: __dirname,
    env: {
      ...process.env,
      ...extraEnv,
      INFERENCE_PROVIDER: selectedProvider,
      DECISION_PROVIDER: selectedDecisionProvider,
      // The child can't resolve DATA_DIR itself (ELECTRON_RUN_AS_NODE strips
      // Electron's app.getPath API) — hand it the value this process already
      // resolved so both sides agree on where the session/.env actually live.
      ROAST_BOT_DATA_DIR: DATA_DIR,
    },
  });

  botProcess.stdout.on('data', handleBotOutput);
  botProcess.stderr.on('data', handleBotOutput);

  botProcess.on('exit', (code) => {
    pushLog(`Bot process exited (code ${code})`);
    botProcess = null;
    botStatus = 'stopped';
    pendingQr = null;
  });

  return { ok: true };
}

function stopBot() {
  if (!botProcess) return { ok: false, error: 'Bot is not running' };

  const pid = botProcess.pid;
  pushLog('Stopping bot...');

  // Puppeteer's Chromium is a child of the node process — plain kill() doesn't
  // reliably take the whole tree down on Windows, so use taskkill /T there.
  if (process.platform === 'win32') {
    exec(`taskkill /PID ${pid} /T /F`, (err) => {
      if (err) pushLog(`taskkill error: ${err.message}`);
    });
  } else {
    botProcess.kill('SIGINT');
  }

  botProcess = null;
  botStatus = 'stopped';
  pendingQr = null;
  return { ok: true };
}

// Rewrites specific KEY=value lines in .env, preserving everything else.
// Only keys with a non-empty value in `updates` are touched — this is how the
// settings form supports "leave blank to keep the existing key".
function writeEnvUpdates(updates) {
  const keys = Object.keys(updates).filter((k) => updates[k]);
  if (keys.length === 0) return;

  const existing = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8').split('\n') : [];
  const seen = new Set();

  const newLines = existing.map((line) => {
    const match = line.match(/^([A-Z0-9_]+)=/);
    if (match && keys.includes(match[1])) {
      seen.add(match[1]);
      return `${match[1]}=${updates[match[1]]}`;
    }
    return line;
  });

  for (const key of keys) {
    if (!seen.has(key)) newLines.push(`${key}=${updates[key]}`);
  }

  fs.writeFileSync(ENV_PATH, newLines.join('\n'));

  // Apply immediately so the next spawn (or this process) sees the new value
  // without needing a dashboard restart.
  for (const key of keys) process.env[key] = updates[key];
}

app.get('/api/status', (req, res) => {
  res.json({
    status: botStatus,
    running: botProcess !== null,
    provider: selectedProvider,
    decisionProvider: selectedDecisionProvider,
    messagesProcessed,
    hasPendingQr: pendingQr !== null,
  });
});

app.get('/api/logs', (req, res) => {
  res.json({ lines: logLines });
});

app.get('/api/qr.png', async (req, res) => {
  if (!pendingQr) return res.status(404).send('No QR pending');
  try {
    const buffer = await QRCode.toBuffer(pendingQr, { width: 400, margin: 2 });
    res.set('Content-Type', 'image/png');
    res.send(buffer);
  } catch (error) {
    res.status(500).send('Failed to render QR');
  }
});

app.post('/api/start', (req, res) => {
  res.json(startBot());
});

app.post('/api/stop', (req, res) => {
  res.json(stopBot());
});

app.post('/api/provider', (req, res) => {
  const { provider } = req.body;
  if (!['ollama', 'groq', 'gemini'].includes(provider)) {
    return res.status(400).json({ ok: false, error: 'Invalid provider' });
  }
  if (botProcess) {
    return res.status(409).json({ ok: false, error: 'Stop the bot before changing provider' });
  }
  selectedProvider = provider;
  res.json({ ok: true, provider: selectedProvider });
});

app.post('/api/decision-provider', (req, res) => {
  const { decisionProvider } = req.body;
  if (!['keyword', 'groq', 'gemini'].includes(decisionProvider)) {
    return res.status(400).json({ ok: false, error: 'Invalid decision provider' });
  }
  if (botProcess) {
    return res.status(409).json({ ok: false, error: 'Stop the bot before changing decision provider' });
  }
  selectedDecisionProvider = decisionProvider;
  res.json({ ok: true, decisionProvider: selectedDecisionProvider });
});

app.get('/api/settings', (req, res) => {
  res.json({
    ollamaUrl: process.env.OLLAMA_URL || 'http://localhost:11434',
    ollamaModel: process.env.OLLAMA_MODEL || 'roast-bot',
    groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    hasGroqKey: Boolean(process.env.GROQ_API_KEY),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/settings', (req, res) => {
  const { ollamaUrl, ollamaModel, groqApiKey, groqModel, geminiApiKey, geminiModel } = req.body;
  const updates = {
    OLLAMA_URL: ollamaUrl,
    OLLAMA_MODEL: ollamaModel,
    GROQ_API_KEY: groqApiKey,
    GROQ_MODEL: groqModel,
    GEMINI_API_KEY: geminiApiKey,
    GEMINI_MODEL: geminiModel,
  };

  try {
    writeEnvUpdates(updates);
    pushLog('Settings updated');
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Roast Bot Dashboard</title>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>
        :root {
          --bg: #0a0a0c;
          --bg-elev: #141417;
          --border: #2a1518;
          --red: #e0293e;
          --red-dim: #7a1620;
          --red-glow: rgba(224, 41, 62, 0.25);
          --text: #f2f0f0;
          --text-dim: #8f8a8c;
          --green: #3ecf6a;
          --amber: #e0a02e;
        }
        * { box-sizing: border-box; }
        body {
          font-family: -apple-system, 'Segoe UI', Arial, sans-serif;
          max-width: 760px;
          margin: 40px auto;
          padding: 0 20px 60px;
          background: radial-gradient(ellipse at top, #1a0d0f 0%, var(--bg) 55%);
          color: var(--text);
        }
        h1 {
          font-size: 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          letter-spacing: -0.02em;
        }
        h1 .title { display: flex; align-items: center; gap: 10px; }
        .gear {
          background: none; border: 1px solid var(--border); color: var(--text-dim);
          width: 38px; height: 38px; border-radius: 10px; cursor: pointer; font-size: 16px;
        }
        .gear:hover { border-color: var(--red-dim); color: var(--text); }
        .card {
          border: 1px solid var(--border);
          padding: 22px;
          border-radius: 14px;
          margin-bottom: 18px;
          background: linear-gradient(180deg, var(--bg-elev), #0f0f12);
          box-shadow: 0 8px 30px rgba(0,0,0,0.35);
        }
        .row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        .status {
          font-weight: 700; padding: 5px 12px; border-radius: 999px; font-size: 12px;
          text-transform: uppercase; letter-spacing: 0.06em; border: 1px solid transparent;
        }
        .status.stopped { background: #1f1213; color: #ff8a8a; border-color: var(--red-dim); }
        .status.starting, .status.qr_pending { background: #241c0f; color: var(--amber); border-color: #4a3a12; }
        .status.ready { background: #10221a; color: var(--green); border-color: #1c4a30; }
        .status.error { background: #1f1213; color: #ff8a8a; border-color: var(--red-dim); }
        button.action {
          padding: 10px 20px; font-size: 14px; font-weight: 600; cursor: pointer;
          border-radius: 9px; border: none; color: white; transition: transform 0.1s, box-shadow 0.1s;
        }
        button.action:hover:not(:disabled) { transform: translateY(-1px); }
        button.start { background: linear-gradient(180deg, var(--red), #a81c2c); box-shadow: 0 4px 16px var(--red-glow); }
        button.stop { background: #241417; color: #ff9c9c; border: 1px solid var(--red-dim); }
        button.action:disabled { opacity: 0.35; cursor: not-allowed; transform: none; box-shadow: none; }
        label.field-label { font-size: 12px; color: var(--text-dim); display: block; margin-bottom: 4px; }
        select, input[type=text], input[type=password] {
          padding: 8px 10px; border-radius: 8px; background: #0c0c0f; color: var(--text);
          border: 1px solid var(--border); font-size: 13px; width: 100%;
        }
        select:focus, input:focus { outline: none; border-color: var(--red); }
        .field { flex: 1; min-width: 160px; }
        #log {
          background: #060607; border: 1px solid var(--border); border-radius: 10px;
          padding: 14px; height: 280px; overflow-y: auto;
          font-family: 'Cascadia Code', Consolas, monospace; font-size: 12px; white-space: pre-wrap; color: #d8d3d3;
        }
        #qrWrap { text-align: center; margin-top: 16px; }
        #qrWrap img { border-radius: 10px; background: white; padding: 10px; box-shadow: 0 4px 20px var(--red-glow); }
        .hint { color: var(--text-dim); font-size: 12px; margin-top: 10px; line-height: 1.5; }
        .counter { margin-left: auto; color: var(--text-dim); font-size: 13px; }

        .modal-overlay {
          display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.6);
          align-items: center; justify-content: center; z-index: 10;
        }
        .modal-overlay.open { display: flex; }
        .modal {
          background: var(--bg-elev); border: 1px solid var(--border); border-radius: 14px;
          padding: 26px; width: 90%; max-width: 440px; box-shadow: 0 20px 60px rgba(0,0,0,0.5);
        }
        .modal h2 { margin-top: 0; font-size: 18px; }
        .modal .field { margin-bottom: 14px; width: 100%; }
        .modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; }
        button.secondary { background: none; border: 1px solid var(--border); color: var(--text-dim); padding: 8px 16px; border-radius: 8px; cursor: pointer; }
      </style>
    </head>
    <body>
      <h1>
        <span class="title">🔴 Roast Bot</span>
        <button class="gear" onclick="openSettings()" title="Settings">⚙</button>
      </h1>

      <div class="card">
        <div class="row">
          <span>Status:</span>
          <span id="statusPill" class="status stopped">stopped</span>
          <span id="msgCount" class="counter"></span>
        </div>
        <div class="row" style="margin-top: 16px;">
          <button id="startBtn" class="action start" onclick="startBot()">Start</button>
          <button id="stopBtn" class="action stop" onclick="stopBot()">Stop</button>
        </div>
        <div class="row" style="margin-top: 16px;">
          <div class="field">
            <label class="field-label">Reply model</label>
            <select id="providerSelect" onchange="setProvider()">
              <option value="ollama">Ollama (local, fine-tuned)</option>
              <option value="groq">Groq (cloud)</option>
              <option value="gemini">Gemini (cloud)</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label">Decides whether to reply</label>
            <select id="decisionSelect" onchange="setDecisionProvider()">
              <option value="keyword">Keyword list (free)</option>
              <option value="groq">Groq classifier</option>
              <option value="gemini">Gemini classifier</option>
            </select>
          </div>
        </div>
        <div class="hint">
          "Reply model" writes the actual message. "Decides whether to reply" only judges yes/no —
          using Groq/Gemini here is more accurate than the keyword list and doesn't affect which
          model writes the reply. Groq/Gemini as the reply model use a general-purpose model
          prompted to sound like the persona, not the fine-tuned weights.
        </div>
        <div id="qrWrap" style="display:none;">
          <p>Scan with WhatsApp → Settings → Linked Devices → Link a Device</p>
          <img id="qrImg" src="" width="360" height="360">
        </div>
      </div>

      <div class="card" id="logCard">
        <div id="log">Waiting for bot output...</div>
      </div>

      <div class="modal-overlay" id="settingsOverlay">
        <div class="modal">
          <h2>Settings</h2>
          <div class="field">
            <label class="field-label">Ollama model (locally hosted)</label>
            <input type="text" id="ollamaModel" placeholder="roast-bot">
          </div>
          <div class="field">
            <label class="field-label">Ollama server URL</label>
            <input type="text" id="ollamaUrl" placeholder="http://localhost:11434">
          </div>
          <div class="hint" style="margin-bottom: 14px;">Must match a model name already in <code>ollama list</code> on this machine — the dashboard doesn't pull/import models, it just points at one.</div>
          <div class="field">
            <label class="field-label" id="groqLabel">Groq API key</label>
            <input type="password" id="groqApiKey" placeholder="Enter to set or replace">
          </div>
          <div class="field">
            <label class="field-label">Groq model</label>
            <input type="text" id="groqModel" placeholder="llama-3.3-70b-versatile">
          </div>
          <div class="field">
            <label class="field-label" id="geminiLabel">Gemini API key</label>
            <input type="password" id="geminiApiKey" placeholder="Enter to set or replace">
          </div>
          <div class="field">
            <label class="field-label">Gemini model</label>
            <input type="text" id="geminiModel" placeholder="gemini-2.0-flash">
          </div>
          <div class="hint">Keys are written to .env on this machine and never sent anywhere except Groq/Gemini's own API. Leave a key field blank to keep the existing value.</div>
          <div class="modal-actions">
            <button class="secondary" onclick="closeSettings()">Cancel</button>
            <button class="action start" onclick="saveSettings()">Save</button>
          </div>
        </div>
      </div>

      <script>
        async function refresh() {
          const statusRes = await fetch('/api/status');
          const status = await statusRes.json();

          const pill = document.getElementById('statusPill');
          pill.textContent = status.status;
          pill.className = 'status ' + status.status;

          document.getElementById('startBtn').disabled = status.running;
          document.getElementById('stopBtn').disabled = !status.running;
          document.getElementById('providerSelect').disabled = status.running;
          document.getElementById('providerSelect').value = status.provider;
          document.getElementById('decisionSelect').disabled = status.running;
          document.getElementById('decisionSelect').value = status.decisionProvider;
          document.getElementById('msgCount').textContent = status.messagesProcessed + ' replies sent';

          const qrWrap = document.getElementById('qrWrap');
          const logCard = document.getElementById('logCard');
          if (status.hasPendingQr) {
            qrWrap.style.display = 'block';
            document.getElementById('qrImg').src = '/api/qr.png?t=' + Date.now();
            // Give the QR the full window while pairing — the log isn't
            // useful yet and was squeezing it into too little space.
            logCard.style.display = 'none';
          } else {
            qrWrap.style.display = 'none';
            logCard.style.display = 'block';
          }

          const logRes = await fetch('/api/logs');
          const logs = await logRes.json();
          const logEl = document.getElementById('log');
          const atBottom = logEl.scrollHeight - logEl.scrollTop <= logEl.clientHeight + 40;
          logEl.textContent = logs.lines.join('\\n') || 'Waiting for bot output...';
          if (atBottom) logEl.scrollTop = logEl.scrollHeight;
        }

        async function startBot() {
          const res = await fetch('/api/start', { method: 'POST' });
          const data = await res.json();
          if (!data.ok) alert(data.error);
          refresh();
        }

        async function stopBot() {
          const res = await fetch('/api/stop', { method: 'POST' });
          const data = await res.json();
          if (!data.ok) alert(data.error);
          refresh();
        }

        async function setProvider() {
          const provider = document.getElementById('providerSelect').value;
          const res = await fetch('/api/provider', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ provider }),
          });
          const data = await res.json();
          if (!data.ok) alert(data.error);
          refresh();
        }

        async function setDecisionProvider() {
          const decisionProvider = document.getElementById('decisionSelect').value;
          const res = await fetch('/api/decision-provider', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ decisionProvider }),
          });
          const data = await res.json();
          if (!data.ok) alert(data.error);
          refresh();
        }

        async function openSettings() {
          const res = await fetch('/api/settings');
          const s = await res.json();
          document.getElementById('ollamaModel').value = s.ollamaModel;
          document.getElementById('ollamaUrl').value = s.ollamaUrl;
          document.getElementById('groqLabel').textContent = 'Groq API key' + (s.hasGroqKey ? ' (set)' : ' (not set)');
          document.getElementById('geminiLabel').textContent = 'Gemini API key' + (s.hasGeminiKey ? ' (set)' : ' (not set)');
          document.getElementById('groqModel').value = s.groqModel;
          document.getElementById('geminiModel').value = s.geminiModel;
          document.getElementById('groqApiKey').value = '';
          document.getElementById('geminiApiKey').value = '';
          document.getElementById('settingsOverlay').classList.add('open');
        }

        function closeSettings() {
          document.getElementById('settingsOverlay').classList.remove('open');
        }

        async function saveSettings() {
          const body = {
            ollamaModel: document.getElementById('ollamaModel').value,
            ollamaUrl: document.getElementById('ollamaUrl').value,
            groqApiKey: document.getElementById('groqApiKey').value,
            groqModel: document.getElementById('groqModel').value,
            geminiApiKey: document.getElementById('geminiApiKey').value,
            geminiModel: document.getElementById('geminiModel').value,
          };
          const res = await fetch('/api/settings', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const data = await res.json();
          if (!data.ok) { alert(data.error); return; }
          closeSettings();
        }

        refresh();
        setInterval(refresh, 2000);
      </script>
    </body>
    </html>
  `);
});

const server = app.listen(PORT, () => {
  console.log(`📊 Roast Bot Dashboard running at http://localhost:${PORT}`);
});

// Without this, a port conflict (e.g. another instance already running) is an
// unhandled 'error' event that crashes the whole Electron main process with a
// raw stack-trace dialog. Handle it and exit cleanly instead.
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const message = `Port ${PORT} is already in use. Roast Bot may already be running — check your taskbar/system tray, or close the other instance first.`;
    console.error(`❌ ${message}`);
    if (process.versions.electron) {
      try {
        const { app: electronApp, dialog } = require('electron');
        dialog.showErrorBox('Roast Bot — Already Running', message);
        electronApp.quit();
        return;
      } catch (_) {
        // electron module unavailable yet — fall through to plain exit
      }
    }
    process.exit(1);
  } else {
    console.error('Dashboard server error:', err);
    process.exit(1);
  }
});

process.on('SIGINT', () => {
  if (botProcess) stopBot();
  process.exit(0);
});
