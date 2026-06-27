# Roast Bot

AI-powered WhatsApp bot that responds to messages in Sarvin's texting style. Uses a fine-tuned Qwen 2.5 1.5B model hosted on HuggingFace for inference.

## Model

**HuggingFace:** [Xx-Vexento-xX/roast-bot-qwen-1b](https://huggingface.co/Xx-Vexento-xX/roast-bot-qwen-1b)

Fine-tuned with LoRA (r=64) on 90 conversation examples (3x augmented) for 30 epochs using [Unsloth](https://github.com/unslothai/unsloth) on Google Colab.

## Project Structure

```
whatsapp_bot.js        # WhatsApp bot — listens for messages, calls HF API
firebase_server.js     # Optional web dashboard for toggling bot on/off
training/
  roast_bot_colab.ipynb  # Google Colab training notebook
package.json           # Node.js dependencies
.env.example           # Environment variable template
SETUP.md               # Detailed setup & deployment guide
```

## Quick Start

```bash
npm install
cp .env.example .env
# Edit .env with your HuggingFace token
npm start
# Scan QR code with WhatsApp
```

See [SETUP.md](SETUP.md) for detailed instructions including deployment options.

## How It Works

1. Bot connects to WhatsApp via `whatsapp-web.js`
2. Incoming messages are checked for aggression triggers (insults, etc.)
3. Aggressive messages (or messages from whitelisted users) are sent to the HuggingFace Inference API
4. The fine-tuned Qwen model generates a response in Sarvin's style
5. Response is sent back as a WhatsApp reply

## Configuration

All configuration is done via environment variables in `.env`:

- `HF_TOKEN` — HuggingFace API token
- `MODEL_ID` — HuggingFace model repo (default: `Xx-Vexento-xX/roast-bot-qwen-1b`)
- `TARGET_USERS` — Only respond to specific WhatsApp numbers (optional)
- `WHITELIST` — Users who get responses even without aggression triggers
- `FIREBASE_BOT_STATUS_URL` — Firebase toggle endpoint (optional)
