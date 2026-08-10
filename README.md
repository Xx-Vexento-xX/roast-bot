# Roast Bot

AI-powered WhatsApp bot that responds to messages in Sarvin's texting style. Uses a fine-tuned Qwen 2.5 1.5B model running locally via [Ollama](https://ollama.com) for inference.

## Model

**HuggingFace:** [Xx-Vexento-xX/roast-bot-qwen-1b](https://huggingface.co/Xx-Vexento-xX/roast-bot-qwen-1b)

Fine-tuned with LoRA (r=32) on 90 conversation examples (10 held out for eval, no duplication) for
5 epochs using [Unsloth](https://github.com/unslothai/unsloth) on Google Colab. An earlier version
used r=64 with the same 90 examples literally copy-pasted 3x and trained for 30 epochs — that was
pure repetition, not augmentation, and caused the model to memorize training examples verbatim
instead of generalizing the style. See `training/roast_bot_colab.ipynb`'s eval-loss table if
retraining: eval loss rising after epoch 1-2 while train loss keeps dropping means it's overfitting
again, and the epoch/rank/dropout should be dialed back further.

### Running the training notebook

The notebook is split into **two cells** — run Cell 1, then run Cell 2 even though Cell 1 ends in a
crash. That crash (`RuntimeError: on_train_begin must be called before on_evaluate`) is a known
incompatibility between a Colab notebook progress-bar callback and calling `trainer.evaluate()`
again after training has already finished — training itself completes successfully before that
line runs, and the trained model stays alive in the crashed kernel. Cell 2 picks up from there:
it reports the real per-epoch eval losses (a different, working code path), runs the 10 test
prompts, and publishes the model to HuggingFace. This is documented in a markdown cell directly
above Cell 1 in the notebook too.

## Project Structure

```
whatsapp_bot.js        # WhatsApp bot — listens for messages, calls the configured inference provider
dashboard.js            # Local web dashboard — start/stop the bot, live log, QR image, provider picker
firebase_server.js     # Optional cloud web dashboard for toggling bot on/off (needs Firebase)
training/
  roast_bot_colab.ipynb  # Google Colab training notebook
package.json           # Node.js dependencies
.env.example           # Environment variable template
SETUP.md               # Detailed setup & deployment guide
```

## Quick Start

**Option A — dashboard (recommended):**
```bash
npm install
cp .env.example .env
npm run dashboard
# Open http://localhost:3001 — pick a provider, click Start, scan the QR shown on the page
```

**Option B — plain terminal:**
```bash
# 1. Make sure Ollama is running and the model is imported (see SETUP.md)
ollama serve

npm install
cp .env.example .env
# Edit .env if your Ollama URL/model name differ from the defaults
npm start
# Scan QR code with WhatsApp
```

See [SETUP.md](SETUP.md) for detailed instructions including deployment options.

## How It Works

1. Bot connects to WhatsApp via `whatsapp-web.js`
2. Applies to both 1:1 chats and group chats, using the sender's identity either way
   (in groups, the individual sender is checked against `TARGET_USERS`/`WHITELIST`, not the group)
3. A keyword pre-filter skips ordinary messages from non-whitelisted senders before ever calling
   the inference provider; whitelisted senders and messages that match the keyword list get sent through
4. The model itself decides whether to reply — whitelisted senders always get a response;
   everyone else only gets one if the message is aggressive, insulting, or a direct question
5. If it decides to reply, the configured provider (Ollama's fine-tuned Qwen model, or Groq/Gemini
   prompted to imitate the persona) generates a response; otherwise it returns a `NO_REPLY`
   sentinel and nothing is sent
6. Reply is sent back into the same chat (group or 1:1), with an automated-message disclosure appended

## Dashboard

`npm run dashboard` starts a local web UI at `http://localhost:3001` that can start/stop the bot
process, shows a live log, renders the login QR as an actual image (no more squinting at ASCII art),
and lets you switch between Ollama/Groq/Gemini before starting. This replaces running `npm start`
directly for day-to-day use — the dashboard spawns and manages the bot process for you.

## Configuration

All configuration is done via environment variables in `.env`:

- `INFERENCE_PROVIDER` — `ollama` (default, local fine-tuned model), `groq`, or `gemini` (cloud, general model)
- `OLLAMA_URL` — Local Ollama server URL (default: `http://localhost:11434`)
- `OLLAMA_MODEL` — Ollama model name (default: `roast-bot`)
- `GROQ_API_KEY` / `GROQ_MODEL` — Required if using the Groq provider
- `GEMINI_API_KEY` / `GEMINI_MODEL` — Required if using the Gemini provider
- `TARGET_USERS` — Only respond to specific WhatsApp numbers, format `<number>@c.us` (optional)
- `WHITELIST` — Users who get a reply to anything, not just aggressive messages, same format
- `DASHBOARD_PORT` — Port for `npm run dashboard` (default: `3001`)
- `FIREBASE_BOT_STATUS_URL` — Firebase toggle endpoint (optional, for `firebase_server.js`)
