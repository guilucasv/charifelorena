const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3040;
const HOST = process.env.HOST || '127.0.0.1';
const ADMIN_PIN = process.env.ADMIN_PIN || 'Lorena@2026';
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'content.json');
const MAX_BODY_BYTES = 15 * 1024 * 1024; // 15 MB

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = { eventos: null, videos: [], updatedAt: new Date().toISOString() };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readData() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      eventos: Array.isArray(parsed.eventos) ? parsed.eventos : null,
      videos: Array.isArray(parsed.videos) ? parsed.videos : [],
      updatedAt: parsed.updatedAt || null
    };
  } catch (err) {
    console.error('Erro ao ler content.json:', err);
    return { eventos: null, videos: [], updatedAt: null };
  }
}

function writeData(data) {
  ensureDataFile();
  const payload = {
    eventos: Array.isArray(data.eventos) ? data.eventos : null,
    videos: Array.isArray(data.videos) ? data.videos : [],
    updatedAt: new Date().toISOString()
  };
  const tmpFile = DATA_FILE + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
  return payload;
}

function sendJson(res, statusCode, body) {
  const json = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Pin'
  });
  res.end(json);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : null);
      } catch (err) {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isAuthorized(req) {
  const pin = (req.headers['x-admin-pin'] || '').toString().trim();
  return pin === ADMIN_PIN;
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Pin'
    });
    res.end();
    return;
  }

  if (urlPath === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true });
  }

  if (urlPath === '/api/eventos') {
    if (req.method === 'GET') {
      const data = readData();
      return sendJson(res, 200, { eventos: data.eventos, updatedAt: data.updatedAt });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      if (!isAuthorized(req)) {
        return sendJson(res, 401, { error: 'Não autorizado' });
      }
      try {
        const body = await readRequestBody(req);
        const list = Array.isArray(body) ? body : (body && Array.isArray(body.eventos) ? body.eventos : null);
        if (!list) {
          return sendJson(res, 400, { error: 'Lista de eventos inválida' });
        }
        const current = readData();
        const saved = writeData({ ...current, eventos: list });
        return sendJson(res, 200, { ok: true, count: saved.eventos.length, updatedAt: saved.updatedAt });
      } catch (err) {
        if (err.message === 'PAYLOAD_TOO_LARGE') return sendJson(res, 413, { error: 'Conteúdo muito grande' });
        return sendJson(res, 400, { error: 'JSON inválido' });
      }
    }
  }

  if (urlPath === '/api/videos') {
    if (req.method === 'GET') {
      const data = readData();
      return sendJson(res, 200, { videos: data.videos, updatedAt: data.updatedAt });
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      if (!isAuthorized(req)) {
        return sendJson(res, 401, { error: 'Não autorizado' });
      }
      try {
        const body = await readRequestBody(req);
        const list = Array.isArray(body) ? body : (body && Array.isArray(body.videos) ? body.videos : null);
        if (!list) {
          return sendJson(res, 400, { error: 'Lista de vídeos inválida' });
        }
        const current = readData();
        const saved = writeData({ ...current, videos: list });
        return sendJson(res, 200, { ok: true, count: saved.videos.length, updatedAt: saved.updatedAt });
      } catch (err) {
        if (err.message === 'PAYLOAD_TOO_LARGE') return sendJson(res, 413, { error: 'Conteúdo muito grande' });
        return sendJson(res, 400, { error: 'JSON inválido' });
      }
    }
  }

  return sendJson(res, 404, { error: 'Rota não encontrada' });
});

ensureDataFile();
server.listen(PORT, HOST, () => {
  console.log(`Lorena Charife Content API rodando em http://${HOST}:${PORT}`);
});
