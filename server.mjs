import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/supabase-client.js': ['supabase-client.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'],
};

createServer(async (request, response) => {
  const asset = files[new URL(request.url, 'http://localhost').pathname];
  if (!asset) {
    response.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(new URL(asset[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' }).end(content);
  } catch {
    response.writeHead(500).end('Unable to load Connectia.');
  }
}).listen(Number(process.env.PORT || 3000), 'localhost', () => {
  console.log('Connectia is available at http://localhost:' + (process.env.PORT || 3000));
});
