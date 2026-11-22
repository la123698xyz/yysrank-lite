import http from 'node:http';
import crypto from 'node:crypto';

export const PORT = Number(process.env.CDP_PORT || 9222);

export function getJson(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let b = '';
      r.on('data', (c) => (b += c));
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

export function evaluate(wsUrl, expression, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const u = new URL(wsUrl);
    const req = http.request({
      host: u.hostname, port: u.port, path: u.pathname + u.search,
      headers: { Connection: 'Upgrade', Upgrade: 'websocket',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        'Sec-WebSocket-Version': '13' },
    });
    req.on('upgrade', (_res, socket) => {
      let buf = Buffer.alloc(0);
      let id = 0;
      const pending = new Map();
      const send = (obj) => {
        const p = Buffer.from(JSON.stringify(obj));
        const mask = crypto.randomBytes(4);
        let h;
        if (p.length < 126) h = Buffer.from([0x81, 0x80 | p.length]);
        else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 0x80 | 126; h.writeUInt16BE(p.length, 2); }
        else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
        const m = Buffer.alloc(p.length);
        for (let i = 0; i < p.length; i++) m[i] = p[i] ^ mask[i % 4];
        socket.write(Buffer.concat([h, mask, m]));
      };
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          const len0 = buf[1] & 0x7f; let off = 2, len = len0;
          if (len0 === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
          else if (len0 === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
          if (buf.length < off + len) return;
          const data = buf.subarray(off, off + len).toString('utf8');
          buf = buf.subarray(off + len);
          let msg; try { msg = JSON.parse(data); } catch { continue; }
          if (msg.id && pending.has(msg.id)) { const cb = pending.get(msg.id); pending.delete(msg.id); cb(msg); }
        }
      });
      socket.on('error', reject);
      const call = (method, params) => new Promise((ok) => { const i = ++id; pending.set(i, ok); send({ id: i, method, params }); });
      (async () => {
        await call('Runtime.enable', {});
        const out = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: timeoutMs });
        try { socket.destroy(); } catch {}
        resolve(out);
      })().catch(reject);
      setTimeout(() => { try { socket.destroy(); } catch {} ; reject(new Error('CDP timeout')); }, timeoutMs + 5000);
    });
    req.on('error', reject);
    req.end();
  });
}

export async function findPage(re) {
  const list = await getJson('/json/list');
  const t = list.find((x) => x.url && re.test(x.url));
  if (!t) throw new Error('page not found: ' + re);
  return t;
}

export async function evalOn(re, expr, ms) {
  const t = await findPage(re);
  const r = await evaluate(t.webSocketDebuggerUrl, expr, ms);
  const v = r && r.result && r.result.result && r.result.result.value;
  if (v === undefined) throw new Error('eval failed: ' + JSON.stringify(r).slice(0, 300));
  return v;
}
