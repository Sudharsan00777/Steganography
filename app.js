/**
 * app.js — UI orchestration: tabs, drag-drop, progress, password strength, toasts
 */

// ─── Toast Notifications ───────────────────────────────────────────────────
function showToast(message, type = 'success') {
  const toastContainer = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span class="toast-icon">${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'}</span>
    <span>${message}</span>
  `;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.classList.add('show'), 10);
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 400);
  }, 3500);
}

// ─── Password Strength ─────────────────────────────────────────────────────
function checkPasswordStrength(password) {
  let score = 0;
  if (password.length >= 8)  score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  return score; // 0-5
}

function updateStrengthUI(inputEl, barEl, labelEl) {
  const pw = inputEl.value;
  if (!pw) {
    barEl.style.width = '0%';
    barEl.className = 'strength-bar';
    labelEl.textContent = '';
    return;
  }
  const score = checkPasswordStrength(pw);
  const levels = [
    { label: 'Very Weak',  cls: 'strength-1', pct: '10%'  },
    { label: 'Weak',       cls: 'strength-2', pct: '25%'  },
    { label: 'Fair',       cls: 'strength-3', pct: '50%'  },
    { label: 'Strong',     cls: 'strength-4', pct: '75%'  },
    { label: 'Very Strong',cls: 'strength-5', pct: '100%' },
  ];
  const lvl = levels[Math.max(0, score - 1)] || levels[0];
  barEl.style.width = lvl.pct;
  barEl.className = `strength-bar ${lvl.cls}`;
  labelEl.textContent = lvl.label;
}

// ─── Progress Bar ──────────────────────────────────────────────────────────
function setProgress(containerId, value) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const bar = container.querySelector('.progress-fill');
  const label = container.querySelector('.progress-label');
  bar.style.width = value + '%';
  label.textContent = value < 100 ? `${value}%` : 'Done!';
  container.style.display = value > 0 ? 'block' : 'none';
}

// ─── Drag-and-Drop Helper ──────────────────────────────────────────────────
function makeDraggable(zoneId, onFile, accept = '') {
  const zone = document.getElementById(zoneId);
  if (!zone) return;

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  });
  zone.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.onchange = () => { if (input.files[0]) onFile(input.files[0]); };
    input.click();
  });
}

// ─── File Size Validation ──────────────────────────────────────────────────
function validateFileSize(file, maxMB = 5) {
  const sizeMB = file.size / (1024 * 1024);
  if (sizeMB > maxMB) {
    showToast(`File "${file.name}" exceeds ${maxMB}MB limit (${sizeMB.toFixed(1)}MB)`, 'error');
    return false;
  }
  return true;
}

// ─── Image Preview ─────────────────────────────────────────────────────────
function previewImage(file, imgElId, labelElId) {
  const imgEl = document.getElementById(imgElId);
  const labelEl = document.getElementById(labelElId);
  const reader = new FileReader();
  reader.onload = e => {
    imgEl.src = e.target.result;
    imgEl.style.display = 'block';
  };
  reader.readAsDataURL(file);
  if (labelEl) labelEl.textContent = file.name;
}

// ─── State ─────────────────────────────────────────────────────────────────
const state = {
  enc: { coverFile: null, secretFile: null },
  dec: { stegoFile: null },
};

// ─── Encode Tab ────────────────────────────────────────────────────────────
function initEncodeTab() {
  // Cover image zone
  makeDraggable('zone-cover', file => {
    if (!file.type.startsWith('image/')) { showToast('Please upload an image file', 'error'); return; }
    state.enc.coverFile = file;
    previewImage(file, 'preview-cover', 'label-cover');
    document.getElementById('zone-cover').classList.add('has-file');
  }, 'image/*');

  // Secret file zone
  makeDraggable('zone-secret', file => {
    if (!validateFileSize(file, 5)) return;
    state.enc.secretFile = file;
    const label = document.getElementById('label-secret');
    if (label) label.textContent = file.name;
    document.getElementById('zone-secret').classList.add('has-file');
  });

  // Password strength
  const pwInput  = document.getElementById('enc-password');
  const bar      = document.getElementById('enc-strength-bar');
  const barLabel = document.getElementById('enc-strength-label');
  pwInput.addEventListener('input', () => updateStrengthUI(pwInput, bar, barLabel));

  // Toggle visibility
  document.getElementById('enc-toggle-pw').addEventListener('click', () => {
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
  });

  // Encode button
  document.getElementById('btn-encode').addEventListener('click', async () => {
    if (!state.enc.coverFile || !state.enc.secretFile) {
      showToast('Please select both a cover image and a secret file', 'error');
      return;
    }
    const password = document.getElementById('enc-password').value;
    const btn = document.getElementById('btn-encode');
    btn.disabled = true;
    setProgress('enc-progress', 1);

    try {
      const blob = await SteganoEngine.encode(
        state.enc.coverFile,
        state.enc.secretFile,
        password,
        pct => setProgress('enc-progress', pct)
      );

      // Offer download
      const url = URL.createObjectURL(blob);
      const a = document.getElementById('enc-download-link');
      a.href = url;
      const baseName = state.enc.secretFile.name.replace(/\.[^.]+$/, '');
      a.download = `stego_${baseName}.png`;
      document.getElementById('enc-download-area').style.display = 'flex';
      showToast('File hidden successfully! Click download.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
      setProgress('enc-progress', 0);
    } finally {
      btn.disabled = false;
    }
  });
}

// ─── Decode Tab ────────────────────────────────────────────────────────────
function initDecodeTab() {
  makeDraggable('zone-stego', file => {
    if (!file.type.startsWith('image/')) { showToast('Please upload an image file', 'error'); return; }
    state.dec.stegoFile = file;
    previewImage(file, 'preview-stego', 'label-stego');
    document.getElementById('zone-stego').classList.add('has-file');
  }, 'image/png');

  const pwInput  = document.getElementById('dec-password');
  const bar      = document.getElementById('dec-strength-bar');
  const barLabel = document.getElementById('dec-strength-label');
  pwInput.addEventListener('input', () => updateStrengthUI(pwInput, bar, barLabel));

  document.getElementById('dec-toggle-pw').addEventListener('click', () => {
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('btn-decode').addEventListener('click', async () => {
    if (!state.dec.stegoFile) {
      showToast('Please select a stego image to decode', 'error');
      return;
    }
    const password = document.getElementById('dec-password').value;
    const btn = document.getElementById('btn-decode');
    btn.disabled = true;
    setProgress('dec-progress', 1);

    try {
      const { ext, data } = await SteganoEngine.decode(
        state.dec.stegoFile,
        password,
        pct => setProgress('dec-progress', pct)
      );

      const blob = new Blob([data]);
      const url = URL.createObjectURL(blob);
      const a = document.getElementById('dec-download-link');
      a.href = url;
      a.download = `recovered_file${ext}`;
      document.getElementById('dec-download-area').style.display = 'flex';
      showToast(`File extracted! (${ext}) Click download.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      setProgress('dec-progress', 0);
    } finally {
      btn.disabled = false;
    }
  });
}

// ─── Emoji Cipher Tab ──────────────────────────────────────────────────────
function initEmojiTab() {
  const pwInput  = document.getElementById('emoji-password');
  const bar      = document.getElementById('emoji-strength-bar');
  const barLabel = document.getElementById('emoji-strength-label');
  pwInput.addEventListener('input', () => updateStrengthUI(pwInput, bar, barLabel));

  document.getElementById('emoji-toggle-pw').addEventListener('click', () => {
    pwInput.type = pwInput.type === 'password' ? 'text' : 'password';
  });

  // Encrypt
  document.getElementById('btn-emoji-encrypt').addEventListener('click', async () => {
    const text = document.getElementById('emoji-input').value.trim();
    if (!text) { showToast('Enter some text to encrypt', 'error'); return; }
    const password = pwInput.value;
    try {
      const result = await EmojiCipher.encryptToEmoji(text, password);
      document.getElementById('emoji-output').value = result;
      showToast('Text encrypted to emoji! 🎉', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Decrypt
  document.getElementById('btn-emoji-decrypt').addEventListener('click', async () => {
    const emojiText = document.getElementById('emoji-output').value.trim() ||
                      document.getElementById('emoji-input').value.trim();
    if (!emojiText) { showToast('Enter emoji text to decrypt', 'error'); return; }
    const password = pwInput.value;
    try {
      const result = await EmojiCipher.decryptFromEmoji(emojiText, password);
      document.getElementById('emoji-input').value = result;
      document.getElementById('emoji-output').value = '';
      showToast('Decrypted successfully! 🔓', 'success');
    } catch (err) {
      showToast('Decryption failed. Wrong password or invalid emoji text.', 'error');
    }
  });

  // Copy output
  document.getElementById('btn-emoji-copy').addEventListener('click', () => {
    const text = document.getElementById('emoji-output').value;
    if (!text) { showToast('Nothing to copy', 'error'); return; }
    navigator.clipboard.writeText(text).then(() => showToast('Copied to clipboard! 📋', 'success'));
  });

  // Clear
  document.getElementById('btn-emoji-clear').addEventListener('click', () => {
    document.getElementById('emoji-input').value = '';
    document.getElementById('emoji-output').value = '';
  });
}

// ─── Tab Switching ─────────────────────────────────────────────────────────
function initTabs() {
  const tabs = document.querySelectorAll('.tab-btn');
  const panels = document.querySelectorAll('.tab-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      panels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(tab.dataset.tab).classList.add('active');
    });
  });
}

// ─── Init ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTabs();
  initEncodeTab();
  initDecodeTab();
  initEmojiTab();

  // Particle animation on canvas
  const canvas = document.getElementById('bg-canvas');
  if (canvas) startParticles(canvas);
});

// ─── Background Particles ──────────────────────────────────────────────────
function startParticles(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  window.addEventListener('resize', () => {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  });

  const particles = Array.from({ length: 60 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    r: Math.random() * 2 + 0.5,
    dx: (Math.random() - 0.5) * 0.4,
    dy: (Math.random() - 0.5) * 0.4,
    alpha: Math.random() * 0.5 + 0.1,
  }));

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(139, 92, 246, ${p.alpha})`;
      ctx.fill();
      p.x += p.dx;
      p.y += p.dy;
      if (p.x < 0 || p.x > canvas.width)  p.dx *= -1;
      if (p.y < 0 || p.y > canvas.height) p.dy *= -1;
    });
    requestAnimationFrame(draw);
  }
  draw();
}
