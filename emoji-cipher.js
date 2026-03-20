/**
 * emoji-cipher.js — Encrypt/decrypt text to/from emoji strings.
 * Each encrypted byte is mapped to one emoji from a 256-emoji palette.
 * Uses AES-GCM so the output is unique per encryption (random IV inside).
 */

const EmojiCipher = (() => {
  // 256-emoji palette (one per byte value 0-255)
  const PALETTE = [
    '😀','😁','😂','🤣','😃','😄','😅','😆','😉','😊','😋','😎','😍','😘','🥰','😗',
    '😙','😚','🙂','🤗','🤩','🤔','🤨','😐','😑','😶','🙄','😏','😣','😥','😮','🤐',
    '😯','😪','😫','🥱','😴','😌','😛','😜','😝','🤤','😒','😓','😔','😕','🙃','🤑',
    '😲','☹️','🙁','😖','😞','😟','😤','😢','😭','😦','😧','😨','😩','🤯','😬','😰',
    '😱','🥵','🥶','😳','🤪','😵','🥴','😠','😡','🤬','😷','🤒','🤕','🤢','🤮','🤧',
    '🥳','🥺','🤡','🤠','🥸','🤓','👻','💀','☠️','👽','👾','🤖','😺','😸','😹','😻',
    '😼','😽','🙀','😿','😾','👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🤙',
    '👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲',
    '🤝','🙏','💅','🤳','💪','🦵','🦶','👂','🦻','👃','👀','👁️','👅','👄','💋','🧠',
    '🦷','🦴','👣','🌸','🌺','🌻','🌹','🌷','🌼','💐','🍀','🍁','🍂','🍃','🌿','🌱',
    '🌲','🌳','🌴','🌵','🎋','🎍','🍄','🐚','🪸','🌾','💧','🔥','🌊','🌬️','🌀','🌈',
    '⚡','❄️','☀️','🌙','⭐','🌟','💫','✨','🎆','🎇','🎉','🎊','🎈','🎀','🎁','🏆',
    '🥇','🥈','🥉','🏅','🎖️','🎗️','🎫','🎟️','🎪','🤹','🎭','🎨','🖼️','🎬','🎤','🎧',
    '🎵','🎶','🎸','🎹','🥁','🪘','🎺','🎻','🪗','🎲','🎯','🎳','🎱','🎮','🕹️','🃏',
    '🀄','🎴','🧩','🚀','🛸','🌍','🌎','🌏','🗺️','🧭','🏔️','⛰️','🌋','🗻','🏕️','🏖️',
    '🏜️','🏝️','🏞️','🏟️','🏛️','🏗️','🧱','🪴','🏠','🏡','🏢','🏣','🏤','🏥','🏦','🏨',
  ];

  // Encode bytes → emoji string
  function bytesToEmoji(bytes) {
    return Array.from(bytes).map(b => PALETTE[b]).join('');
  }

  // Decode emoji string → bytes
  function emojiToBytes(emojiStr) {
    // Split into individual grapheme clusters (handles multi-codepoint emojis)
    const arr = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(emojiStr)]
      .map(s => s.segment);
    const bytes = new Uint8Array(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const idx = PALETTE.indexOf(arr[i]);
      if (idx === -1) throw new Error(`Unknown emoji token: "${arr[i]}"`);
      bytes[i] = idx;
    }
    return bytes;
  }

  /**
   * Encrypt plaintext string with password → emoji string
   */
  async function encryptToEmoji(text, password) {
    const textBytes = new TextEncoder().encode(text);
    let encrypted;
    if (password) {
      encrypted = await CryptoEngine.encrypt(textBytes, password);
    } else {
      // No password: just encode without encryption (XOR with 0)
      encrypted = textBytes;
    }
    return bytesToEmoji(encrypted);
  }

  /**
   * Decrypt emoji string with password → plaintext string
   */
  async function decryptFromEmoji(emojiStr, password) {
    const bytes = emojiToBytes(emojiStr.trim());
    let decrypted;
    if (password) {
      decrypted = await CryptoEngine.decrypt(bytes, password);
    } else {
      decrypted = bytes;
    }
    return new TextDecoder().decode(decrypted);
  }

  return { encryptToEmoji, decryptFromEmoji };
})();
