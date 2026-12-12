import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMeteredIceServers,
  DEFAULT_STUN_SERVERS,
  METERED_ALL_ICE_URLS,
  normalizeTurnHostname,
  parseIceCandidateInfo,
  parseTurnUrlList,
} from './iceConfig.ts';

test('METERED_ALL_ICE_URLS contains exact Metered dashboard URLs', () => {
  assert.deepEqual(METERED_ALL_ICE_URLS, [
    'stun:stun.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80?transport=tcp',
    'turn:global.relay.metered.ca:443',
    'turns:global.relay.metered.ca:443?transport=tcp',
  ]);
});

test('parseTurnUrlList handles JSON arrays and comma/whitespace lists', () => {
  const fromJson = parseTurnUrlList(
    '["stun:stun.relay.metered.ca:80","turn:global.relay.metered.ca:80","turns:global.relay.metered.ca:443?transport=tcp"]',
  );
  assert.deepEqual(fromJson, [
    'stun:stun.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80',
    'turns:global.relay.metered.ca:443?transport=tcp',
  ]);

  const fromCsv = parseTurnUrlList(
    'turn:global.relay.metered.ca:80, turn:global.relay.metered.ca:80?transport=tcp , turns:global.relay.metered.ca:443?transport=tcp',
  );
  assert.deepEqual(fromCsv, [
    'turn:global.relay.metered.ca:80',
    'turn:global.relay.metered.ca:80?transport=tcp',
    'turns:global.relay.metered.ca:443?transport=tcp',
  ]);
});

test('normalizeTurnHostname strips accidental schemes or ports cleanly', () => {
  assert.equal(normalizeTurnHostname('global.relay.metered.ca'), 'global.relay.metered.ca');
  assert.equal(normalizeTurnHostname('turn:global.relay.metered.ca:80?transport=tcp'), 'global.relay.metered.ca');
  assert.equal(normalizeTurnHostname('https://global.relay.metered.ca/'), 'global.relay.metered.ca');
  assert.equal(normalizeTurnHostname('not a host'), '');
});

test('buildMeteredIceServers uses exact Metered UDP, TCP, and TLS URLs by default', () => {
  const servers = buildMeteredIceServers({
    username: 'metered-user',
    credential: 'metered-secret',
  });

  assert.equal(servers.length, 2);
  assert.deepEqual(servers[0], { urls: 'stun:stun.relay.metered.ca:80' });
  assert.deepEqual(servers[1], {
    urls: [
      'turn:global.relay.metered.ca:80',
      'turn:global.relay.metered.ca:80?transport=tcp',
      'turn:global.relay.metered.ca:443',
      'turns:global.relay.metered.ca:443?transport=tcp',
    ],
    username: 'metered-user',
    credential: 'metered-secret',
  });
});

test('buildMeteredIceServers uses explicit TURN_URLS verbatim when provided', () => {
  const servers = buildMeteredIceServers({
    username: 'u1',
    credential: 'c1',
    turnUrls: JSON.stringify([
      'stun:custom.example.net:3478',
      'turn:custom.example.net:80',
      'turn:custom.example.net:80?transport=tcp',
      'turns:custom.example.net:443?transport=tcp',
    ]),
  });

  assert.equal(servers.length, 2);
  assert.deepEqual(servers[0], { urls: 'stun:custom.example.net:3478' });
  assert.deepEqual(servers[1], {
    urls: [
      'turn:custom.example.net:80',
      'turn:custom.example.net:80?transport=tcp',
      'turns:custom.example.net:443?transport=tcp',
    ],
    username: 'u1',
    credential: 'c1',
  });
});

test('buildMeteredIceServers rejects missing secrets cleanly', () => {
  assert.throws(
    () => buildMeteredIceServers({ username: '', credential: 'abc' }),
    /Missing TURN_USERNAME or TURN_CREDENTIAL/,
  );
  assert.throws(
    () => buildMeteredIceServers({ username: 'abc', credential: '' }),
    /Missing TURN_USERNAME or TURN_CREDENTIAL/,
  );
  assert.ok(DEFAULT_STUN_SERVERS.every((s) => String(s.urls).startsWith('stun:')));
});

test('parseIceCandidateInfo extracts relay, srflx, and host candidate metadata', () => {
  const relay = parseIceCandidateInfo(
    'candidate:1234 1 udp 16777215 203.0.113.10 51234 typ relay raddr 198.51.100.2 rport 4000',
  );
  assert.equal(relay.type, 'relay');
  assert.equal(relay.protocol, 'udp');
  assert.equal(relay.address, '203.0.113.10');
  assert.equal(relay.port, 51234);

  const hostTcp = parseIceCandidateInfo(
    'candidate:5678 1 tcp 1518280447 192.0.2.5 9 typ host tcptype active',
  );
  assert.equal(hostTcp.type, 'host');
  assert.equal(hostTcp.protocol, 'tcp');
});
