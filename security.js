/**
 * security.js — 앱 잠금 보안 모듈
 *
 * 1) PIN 잠금: 4자리 PIN을 Web Crypto API(SHA-256)로 "소금(랜덤 값) + PIN" 해시로만 저장합니다.
 *    PIN 원본은 어디에도 저장되지 않습니다.
 * 2) 생체인식: WebAuthn Platform Authenticator(지문/얼굴)로 기기 내 인증을 사용합니다.
 *    등록 시 발급받은 credential ID만 저장하고, 잠금 해제 시 navigator.credentials.get()으로 확인합니다.
 *
 * 참고: 모든 값은 이 기기의 localStorage에 저장됩니다. (서버로 전송되지 않음)
 */

const SECURITY_KEY = 'allowance-pwa:security:v1';

const encoder = new TextEncoder();

function defaultState() {
  return {
    lockEnabled: false,
    pinHash: null,
    pinSalt: null,
    biometricEnabled: false,
    credentialId: null,
  };
}

/* ---------- 바이트/문자열 변환 도우미 ---------- */

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function bytesToBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(length) {
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return arr;
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------- 저장소 읽기/쓰기 ---------- */

export function getSecurityState() {
  try {
    const raw = localStorage.getItem(SECURITY_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const s = defaultState();
    s.lockEnabled = !!parsed.lockEnabled && !!parsed.pinHash && !!parsed.pinSalt;
    s.pinHash = typeof parsed.pinHash === 'string' ? parsed.pinHash : null;
    s.pinSalt = typeof parsed.pinSalt === 'string' ? parsed.pinSalt : null;
    s.biometricEnabled = !!parsed.biometricEnabled && !!parsed.credentialId;
    s.credentialId = typeof parsed.credentialId === 'string' ? parsed.credentialId : null;
    return s;
  } catch {
    return defaultState();
  }
}

function saveSecurityState(state) {
  try {
    localStorage.setItem(SECURITY_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('[security] failed to persist security state', err);
  }
}

/* ---------- PIN ---------- */

export function hasPin() {
  const s = getSecurityState();
  return !!(s.pinHash && s.pinSalt);
}

export function isLockEnabled() {
  return getSecurityState().lockEnabled;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
}

/** 4자리 PIN을 새로 저장합니다. (기존 PIN은 덮어씁니다) */
export async function setPin(pin) {
  const clean = String(pin).replace(/\D/g, '').slice(0, 4);
  if (clean.length !== 4) throw new Error('PIN must be 4 digits');
  const salt = bytesToHex(randomBytes(16));
  const hash = await sha256Hex(`${salt}:${clean}`);
  const state = getSecurityState();
  state.pinSalt = salt;
  state.pinHash = hash;
  saveSecurityState(state);
}

/** 입력한 PIN이 저장된 해시와 일치하는지 확인합니다. */
export async function verifyPin(pin) {
  const state = getSecurityState();
  if (!state.pinHash || !state.pinSalt) return false;
  const clean = String(pin).replace(/\D/g, '').slice(0, 4);
  if (clean.length !== 4) return false;
  const hash = await sha256Hex(`${state.pinSalt}:${clean}`);
  return timingSafeEqualHex(hash, state.pinHash);
}

export function setLockEnabled(enabled) {
  const state = getSecurityState();
  state.lockEnabled = !!enabled && !!state.pinHash;
  if (!state.lockEnabled) {
    // 잠금을 끄면 생체인식 해제 (PIN 해시는 남겨 두어 다시 켤 때 바로 켤 수 있게 함)
    state.biometricEnabled = false;
    state.credentialId = null;
  }
  saveSecurityState(state);
}

/** PIN과 생체인식 설정을 모두 지웁니다. */
export function clearSecurity() {
  saveSecurityState(defaultState());
}

/* ---------- 생체인식 (WebAuthn) ---------- */

function isWebAuthnAvailable() {
  return typeof window !== 'undefined'
    && window.isSecureContext
    && typeof window.PublicKeyCredential !== 'undefined'
    && typeof navigator !== 'undefined'
    && !!navigator.credentials;
}

/** 이 기기·브라우저가 플랫폼 생체인식(지문/얼굴)을 지원하는지 확인합니다. */
export async function isBiometricSupported() {
  try {
    if (!isWebAuthnAvailable()) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/**
 * 플랫폼 인증자(지문/얼굴)를 등록합니다.
 * 성공 시 credential ID를 저장하고 true를 돌려줍니다.
 * 지원하지 않으면 err.code = 'unsupported', 사용자가 취소하면 'canceled'.
 */
export async function registerBiometric() {
  if (!(await isBiometricSupported())) {
    const err = new Error('이 기기에서는 생체인식을 지원하지 않아요');
    err.code = 'unsupported';
    throw err;
  }
  const challenge = randomBytes(32);
  const userId = randomBytes(16);
  const options = {
    publicKey: {
      challenge,
      rp: { name: '용돈기입장' },
      user: { id: userId, name: 'allowance-pwa', displayName: '용돈기입장' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },   // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      timeout: 60000,
      attestation: 'none',
    },
  };
  let credential;
  try {
    credential = await navigator.credentials.create(options);
  } catch (err) {
    const e = new Error(err && err.message ? err.message : '생체인식 등록에 실패했어요');
    e.code = err && err.name === 'NotAllowedError' ? 'canceled' : 'failed';
    throw e;
  }
  if (!credential || !credential.rawId) {
    const err = new Error('생체인식 등록이 취소됐어요');
    err.code = 'canceled';
    throw err;
  }
  const credentialId = bytesToBase64Url(new Uint8Array(credential.rawId));
  const state = getSecurityState();
  state.biometricEnabled = true;
  state.credentialId = credentialId;
  saveSecurityState(state);
  return credentialId;
}

export function disableBiometric() {
  const state = getSecurityState();
  state.biometricEnabled = false;
  state.credentialId = null;
  saveSecurityState(state);
}

/**
 * 등록된 생체인식으로 잠금 해제를 시도합니다.
 * 성공하면 true, 취소·실패·미지원이면 false를 돌려줍니다. (호출한 쪽에서 PIN 입력으로 안내)
 */
export async function verifyBiometric() {
  const state = getSecurityState();
  if (!state.biometricEnabled || !state.credentialId) return false;
  if (!isWebAuthnAvailable()) return false;
  try {
    const challenge = randomBytes(32);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ type: 'public-key', id: base64UrlToBytes(state.credentialId), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return !!assertion;
  } catch {
    return false;
  }
}
