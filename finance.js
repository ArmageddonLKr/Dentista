/* Financeiro, confirmação por WhatsApp, última visita e toques de movimento. */
'use strict';

const money = v => parseFloat(v) || 0;
const monthKey = d => d.slice(0, 7);

function financeData() {
  const budgets = loadPatientBudgets();
  const names = {};
  state.appointments.forEach(a => { if (a.patientName) names[a.patientName.toLowerCase()] = { name: a.patientName, phone: a.patientPhone }; });
  const items = [];
  Object.entries(budgets).forEach(([key, b]) => (b.items || []).forEach(it => {
    items.push({ ...it, key, patient: names[key]?.name || key.replace(/(^|\s)\S/g, c => c.toUpperCase()), phone: names[key]?.phone || '', value: money(it.value) });
  }));
  return items;
}

function waLink(phone, text) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}

function markPaid(key, itemId) {
  const budget = getPatientBudget(key);
  const it = (budget.items || []).find(i => i.id === itemId);
  if (!it) return;
  it.status = 'paid';
  it.paidAt = today();
  savePatientBudget(key, { items: budget.items });
}

// Planilha para o Excel em português. O apóstrofo impede que um texto vire fórmula.
function financeCSV() {
  const label = { pending: 'Em análise', approved: 'A receber', paid: 'Recebido', rejected: 'Recusado' };
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [['Paciente', 'Procedimento', 'Valor', 'Situação', 'Recebido em']];
  financeData().forEach(i => rows.push([i.patient, i.desc, i.value.toFixed(2).replace('.', ','), label[i.status] || 'Em análise', i.paidAt ? fmtDate(i.paidAt) : '']));
  return '\uFEFF' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}

function countUp(el, value) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmtCurrency(value); return; }
  const start = performance.now();
  const step = t => {
    const k = Math.min(1, (t - start) / 500);
    el.textContent = fmtCurrency(value * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  el.textContent = fmtCurrency(0);
}

function renderFinance(wrap) {
  const items = financeData();
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { key: monthKey(dateKey(d)), label: MONTHS_PT[d.getMonth()].slice(0, 3) };
  });
  const sum = list => list.reduce((s, i) => s + i.value, 0);
  const paidIn = k => sum(items.filter(i => i.status === 'paid' && i.paidAt && monthKey(i.paidAt) === k));
  const open = items.filter(i => i.status === 'approved' && i.value > 0);
  const pending = items.filter(i => (i.status === 'pending' || !i.status) && i.value > 0);
  const max = Math.max(1, ...months.map(m => paidIn(m.key)));

  const row = (i, actions) => `
    <div class="fin-row">
      <div class="fin-info"><div class="fin-name">${esc(i.patient)}</div><div class="fin-desc">${esc(i.desc || 'Sem descrição')}</div></div>
      <div class="fin-value">${fmtCurrency(i.value)}</div>
      <div class="fin-acts">${actions}</div>
    </div>`;

  wrap.innerHTML = `
    <div class="page-title">Financeiro</div>
    <div class="fin-hero">
      <div class="fin-hero-lbl">Recebido em ${MONTHS_PT[now.getMonth()].toLowerCase()}</div>
      <div class="fin-hero-val" data-count="${paidIn(months[5].key)}"></div>
      <div class="fin-bars">
        ${months.map(m => `<div class="fin-bar" title="${fmtCurrency(paidIn(m.key))}"><i style="height:${Math.round(paidIn(m.key) / max * 100)}%"></i><span>${m.label}</span></div>`).join('')}
      </div>
    </div>
    <div class="fin-cards">
      <div class="fin-card"><span>A receber</span><strong data-count="${sum(open)}"></strong></div>
      <div class="fin-card"><span>Em análise</span><strong data-count="${sum(pending)}"></strong></div>
    </div>
    <div class="sec-title fin-sec">A receber</div>
    ${open.length ? open.map(i => row(i, `
      <button class="ac-btn ok" data-paid="${esc(i.id)}" data-key="${esc(i.key)}">Recebi</button>
      ${i.phone ? `<a class="ac-btn" target="_blank" rel="noopener" href="${esc(waLink(i.phone, `Olá, ${i.patient}! Passando para lembrar do valor de ${fmtCurrency(i.value)} referente a ${i.desc || 'atendimento'}. Obrigado!`))}">Lembrar</a>` : ''}`)).join('')
      : '<div class="fin-empty">Nada a receber. Itens marcados como "Aprovado" no orçamento aparecem aqui.</div>'}
    ${pending.length ? `<div class="sec-title fin-sec">Aguardando resposta</div>${pending.map(i => row(i, '')).join('')}` : ''}
    <button class="btn btn-secondary fin-export" id="fin-csv">Baixar planilha</button>
    <div class="fin-note">Valores salvos apenas neste aparelho.</div>
  `;

  wrap.querySelectorAll('[data-count]').forEach(el => countUp(el, Number(el.dataset.count)));
  wrap.querySelectorAll('[data-paid]').forEach(b => b.addEventListener('click', () => {
    if (!confirm('Marcar este valor como recebido hoje?')) return;
    markPaid(b.dataset.key, b.dataset.paid);
    celebrate();
    renderView();
  }));
  wrap.querySelector('#fin-csv').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([financeCSV()], { type: 'text/csv;charset=utf-8' }));
    a.download = `financeiro-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
}

// Certinho que se desenha, ao concluir ou receber.
function celebrate() {
  const el = document.createElement('div');
  el.className = 'done-check';
  el.innerHTML = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 15-17"/></svg>';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 900);
}

// Segurar para apagar. No teclado, pede confirmação.
function holdToDelete(button, run) {
  let timer = null;
  const stop = () => { clearTimeout(timer); timer = null; button.classList.remove('holding'); };
  button.addEventListener('pointerdown', () => {
    button.classList.add('holding');
    timer = setTimeout(() => { stop(); run(); }, 700);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => button.addEventListener(e, stop));
  button.addEventListener('contextmenu', e => e.preventDefault());
  button.addEventListener('click', e => {
    if (e.detail === 0) { if (confirm('Remover este item?')) run(); }
    else showToast('Segure para apagar.', 1500);
  });
}

// Última visita que de fato aconteceu e próxima marcada.
function visitSummary(name) {
  const t = today();
  const list = patientHistory(name).filter(a => a.status !== 'cancelled' && a.status !== 'noshow');
  const past = list.filter(a => a.date < t || a.status === 'completed')[0];
  const next = list.filter(a => a.date >= t && a.status !== 'completed').pop();
  return [past ? `Última visita: ${fmtDateShort(past.date)}` : 'Sem visita ainda', next ? `Próxima: ${fmtDateShort(next.date)}` : ''].filter(Boolean).join(' · ');
}

function cardExtras(a) {
  const allergies = a.patientName ? getPatientRecord(a.patientName).allergies : '';
  return allergies ? `<div class="ac-alert">Alergia: ${esc(allergies)}</div>` : '';
}
function whatsappButton(a) {
  if (!a.patientPhone || (a.status !== 'scheduled' && a.status !== 'confirmed')) return '';
  const text = `Olá, ${a.patientName}! Confirmando sua consulta em ${fmtDate(a.date)} às ${a.startTime}. Podemos confirmar?`;
  return `<a class="ac-btn wa" target="_blank" rel="noopener" href="${esc(waLink(a.patientPhone, text))}" onclick="event.stopPropagation()">WhatsApp</a>`;
}
