/**
 * crypto.js — Password-based AES-GCM encryption using Web Crypto API
 * No external dependencies. Mirrors the Python Security class behavior.
 */

const CryptoEngine = (() => {
  const SALT = new TextEncoder().encode('secure_steganography_salt');
  const ITERATIONS = 100000;

  async function deriveKey(password) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: SALT,
        iterations: ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Encrypt data (Uint8Array) with a password string.
   * Returns a Uint8Array: [12-byte IV][ciphertext]
   */
  async function encrypt(data, password) {
    const key = await deriveKey(password);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      data
    );
    const result = new Uint8Array(12 + ciphertext.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(ciphertext), 12);
    return result;
  }

  /**
   * Decrypt data (Uint8Array) with a password string.
   * Expects the format produced by encrypt(): [12-byte IV][ciphertext]
   * Returns a Uint8Array of the original plaintext.
   */
  async function decrypt(data, password) {
    const key = await deriveKey(password);
    const iv = data.slice(0, 12);
    const ciphertext = data.slice(12);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    return new Uint8Array(plaintext);
  }

  return { encrypt, decrypt };
})();
