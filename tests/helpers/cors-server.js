import { createServer } from 'node:http';

// Deterministic browser fixture: deliberately omits Access-Control-Allow-Origin.
createServer((_request, response) => {
  response.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' });
  response.end('<rss version="2.0"><channel><title>Fixture</title></channel></rss>');
}).listen(4174, '127.0.0.1');
