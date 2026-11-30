import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const PAGE_ACCESS_TOKEN = process.env.PAGE_ACCESS_TOKEN;
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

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

      try {
        const reply = await askClaude(userText);
        await sendMessage(senderId, reply);
      } catch (err) {
        console.error("Error handling message:", err);
        await sendMessage(
          senderId,
          "Désolé, une erreur est survenue. Merci de réessayer un peu plus tard."
        );
      }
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

async function sendMessage(recipientId, text) {
  const url = `https://graph.facebook.com/v21.0/me/messages?access_token=${PAGE_ACCESS_TOKEN}`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`SAODF Messenger bot listening on port ${PORT}`));
