/**
 * AES-GCM envelope encryption for BYOK entries at rest in KV.
 * Key is derived from KEY_ENCRYPTION_SECRET via SHA-256 (Workers-safe).
 * Stored format: "v1.<base64url iv>.<base64url ciphertext>"
 */

function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function b64urlDecode(s: string): Uint8Array {
  const b64 = s
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

async function deriveKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptJson(secret: string, value: unknown): Promise<string> {
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return `v1.${b64urlEncode(iv)}.${b64urlEncode(new Uint8Array(cipher))}`;
}

export async function decryptJson<T>(secret: string, stored: string): Promise<T> {
  const [version, ivB64, ctB64] = stored.split(".");
  if (version !== "v1" || !ivB64 || !ctB64) throw new Error("bad_ciphertext_format");
  const key = await deriveKey(secret);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64urlDecode(ivB64) as BufferSource },
    key,
    b64urlDecode(ctB64) as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
