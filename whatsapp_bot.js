const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
require('dotenv').config();

// HuggingFace API config
const HF_TOKEN = process.env.HF_TOKEN;
const MODEL_ID = process.env.MODEL_ID || 'Xx-Vexento-xX/roast-bot-qwen-1b';
const HF_API_URL = `https://api-inference.huggingface.co/models/${MODEL_ID}`;

// Target users (only respond to these — format: number@c.us)
const TARGET_USERS = process.env.TARGET_USERS
  ? process.env.TARGET_USERS.split(',').map(u => u.trim())
  : [];

// Whitelist — respond even without aggression
const WHITELIST = process.env.WHITELIST
  ? process.env.WHITELIST.split(',').map(u => u.trim())
  : [];

// Track message counts
let messagesProcessed = 0;

// Initialize WhatsApp client
const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  },
});

// QR code for login
client.on('qr', (qr) => {
  console.log('📱 Scan this QR code to login:');
  qrcode.generate(qr, { small: true });
});

client.on('authenticated', () => {
  console.log('✅ WhatsApp authenticated');
});

client.on('ready', () => {
  console.log('🚀 Bot is ready');
});

client.on('auth_failure', (msg) => {
  console.error('❌ Auth failure:', msg);
});

client.on('disconnected', (reason) => {
  console.log('⚠️  Disconnected:', reason);
});

// Call HuggingFace inference
async function generateResponse(userMessage) {
  const systemPrompt = `You are an AI agent trained on Sarvin's text style. You respond casually matching his tone.
If someone is being aggressive or insulting, fire back with clever witty roasts.
If asked directly if you are a bot or if you're really Sarvin, be honest: you're an AI trained on his style.
Never say anything controversial or explicit.
Key traits: witty comebacks, absurdist tech comparisons, casual language (ur, u, etc), clever not mean.`;

  // Qwen2 chat format
  const prompt = `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${userMessage}<|im_end|>\n<|im_start|>assistant\n`;

  try {
    const response = await axios.post(
      HF_API_URL,
      {
        inputs: prompt,
        parameters: {
          max_new_tokens: 100,
          temperature: 0.75,
          top_p: 0.9,
          do_sample: true,
          return_full_text: false, // Only return generated part
        },
      },
      {
        headers: {
          Authorization: `Bearer ${HF_TOKEN}`,
          'Content-Type': 'application/json',
        },
        timeout: 30000,
      }
    );

    if (response.data && response.data[0]?.generated_text) {
      let generated = response.data[0].generated_text.trim();

      // Strip any trailing Qwen special tokens if present
      generated = generated
        .split('<|im_end|>')[0]
        .split('<|im_start|>')[0]
        .trim();

      return generated.slice(0, 500) || null;
    }

    return null;
  } catch (error) {
    // Handle model loading (HF cold start)
    if (error.response?.status === 503) {
      console.log('⏳ Model loading on HF, retrying in 20s...');
      await new Promise(r => setTimeout(r, 20000));
      return generateResponse(userMessage); // Retry once
    }
    console.error('HF API error:', error.response?.data || error.message);
    return null;
  }
}

// Detect aggression/insults
function isAggressive(text) {
  const triggers = [
    'dumb', 'stupid', 'idiot', 'moron',
    'stfu', 'shut up', 'annoying', 'useless',
    'pathetic', 'cringe', 'sucks', 'terrible',
    'awful', 'hate you', 'ur trash', 'ur bad',
    'ur mid', 'ur slow', 'ur wrong', 'ur weird',
  ];

  const lower = text.toLowerCase();
  return triggers.some(word => lower.includes(word));
}

// Check if bot is active via Firebase (optional)
async function isBotActive() {
  if (!process.env.FIREBASE_BOT_STATUS_URL) return true; // Default to active
  try {
    const res = await axios.get(process.env.FIREBASE_BOT_STATUS_URL, { timeout: 3000 });
    return res.data?.active ?? true;
  } catch {
    return true; // Default to active if Firebase unreachable
  }
}

// Message handler
client.on('message', async (msg) => {
  try {
    // Skip group messages — correct check for whatsapp-web.js
    if (msg.from.endsWith('@g.us')) return;

    // Skip status messages
    if (msg.from === 'status@broadcast') return;

    // Skip own messages
    if (msg.fromMe) return;

    const fromUser = msg.from;

    // Filter to target users if list is set
    if (TARGET_USERS.length > 0 && !TARGET_USERS.includes(fromUser)) {
      return;
    }

    // Check Firebase toggle if configured
    const active = await isBotActive();
    if (!active) {
      console.log('🔴 Bot is toggled off, skipping message');
      return;
    }

    // Skip non-aggressive unless whitelisted
    if (!isAggressive(msg.body)) {
      if (!WHITELIST.includes(fromUser)) {
        console.log(`⏭️  Skipping ${fromUser} — not aggressive, not whitelisted`);
        return;
      }
    }

    console.log(`📨 ${fromUser}: ${msg.body}`);

    // Simulate typing
    const chat = await msg.getChat();
    await chat.sendStateTyping();

    // Generate response
    const response = await generateResponse(msg.body);

    await chat.clearState();

    if (response) {
      await msg.reply(response);
      messagesProcessed++;
      console.log(`📤 Replied to ${fromUser}: ${response}`);
    } else {
      console.log(`❌ No response generated for ${fromUser}`);
    }
  } catch (error) {
    console.error('Message handler error:', error.message);
  }
});

// Start bot
client.initialize();

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log(`\n👋 Shutting down... (${messagesProcessed} messages processed)`);
  await client.destroy();
  process.exit(0);
});
