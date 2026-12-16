const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');

const c = axios.create({
  baseURL: 'http://localhost:3000',
  headers: { 'X-Api-Key': '<WAHA_API_KEY>' },
  timeout: 300000,
});
const SESS = 'PAUSAFAST';
const LIMIT = Number(process.env.MSG_LIMIT || 500);

(async () => {
  const { data: chats } = await c.get(`/api/${SESS}/chats?limit=500`);
  const groups = chats
    .map((ch) => ({ id: String(ch.id?._serialized ?? ch.id), name: ch.name || ch.subject || '' }))
    .filter((g) => g.id.endsWith('@g.us'));
  console.log(`varrendo ${groups.length} grupos, ${LIMIT} msgs cada`);

  const out = [];
  const queue = [...groups];
  const worker = async () => {
    while (queue.length) {
      const g = queue.shift();
      try {
        const { data: msgs } = await c.get(
          `/api/${SESS}/chats/${encodeURIComponent(g.id)}/messages?limit=${LIMIT}&downloadMedia=false`
        );
        let kept = 0;
        for (const m of msgs) {
          const body = m.body || '';
          if (!body || body.length > 300) continue;
          if (!/\d/.test(body) && !/tablet/i.test(body)) continue;
          out.push({
            group: g.name,
            groupId: g.id,
            date: new Date(m.timestamp * 1000).toISOString(),
            ts: m.timestamp,
            from: m._data?.notifyName || m.author || m.from,
            fromMe: !!m.fromMe,
            body,
          });
          kept++;
        }
        console.log(`ok   ${g.name}: ${msgs.length} msgs -> ${kept}`);
      } catch (e) {
        console.log(`ERR  ${g.name}: ${e.response?.status || e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  const file = path.join(os.tmpdir(), 'tabdeep.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 1), 'utf8');
  console.log(`\n${out.length} mensagens -> ${file}`);
})().catch((e) => console.log('FATAL', e.message));
