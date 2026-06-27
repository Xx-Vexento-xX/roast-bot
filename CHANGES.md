# Changes Log

## 2026-06-27 — Initial repo setup

### Added from WhatsApp agent harness zip
- `whatsapp_bot.js` — Main WhatsApp bot (message handler, HF API calls, aggression detection)
- `firebase_server.js` — Express server with Firebase-backed dashboard for toggling bot on/off
- `package.json` — Node.js dependencies (whatsapp-web.js, axios, dotenv, express, firebase-admin)
- `.env.example` — Environment variable template with placeholder values
- `SETUP.md` — Detailed setup and deployment guide

### Added from prior worktree
- `training/roast_bot_colab.ipynb` — Google Colab training notebook (Qwen 2.5 1.5B fine-tuning with Unsloth + LoRA)

### Created
- `README.md` — Project overview with link to HuggingFace model
- `.gitignore` — Excludes node_modules, .env, auth data, model weights, .claude/
- `CHANGES.md` — This file

### Security scrubbed
- **`training/roast_bot_colab.ipynb`**: Removed hardcoded HuggingFace token (`hf_JAWJ...CIbK`). Replaced with `google.colab.userdata.get('HF_TOKEN')` which reads from Colab Secrets instead of embedding the token in code.

### Not committed (excluded by .gitignore)
- `.env` files with real credentials
- `node_modules/`
- `.wwebjs_auth/` session data
- Model weight files (`.safetensors`, `roast_bot_lora/`, `model_lora*/`)
- `.claude/` worktree data (contains model weights from prior sessions)

### Manual action needed
- **HuggingFace README**: The model at `Xx-Vexento-xX/roast-bot-qwen-1b` has a default template README. It should be updated to link back to this GitHub repo and describe the model. See notes below.
- **GitHub remote**: No remote was configured. Remote must be added and code pushed. `gh` CLI is not installed.
- **HuggingFace token**: The scrubbed token (`hf_JAWJ...CIbK`) should be rotated/revoked since it was previously in the notebook's git history in the worktree.
