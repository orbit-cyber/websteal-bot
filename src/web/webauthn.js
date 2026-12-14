// Biometric unlock: WebAuthn, checked here with node's own crypto. A device is
// registered once, while logged in with the password, and after that the login
// screen can ask it for a signature instead. Only the public key is kept, so a
// copy of the settings message cannot be used to sign in.

import crypto from 'node:crypto';

export const b64url = (buffer) => Buffer.from(buffer).toString('base64url');
export const fromB64url = (value) => Buffer.from(String(value), 'base64url');

// --- a small CBOR reader, all WebAuthn needs ------------------------------

function decodeCbor(buffer) {
  let offset = 0;

  function take(length) {
    const slice = buffer.subarray(offset, offset + length);
    offset += length;
    return slice;
  }

  function item() {
    const byte = buffer[offset];
    offset += 1;

    const major = byte >> 5;
    const info = byte & 0x1f;
    let value = info;

    if (info === 24) value = buffer[offset++];
    else if (info === 25) {
      value = buffer.readUInt16BE(offset);
      offset += 2;
    } else if (info === 26) {
      value = buffer.readUInt32BE(offset);
      offset += 4;
    } else if (info === 27) {
      value = Number(buffer.readBigUInt64BE(offset));
      offset += 8;
    } else if (info === 31) {
      throw new Error('that key uses an encoding this bot does not read');
    }

    if (major === 0) return value;
    if (major === 1) return -1 - value;
    if (major === 2) return take(value);
    if (major === 3) return take(value).toString('utf8');
    if (major === 4) return Array.from({ length: value }, () => item());
    if (major === 5) {
      const map = {};
      for (let index = 0; index < value; index += 1) {
        const key = item();
        map[String(key)] = item();
      }
      return map;
    }
    if (major === 7) {
      if (value === 20) return false;
      if (value === 21) return true;
      if (value === 22) return null;
      return value;
    }

    throw new Error('that key uses an encoding this bot does not read');
  }

  return item();
}

// --- the parts of a WebAuthn answer ---------------------------------------

function parseAuthData(buffer) {
  const rpIdHash = buffer.subarray(0, 32);
  const flags = buffer[32];
  const counter = buffer.readUInt32BE(33);

  let offset = 37;
  let credentialId = null;
  let coseKey = null;

  // 0x40 is the "attested credential data included" flag.
  if (flags & 0x40) {
    offset += 16; // the authenticator's id, which nothing here needs
    const length = buffer.readUInt16BE(offset);
    offset += 2;
    credentialId = buffer.subarray(offset, offset + length);
    offset += length;
    coseKey = decodeCbor(buffer.subarray(offset));
  }

  return { rpIdHash, flags, counter, credentialId, coseKey };
}

function reading(buffer, field) {
  try {
    const data = JSON.parse(Buffer.from(buffer).toString('utf8'));
    if (!data || typeof data !== 'object') throw new Error('empty');
    return data;
  } catch {
    throw new Error(`that answer had no readable ${field}`);
  }
}

function checkClientData(clientDataJSON, type, challenge, origin) {
  const data = reading(clientDataJSON, 'client data');

  if (data.type !== type) throw new Error('that answer was for a different step');
  if (data.challenge !== challenge) throw new Error('that answer was for an older question, so try again');
  if (data.origin !== origin) throw new Error('that answer came from another site');

  return data;
}

function jwkOf(cose) {
  if (!cose || cose['1'] !== 2 || cose['3'] !== -7) throw new Error('that device uses a key this bot cannot check');
  return { kty: 'EC', crv: 'P-256', x: b64url(cose['-2']), y: b64url(cose['-3']) };
}

// --- registering a device ------------------------------------------------

export function checkRegistration({ credential, challenge, origin, rpId }) {
  if (!credential?.response) throw new Error('no answer from the device');

  const clientDataJSON = fromB64url(credential.response.clientDataJSON);
  checkClientData(clientDataJSON, 'webauthn.create', challenge, origin);

  const attestation = decodeCbor(fromB64url(credential.response.attestationObject));
  const authData = parseAuthData(Buffer.from(attestation.authData));

  if (!authData.rpIdHash.equals(crypto.createHash('sha256').update(rpId).digest())) {
    throw new Error('that device is registered for another site');
  }
  if (!(authData.flags & 0x01)) throw new Error('the device did not say somebody was there');
  if (!authData.credentialId) throw new Error('the device sent no credential');

  const jwk = jwkOf(authData.coseKey);

  return {
    id: b64url(authData.credentialId),
    jwk: `${jwk.x}.${jwk.y}`,
    counter: authData.counter,
  };
}

// --- signing in with a device --------------------------------------------

export function checkAssertion({ credential, device, challenge, origin, rpId }) {
  if (!credential?.response) throw new Error('no answer from the device');
  if (String(credential.id) !== device.id) throw new Error('that device is not one of the registered ones');

  const clientDataJSON = fromB64url(credential.response.clientDataJSON);
  checkClientData(clientDataJSON, 'webauthn.get', challenge, origin);

  const authData = fromB64url(credential.response.authenticatorData);
  if (!authData.subarray(0, 32).equals(crypto.createHash('sha256').update(rpId).digest())) {
    throw new Error('that answer is for another site');
  }
  if (!(authData[32] & 0x01)) throw new Error('the device did not say somebody was there');

  const [x, y] = String(device.jwk).split('.');
  const key = crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x, y }, format: 'jwk' });

  const signature = fromB64url(credential.response.signature);
  const signed = Buffer.concat([authData, crypto.createHash('sha256').update(clientDataJSON).digest()]);

  if (!crypto.verify('sha256', signed, { key, dsaEncoding: 'der' }, signature)) {
    throw new Error('that signature did not match the registered device');
  }

  const counter = authData.readUInt32BE(33);

  return { counter };
}

// What the browser is handed to begin either step.
export function registerOptions({ challenge, rpId, name }) {
  return {
    challenge,
    rp: { id: rpId, name },
    user: { id: b64url(crypto.randomBytes(16)), name: 'websteal dashboard', displayName: 'websteal dashboard' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
    timeout: 120_000,
    attestation: 'none',
  };
}

export function loginOptions({ challenge, rpId, devices }) {
  return {
    challenge,
    rpId,
    allowCredentials: devices.map((device) => ({ id: device.id, type: 'public-key' })),
    userVerification: 'required',
    timeout: 120_000,
  };
}

export function newChallenge() {
  return b64url(crypto.randomBytes(32));
}
