# 🤖 WhatsApp Roast Bot Setup Guide

## Prerequisites
- Node.js 14+ installed
- HuggingFace account + API token
- WhatsApp account
- Your trained Qwen 1B model published to HuggingFace

## Quick Start

### 1. Clone/Setup
```bash
npm install
cp .env.example .env
```

### 2. Configure `.env`
```
HF_TOKEN=hf_your_token_here
MODEL_ID=Xx-Vexento-xX/roast-bot-qwen-1b
TARGET_USERS=+1234567890,+9876543210
WHITELIST=+1234567890
```

**HF_TOKEN:** Get from https://huggingface.co/settings/tokens (create new token with "read" permission)

**TARGET_USERS:** (optional) Only respond to these numbers. Leave empty to respond to everyone.

**WHITELIST:** Users to respond to even if they're not being aggressive.

### 3. Run Bot
```bash
npm start
```

- Scan QR code with your phone
- Bot will start responding to messages
- Press Ctrl+C to stop

### 4. Optional: Firebase Dashboard
```bash
npm run server
```

Opens control panel at `http://localhost:3000`

---

## How It Works

### Aggression Detection
Bot automatically detects common insult triggers:
- "dumb", "stupid", "annoying", "useless", etc.

If message contains triggers → bot responds with roast
If no triggers → only responds if user is whitelisted

### Response Generation
1. Message received
2. Sent to HuggingFace inference API
3. Qwen 1B generates response in your style
4. Response capped at 500 chars
5. Reply sent to user

### Whitelist Mode
Add friends/people you like to `WHITELIST` in `.env` to get responses even without aggression triggers.

---

## Deployment (Old Laptop)

### Option A: Keep Running
```bash
npm start
# Leave terminal open, keep laptop awake
```

### Option B: Background Service (Linux/Mac)
```bash
# Create systemd service
sudo nano /etc/systemd/system/whatsapp-bot.service

[Unit]
Description=WhatsApp Roast Bot
After=network.target

[Service]
Type=simple
User=your_username
WorkingDirectory=/path/to/bot
ExecStart=/usr/bin/node /path/to/bot/whatsapp_bot.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target

# Enable & start
sudo systemctl daemon-reload
sudo systemctl enable whatsapp-bot
sudo systemctl start whatsapp-bot

# Check status
sudo systemctl status whatsapp-bot
```

### Option C: Windows (Use Task Scheduler)
1. Create batch file `run_bot.bat`:
```batch
@echo off
cd C:\path\to\bot
npm start
```

2. Open Task Scheduler
3. Create task to run `run_bot.bat` on startup
4. Set to run with highest privileges

---

## Troubleshooting

### QR Code Not Appearing
- Make sure terminal has enough space
- Try: `node whatsapp_bot.js` directly
- Check Node.js version (need 14+)

### HF API Errors
- Verify HF_TOKEN is correct
- Check model is public on HF
- Make sure model has inference API enabled

### Bot Not Responding
- Check `.env` variables
- Verify user is in TARGET_USERS (if set)
- Check HF API quota (free tier has limits)

### Session Lost
- Delete `/.wwebjs_auth` folder to re-authenticate
- Rescan QR code

---

## Customization

### Change Aggression Triggers
Edit `isAggressive()` function in `whatsapp_bot.js`:
```javascript
const triggers = [
  'dumb', 'stupid', 'idiot', // add more words
  'custom_word'
];
```

### Change Response Length
Edit line in `generateResponse()`:
```javascript
return generated.slice(0, 500); // Change 500 to desired length
```

### Use Different Model
Update `.env`:
```
MODEL_ID=Xx-Vexento-xX/your-other-model
```

---

## Files

- `whatsapp_bot.js` - Main bot logic
- `firebase_server.js` - Web dashboard (optional)
- `.env` - Configuration
- `package.json` - Dependencies

---

## Performance on Old Laptop

- CPU mode inference works fine for 1B model
- Response time: 5-15 seconds per message
- Memory: ~2GB active
- Disk: ~1GB for model + auth

If running slow:
1. Close other apps
2. Run on WiFi (avoid mobile hotspot)
3. Check internet speed

---

## Security Notes

- Keep HF token private (.env is gitignored)
- Session data stored locally (`.wwebjs_auth`)
- Model inference happens on HF servers
- No messages logged permanently (optional: add logging)

---

Good to go! 🚀
