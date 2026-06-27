const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// Firebase setup
const serviceAccount = {
  type: 'service_account',
  project_id: process.env.FIREBASE_PROJECT_ID,
  private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  client_email: process.env.FIREBASE_CLIENT_EMAIL,
};

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: `https://${process.env.FIREBASE_PROJECT_ID}.firebaseio.com`,
});

const db = admin.database();

// Get bot status
app.get('/api/status', async (req, res) => {
  try {
    const snapshot = await db.ref('bot_status').once('value');
    const status = snapshot.val() || { active: false, lastUpdated: null };
    res.json(status);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Toggle bot
app.post('/api/toggle', async (req, res) => {
  try {
    const snapshot = await db.ref('bot_status').once('value');
    const current = snapshot.val() || { active: false };
    
    await db.ref('bot_status').set({
      active: !current.active,
      lastUpdated: new Date().toISOString(),
    });

    res.json({ 
      active: !current.active,
      message: !current.active ? 'Bot turned ON' : 'Bot turned OFF'
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update stats
app.post('/api/stats', async (req, res) => {
  try {
    const { messagesProcessed, lastUser } = req.body;
    
    await db.ref('bot_stats').update({
      messagesProcessed: messagesProcessed || 0,
      lastUser: lastUser || null,
      lastUpdated: new Date().toISOString(),
    });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get stats
app.get('/api/stats', async (req, res) => {
  try {
    const snapshot = await db.ref('bot_stats').once('value');
    const stats = snapshot.val() || { messagesProcessed: 0, lastUser: null };
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Simple HTML dashboard
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Roast Bot Control</title>
      <style>
        body { font-family: Arial, sans-serif; max-width: 600px; margin: 50px auto; padding: 20px; }
        .card { border: 1px solid #ddd; padding: 20px; border-radius: 8px; }
        .status { font-size: 18px; margin: 20px 0; }
        .active { color: green; font-weight: bold; }
        .inactive { color: red; font-weight: bold; }
        button { padding: 10px 20px; font-size: 16px; cursor: pointer; border-radius: 4px; border: none; background: #007bff; color: white; }
        button:hover { background: #0056b3; }
        .stats { margin-top: 20px; padding: 10px; background: #f5f5f5; border-radius: 4px; }
      </style>
    </head>
    <body>
      <div class="card">
        <h1>🤖 Roast Bot Control</h1>
        
        <div class="status">
          Status: <span id="status" class="inactive">Loading...</span>
        </div>
        
        <button onclick="toggleBot()">Toggle Bot</button>
        
        <div class="stats">
          <h3>Stats</h3>
          <p>Messages Processed: <span id="messages">-</span></p>
          <p>Last User: <span id="lastUser">-</span></p>
          <p>Last Updated: <span id="lastUpdated">-</span></p>
        </div>
      </div>

      <script>
        async function getStatus() {
          try {
            const res = await fetch('/api/status');
            const data = await res.json();
            const statusEl = document.getElementById('status');
            if (data.active) {
              statusEl.textContent = 'ON';
              statusEl.className = 'active';
            } else {
              statusEl.textContent = 'OFF';
              statusEl.className = 'inactive';
            }
          } catch (err) {
            console.error('Error:', err);
          }
        }

        async function getStats() {
          try {
            const res = await fetch('/api/stats');
            const data = await res.json();
            document.getElementById('messages').textContent = data.messagesProcessed || 0;
            document.getElementById('lastUser').textContent = data.lastUser || 'None';
            document.getElementById('lastUpdated').textContent = data.lastUpdated ? new Date(data.lastUpdated).toLocaleString() : 'Never';
          } catch (err) {
            console.error('Error:', err);
          }
        }

        async function toggleBot() {
          try {
            const res = await fetch('/api/toggle', { method: 'POST' });
            const data = await res.json();
            alert(data.message);
            getStatus();
          } catch (err) {
            alert('Error toggling bot');
          }
        }

        // Refresh every 5 seconds
        getStatus();
        getStats();
        setInterval(getStatus, 5000);
        setInterval(getStats, 5000);
      </script>
    </body>
    </html>
  `);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`📊 Control dashboard running on http://localhost:${PORT}`);
});
