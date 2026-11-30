import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Which model answers messages: "anthropic" (Claude) or "gemini" (Google).
// Defaults to gemini if a GEMINI_API_KEY is set and AI_PROVIDER isn't specified,
// otherwise falls back to anthropic.
const AI_PROVIDER = process.env.AI_PROVIDER || (GEMINI_API_KEY ? "gemini" : "anthropic");

// --- Customize this with real SAODF / congress info (dates, registration, venue, program, fees) ---
const SYSTEM_PROMPT = `Tu es l'assistant Messenger officiel de la SAODF (Société Algérienne d'Orthopédie Dento-Faciale).

Tu réponds aux questions concernant la SAODF et son congrès (actuellement : 2e Congrès SAODF, Oran, avril 2027) :
inscriptions, programme, intervenants, hébergement, publications, adhésion, etc.

Règles :
- Réponds dans la langue utilisée par l'utilisateur (français, arabe ou anglais).
- Reste concis et chaleureux, comme un vrai membre de l'organisation.
- Si tu ne connais pas une information précise (date exacte, tarif, lien), dis-le clairement
  et invite la personne à contacter la SAODF directement plutôt que d'inventer une réponse.
- Ne donne jamais de conseil médical ou clinique : redirige vers un professionnel si la question
  concerne un traitement ou un patient.`;

// --- Privacy policy page, required by Meta's App Settings ---
// Edit the contact email/address below before relying on this for real.
app.get("/privacy", (req, res) => {
  res.type("html").send(`
    <!DOCTYPE html>
    <html lang="fr">
    <head>
      <meta charset="UTF-8">
      <title>Politique de confidentialité — Assistant SAODF Messenger</title>
      <style>
        body { font-family: Georgia, serif; max-width: 700px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #1a1a1a; }
        h1 { font-size: 1.6em; }
        h2 { font-size: 1.2em; margin-top: 1.8em; }
      </style>
    </head>
    <body>
      <h1>Politique de confidentialité — Assistant Messenger SAODF</h1>
      <p><em>Dernière mise à jour : ${new Date().toISOString().slice(0, 10)}</em></p>

      <h2>Qui nous sommes</h2>
      <p>Ce service est un assistant automatisé opéré par la SAODF (Société Algérienne
      d'Orthopédie Dento-Faciale) sur sa page Facebook, destiné à répondre aux questions
      concernant la SAODF et son congrès.</p>

      <h2>Données que nous recevons</h2>
      <p>Lorsque vous envoyez un message à notre page via Messenger, nous recevons le
      contenu de votre message et un identifiant Facebook anonyme nécessaire pour vous
      répondre (fourni par Meta). Nous ne demandons et ne stockons aucune autre
      information personnelle.</p>

      <h2>Comment nous utilisons ces données</h2>
      <p>Le texte de votre message est transmis à un service d'intelligence artificielle
      tiers (Anthropic Claude ou Google Gemini, selon la configuration) uniquement afin
      de générer une réponse pertinente. Ces messages ne sont pas utilisés à des fins
      publicitaires et ne sont pas vendus ou partagés avec d'autres tiers.</p>

      <h2>Conservation des données</h2>
      <p>Nous ne conservons pas d'historique permanent des conversations au-delà de ce qui
      est nécessaire au fonctionnement technique du service et, le cas échéant, à des fins
      de débogage à court terme.</p>

      <h2>Nous contacter</h2>
      <p>Pour toute question concernant cette politique ou vos données, contactez la SAODF
      à : <strong>[votre email de contact ici]</strong>.</p>
    </body>
    </html>
  `);
});

// --- Step 1: Meta calls this with a GET request to verify the webhook ---
app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verified");
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// --- Step 2: Meta POSTs incoming Messenger events here ---
app.post("/webhook", async (req, res) => {
  const body = req.body;
  console.log("Webhook event received:", JSON.stringify(body));

  if (body.object !== "page") {
    return res.sendStatus(404);
  }

  // Respond to Meta immediately; process messages after
  res.status(200).send("EVENT_RECEIVED");

  for (const entry of body.entry || []) {
    const event = entry.messaging?.[0];
    if (event?.message?.text) {
      const senderId = event.sender.id;
      const userText = event.message.text;
      console.log(`Message from ${senderId}: ${userText}`);

      try {
        const reply =
          AI_PROVIDER === "gemini" ? await askGemini(userText) : await askClaude(userText);
        console.log(`Replying with (${AI_PROVIDER}):`, reply);
        await sendMessage(senderId, reply);
      } catch (err) {
        console.error("Error handling message:", err);
        await sendMessage(
          senderId,
          "Désolé, une erreur est survenue. Merci de réessayer un peu plus tard."
        );
      }
    } else {
      console.log("Event had no message.text (could be a delivery/read receipt, etc.)");
    }
  }
});

async function askClaude(userText) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-haiku-5-5", // cheap/fast model — fine for FAQ-style answers
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userText }],
    }),
  });

  if (!response.ok) {
    throw new Error(`Anthropic API error: ${response.status}`);
  }

  const data = await response.json();
  const textBlock = data.content?.find((b) => b.type === "text");
  return textBlock ? textBlock.text : "Désolé, je n'ai pas pu générer de réponse.";
}

async function askGemini(userText) {
  // Model string: change to whichever Gemini model your API key has access to
  // (check aistudio.google.com — free-tier quota varies by model).
  const model = "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: userText }] }],
      generationConfig: { maxOutputTokens: 400 },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API error: ${response.status}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  return text || "Désolé, je n'ai pas pu générer de réponse.";
}

async function sendMessage(recipientId, text) {
  const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Graph API send failed (${response.status}):`, errorBody);
  }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SAODF Messenger bot listening on port ${PORT}`));
