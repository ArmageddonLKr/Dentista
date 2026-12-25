/* Procedimentos, exames, receita e anexos do paciente. Tudo salvo neste aparelho. */
'use strict';

const CLINICAL_KEY = 'av_clinical';
const MAX_FILE = 10 * 1024 * 1024;
const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function loadClinical() {
  try { return JSON.parse(localStorage.getItem(CLINICAL_KEY)) || {}; } catch { return {}; }
}
function getClinical(name) {
  const c = loadClinical()[name.toLowerCase()] || {};
  return { name, procedures: c.procedures || [], exams: c.exams || [], prescriptions: c.prescriptions || [], teeth: c.teeth || {} };
}
function saveClinical(name, data) {
  const all = loadClinical();
  all[name.toLowerCase()] = { ...data, name, updatedAt: isoNow() };
  try { localStorage.setItem(CLINICAL_KEY, JSON.stringify(all)); return true; }
  catch { showToast('Não foi possível salvar (armazenamento cheio ou bloqueado).', 4000); return false; }
}

// ── Anexos (IndexedDB aguenta arquivos; o localStorage não) ──
function fileStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('av_files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const req = run(tx.objectStore('files'));
      tx.oncomplete = () => { open.result.close(); resolve(req?.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}
const allFiles = () => fileStore('readonly', s => s.getAll());

async function exportFiles() {
  const read = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
  return Promise.all((await allFiles()).map(async f => ({ id: f.id, patient: f.patient, name: f.name, type: f.type, createdAt: f.createdAt, data: await read(f.blob) })));
}
async function importFiles(list) {
  for (const f of Array.isArray(list) ? list : []) {
    if (!f?.id || !FILE_TYPES.includes(f.type) || !String(f.data).startsWith('data:')) continue;
    const blob = await (await fetch(f.data)).blob();
    await fileStore('readwrite', s => s.put({ id: f.id, patient: String(f.patient || ''), name: String(f.name || 'arquivo'), type: f.type, createdAt: f.createdAt, blob: new Blob([blob], { type: f.type }) }));
  }
}

const empty = text => `<div class="fin-empty">${text}</div>`;

// ── Editar guarda a versão anterior; excluir vai para a lixeira ──
const EXAM_STATES = { requested: 'Pedido', done: 'Feito', reviewed: 'Avaliado' };
const examState = e => e.status || (e.done ? 'done' : 'requested');
const live = list => list.filter(x => !x.deletedAt);

function editEntry(item, fields) {
  const before = Object.fromEntries(Object.keys(fields).map(k => [k, item[k] ?? '']));
  if (Object.keys(fields).every(k => before[k] === fields[k])) return;
  item.history = [...(item.history || []), { at: isoNow(), before }];
  Object.assign(item, fields);
}
const editedNote = x => x.history?.length ? ` · corrigido em ${fmtDate(x.history.at(-1).at.slice(0, 10))}` : '';

// O item do orçamento criado ao finalizar acompanha o procedimento. Valor já pago não é mexido.
function syncBudget(name, p) {
  const items = getPatientBudget(name).items || [];
  let item = items.find(i => i.id === p.budgetId);
  if (item?.status === 'paid') return;
  const keep = items.filter(i => i.id !== p.budgetId);
  if (!p.deletedAt && p.done && money(p.value) > 0) {
    p.budgetId = p.budgetId || uid();
    keep.push({ ...(item || { status: 'approved' }), id: p.budgetId, desc: p.desc, value: p.value });
  }
  savePatientBudget(name, { items: keep });
}

function finishProcedure(name, id, value) {
  const data = getClinical(name);
  const p = data.procedures.find(x => x.id === id);
  if (!p || p.done) return;
  p.done = true; p.value = value; p.doneAt = today();
  syncBudget(name, p);
  saveClinical(name, data);
}

const rowActions = x => `<button class="ac-btn" data-edit="${esc(x.id)}">${iconSVG('edit', 13)} Editar</button>
  <button class="budget-del-btn" data-trash="${esc(x.id)}" title="Segure para excluir">${iconSVG('trash', 15)}</button>`;

function trashBlock(list, label) {
  const gone = list.filter(x => x.deletedAt);
  return gone.length ? `<details class="trash"><summary>Excluídos (${gone.length})</summary>${gone.map(x => `
    <div class="fin-row"><div class="fin-info"><div class="fin-name">${esc(label(x))}</div><div class="fin-desc">Excluído em ${fmtDate(x.deletedAt.slice(0, 10))}</div></div>
    <div class="fin-acts"><button class="ac-btn" data-restore="${esc(x.id)}">Restaurar</button></div></div>`).join('')}</details>` : '';
}

function bindTrash(body, name, data, list, redraw, after = () => {}) {
  const set = (id, value) => {
    const x = list.find(i => i.id === id);
    if (value) x.deletedAt = value; else delete x.deletedAt;
    after(x);
    if (!saveClinical(name, data)) return;
    redraw();
    if (value) showToast('Movido para Excluídos.', 2800, { undo: () => {
      const fresh = getClinical(name);
      const item = [...fresh.procedures, ...fresh.exams, ...fresh.prescriptions].find(i => i.id === id);
      delete item.deletedAt;
      after(item);
      if (saveClinical(name, fresh)) openModal('patient', { name, tab: state.patientTab });
    } });
  };
  body.querySelectorAll('[data-trash]').forEach(b => holdToDelete(b, () => set(b.dataset.trash, isoNow())));
  body.querySelectorAll('[data-restore]').forEach(b => b.addEventListener('click', () => set(b.dataset.restore, null)));
}

// ── Procedimentos: salva sem finalizar; o valor entra ao finalizar ──
function renderProceduresTab(body, name, editing) {
  const data = getClinical(name);
  const cur = data.procedures.find(p => p.id === editing);
  body.innerHTML = `
    <div class="modal-body">
      <div class="form-group"><label>${cur ? 'Corrigindo procedimento' : 'Procedimento realizado'}</label>
        <input id="proc-desc" type="text" list="proc-list" placeholder="Ex: Restauração dente 36" value="${esc(cur?.desc || '')}">
        <datalist id="proc-list">${loadPriceTable().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></div>
      <div class="form-group"><label>Observações</label><textarea id="proc-notes" rows="2">${esc(cur?.notes || '')}</textarea></div>
      ${cur?.done ? `<div class="form-group"><label>Valor</label><input id="proc-edit-value" type="number" min="0" step="0.01" value="${esc(cur.value || '')}"></div>` : ''}
      <button class="btn btn-primary fin-export" id="proc-add">${cur ? 'Salvar correção' : 'Salvar sem finalizar'}</button>
      ${cur ? '<button class="btn btn-secondary fin-export" id="edit-cancel">Cancelar</button>' : ''}
      <div class="sec-title fin-sec">Registrados</div>
      ${live(data.procedures).length ? live(data.procedures).reverse().map(p => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name">${esc(p.desc)}</div><div class="fin-desc">${fmtDate(p.doneAt || p.date)}${p.notes ? ' · ' + esc(p.notes) : ''}${editedNote(p)}</div></div>
          <div class="fin-value">${p.done ? (money(p.value) ? fmtCurrency(money(p.value)) : 'Sem valor') : 'Em aberto'}</div>
          <div class="fin-acts">${p.done ? '' : `
            <input class="proc-value" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Valor" placeholder="Valor" value="${esc(findPriceTableEntry(p.desc)?.price ?? '')}">
            <button class="ac-btn ok" data-finish="${esc(p.id)}">Finalizar</button>`}${rowActions(p)}</div>
        </div>`).join('') : empty('Nenhum procedimento ainda.')}
      ${trashBlock(data.procedures, x => x.desc)}
    </div>`;
  const redraw = id => renderProceduresTab(body, name, id);
  body.querySelector('#proc-add').addEventListener('click', () => {
    const desc = body.querySelector('#proc-desc').value.trim();
    if (!desc) return showToast('Escreva o procedimento.');
    const notes = body.querySelector('#proc-notes').value.trim();
    if (cur) {
      editEntry(cur, { desc, notes, ...(cur.done ? { value: body.querySelector('#proc-edit-value').value } : {}) });
      syncBudget(name, cur);
    } else data.procedures.push({ id: uid(), desc, notes, date: today(), done: false });
    if (saveClinical(name, data)) redraw();
  });
  body.querySelector('#edit-cancel')?.addEventListener('click', () => redraw());
  body.querySelectorAll('[data-finish]').forEach(b => b.addEventListener('click', () => {
    finishProcedure(name, b.dataset.finish, b.parentElement.querySelector('.proc-value').value);
    celebrate();
    redraw();
  }));
  body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', () => { redraw(b.dataset.edit); body.querySelector('#proc-desc').focus(); }));
  bindTrash(body, name, data, data.procedures, redraw, p => syncBudget(name, p));
}

// ── Exames: pedido, feito, avaliado; e arquivos anexados ──
async function renderExamsTab(body, name, editing) {
  let files = [];
  try { files = (await allFiles()).filter(f => f.patient === name.toLowerCase()); }
  catch { showToast('Este navegador não deixou abrir os anexos.'); }
  if (state.patientTab !== 'exams') return;
  const data = getClinical(name);
  const cur = data.exams.find(e => e.id === editing);
  body.innerHTML = `
    <div class="modal-body">
      <div class="form-group"><label>${cur ? 'Corrigindo exame' : 'Exame solicitado'}</label><input id="exam-name" type="text" placeholder="Ex: Radiografia panorâmica" value="${esc(cur?.name || '')}"></div>
      <div class="form-row">
        <div class="form-group"><label>Data</label><input id="exam-date" type="date" value="${esc(cur?.date || today())}"></div>
        <div class="form-group"><label>Hora</label><input id="exam-time" type="time" value="${esc(cur?.time || '')}"></div>
      </div>
      <div class="form-group"><label>Resultado ou observação</label><textarea id="exam-result" rows="2">${esc(cur?.result || '')}</textarea></div>
      <button class="btn btn-primary fin-export" id="exam-add">${cur ? 'Salvar correção' : 'Registrar pedido'}</button>
      ${cur ? '<button class="btn btn-secondary fin-export" id="edit-cancel">Cancelar</button>' : ''}
      ${live(data.exams).reverse().map(e => `
        <div class="fin-row exam-row">
          <div class="fin-info"><div class="fin-name">${esc(e.name)}</div><div class="fin-desc">${fmtDate(e.date)}${e.time ? ' às ' + esc(e.time) : ''}${e.result ? ' · ' + esc(e.result) : ''}${editedNote(e)}</div></div>
          <select class="exam-status" data-id="${esc(e.id)}" aria-label="Situação">${Object.entries(EXAM_STATES).map(([k, v]) => `<option value="${k}"${examState(e) === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
          <div class="fin-acts">${rowActions(e)}</div>
        </div>`).join('')}
      ${trashBlock(data.exams, x => x.name)}
      <div class="sec-title fin-sec">Arquivos (PDF, JPG, PNG)</div>
      <label class="btn btn-secondary fin-export">Anexar arquivo<input id="exam-file" type="file" accept=".pdf,.jpg,.jpeg,.png" hidden></label>
      ${files.map(f => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name file-name">${esc(f.name)}</div><div class="fin-desc">${fmtDate(f.createdAt)}</div></div>
          <button class="budget-del-btn" data-del="${esc(f.id)}" title="Segure para apagar">${iconSVG('trash', 15)}</button>
          <div class="fin-acts"><button class="ac-btn" data-open="${esc(f.id)}">Abrir</button></div>
        </div>`).join('')}
    </div>`;
  const redraw = id => renderExamsTab(body, name, id);
  body.querySelector('#exam-add').addEventListener('click', () => {
    const fields = {
      name: body.querySelector('#exam-name').value.trim(),
      date: body.querySelector('#exam-date').value,
      time: body.querySelector('#exam-time').value,
      result: body.querySelector('#exam-result').value.trim(),
    };
    if (!fields.name || !fields.date) return showToast('Preencha o exame e a data.');
    if (cur) editEntry(cur, fields); else data.exams.push({ id: uid(), ...fields, status: 'requested' });
    if (saveClinical(name, data)) redraw();
  });
  body.querySelector('#edit-cancel')?.addEventListener('click', () => redraw());
  body.querySelectorAll('.exam-status').forEach(sel => sel.addEventListener('change', () => {
    const e = data.exams.find(x => x.id === sel.dataset.id);
    editEntry(e, { status: sel.value });
    delete e.done;
    if (saveClinical(name, data)) redraw();
  }));
  body.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', async () => { await redraw(b.dataset.edit); body.querySelector('#exam-name').focus(); }));
  bindTrash(body, name, data, data.exams, redraw);
  body.querySelector('#exam-file').addEventListener('change', async ev => {
    const file = ev.target.files[0];
    if (!file) return;
    if (!FILE_TYPES.includes(file.type)) return showToast('Use PDF, JPG ou PNG.');
    if (file.size > MAX_FILE) return showToast('Arquivo maior que 10 MB.');
    try {
      await fileStore('readwrite', s => s.put({ id: uid(), patient: name.toLowerCase(), name: file.name, type: file.type, createdAt: today(), blob: file }));
      navigator.storage?.persist?.();
      redraw();
    } catch { showToast('Não foi possível guardar o arquivo.', 4000); }
  });
  body.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    const url = URL.createObjectURL(files.find(f => f.id === b.dataset.open).blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }));
  body.querySelectorAll('[data-del]').forEach(b => holdToDelete(b, async () => {
    await fileStore('readwrite', s => s.delete(b.dataset.del));
    redraw();
  }));
}

// ── O que conferir no próximo atendimento ──
function pendingList(name) {
  const data = getClinical(name), rec = getPatientRecord(name), out = [];
  if (rec.allergies) out.push(['record', 'Alergia', rec.allergies, true]);
  if (rec.nextVisit) out.push(['record', 'Recado', rec.nextVisit]);
  live(data.exams).filter(e => examState(e) !== 'reviewed').forEach(e =>
    out.push(['exams', examState(e) === 'done' ? 'Exame para avaliar' : 'Exame pedido', `${e.name} · ${fmtDate(e.date)}`]));
  live(data.procedures).filter(p => !p.done).forEach(p => out.push(['procedures', 'Em aberto', p.desc]));
  Object.entries(data.teeth).filter(([, t]) => t.state === 'treat' || t.state === 'caries').forEach(([n, t]) =>
    out.push(['teeth', `Dente ${n}`, [TOOTH_STATES[t.state], t.note].filter(Boolean).join(' · ')]));
  return out;
}

function paintPending(container, name) {
  const list = pendingList(name);
  if (!container || !list.length) return;
  container.insertAdjacentHTML('afterbegin', `<div class="pending"><div class="sec-title">Ver neste atendimento</div>${list.map(([tab, label, text, alert]) =>
    `<button class="pending-item${alert ? ' alert' : ''}" data-go="${tab}"><strong>${esc(label)}</strong><span>${esc(text)}</span></button>`).join('')}</div>`);
  container.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => openModal('patient', { name, tab: b.dataset.go })));
}

// ── Receita: imprime ou salva em PDF, com espaço para assinar ──
function printPrescription(name, rx) {
  let area = document.getElementById('print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
  area.innerHTML = `
    <header><h1>Anderson Vale</h1><p>Cirurgião-Dentista · CRO-PI 006903</p></header>
    <h2>Receituário</h2>
    <p><strong>Paciente:</strong> ${esc(name)}</p>
    <div class="rx-text">${esc(rx.text)}</div>
    <footer><p>Data: ${fmtDate(rx.date)}</p><div class="rx-sign">Assinatura e carimbo</div></footer>`;
  window.print();
}

function renderPrescriptionTab(body, name) {
  const data = getClinical(name);
  const allergies = getPatientRecord(name).allergies;
  body.innerHTML = `
    <div class="modal-body">
      ${allergies ? `<div class="ac-alert">Alergia: ${esc(allergies)}</div>` : ''}
      <div class="form-group"><label>Receita</label><textarea id="rx-text" rows="8" placeholder="Medicamento, dose, de quanto em quanto tempo e por quantos dias"></textarea></div>
      <button class="btn btn-primary fin-export" id="rx-print">Salvar e gerar PDF</button>
      <div class="fin-note">Na tela que abrir, escolha "Salvar como PDF". Assine antes de entregar.</div>
      ${live(data.prescriptions).length ? '<div class="sec-title fin-sec">Anteriores</div>' : ''}
      ${live(data.prescriptions).reverse().map(r => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name">${fmtDate(r.date)}</div><div class="fin-desc">${esc(r.text.slice(0, 80))}</div></div>
          <div class="fin-acts"><button class="ac-btn" data-rx="${esc(r.id)}">Abrir PDF</button>
            <button class="ac-btn" data-copy="${esc(r.id)}">Usar de novo</button>
            <button class="budget-del-btn" data-trash="${esc(r.id)}" title="Segure para excluir">${iconSVG('trash', 15)}</button></div>
        </div>`).join('')}
      ${trashBlock(data.prescriptions, x => x.text.slice(0, 40))}
    </div>`;
  body.querySelector('#rx-print').addEventListener('click', () => {
    const text = body.querySelector('#rx-text').value.trim();
    if (!text) return showToast('Escreva a receita.');
    const rx = { id: uid(), date: today(), text };
    data.prescriptions.push(rx);
    if (!saveClinical(name, data)) return;
    renderPrescriptionTab(body, name);
    printPrescription(name, rx);
  });
  body.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => {
    body.querySelector('#rx-text').value = data.prescriptions.find(r => r.id === b.dataset.copy).text;
    body.querySelector('#rx-text').focus();
  }));
  bindTrash(body, name, data, data.prescriptions, () => renderPrescriptionTab(body, name));
  body.querySelectorAll('[data-rx]').forEach(b => b.addEventListener('click', () =>
    printPrescription(name, data.prescriptions.find(r => r.id === b.dataset.rx))));
}

// Exames marcados para o dia aparecem na tela Hoje.
function examsOfDay(date) {
  return Object.values(loadClinical()).flatMap(c => live(c.exams || []).filter(e => e.date === date && examState(e) === 'requested').map(e => ({ ...e, patient: c.name })));
}
