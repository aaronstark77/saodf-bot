# SAODF Messenger Bot — Setup Guide

A minimal webhook that connects your SAODF Facebook Page to Messenger and
answers visitor questions using Claude. Running cost is near-zero: Meta's
API is free, hosting uses a free tier, and the only variable cost is the
tiny per-message AI call (Haiku is cheap — a few cents per hundred messages).

## 1. Create the Meta App

1. Go to https://developers.facebook.com/apps and create a new app, type **Business**.
2. In the app dashboard, add the **Messenger** product.
3. Under Messenger > Settings, connect the SAODF Facebook Page you manage.
4. Generate a **Page Access Token** for that page — copy it, you'll need it below.

## 2. Deploy the code

Any free host that runs Node.js works (Render, Fly.io, Railway). Render is the
simplest:

1. Push this folder to a GitHub repo.
2. On https://render.com, create a **New Web Service**, connect the repo.
3. Build command: `npm install` — Start command: `npm start`.
4. In the service's **Environment** tab, add the three variables from
   `.env.example`:
   - `VERIFY_TOKEN` — make up any random string
   - `PAGE_ACCESS_TOKEN` — from step 1
   - `ANTHROPIC_API_KEY` — from https://console.anthropic.com/settings/keys
     (or use `GEMINI_API_KEY` instead — see "Using Gemini" below)
5. Deploy. Render gives you a URL like `https://saodf-bot.onrender.com`.

Note: Render's free tier spins down after ~15 minutes idle, so the very first
message after a quiet period replies a few seconds slower. For a congress FAQ
bot this is usually fine.

## 3. Connect the webhook

1. Back in the Meta App, Messenger > Settings > **Webhooks** > Add Callback URL.
2. Callback URL: `https://saodf-bot.onrender.com/webhook`
3. Verify token: the same string you set as `VERIFY_TOKEN`.
4. Subscribe to the `messages` field.

## 4. Customize the bot's knowledge

Open `server.js` and edit `SYSTEM_PROMPT` with the real, current details:
exact congress dates, registration link and fees, venue, program, speaker
list. The more specifics you give it, the less it has to say "I'm not sure."

## 5. Test it

Send a message to the SAODF Facebook Page from a personal account. You
should get a Claude-generated reply within a couple of seconds.

## Using Gemini instead of Claude (free tier)

Google's Gemini API has a genuinely free tier (generous daily request limits
on Gemini 2.5 Flash as of late 2026 — check current limits at
aistudio.google.com, as they change over time).

1. Go to https://aistudio.google.com, sign in, click **Get API Key**. No
   credit card required for the free tier.
2. In Render's Environment tab, add `GEMINI_API_KEY` with that key.
3. Either leave `AI_PROVIDER` unset (the bot auto-selects Gemini when it
   sees a `GEMINI_API_KEY`), or set `AI_PROVIDER=gemini` explicitly.
4. You can keep `ANTHROPIC_API_KEY` set too and switch back anytime by
   changing `AI_PROVIDER` to `anthropic` — no code changes needed either way.

## Going further (optional, still cheap)

- **Knowledge base**: instead of cramming everything into one system prompt,
  paste your congress homepage/program text into the prompt, or fetch it from
  a URL at request time.
- **Logging**: add a simple log of questions asked, so you can see what
  people actually want to know and refine the prompt over time.
- **Arabic/French/English**: the prompt already asks Claude to reply in
  whatever language the visitor writes in — no extra setup needed.
