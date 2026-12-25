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

// ── Procedimentos: salva sem finalizar; o valor entra ao finalizar ──
function finishProcedure(name, id, value) {
  const data = getClinical(name);
  const p = data.procedures.find(x => x.id === id);
  if (!p || p.done) return;
  p.done = true; p.value = value; p.doneAt = today();
  if (!saveClinical(name, data)) return;
  if (money(value) > 0) {
    const items = getPatientBudget(name).items || [];
    items.push({ id: uid(), desc: p.desc, value, status: 'approved' });
    savePatientBudget(name, { items });
  }
}

function renderProceduresTab(body, name) {
  const data = getClinical(name);
  body.innerHTML = `
    <div class="modal-body">
      <div class="form-group"><label>Procedimento realizado</label>
        <input id="proc-desc" type="text" list="proc-list" placeholder="Ex: Restauração dente 36">
        <datalist id="proc-list">${loadPriceTable().map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></div>
      <div class="form-group"><label>Observações</label><textarea id="proc-notes" rows="2"></textarea></div>
      <button class="btn btn-primary fin-export" id="proc-add">Salvar sem finalizar</button>
      <div class="sec-title fin-sec">Registrados</div>
      ${data.procedures.length ? [...data.procedures].reverse().map(p => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name">${esc(p.desc)}</div><div class="fin-desc">${fmtDate(p.doneAt || p.date)}${p.notes ? ' · ' + esc(p.notes) : ''}</div></div>
          <div class="fin-value">${p.done ? (money(p.value) ? fmtCurrency(money(p.value)) : 'Sem valor') : 'Em aberto'}</div>
          <div class="fin-acts">${p.done ? '' : `
            <input class="proc-value" type="number" min="0" step="0.01" inputmode="decimal" aria-label="Valor" placeholder="Valor" value="${esc(findPriceTableEntry(p.desc)?.price ?? '')}">
            <button class="ac-btn ok" data-finish="${esc(p.id)}">Finalizar</button>`}</div>
        </div>`).join('') : empty('Nenhum procedimento ainda.')}
    </div>`;
  body.querySelector('#proc-add').addEventListener('click', () => {
    const desc = body.querySelector('#proc-desc').value.trim();
    if (!desc) return showToast('Escreva o procedimento.');
    data.procedures.push({ id: uid(), desc, notes: body.querySelector('#proc-notes').value.trim(), date: today(), done: false });
    if (saveClinical(name, data)) renderProceduresTab(body, name);
  });
  body.querySelectorAll('[data-finish]').forEach(b => b.addEventListener('click', () => {
    finishProcedure(name, b.dataset.finish, b.parentElement.querySelector('.proc-value').value);
    celebrate();
    renderProceduresTab(body, name);
  }));
}

// ── Exames: pedido com data e hora, e arquivos anexados ──
async function renderExamsTab(body, name) {
  const data = getClinical(name);
  let files = [];
  try { files = (await allFiles()).filter(f => f.patient === name.toLowerCase()); }
  catch { showToast('Este navegador não deixou abrir os anexos.'); }
  if (state.patientTab !== 'exams') return;
  body.innerHTML = `
    <div class="modal-body">
      <div class="form-group"><label>Exame solicitado</label><input id="exam-name" type="text" placeholder="Ex: Radiografia panorâmica"></div>
      <div class="form-row">
        <div class="form-group"><label>Data</label><input id="exam-date" type="date" value="${today()}"></div>
        <div class="form-group"><label>Hora</label><input id="exam-time" type="time"></div>
      </div>
      <button class="btn btn-primary fin-export" id="exam-add">Registrar pedido</button>
      ${[...data.exams].reverse().map(e => `
        <div class="fin-row exam-row">
          <div class="fin-info"><div class="fin-name">${esc(e.name)}</div><div class="fin-desc">${fmtDate(e.date)}${e.time ? ' às ' + esc(e.time) : ''}</div></div>
          <div class="fin-value">${e.done ? 'Feito' : 'Pendente'}</div>
          <div class="fin-acts">${e.done ? '' : `<button class="ac-btn ok" data-exam="${esc(e.id)}">Marcar como feito</button>`}</div>
        </div>`).join('')}
      <div class="sec-title fin-sec">Arquivos (PDF, JPG, PNG)</div>
      <label class="btn btn-secondary fin-export">Anexar arquivo<input id="exam-file" type="file" accept=".pdf,.jpg,.jpeg,.png" hidden></label>
      ${files.map(f => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name file-name">${esc(f.name)}</div><div class="fin-desc">${fmtDate(f.createdAt)}</div></div>
          <button class="budget-del-btn" data-del="${esc(f.id)}" title="Segure para apagar">${iconSVG('trash', 15)}</button>
          <div class="fin-acts"><button class="ac-btn" data-open="${esc(f.id)}">Abrir</button></div>
        </div>`).join('')}
    </div>`;
  body.querySelector('#exam-add').addEventListener('click', () => {
    const exam = body.querySelector('#exam-name').value.trim();
    const date = body.querySelector('#exam-date').value;
    if (!exam || !date) return showToast('Preencha o exame e a data.');
    data.exams.push({ id: uid(), name: exam, date, time: body.querySelector('#exam-time').value, done: false });
    if (saveClinical(name, data)) renderExamsTab(body, name);
  });
  body.querySelectorAll('[data-exam]').forEach(b => b.addEventListener('click', () => {
    data.exams.find(e => e.id === b.dataset.exam).done = true;
    if (saveClinical(name, data)) renderExamsTab(body, name);
  }));
  body.querySelector('#exam-file').addEventListener('change', async ev => {
    const file = ev.target.files[0];
    if (!file) return;
    if (!FILE_TYPES.includes(file.type)) return showToast('Use PDF, JPG ou PNG.');
    if (file.size > MAX_FILE) return showToast('Arquivo maior que 10 MB.');
    try {
      await fileStore('readwrite', s => s.put({ id: uid(), patient: name.toLowerCase(), name: file.name, type: file.type, createdAt: today(), blob: file }));
      navigator.storage?.persist?.();
      renderExamsTab(body, name);
    } catch { showToast('Não foi possível guardar o arquivo.', 4000); }
  });
  body.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => {
    const url = URL.createObjectURL(files.find(f => f.id === b.dataset.open).blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }));
  body.querySelectorAll('[data-del]').forEach(b => holdToDelete(b, async () => {
    await fileStore('readwrite', s => s.delete(b.dataset.del));
    renderExamsTab(body, name);
  }));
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
      ${data.prescriptions.length ? '<div class="sec-title fin-sec">Anteriores</div>' : ''}
      ${[...data.prescriptions].reverse().map(r => `
        <div class="fin-row">
          <div class="fin-info"><div class="fin-name">${fmtDate(r.date)}</div><div class="fin-desc">${esc(r.text.slice(0, 80))}</div></div>
          <div class="fin-acts"><button class="ac-btn" data-rx="${esc(r.id)}">Abrir PDF</button></div>
        </div>`).join('')}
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
  body.querySelectorAll('[data-rx]').forEach(b => b.addEventListener('click', () =>
    printPrescription(name, data.prescriptions.find(r => r.id === b.dataset.rx))));
}

// Exames marcados para o dia aparecem na tela Hoje.
function examsOfDay(date) {
  return Object.values(loadClinical()).flatMap(c => (c.exams || []).filter(e => e.date === date && !e.done).map(e => ({ ...e, patient: c.name })));
}
