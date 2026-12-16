const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');

const c = axios.create({
  baseURL: 'http://localhost:3000',
  headers: { 'X-Api-Key': '<WAHA_API_KEY>' },
  timeout: 180000,
});
const SESS = 'PAUSAFAST';
const LIMIT = Number(process.env.MSG_LIMIT || 200);

// "NZ AS: 22", "Caminito Asa Sul - 18", "CP ASN 20 tablets"
const COUNT = /(^|\n)\s*[*_~]*([A-Za-zÀ-ÿ0-9 ./+&-]{2,40}?)[*_~]*\s*[:\-–=]\s*[*_~]*(\d{1,3})[*_~]*\s*(tablets?|unid\w*)?\s*(?=$|\n)/gi;

(async () => {
  const { data: chats } = await c.get(`/api/${SESS}/chats?limit=500`);
  const groups = chats.filter((ch) => String(ch.id?._serialized ?? ch.id).endsWith('@g.us'));
  console.log(`grupos: ${groups.length}`);

  const out = [];
  const queue = [...groups];
  const worker = async () => {
    while (queue.length) {
      const ch = queue.shift();
      const id = ch.id?._serialized ?? ch.id;
      const name = ch.name || ch.subject || id;
      try {
        const { data: msgs } = await c.get(
          `/api/${SESS}/chats/${encodeURIComponent(id)}/messages?limit=${LIMIT}&downloadMedia=false`
        );
        for (const m of msgs) {
          const body = m.body || '';
          if (!body) continue;
          const isCount = COUNT.test(body);
          COUNT.lastIndex = 0;
          const mentionsTablet = /tablet/i.test(body);
          if (!isCount && !mentionsTablet) continue;
          out.push({
            group: name,
            groupId: id,
            ts: m.timestamp,
            date: new Date(m.timestamp * 1000).toISOString(),
            from: m._data?.notifyName || m.author || m.from,
            fromMe: !!m.fromMe,
            body,
          });
        }
        console.log(`ok   ${name} (${msgs.length} msgs)`);
      } catch (e) {
        console.log(`ERR  ${name}: ${e.response?.status || e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));

  const file = path.join(os.tmpdir(), 'tabsweep.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 1), 'utf8');
  console.log(`\ncapturadas ${out.length} mensagens -> ${file}`);
})().catch((e) => console.log('FATAL', e.message));
