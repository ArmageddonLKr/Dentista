/* Ficha com menos escolhas por vez (Hick e Miller): 9 abas viram 4 grupos. */
'use strict';

const PAT_GROUPS = [
  ['Resumo', ['history']],
  ['Clínico', ['record', 'teeth', 'exams']],
  ['Tratamento', ['plan', 'procedures', 'budget']],
  ['Documentos', ['rx', 'docs']],
];

const plainPatientModal = renderPatientModal;
renderPatientModal = function (name) {
  plainPatientModal(name);
  const sheet = document.getElementById('modal-sheet');
  const bar = sheet.querySelector('.pat-tabs');
  const current = PAT_GROUPS.find(g => g[1].includes(state.patientTab)) || PAT_GROUPS[0];
  const tab = id => bar.querySelector(`[data-tab="${id}"]`);

  bar.insertAdjacentHTML('beforebegin', `<div class="pat-groups" role="tablist">${PAT_GROUPS.map((g, i) =>
    `<button role="tab" aria-selected="${g === current}" data-group="${i}">${g[0]}</button>`).join('')}</div>`);
  bar.querySelectorAll('.pat-tab').forEach(t => { t.hidden = !current[1].includes(t.dataset.tab); });
  current[1].forEach(id => bar.appendChild(tab(id)));
  bar.hidden = current[1].length === 1;
  sheet.querySelectorAll('[data-group]').forEach(b => b.addEventListener('click', () => tab(PAT_GROUPS[b.dataset.group][1][0]).click()));
};

// ── Atender: tudo do atendimento numa tela só ──
const attendTyped = {};

function renderAttend(id) {
  const a = getApptById(id);
  if (!a) return;
  const name = a.patientName, sheet = document.getElementById('modal-sheet');
  const rec = getPatientRecord(name), data = getClinical(name), key = name.toLowerCase();
  const alerts = pendingList(name).filter(x => x[1] === 'Alergia' || x[1] === 'Atenção' || x[1] === 'Recado');
  const done = live(data.procedures).filter(p => p.apptId !== id).slice(-4).reverse();
  const teeth = Object.entries(data.teeth);
  const exams = live(data.exams).slice(-4).reverse();
  const row = (title, text) => `<div class="att-row"><span>${esc(title)}</span><b>${esc(text)}</b></div>`;
  const block = (title, html, open) => html ? `<details class="att-block"${open ? ' open' : ''}><summary>${title}</summary>${html}</details>` : '';
  const health = [['Medicações', rec.medications], ['Condições', rec.conditions], ['Anotações', rec.notes], ['Registro', rec.regNumber]]
    .filter(x => x[1]).map(x => row(x[0], x[1])).join('');
  const last = state.appointments.filter(x => x.id !== id && x.status === 'completed' && x.patientName.toLowerCase() === name.toLowerCase())
    .sort((x, y) => y.date.localeCompare(x.date))[0];

  sheet.innerHTML = `
    <div class="modal-handle"></div>
    <div class="modal-hdr"><span class="modal-title">Atendimento</span><button class="modal-close" id="modal-close-btn">${iconSVG('x')}</button></div>
    <div class="modal-body">
      <div class="att-who"><div class="detail-avatar" style="background:${avatarColor(name)}">${esc(getInitials(name))}</div>
        <div><strong>${esc(name)}</strong><small>${a.startTime} · ${esc(a.procedure)}${last ? ` · última visita ${fmtDate(last.date)}` : ' · primeira visita'}</small></div></div>
      ${a.notes ? `<div class="fin-note">${esc(a.notes)}</div>` : ''}
      ${alerts.length ? `<div class="pending">${alerts.map(([, label, text, alert]) => `<div class="pending-item${alert ? ' alert' : ''}"><strong>${esc(label)}</strong><span>${esc(text)}</span></div>`).join('')}</div>` : ''}
      ${block('Saúde', health, true) || '<div class="fin-note">Sem prontuário ainda.</div>'}
      ${block('Procedimentos', done.map(p => row(fmtDate(p.doneAt || p.date), p.desc + (p.done ? '' : ' (em aberto)') + (p.notes ? ' · ' + p.notes : ''))).join(''), true)}
      ${block(`Dentes marcados (${teeth.length})`, teeth.map(([n, t]) => row('Dente ' + n, [TOOTH_STATES[t.state], t.note].filter(Boolean).join(' · '))).join(''))}
      ${block(`Exames (${exams.length})`, exams.map(e => row(e.name, `${EXAM_STATES[examState(e)]} · ${fmtDate(e.date)}${e.result ? ' · ' + e.result : ''}`)).join(''), true)}
      <div id="att-files" class="att-files"></div>
      <div class="att-links">${[['record', 'Prontuário'], ['teeth', 'Dentes'], ['exams', 'Exames e anexos'], ['rx', 'Receita'], ['docs', 'Atestado']]
        .map(([t, l]) => `<button class="ac-btn" data-ficha="${t}">${l}</button>`).join('')}</div>
      <div class="sec-title att-now">Hoje</div>
      <div class="form-group"><label>O que foi feito</label><input id="att-desc" type="text" list="att-list" value="${esc(a.procedure)}">
        <datalist id="att-list">${loadPriceTable().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></div>
      <div class="form-group"><label>Observações</label><textarea id="att-notes" rows="3" placeholder="Evolução, material usado, orientações"></textarea></div>
      <div class="form-group"><label>Valor (se houver)</label><input id="att-value" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(findPriceTableEntry(a.procedure)?.price ?? '')}"></div>
      <div class="form-group"><label>Pedir exame</label><input id="att-exam" type="text" placeholder="Ex: Panorâmica"></div>
      <div class="form-group"><label>Voltar em</label><div class="anam-quick att-return">${[0, 7, 15, 30, 180].map(n =>
        `<button type="button" class="ac-btn" data-back="${n}" aria-pressed="${n === 0}">${n === 0 ? 'Sem retorno' : n === 180 ? '6 meses' : n + ' dias'}</button>`).join('')}</div></div>
    </div>
    <div class="modal-foot">
      <button class="btn btn-secondary" id="att-keep">Salvar e continuar depois</button>
      <button class="btn btn-primary" id="att-done">Finalizar</button>
    </div>`;

  let back = 0;
  sheet.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => {
    back = Number(b.dataset.back);
    sheet.querySelectorAll('[data-back]').forEach(x => x.setAttribute('aria-pressed', x === b));
  }));
  sheet.querySelector('#modal-close-btn').addEventListener('click', closeModal);
  sheet.querySelectorAll('[data-ficha]').forEach(b => b.addEventListener('click', () => {
    attendTyped[id] = [...sheet.querySelectorAll('[id^="att-"]')].filter(f => f.matches('input,textarea')).map(f => [f.id, f.value]);
    openModal('patient', { name, tab: b.dataset.ficha });
  }));

  allFiles().then(files => {
    const box = sheet.querySelector('#att-files'), mine = files.filter(f => f.patient === key);
    if (!box || !mine.length) return;
    box.innerHTML = mine.map(f => `<button class="ac-btn" data-anexo="${esc(f.id)}">${iconSVG('file-text', 14)} ${esc(f.name)}</button>`).join('');
    box.querySelectorAll('[data-anexo]').forEach(b => b.addEventListener('click', () => {
      const url = URL.createObjectURL(mine.find(f => f.id === b.dataset.anexo).blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }));
  }).catch(() => {});

  const save = done => {
    const val = sel => sheet.querySelector(sel).value.trim();
    const desc = val('#att-desc');
    if (!desc) return showToast('Escreva o que foi feito.');
    const data = getClinical(name);
    // Reabrir o mesmo atendimento atualiza o registro em vez de duplicar
    let proc = data.procedures.find(p => p.apptId === id && !p.deletedAt);
    if (!proc) data.procedures.push(proc = { id: uid(), apptId: id, date: today() });
    Object.assign(proc, { desc, notes: val('#att-notes'), value: val('#att-value'), done, ...(done ? { doneAt: today() } : {}) });
    const exam = val('#att-exam');
    if (exam) data.exams.push({ id: uid(), name: exam, date: today(), status: 'requested' });
    syncBudget(name, proc);
    if (!saveClinical(name, data)) return;
    if (back) savePatientRecord(name, { returnDate: dateKey(addDays(new Date(), back)) });
    if (done) updateStatus(id, 'completed');
    delete attendTyped[id];
    closeModal();
    renderView();
    if (done) { celebrate(); showToast('Atendimento finalizado.'); }
    else showToast('Salvo. O item fica em aberto na ficha.');
  };
  sheet.querySelector('#att-keep').addEventListener('click', () => save(false));
  sheet.querySelector('#att-done').addEventListener('click', () => save(true));

  const open = getClinical(name).procedures.find(p => p.apptId === id && !p.deletedAt);
  if (open) Object.entries({ desc: open.desc, notes: open.notes, value: open.value }).forEach(([k, v]) => { sheet.querySelector('#att-' + k).value = v || ''; });
  attendTyped[id]?.forEach(([f, v]) => { sheet.querySelector('#' + f).value = v; });
}

const modalBeforeAttend = openModal;
openModal = function (type, data = {}) {
  modalBeforeAttend(type, data);
  if (type === 'attend') renderAttend(data.id);
};

const cardsBeforeAttend = bindApptCards;
bindApptCards = function (wrap) {
  cardsBeforeAttend(wrap);
  wrap.querySelectorAll('.appt-card').forEach(card => {
    const a = getApptById(card.dataset.id), actions = card.querySelector('.ac-actions');
    if (!actions || !a || a.date > today() || !['scheduled', 'confirmed'].includes(a.status)) return;
    actions.insertAdjacentHTML('afterbegin', '<button class="ac-btn attend">Atender</button>');
    actions.firstElementChild.addEventListener('click', e => { e.stopPropagation(); openModal('attend', { id: a.id }); });
  });
};

// ── Orçamento pelo procedimento: preços à mão e um toque para lançar ──
const budgetsListBefore = renderBudgetsList;
renderBudgetsList = function (wrap) {
  budgetsListBefore(wrap);
  const n = loadPriceTable().filter(p => p.name).length;
  wrap.querySelector('.sec-hdr')?.insertAdjacentHTML('afterend',
    `<button class="btn btn-primary fin-export" id="go-prices">Meus preços por procedimento${n ? ` (${n})` : ''}</button>`);
  wrap.querySelector('#go-prices')?.addEventListener('click', () => switchView('prices'));
};

const budgetTabBefore = renderPatientBudgetTab;
renderPatientBudgetTab = function (body, name) {
  budgetTabBefore(body, name);
  const prices = loadPriceTable().filter(p => p.name && money(p.price) > 0);
  body.querySelector('.record-updated')?.insertAdjacentHTML('afterend', prices.length
    ? `<div class="sec-title">Toque para lançar</div><div class="anam-quick price-chips">${prices.map((p, i) =>
        `<button class="ac-btn" data-price="${i}">${esc(p.name)} · ${fmtCurrency(money(p.price))}</button>`).join('')}</div>`
    : '<div class="fin-note">Cadastre seus preços em Orçamento → Meus preços, e eles aparecem aqui.</div>');
  body.querySelectorAll('[data-price]').forEach(b => b.addEventListener('click', () => {
    const p = prices[b.dataset.price];
    savePatientBudget(name, { items: [...(getPatientBudget(name).items || []), { id: uid(), desc: p.name, value: p.price, status: 'pending' }] });
    showToast(`${p.name} no orçamento.`);
    renderPatientBudgetTab(body, name);
  }));
};
