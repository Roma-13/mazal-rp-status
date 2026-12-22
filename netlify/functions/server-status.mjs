import net from "node:net";

const SERVER_HOST = "45.141.116.12";
const QUERY_PORT = 22016;
const MASTER_KEY = "45.141.116.12:22015";

async function measurePing() {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const s = net.createConnection({ host: SERVER_HOST, port: QUERY_PORT, timeout: 4000 }, () => {
      const ms = Date.now() - t0;
      s.destroy();
      resolve(ms);
    });
    s.on("error", () => resolve(null));
    s.on("timeout", () => {
      s.destroy();
      resolve(null);
    });
  });
}

async function fetchRagePlayers() {
  try {
    const r = await fetch("https://cdn.rage.mp/master/", {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const text = await r.text();
    if (!text.startsWith("{")) return null;
    const data = JSON.parse(text);
    const entry = data[MASTER_KEY];
    if (!entry) return null;
    return {
      players: entry.players ?? 0,
      maxplayers: entry.maxplayers ?? 1000,
    };
  } catch {
    return null;
  }
}

async function updateMemberCounters() {
  const botToken = Netlify.env.get("DISCORD_BOT_TOKEN");
  if (!botToken) return;
  const API = "https://discord.com/api/v10";
  const H = { Authorization: `Bot ${botToken}`, "Content-Type": "application/json" };
  const G = "1583163511926821011";
  try {
    const gRes = await fetch(`${API}/guilds/${G}?with_counts=true`, { headers: H });
    if (!gRes.ok) return;
    const g = await gRes.json();
    const total = g.approximate_member_count ?? 0;
    const online = g.approximate_presence_count ?? 0;
    const offline = Math.max(0, total - online);
    const targets = [
      ["1584836066572238909", `👥 წევრები: ${total}`],
      ["1584836069147279380", `🟢 ონლაინ: ${online}`],
      ["1584836071823511622", `⚫ ოფლაინ: ${offline}`],
    ];
    for (const [id, name] of targets) {
      await fetch(`${API}/channels/${id}`, {
        method: "PATCH",
        headers: H,
        body: JSON.stringify({ name }),
      });
    }
    console.log(`Updated counters: total=${total}, online=${online}, offline=${offline}`);
  } catch (e) {
    console.error("Counter update error:", e.message);
  }
}

export default async () => {
  const webhookUrl = Netlify.env.get("DISCORD_STATUS_WEBHOOK");
  if (!webhookUrl) {
    console.error("Missing DISCORD_STATUS_WEBHOOK env var");
    return;
  }

  const [ping, rageInfo] = await Promise.all([measurePing(), fetchRagePlayers()]);
  const isOnline = ping !== null || rageInfo !== null;

  const tbilisiTime = new Date().toLocaleString("ka-GE", {
    timeZone: "Asia/Tbilisi",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const fields = [
    { name: "📡 სტატუსი", value: isOnline ? "`🟢 ONLINE`" : "`🔴 OFFLINE`", inline: true },
    {
      name: "👥 ონლაინი",
      value: rageInfo ? `\`${rageInfo.players} / ${rageInfo.maxplayers}\`` : "`0 / 1000`",
      inline: true,
    },
    { name: "🕒 სერვერის დრო (Tbilisi)", value: `\`${tbilisiTime}\``, inline: false },
  ];

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      embeds: [
        {
          title: isOnline
            ? "🟢 MAZAL ROLEPLAY GEORGIA — ONLINE"
            : "🔴 MAZAL ROLEPLAY GEORGIA — OFFLINE",
          color: isOnline ? 0x2ecc71 : 0xe74c3c,
          fields,
          footer: { text: "სტატუსი იგზავნება ყოველ 15 წუთში • Mazal RP" },
          timestamp: new Date().toISOString(),
        },
      ],
    }),
  });

  if (!res.ok) {
    console.error(`Webhook POST failed (${res.status}):`, await res.text());
  } else {
    console.log(`Status posted: online=${isOnline}, ping=${ping}ms`);
  }

  await updateMemberCounters();
};

export const config = {
  schedule: "*/15 * * * *",
};
