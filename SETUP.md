# 🤖 WhatsApp Roast Bot Setup Guide

## Prerequisites
- Node.js 14+ installed
- [Ollama](https://ollama.com) installed and running locally
- WhatsApp account
- Your trained Qwen 1B model imported into Ollama (see below)

## Quick Start

### 1. Import the model into Ollama

The trained model lives on HuggingFace as a LoRA adapter (`Xx-Vexento-xX/roast-bot-qwen-1b`) on top of `unsloth/Qwen2.5-1.5B-Instruct-bnb-4bit`. Ollama needs a local GGUF, not the HF repo directly:

```bash
# Merge the adapter into the base model and export GGUF (from the Colab notebook,
# or locally with llama.cpp's convert_lora_to_gguf.py / a merge-and-convert script).
# You should end up with a file like roast-bot.gguf

# Then create a Modelfile next to it:
cat > Modelfile <<'EOF'
FROM ./roast-bot.gguf
PARAMETER temperature 0.75
PARAMETER top_p 0.9
EOF

ollama create roast-bot -f Modelfile
ollama run roast-bot "test message"   # sanity check
```

### 2. Clone/Setup
```bash
npm install
cp .env.example .env
```

### 3. Configure `.env`
```
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=roast-bot
TARGET_USERS=1234567890@c.us,9876543210@c.us
WHITELIST=1234567890@c.us
```

**OLLAMA_URL:** Where Ollama is listening. Default `http://localhost:11434` is correct if you haven't changed anything.

**OLLAMA_MODEL:** The name you gave it with `ollama create` (default `roast-bot`).

**TARGET_USERS:** (optional) Only respond to these numbers, format `<number>@c.us` — no `+`. Leave empty to respond to everyone.

**WHITELIST:** Users to respond to even if they're not being aggressive, same `<number>@c.us` format.

### 4. Run Bot

**Recommended — local dashboard:**
```bash
npm run dashboard
```
Opens `http://localhost:3001`. Pick a provider (Ollama/Groq/Gemini), click **Start**, and scan the
QR code shown right there on the page. Click **Stop** to shut the bot down cleanly — this also
handles killing the underlying Chromium process, which doing it manually via Ctrl+C sometimes misses.

**Or — plain terminal:**
```bash
npm start
```
- Scan QR code with your phone (shown as ASCII art in the terminal)
- Bot will start responding to messages
- Press Ctrl+C to stop

### 5. Optional: Cloud Providers (Groq / Gemini)

Ollama runs your fine-tuned model locally. Groq and Gemini are cloud alternatives — faster and less
prone to memorizing/leaking training data, but they use a general-purpose model prompted to imitate
the persona rather than the actual fine-tuned weights. Set in `.env`:
```
INFERENCE_PROVIDER=groq
GROQ_API_KEY=your_key_here
```
or
```
INFERENCE_PROVIDER=gemini
GEMINI_API_KEY=your_key_here
```
The dashboard's provider dropdown does the same thing without editing `.env` — just stop the bot,
switch the dropdown, and start again.

### 6. Optional: Firebase Dashboard
```bash
npm run server
```

Opens a separate, Firebase-backed control panel at `http://localhost:3000` (needs Firebase credentials
configured — see the `FIREBASE_*` variables in `.env.example`). Most people should use
`npm run dashboard` instead, which needs no cloud setup.

---

## How It Works

### Response Decision
The model itself decides whether a message deserves a reply — no hardcoded keyword list.
- For **whitelisted** senders: it always replies in character.
- For everyone else: the system prompt tells it to only reply if the message is aggressive,
  insulting, teasing, or a direct question — otherwise it returns a `NO_REPLY` sentinel and
  the bot sends nothing.

### Response Generation
1. Message received
2. Sent to the local Ollama server (`/api/chat`) along with a system prompt telling it whether
   to always respond (whitelisted) or judge for itself (everyone else)
3. Qwen 1B generates a response in your style, or `NO_REPLY` if it decides not to respond
4. Response capped at 500 chars
5. Reply sent to user (skipped if the model returned `NO_REPLY`)

### Whitelist Mode
Add friends/people you like to `WHITELIST` in `.env` to get replies to anything, not just aggressive messages.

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

### Ollama Errors
- Make sure `ollama serve` is running (or the Ollama desktop app is open)
- Verify the model exists: `ollama list`
- Try a manual test: `ollama run roast-bot "hey"`
- Check `OLLAMA_URL` / `OLLAMA_MODEL` in `.env` match your setup

### Bot Not Responding
- Check `.env` variables
- Verify user is in TARGET_USERS (if set) — format must be `<number>@c.us`, no `+`
- Check the console for `❌ Cannot reach Ollama` or `❌ Ollama model ... not found` errors

### Session Lost
- Delete `/.wwebjs_auth` folder to re-authenticate
- Rescan QR code

---

## Customization

### Change the Reply Decision Rule
Edit the `decisionRule` text inside `generateResponse()` in `whatsapp_bot.js` — that's the instruction
that tells the model when to reply vs. return `NO_REPLY` for non-whitelisted senders.

### Change Response Length
Edit line in `generateResponse()`:
```javascript
return generated.slice(0, 500); // Change 500 to desired length
```

### Use Different Model
Import it into Ollama (`ollama create <name> -f Modelfile`) and update `.env`:
```
OLLAMA_MODEL=your-other-model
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
- Response time: 5-15 seconds per message (first request after startup is slower — Ollama loads the model into memory)
- Memory: ~2GB active
- Disk: ~1GB for model + auth

If running slow:
1. Close other apps
2. Keep Ollama running so the model stays warm between messages

---

## Security Notes

- Session data stored locally (`.wwebjs_auth`)
- Model inference happens entirely on your machine via Ollama — no messages leave the laptop
- No messages logged permanently (optional: add logging)

---

Good to go! 🚀
