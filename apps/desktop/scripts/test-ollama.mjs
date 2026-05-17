/** Native loopback API test. Run with Node's tsx loader from the core package. */
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { readOllamaModels } from '../src/main/settings/providerDiscovery.ts';
import { detectOllama } from '../src/main/settings/ollamaDetection.ts';

let mode = 'models';
const requests = [];
const server = createServer((request, response) => {
  requests.push(request.url);
  if (mode === 'slow') return;
  response.setHeader('Content-Type', 'application/json');
  if (request.url === '/api/ps' && mode !== 'invalid') return response.end(JSON.stringify({ models: [{ name: 'local-one:latest', context_length: 8192 }] }));
  response.end(mode === 'invalid' ? '{"other":true}' : JSON.stringify({ models: [{ name: 'local-one:latest' }, { name: 'local-two:latest' }] }));
});
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const endpoint = `http://127.0.0.1:${server.address().port}`;
try {
  const result = await readOllamaModels(endpoint);
  assert.deepEqual(result.models.map(model => model.id), ['local-one:latest','local-two:latest']);
  assert.equal(result.models[0].contextWindow, 8192);
  assert.equal(result.models[1].contextWindow, undefined);
  const detection = await detectOllama(endpoint.replace('127.0.0.1', 'localhost'));
  assert.equal(detection.state, 'running');
  assert.equal(detection.models.length, 2);
  assert.ok(requests.every(url => url === '/api/tags' || url === '/api/ps'));
  mode = 'invalid';
  await assert.rejects(readOllamaModels(endpoint), /not an Ollama/);
  mode = 'slow';
  await assert.rejects(readOllamaModels(endpoint, 100), /timed out/);
  console.log('Ollama native HTTP test passed: model list, localhost fallback, malformed responses and timeout.');
} finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
