/* Avisos, central de notificações, resumo do dia e movimento. */
'use strict';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ── Avisos empilhados, com tipo, barra de tempo e "Desfazer" ──
function showToast(msg, duration = 2800, opts = {}) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.appendChild(box);
  }
  const kind = /não|incorreta|maior|preencha|escreva|use |espere|conecte/i.test(msg) ? 'warn'
    : /salv|confirm|conclu|ativad|export|remov|restaur|importad/i.test(msg) ? 'ok' : 'info';
  const life = opts.undo ? 6000 : duration;
  const el = document.createElement('div');
  el.className = `note note-${kind}`;
  el.style.setProperty('--life', `${life}ms`);
  el.innerHTML = `<span class="note-ico">${iconSVG(kind === 'ok' ? 'check' : kind === 'warn' ? 'x' : 'clock', 14)}</span>
    <span class="note-msg">${esc(msg)}</span>${opts.undo ? '<button type="button">Desfazer</button>' : ''}<i></i>`;
  const close = () => { el.classList.add('leaving'); setTimeout(() => el.remove(), 220); };
  el.querySelector('button')?.addEventListener('click', () => { opts.undo(); close(); });
  box.appendChild(el);
  while (box.children.length > 3) box.firstElementChild.remove();
  setTimeout(close, life);
}

// ── Central de notificações (o sino) ──
function noticeList() {
  const t = today(), out = [];
  apptsByDate(t).filter(a => a.status === 'scheduled').forEach(a =>
    out.push({ icon: 'clock', title: `Confirmar ${a.patientName}`, text: `Hoje às ${a.startTime}`, go: () => openModal('detail', { id: a.id }) }));
  examsOfDay(t).forEach(e =>
    out.push({ icon: 'file-text', title: `Exame: ${e.name}`, text: `${e.patient} ${e.time || ''}`, go: () => openModal('patient', { name: e.patient, tab: 'exams' }) }));
  Object.values(loadClinical()).forEach(c => (c.exams || []).filter(e => !e.deletedAt && examState(e) === 'done').forEach(e =>
    out.push({ icon: 'eye', title: 'Exame para avaliar', text: `${e.name} · ${c.name}`, go: () => openModal('patient', { name: c.name, tab: 'exams' }) })));
  if (state.needsLogin) out.push({ icon: 'x', title: 'Sincronização pausada', text: 'Entre para salvar na nuvem', go: () => switchView('settings') });
  return out;
}
function paintBell() {
  document.getElementById('btn-notify')?.classList.toggle('has-news', noticeList().length > 0);
}
function openNotices() {
  const sheet = document.getElementById('modal-sheet');
  const list = noticeList();
  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-hdr"><span class="modal-title">Notificações</span><button class="modal-close" id="modal-close-btn">${iconSVG('x')}</button></div>
    <div class="modal-body">
      ${list.length ? list.map((n, i) => `<button class="notice" data-n="${i}" style="--i:${i}"><span class="set-icon">${iconSVG(n.icon, 18)}</span><span><strong>${esc(n.title)}</strong><small>${esc(n.text)}</small></span></button>`).join('')
        : '<div class="fin-empty">Tudo em dia por aqui.</div>'}
      <button class="btn btn-secondary fin-export" id="notice-config">Configurar lembretes</button>
    </div>`;
  sheet.querySelector('#modal-close-btn').addEventListener('click', closeModal);
  sheet.querySelector('#notice-config').addEventListener('click', () => { closeModal(); switchView('settings'); });
  sheet.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => {
    const n = list[b.dataset.n];
    closeModal();
    setTimeout(n.go, 360);
  }));
  requestAnimationFrame(() => document.getElementById('modal-ovl').classList.add('vis'));
}

// ── Saudação e anel do dia ──
function paintDayHero(wrap) {
  // A agenda vem primeiro; números, semana e aviso de backup vão para o fim.
  ['.stats-grid', '.summary-banner', '.backup-banner'].forEach(sel => {
    const el = wrap.querySelector(sel);
    if (el) el.parentElement.appendChild(el);
  });
  if (state.selectedDate !== today()) return;
  const list = apptsByDate(today()).filter(a => a.status !== 'cancelled');
  const done = list.filter(a => a.status === 'completed').length;
  const h = new Date().getHours();
  const hello = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const text = !list.length ? 'Agenda livre hoje.' : done === list.length ? `Dia concluído! ${done} atendimento${done > 1 ? 's' : ''} feito${done > 1 ? 's' : ''}. Bom descanso.`
    : `Faltam ${list.length - done} de ${list.length} atendimentos.`;
  // Hierarquia: o que importa agora (hora e nome do próximo) vem maior que todo o resto
  const next = list.find(a => a.status !== 'completed' && a.status !== 'noshow');
  const alergia = next && getPatientRecord(next.patientName).allergies;
  wrap.querySelector('.today-topbar')?.insertAdjacentHTML('afterend', `
    <div class="day-hero">
      <div class="day-top"><div><div class="day-hello">${hello}, Anderson</div><div class="day-text">${text}</div></div>
      <svg viewBox="0 0 44 44" role="img" aria-label="${done} de ${list.length} concluídos">
        <circle cx="22" cy="22" r="18"/><circle class="ring" cx="22" cy="22" r="18" pathLength="100" style="--p:${list.length ? Math.round(done / list.length * 100) : 0}"/>
        <text x="22" y="26">${done}/${list.length}</text>
      </svg></div>
      ${next ? `<div class="next">
        <div class="next-time">${esc(next.startTime)}</div>
        <div class="next-who"><div class="next-label">Próximo paciente</div>
          <div class="next-name">${esc(next.patientName)}</div>
          <div class="next-proc">${esc(next.procedure || '')}</div>
          ${alergia ? `<div class="next-alert">Alergia: ${esc(alergia)}</div>` : ''}</div>
        <button type="button" class="next-go">Atender</button></div>` : ''}
    </div>`);
  wrap.querySelector('.next-go')?.addEventListener('click', () => openModal('attend', { id: next.id }));
}

// Luz ambiente: acompanha a hora do dia, sem trocar as cores do tema
const paintLight = () => { const h = new Date().getHours(); document.documentElement.dataset.light = h >= 5 && h < 12 ? 'manha' : h < 18 && h >= 12 ? 'tarde' : 'noite'; };
paintLight();
setInterval(paintLight, 600000);

// ── Gotículas ao concluir ──
const drawCheck = celebrate;
celebrate = function () {
  drawCheck();
  navigator.vibrate?.(30);
  if (calm()) return;
  const box = document.createElement('div');
  box.className = 'burst';
  box.innerHTML = Array.from({ length: 16 }, (_, i) =>
    `<b style="--a:${i * 22.5}deg;--d:${70 + (i % 4) * 22}px;--s:${6 + (i % 3) * 3}px"></b>`).join('');
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 900);
};

// ── Troca de tela suave e destaque que desliza no menu ──
function moveNavPill() {
  const nav = document.getElementById('bottom-nav');
  const active = nav?.querySelector('.nav-btn.active');
  if (!active || !active.offsetWidth) return;
  let pill = nav.querySelector('.nav-pill');
  if (!pill) { pill = document.createElement('i'); pill.className = 'nav-pill'; nav.prepend(pill); }
  pill.style.width = `${active.offsetWidth}px`;
  pill.style.transform = `translateX(${active.offsetLeft - pill.offsetLeft}px)`;
}
const plainSwitch = switchView;
switchView = function (v) {
  const run = () => { plainSwitch(v); moveNavPill(); };
  if (!document.startViewTransition || calm() || document.hidden) return run();
  // Um toque rápido em outra aba cancela a transição anterior; isso é esperado.
  const vt = document.startViewTransition(run);
  [vt.ready, vt.finished].forEach(p => p.catch(() => {}));
};
addEventListener('resize', moveNavPill);

// Onda no ponto do toque.
document.addEventListener('pointerdown', e => {
  const t = e.target.closest('.btn, .ac-btn, .more-item, .fab, .notice, .pending-item');
  if (!t || calm()) return;
  const r = t.getBoundingClientRect();
  t.style.setProperty('--x', `${e.clientX - r.left}px`);
  t.style.setProperty('--y', `${e.clientY - r.top}px`);
  t.classList.remove('rippling');
  void t.offsetWidth;
  t.classList.add('rippling');
});

// Arrastar a alça para baixo fecha a ficha.
let dragFrom = null;
document.addEventListener('touchstart', e => {
  dragFrom = e.target.closest('.modal-handle, .modal-hdr') ? e.touches[0].clientY : null;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (dragFrom !== null && e.changedTouches[0].clientY - dragFrom > 90) closeModal();
  dragFrom = null;
}, { passive: true });

document.addEventListener('DOMContentLoaded', () => { setTimeout(() => { moveNavPill(); paintBell(); }, 600); });

// Trocar o dia arrastando para o lado
(() => {
  let x, y;
  document.addEventListener('touchstart', e => {
    x = null;
    if (state.currentView !== 'today' || !e.target.closest('.main-content') || e.target.closest('input,select,textarea,button,.week-bar')) return;
    x = e.touches[0].clientX; y = e.touches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if (x == null) return;
    const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 2) document.getElementById(dx < 0 ? 'next-day' : 'prev-day')?.click();
  }, { passive: true });
})();

// Campo obrigatório vazio ou inválido treme
document.addEventListener('invalid', e => {
  const el = e.target;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 400);
}, true);

// Tema novo se espalha a partir do toque
const plainTheme = applyTheme;
let tapAt = null;
document.addEventListener('pointerdown', e => { tapAt = e.target.closest('.theme-opt') ? [e.clientX, e.clientY] : null; }, true);
applyTheme = function (t) {
  if (!tapAt || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return plainTheme(t);
  const root = document.documentElement;
  root.style.setProperty('--sx', tapAt[0] + 'px'); root.style.setProperty('--sy', tapAt[1] + 'px');
  root.classList.add('spread');
  const v = document.startViewTransition(() => plainTheme(t));
  v.ready.catch(() => {});
  v.finished.catch(() => {}).finally(() => root.classList.remove('spread'));
};

// Sincroniza sozinho: ao voltar ao app, ao voltar a internet e a cada 2 minutos
function autoSync() {
  if (document.hidden || !navigator.onLine) return;
  if (document.getElementById('modal-ovl')?.classList.contains('vis') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  syncFromCloud({ silent: true });
}
document.addEventListener('visibilitychange', autoSync);
addEventListener('online', autoSync);
setInterval(autoSync, 120000);

// Não perder o que foi digitado e não salvo
(() => {
  const DRAFT = 'av_draft_appt';
  const SAVE = '#modal-save-btn, #rec-save, #budget-add, #proc-add, #exam-add, #rx-print, #tooth-save, #doc-atestado, #doc-tcle, #att-keep, #att-done';
  const sheet = document.getElementById('modal-sheet');
  let dirty = false;

  const keep = e => {
    if (e.target.type === 'file') return;
    dirty = true;
    if (state.modalType !== 'add') return;
    const draft = {};
    sheet.querySelectorAll('[id^="f-"]').forEach(f => { draft[f.id] = f.value; });
    localStorage.setItem(DRAFT, JSON.stringify(draft));
  };
  sheet.addEventListener('input', keep);
  sheet.addEventListener('change', keep);
  sheet.addEventListener('click', e => { if (e.target.closest(SAVE)) dirty = false; }, true);

  const plainSave = saveAppt;
  saveAppt = function (data) {
    if (state.modalType === 'add') localStorage.removeItem(DRAFT);
    return plainSave(data);
  };

  const plainClose = closeModal;
  closeModal = function () {
    // O rascunho do agendamento novo fica guardado; o resto pede confirmação
    if (dirty && state.modalType !== 'add' && !confirm('Sair sem salvar o que você digitou?')) return;
    dirty = false;
    return plainClose();
  };

  // Trocar de aba da ficha também apaga o que não foi salvo
  sheet.addEventListener('click', e => {
    if (!dirty || !e.target.closest('.pat-tab')) return;
    if (confirm('Trocar de aba sem salvar o que você digitou?')) dirty = false;
    else { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  const plainOpen = openModal;
  openModal = function (type, data = {}) {
    dirty = false;
    plainOpen(type, data);
    if (type !== 'add' || data.patientName) return;
    const draft = JSON.parse(localStorage.getItem(DRAFT) || 'null');
    if (!draft?.['f-patient']) return;
    Object.entries(draft).forEach(([id, value]) => { const f = sheet.querySelector('#' + id); if (f) f.value = value; });
    showToast('Recuperei o agendamento que ficou sem salvar.');
  };
})();
