/* Odontograma, lembrete de backup, senha de abertura e atualização automática. */
'use strict';

// ── Odontograma (numeração FDI) ──
const ARCHES = [
  ['Superior direito', [18, 17, 16, 15, 14, 13, 12, 11]],
  ['Superior esquerdo', [21, 22, 23, 24, 25, 26, 27, 28]],
  ['Inferior esquerdo', [31, 32, 33, 34, 35, 36, 37, 38]],
  ['Inferior direito', [48, 47, 46, 45, 44, 43, 42, 41]],
];
const TOOTH_STATES = { ok: 'Sem marcação', caries: 'Cárie', treat: 'A tratar', filled: 'Restaurado', root: 'Canal', crown: 'Coroa', missing: 'Ausente' };

function renderTeethTab(body, name) {
  const data = getClinical(name);
  let selected = null;
  function draw() {
    const marked = Object.entries(data.teeth);
    const current = selected ? data.teeth[selected] || { state: 'ok', note: '' } : null;
    body.innerHTML = `
      <div class="modal-body">
        ${ARCHES.map(([label, teeth]) => `
          <div class="tooth-label">${label}</div>
          <div class="tooth-row">${teeth.map(n => {
            const s = data.teeth[n]?.state || 'ok';
            return `<button class="tooth t-${esc(s)}${selected === n ? ' sel' : ''}" data-tooth="${n}" aria-label="Dente ${n}: ${TOOTH_STATES[s]}">${n}</button>`;
          }).join('')}</div>`).join('')}
        ${current ? `
          <div class="form-group"><label>Dente ${selected}</label>
            <select id="tooth-state">${Object.entries(TOOTH_STATES).map(([k, v]) => `<option value="${k}"${current.state === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="form-group"><input id="tooth-note" type="text" placeholder="Observação" value="${esc(current.note)}"></div>
          <button class="btn btn-primary fin-export" id="tooth-save">Salvar dente ${selected}</button>`
          : '<div class="fin-note">Toque em um dente para marcar.</div>'}
        ${marked.length ? '<div class="sec-title fin-sec">Marcados</div>' : ''}
        ${marked.map(([n, t]) => `<div class="fin-row"><div class="fin-info"><div class="fin-name">Dente ${esc(n)}</div><div class="fin-desc">${esc(t.note)}</div></div><div class="fin-value">${TOOTH_STATES[t.state] || ''}</div></div>`).join('')}
      </div>`;
    body.querySelectorAll('[data-tooth]').forEach(b => b.addEventListener('click', () => {
      selected = Number(b.dataset.tooth);
      draw();
      body.querySelector('#tooth-save').scrollIntoView({ block: 'nearest' });
    }));
    body.querySelector('#tooth-save')?.addEventListener('click', () => {
      const state = body.querySelector('#tooth-state').value;
      const note = body.querySelector('#tooth-note').value.trim();
      if (state === 'ok' && !note) delete data.teeth[selected];
      else data.teeth[selected] = { state, note };
      if (!saveClinical(name, data)) return;
      selected = null;
      draw();
    });
  }
  draw();
}

// ── Lembrete de backup: prontuários e valores só existem no aparelho ──
function paintBackupReminder(wrap) {
  const hasLocalData = [RECORDS_KEY, BUDGETS_KEY, CLINICAL_KEY].some(k => (localStorage.getItem(k) || '{}') !== '{}');
  const last = Number(localStorage.getItem(LAST_EXPORT_KEY)) || 0;
  if (!hasLocalData || Date.now() - last < 7 * 864e5) return;
  wrap.querySelector('.today-topbar')?.insertAdjacentHTML('afterend',
    `<button class="sync-banner backup-banner">${last ? 'Backup com mais de 7 dias.' : 'Você ainda não fez backup.'} Toque para salvar.</button>`);
  wrap.querySelector('.backup-banner')?.addEventListener('click', exportData);
}

// ── Senha de abertura (trava a tela; não criptografa os dados) ──
const PIN_KEY = 'av_pin';
let hiddenAt = 0;

async function pinHash(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 150000, salt: new TextEncoder().encode(salt) }, key, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}
const readPin = () => { try { return JSON.parse(localStorage.getItem(PIN_KEY)); } catch { return null; } };
async function setPin(pin) {
  const salt = uid();
  localStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: await pinHash(pin, salt) }));
}

function lockApp() {
  if (!readPin() || document.getElementById('lock')) return;
  const el = document.createElement('form');
  el.id = 'lock';
  el.innerHTML = `
    <div class="lock-title">AV Agenda</div>
    <input id="lock-pin" type="password" inputmode="numeric" maxlength="8" placeholder="Senha" autocomplete="off" aria-label="Senha do app">
    <button class="btn btn-primary" type="submit">Abrir</button>
    <button class="lock-forgot" type="button">Esqueci a senha</button>`;
  document.body.appendChild(el);
  document.getElementById('app').inert = true;
  const open = () => { el.remove(); document.getElementById('app').inert = false; };
  let tries = 0, wait = 0;
  el.addEventListener('submit', async e => {
    e.preventDefault();
    if (Date.now() < wait) return showToast('Espere alguns segundos.');
    const saved = readPin();
    const input = el.querySelector('#lock-pin');
    if (await pinHash(input.value, saved.salt) === saved.hash) return open();
    if (++tries >= 5) { wait = Date.now() + 30000; tries = 0; }
    input.value = '';
    showToast('Senha incorreta.');
  });
  // Quem esqueceu prova que é o dono entrando na conta da nuvem.
  el.querySelector('.lock-forgot').addEventListener('click', async () => {
    if (!sb || !navigator.onLine) return showToast('Conecte à internet para recuperar.', 4000);
    const password = prompt('Senha da conta de sincronização:');
    if (!password) return;
    if (await cloudSignIn(AV_ACCOUNT_EMAIL, password)) { localStorage.removeItem(PIN_KEY); open(); showToast('Senha do app removida.'); }
    else showToast('Senha da conta incorreta.');
  });
  el.querySelector('#lock-pin').focus();
}

function paintPinSettings(wrap) {
  const on = !!readPin();
  wrap.insertAdjacentHTML('beforeend', `
    <div class="sec-title fin-sec">Senha para abrir o app</div>
    <form class="set-card pin-form">
      <input id="pin-new" type="password" inputmode="numeric" maxlength="8" placeholder="${on ? 'Nova senha' : '4 a 8 números'}" autocomplete="new-password" aria-label="Senha do app">
      <button class="ac-btn ok" type="submit">${on ? 'Trocar' : 'Ativar'}</button>
      ${on ? '<button class="ac-btn bad" type="button" id="pin-off">Desativar</button>' : ''}
    </form>`);
  wrap.querySelector('.pin-form').addEventListener('submit', async e => {
    e.preventDefault();
    const pin = wrap.querySelector('#pin-new').value;
    if (!/^\d{4,8}$/.test(pin)) return showToast('Use de 4 a 8 números.');
    await setPin(pin);
    showToast('Senha ativada.');
    renderView();
  });
  wrap.querySelector('#pin-off')?.addEventListener('click', () => {
    if (!confirm('Desativar a senha do app?')) return;
    localStorage.removeItem(PIN_KEY);
    renderView();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > 5 * 60000) lockApp();
});
document.addEventListener('DOMContentLoaded', lockApp);

// ── Atualização automática ──
function watchForUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let pending = false;
  // Nunca recarrega no meio de um preenchimento.
  const busy = () => document.querySelector('.modal-ovl.vis') || document.activeElement?.matches('input, textarea, select');
  const apply = () => {
    if (!pending || busy()) return;
    pending = false;
    showToast('Atualizando para a nova versão...', 1500);
    setTimeout(() => location.reload(), 1600);
  };
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}); apply(); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    addEventListener('online', check);
    setInterval(check, 15 * 60000);
  }).catch(e => console.log('SW error', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    pending = true;
    apply();
  });
  setInterval(apply, 5000);
}
