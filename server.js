import express from "express";
import axios from "axios";
import dotenv from "dotenv";
import cron from "node-cron";
import fs from "fs";
dotenv.config();

const app = express();
app.use(express.json());

// CONFIG — read from environment variables
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN || "YOUR_META_PERMANENT_ACCESS_TOKEN";
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || "YOUR_PHONE_NUMBER_ID";
const PORT = process.env.PORT || 3000;

// Helper: send WhatsApp message via Meta Graph API
async function sendWhatsAppMessage(to, message) {
  try {
    await axios.post(
      `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: message }
      },
      {
        headers: {
          Authorization: `Bearer ${ACCESS_TOKEN}`,
          "Content-Type": "application/json"
        }
      }
    );
    return true;
  } catch (err) {
    console.error("WhatsApp Error:", err.response?.data || err.message);
    return false;
  }
}

// Load inventory JSON if exists
function loadInventory() {
  try {
    const data = fs.readFileSync("inventory.json", "utf8");
    return JSON.parse(data);
  } catch (e) {
    return [];
  }
}

function getExpiringWithin30Days(items) {
  const today = new Date();
  today.setHours(0,0,0,0);
  const soon = new Date();
  soon.setDate(soon.getDate() + 30);

  return items.filter(it => {
    if (!it.expiry) return false;
    const d = new Date(it.expiry);
    return d >= today && d <= soon;
  });
}

// DAILY CRON JOB AT 9:00 AM
cron.schedule("0 9 * * *", async () => {
  console.log("Running daily expiry check…");

  const items = loadInventory();
  const expiring = getExpiringWithin30Days(items);

  if (!expiring.length) return;

  const names = expiring.map(x => x.name);
  const message = "Expiry Alert: " + names.join(", ");

  const staff = process.env.STAFF_PHONES?.split(",") || [];

  for (const num of staff) {
    await sendWhatsAppMessage(num.trim(), message);
  }

  console.log("Daily WhatsApp alerts sent:", names);
});

// API endpoint your HTML file will call
app.post("/send-alert", async (req, res) => {
  try {
    const { phoneList, message } = req.body;
    if (!phoneList || !message) return res.status(400).json({ ok: false });

    const results = [];
    for (const num of phoneList) {
      const cleaned = String(num).replace(/[^0-9+]/g, "");
      const ok = await sendWhatsAppMessage(cleaned, message);
      results.push({ to: cleaned, ok });
    }
    return res.json({ ok: true, results });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
});

// Health
app.get("/", (req, res) => res.send("WhatsApp Server Running"));

// Start server
app.listen(PORT, () => console.log(`WhatsApp Server running on port ${PORT}`));
