const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');
const PORT = 8765;
const ENGINE = path.join(__dirname, 'stockfish-19-lite-single.js');

function bestMove(fen, depth) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [ENGINE], { cwd: __dirname, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    let settled = false;
    const finish = (err, move) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.stdin.write('quit\n'); } catch {}
      try { child.kill(); } catch {}
      err ? reject(err) : resolve(move);
    };
    const timer = setTimeout(() => finish(new Error('Stockfish timeout')), 30000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/^bestmove\s+(\S+)/m);
      if (match) finish(null, match[1]);
    });
    child.stderr.on('data', () => {});
    child.on('error', err => finish(err));
    child.on('exit', code => { if (!settled) finish(new Error(`Stockfish exited (${code})`)); });
    child.stdin.write(`uci\nisready\nposition fen ${fen}\ngo depth ${depth}\n`);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
  if (url.pathname === '/health') {
    res.writeHead(200); return res.end(JSON.stringify({ ok: true, engine: 'Stockfish 19 Lite' }));
  }
  if (url.pathname !== '/bestmove') {
    res.writeHead(404); return res.end(JSON.stringify({ error: 'not found' }));
  }
  const fen = url.searchParams.get('fen') || '';
  const depth = Number(url.searchParams.get('depth') || 12);
  if (fen.length > 200 || fen.trim().split(/\s+/).length < 4 || !Number.isInteger(depth) || depth < 1 || depth > 20) {
    res.writeHead(400); return res.end(JSON.stringify({ error: 'invalid fen or depth' }));
  }
  try {
    const move = await bestMove(fen, depth);
    res.writeHead(200); res.end(JSON.stringify({ success: true, bestmove: move }));
  } catch (err) {
    res.writeHead(500); res.end(JSON.stringify({ success: false, error: String(err.message || err) }));
  }
});
server.listen(PORT, '0.0.0.0', () => console.log(`Stockfish bridge ready on http://127.0.0.1:${PORT}`));
