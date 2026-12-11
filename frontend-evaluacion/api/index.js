const SCRIPT_URL = process.env.APPS_SCRIPT_URL ||
  'https://script.google.com/macros/s/AKfycby5xXtLiXCe5ezLHUp0ic6zDIN-QowtJW-FtpFB6Ui80-LayY55fkQC3FGYDk0FKfhi/exec';

export const config = { maxDuration: 30, regions: ['gru1'] };

export default async function handler(req, res) {
  if (req.method === 'GET') {
    req.body = { action: 'estado' };
  } else if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || { action: 'estado' });
    const upstream = await fetch(SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      redirect: 'follow'
    });
    const text = await upstream.text();
    let data;
    try { data = JSON.parse(text); }
    catch { data = { error: 'El servidor no respondió JSON. Autoriza el Apps Script una vez.' }; }
    res.status(200).json(data);
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
}
