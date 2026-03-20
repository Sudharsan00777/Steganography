/**
 * steganography.js — LSB image steganography using Canvas API
 *
 * KEY FIXES (v2):
 *  1. createImageBitmap({ colorSpaceConversion: 'none' }) — prevents the browser
 *     from applying ICC profile / sRGB color corrections that corrupt LSBs.
 *  2. Force alpha = 255 on all pixels during ENCODE to eliminate premultiplied-
 *     alpha rounding that silently alters R/G/B values.
 *  3. Explicit { willReadFrequently: true, colorSpace: 'srgb' } on canvas context.
 *  4. Robust header search: scan the full byte stream until we find 'EXT|SIZE|'.
 *
 * Header format (UTF-8): ".ext|byteLength|"  followed by raw payload bytes.
 * e.g. ".txt|412|" + <encrypted bytes>
 */

const SteganoEngine = (() => {

  const DELIMITER = '|';

  // ─── bit helpers ──────────────────────────────────────────────────────────

  /** Convert Uint8Array → packed bit array (MSB first per byte). */
  function toBitArray(bytes) {
    const bits = new Uint8Array(bytes.length * 8);
    for (let i = 0; i < bytes.length; i++) {
      for (let b = 7; b >= 0; b--) {
        bits[i * 8 + (7 - b)] = (bytes[i] >> b) & 1;
      }
    }
    return bits;
  }

  /** Convert packed bit array (MSB first) → Uint8Array. */
  function bitsToBytes(bits) {
    const count = Math.floor(bits.length / 8);
    const bytes = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      let val = 0;
      for (let b = 0; b < 8; b++) {
        val = (val << 1) | (bits[i * 8 + b] & 1);
      }
      bytes[i] = val;
    }
    return bytes;
  }

  // ─── image helpers ─────────────────────────────────────────────────────────

  /**
   * Load a File into a canvas WITHOUT any browser color-space correction.
   *
   * `createImageBitmap` with `colorSpaceConversion: 'none'` tells the browser
   * to hand us the raw encoded pixel values, skipping ICC / sRGB conversion.
   * This is essential for LSB steganography — every bit must be preserved.
   */
  async function loadImageToCanvas(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { colorSpaceConversion: 'none' });
    } catch (_) {
      // Fallback for browsers that don't support the option (e.g. older Firefox)
      bitmap = await createImageBitmap(file);
    }

    const canvas = document.createElement('canvas');
    canvas.width  = bitmap.width;
    canvas.height = bitmap.height;

    // willReadFrequently avoids GPU→CPU stalls; colorSpace matches our data.
    const ctx = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { canvas, ctx };
  }

  /** Read a File as a Uint8Array. */
  function fileToUint8Array(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload  = e => resolve(new Uint8Array(e.target.result));
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  }

  // ─── public encode ─────────────────────────────────────────────────────────

  /**
   * Hide secretFile inside coverImageFile.
   * @param {File}     coverImageFile
   * @param {File}     secretFile
   * @param {string}   password        — '' means no encryption
   * @param {function} onProgress      — called with integer 0–100
   * @returns {Promise<Blob>}           lossless PNG blob
   */
  async function encode(coverImageFile, secretFile, password, onProgress = () => {}) {
    onProgress(5);

    // 1. Read secret file -------------------------------------------------------
    const secretBytes = await fileToUint8Array(secretFile);
    onProgress(15);

    // 2. Encrypt ----------------------------------------------------------------
    let payload;
    if (password) {
      payload = await CryptoEngine.encrypt(secretBytes, password);
    } else {
      payload = secretBytes;
    }
    onProgress(30);

    // 3. Build header -----------------------------------------------------------
    const extMatch = secretFile.name.match(/\.[^.]+$/);
    const ext      = extMatch ? extMatch[0].toLowerCase() : '.bin';
    const headerStr   = `${ext}${DELIMITER}${payload.length}${DELIMITER}`;
    const headerBytes = new TextEncoder().encode(headerStr);

    // 4. Assemble full payload --------------------------------------------------
    const fullPayload = new Uint8Array(headerBytes.length + payload.length);
    fullPayload.set(headerBytes, 0);
    fullPayload.set(payload,     headerBytes.length);

    // 5. Convert to bit array --------------------------------------------------
    const bits     = toBitArray(fullPayload);
    const totalBits = bits.length;
    onProgress(40);

    // 6. Load cover image (no color correction) --------------------------------
    const { canvas, ctx } = await loadImageToCanvas(coverImageFile);
    const { width, height } = canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const pixels    = imageData.data;   // Uint8ClampedArray: R,G,B,A,R,G,B,A,...

    // FIX: Force all alpha values to 255 before embedding.
    // Pixels with alpha < 255 trigger premultiplied-alpha rounding when the PNG
    // is re-loaded, which silently modifies R/G/B and destroys LSBs.
    for (let p = 3; p < pixels.length; p += 4) {
      pixels[p] = 255;
    }

    // 7. Capacity check ---------------------------------------------------------
    const maxBits = width * height * 3;          // 3 bits per pixel (R,G,B)
    if (totalBits > maxBits) {
      const maxKB  = Math.floor(maxBits  / 8 / 1024);
      const needKB = Math.ceil(totalBits / 8 / 1024);
      throw new Error(
        `File too large for this image!\nImage capacity: ~${maxKB} KB\nFile needs: ~${needKB} KB\nUse a larger cover image or a smaller secret file.`
      );
    }

    // 8. Embed bits in LSB of R, G, B channels ---------------------------------
    let bitIdx = 0;
    const progressStep = Math.max(1, Math.floor(totalBits / 60));

    for (let p = 0; p < pixels.length; p += 4) {
      if (bitIdx >= totalBits) break;
      pixels[p]     = (pixels[p]     & 0xFE) | bits[bitIdx++];   // R
      if (bitIdx < totalBits)
        pixels[p + 1] = (pixels[p + 1] & 0xFE) | bits[bitIdx++]; // G
      if (bitIdx < totalBits)
        pixels[p + 2] = (pixels[p + 2] & 0xFE) | bits[bitIdx++]; // B
      // pixels[p + 3] (alpha) — left as 255, never modified

      if (bitIdx % progressStep === 0) {
        onProgress(40 + Math.floor((bitIdx / totalBits) * 50));
      }
    }

    ctx.putImageData(imageData, 0, 0);
    onProgress(95);

    // 9. Export as lossless PNG ------------------------------------------------
    return new Promise(resolve => {
      canvas.toBlob(blob => {
        onProgress(100);
        resolve(blob);
      }, 'image/png');
    });
  }

  // ─── public decode ─────────────────────────────────────────────────────────

  /**
   * Extract a hidden file from a stego image.
   * @param {File}     stegoImageFile
   * @param {string}   password        — '' means no decryption
   * @param {function} onProgress
   * @returns {Promise<{ext: string, data: Uint8Array}>}
   */
  async function decode(stegoImageFile, password, onProgress = () => {}) {
    onProgress(5);

    // Load image — CRITICAL: no color-space conversion
    const { canvas, ctx } = await loadImageToCanvas(stegoImageFile);
    const { width, height } = canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const pixels    = imageData.data;
    onProgress(20);

    // Extract LSBs: one bit per R, G, B channel; skip alpha
    const totalPixels = width * height;
    const allBits     = new Uint8Array(totalPixels * 3);
    let bitIdx = 0;
    for (let p = 0; p < pixels.length; p += 4) {
      allBits[bitIdx++] = pixels[p]     & 1;  // R
      allBits[bitIdx++] = pixels[p + 1] & 1;  // G
      allBits[bitIdx++] = pixels[p + 2] & 1;  // B
    }
    onProgress(50);

    // ── Header parsing ─────────────────────────────────────────────────────
    // Strategy: convert the first N bytes from the bit stream and look for the
    // "EXT|SIZE|" pattern.  We search up to 512 bytes to be generous.
    const SCAN_BYTES = 512;
    const scanEnd    = Math.min(SCAN_BYTES * 8, allBits.length);
    // Make sure it's a multiple of 8
    const scanBits   = allBits.slice(0, scanEnd - (scanEnd % 8));
    const scanBytes  = bitsToBytes(scanBits);

    // Look for the two '|' delimiters that define the header
    let firstPipe  = -1;
    let secondPipe = -1;
    for (let i = 0; i < scanBytes.length; i++) {
      if (scanBytes[i] === 0x7C) {          // '|' = 0x7C
        if (firstPipe === -1) {
          firstPipe = i;
        } else {
          secondPipe = i;
          break;
        }
      }
    }

    if (firstPipe === -1 || secondPipe === -1) {
      throw new Error(
        'No valid steganography data found in this image.\n' +
        'Make sure you are using the correct stego PNG created by this tool.'
      );
    }

    const extBytes  = scanBytes.slice(0, firstPipe);
    const sizeBytes = scanBytes.slice(firstPipe + 1, secondPipe);

    const ext      = new TextDecoder().decode(extBytes).trim();
    const fileSize = parseInt(new TextDecoder().decode(sizeBytes).trim(), 10);

    if (isNaN(fileSize) || fileSize <= 0 || fileSize > 500 * 1024 * 1024) {
      throw new Error(
        'Corrupt or unrecognised header — wrong image or the image was re-compressed (must be PNG).'
      );
    }

    if (!ext.startsWith('.') || ext.length > 10) {
      throw new Error(`Header contains an unexpected extension: "${ext}". Wrong image?`);
    }

    onProgress(60);

    // ── Extract payload ───────────────────────────────────────────────────
    const headerLenBytes = secondPipe + 1;   // bytes consumed by "ext|size|"
    const startBit = headerLenBytes * 8;
    const endBit   = startBit + fileSize * 8;

    if (endBit > allBits.length) {
      throw new Error(
        `Image is too small to contain the declared payload (need ${Math.ceil(endBit / 8)} bytes, ` +
        `have ${Math.floor(allBits.length / 8)} bytes).\nThe image may have been re-saved as JPEG.`
      );
    }

    const payloadBits  = allBits.slice(startBit, endBit);
    const payloadBytes = bitsToBytes(payloadBits);
    onProgress(80);

    // ── Decrypt ───────────────────────────────────────────────────────────
    let result;
    if (password) {
      try {
        result = await CryptoEngine.decrypt(payloadBytes, password);
      } catch {
        throw new Error(
          'Decryption failed.\n' +
          '• Wrong password?\n' +
          '• Was a password used during encoding?\n' +
          '• Is this the correct stego image?'
        );
      }
    } else {
      result = payloadBytes;
    }
    onProgress(100);

    return { ext, data: result };
  }

  return { encode, decode };
})();
