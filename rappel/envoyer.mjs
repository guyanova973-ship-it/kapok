// Envoie le rappel du matin à chaque téléphone inscrit dans abonnes.json.
// La clé privée vient du secret GitHub VAPID_PRIVATE ; le téléphone compose lui-même le message.
import webpush from "web-push";
import { readFileSync } from "node:fs";

const PUBLIC = "BMymI_eChC446o1ho1Q27IoZBUOJwMaDyGB885bxC4r2ZE-xAlIT1dw5KKsXtgdzk_TP2De2cJfHMGKpu6aT5Og";
const PRIVATE = process.env.VAPID_PRIVATE;
const TYPE = process.env.TYPE || "matin";
if (!PRIVATE) { console.error("Secret VAPID_PRIVATE manquant."); process.exit(1); }
webpush.setVapidDetails("mailto:gsimultiservices973@gmail.com", PUBLIC, PRIVATE.trim());

const abonnes = JSON.parse(readFileSync(new URL("../abonnes.json", import.meta.url)));
let ok = 0;
for (const a of abonnes) {
  try {
    await webpush.sendNotification(a.abonnement, JSON.stringify({ type: TYPE }), { TTL: 6 * 3600, urgency: "high" });
    ok++; console.log("Envoyé à", a.nom);
  } catch (e) {
    console.log("Échec pour", a.nom, e.statusCode || "", e.body || e.message);
  }
}
console.log(ok + "/" + abonnes.length + " rappels envoyés.");
if (abonnes.length && !ok) process.exit(1);
