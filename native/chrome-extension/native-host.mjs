#!/usr/bin/env node
/**
 * FlexCrew Chrome Native Messaging Host.
 *
 * Bridges Chrome's 4-byte length-prefixed stdin/stdout Native Messaging pipe
 * to FlexCrew Desktop's local authenticated Unix socket / Windows named pipe.
 *
 * stdout is Chrome's message channel: never write anything to it except framed
 * messages, or Chrome drops the connection.
 */
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Must match getChromeBridgeSocketPath in packages/core/src/services/browser/chromeBridgeProtocol.ts.
import { chromeBridgeSocketPath } from './native-host-endpoint.mjs';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_QUEUED_FROM_CHROME = 50;
const flexcrewHome = process.env.FLEXCREW_HOME || path.join(os.homedir(), '.flexcrew');

const socketPath = chromeBridgeSocketPath(flexcrewHome);
const tokenPath = path.join(flexcrewHome, 'browser', 'chrome-bridge.token');

function encodeFrame(payload) {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32LE(json.byteLength, 0);
  return Buffer.concat([header, json]);
}

function writeToChrome(payload) {
  try {
    process.stdout.write(encodeFrame(payload));
  } catch {
    process.exit(0);
  }
}

/**
 * Incremental frame decoder. A zero or oversized length means the stream is out
 * of sync (or hostile); resynchronizing mid-stream is impossible, so `onInvalid`
 * is called and the caller tears the stream down instead of guessing.
 */
function createFrameDecoder(onMessage, onInvalid) {
  let buffer = Buffer.alloc(0);
  let failed = false;
  return (chunk) => {
    if (failed) return;
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);
    while (buffer.length >= 4) {
      const len = buffer.readUInt32LE(0);
      if (len === 0 || len > MAX_BYTES) {
        failed = true;
        buffer = Buffer.alloc(0);
        onInvalid();
        return;
      }
      if (buffer.length < 4 + len) break;
      const body = buffer.subarray(4, 4 + len).toString('utf8');
      buffer = buffer.subarray(4 + len);
      try {
        onMessage(JSON.parse(body));
      } catch {
        // Ignore malformed JSON inside a well-framed message
      }
    }
  };
}

/** Socket that completed the hello handshake; null while connecting or disconnected. */
let socket = null;
let reconnectTimer = null;
/** Requests from Chrome held until the desktop accepts our hello. */
const pendingFromChrome = [];

function readToken() {
  try {
    return fs.readFileSync(tokenPath, 'utf8').trim();
  } catch {
    return '';
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToDesktop();
  }, 2000);
}

function flushPending(client) {
  while (pendingFromChrome.length > 0) {
    client.write(encodeFrame(pendingFromChrome.shift()));
  }
}

function connectToDesktop() {
  const token = readToken();
  if (!token) {
    writeToChrome({ type: 'bridge_status', connected: false, reason: 'FlexCrew Desktop is not running.' });
    scheduleReconnect();
    return;
  }

  const client = net.createConnection(socketPath);
  let authenticated = false;

  const decodeSocket = createFrameDecoder(
    (msg) => {
      if (!authenticated) {
        // The desktop answers a valid hello with hello_ok; only then are we connected.
        if (msg && msg.type === 'hello_ok') {
          authenticated = true;
          socket = client;
          writeToChrome({ type: 'bridge_status', connected: true });
          flushPending(client);
        }
        return;
      }
      writeToChrome(msg);
    },
    () => client.destroy()
  );

  client.on('connect', () => {
    client.write(
      encodeFrame({
        type: 'hello',
        token,
        extensionVersion: '0.1.0',
        browserName: 'Chromium',
      })
    );
  });

  client.on('data', decodeSocket);

  client.on('error', () => {
    // 'close' follows and reports the status.
  });

  client.on('close', () => {
    if (socket === client) socket = null;
    writeToChrome({
      type: 'bridge_status',
      connected: false,
      reason: authenticated
        ? 'FlexCrew Desktop disconnected.'
        : 'Waiting for FlexCrew Desktop (it is not running or refused the connection token)...',
    });
    scheduleReconnect();
  });
}

const decodeStdin = createFrameDecoder(
  (msg) => {
    if (socket && !socket.destroyed) {
      socket.write(encodeFrame(msg));
    } else {
      pendingFromChrome.push(msg);
      if (pendingFromChrome.length > MAX_QUEUED_FROM_CHROME) pendingFromChrome.shift();
    }
  },
  () => {
    // Chrome's pipe is out of sync; exiting makes Chrome report a disconnect and reconnect cleanly.
    if (socket && !socket.destroyed) socket.destroy();
    process.exit(1);
  }
);

process.stdin.on('data', decodeStdin);
process.stdin.on('end', () => {
  if (socket && !socket.destroyed) socket.end();
  process.exit(0);
});

connectToDesktop();
