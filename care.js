/* Anamnese, número de registro, retorno, plano de tratamento e documentos. Tudo salvo neste aparelho. */
'use strict';

const ANAMNESE = {
  pressure: 'Pressão alta', diabetes: 'Diabetes', heart: 'Problema no coração', blood: 'Usa anticoagulante',
  bleeding: 'Sangramento fácil', anesthesia: 'Reação a anestesia', hepatitis: 'Hepatite', hiv: 'HIV',
  tb: 'Tuberculose', asthma: 'Asma', epilepsy: 'Epilepsia', pregnant: 'Gestante', smoker: 'Fuma',
};
const anamneseYes = rec => Object.keys(ANAMNESE).filter(k => rec.anamnese?.[k]).map(k => ANAMNESE[k]);

const plainSaveRecord = savePatientRecord;
savePatientRecord = function (name, fields) {
  const extra = {};
  if (document.getElementById('rec-reg')) {
    extra.regNumber = document.getElementById('rec-reg').value.trim();
    extra.returnDate = document.getElementById('rec-return').value;
    extra.anamnese = Object.fromEntries([...document.querySelectorAll('[data-anam]')].map(c => [c.dataset.anam, c.checked]));
  }
  plainSaveRecord(name, { ...getPatientRecord(name), ...fields, ...extra });
};

const plainRecordTab = renderPatientRecordTab;
renderPatientRecordTab = function (body, name) {
  plainRecordTab(body, name);
  const rec = getPatientRecord(name);
  body.querySelector('.record-updated').insertAdjacentHTML('afterend', `
    <div class="form-group"><label>Número de registro</label><input id="rec-reg" type="text" inputmode="numeric" value="${esc(rec.regNumber || '')}"></div>
    <div class="form-group"><label>Anamnese: marque o que for "sim"</label><div class="anam">${Object.entries(ANAMNESE).map(([k, v]) =>
      `<label><input type="checkbox" data-anam="${k}"${rec.anamnese?.[k] ? ' checked' : ''}> ${v}</label>`).join('')}</div></div>
    <div class="form-group"><label>Voltar em</label><input id="rec-return" type="date" value="${esc(rec.returnDate || '')}">
      <div class="anam-quick">${[7, 15, 30, 180].map(n => `<button type="button" class="ac-btn" data-days="${n}">${n === 180 ? '6 meses' : n + ' dias'}</button>`).join('')}</div></div>`);
  body.querySelectorAll('[data-days]').forEach(b => b.addEventListener('click', () => {
    const f = body.querySelector('#rec-return');
    f.value = dateKey(addDays(new Date(), Number(b.dataset.days)));
    f.dispatchEvent(new Event('change', { bubbles: true }));
  }));
};

const plainPending = pendingList;
pendingList = function (name) {
  const rec = getPatientRecord(name), out = plainPending(name), yes = anamneseYes(rec);
  if (yes.length) out.unshift(['record', 'Atenção', yes.join(', '), true]);
  if (rec.returnDate) out.push(['record', 'Retorno', fmtDate(rec.returnDate)]);
  return out;
};

const matchPatient = (name, q) => name.toLowerCase().includes(q) || (getPatientRecord(name).regNumber || '').toLowerCase().includes(q);
const plainSummary = visitSummary;
visitSummary = function (name) {
  const reg = getPatientRecord(name).regNumber;
  return (reg ? `Reg. ${esc(reg)} · ` : '') + plainSummary(name);
};

// Retorno vencendo sem consulta marcada entra no sino
const plainNotices = noticeList;
noticeList = function () {
  const out = plainNotices(), limit = dateKey(addDays(new Date(), 3)), t = today();
  uniquePatients().forEach(p => {
    const { returnDate } = getPatientRecord(p.name);
    if (!returnDate || returnDate > limit) return;
    if (state.appointments.some(a => a.patientName.toLowerCase() === p.name.toLowerCase() && a.date >= t && a.status !== 'cancelled')) return;
    out.push({ icon: 'calendar-plus', title: `Marcar retorno: ${p.name}`, text: `Previsto para ${fmtDate(returnDate)}`, go: () => openModal('add', { patientName: p.name, patientPhone: p.phone }) });
  });
  return out;
};

const plainClinical = getClinical;
getClinical = function (name) {
  return { ...plainClinical(name), docs: loadClinical()[name.toLowerCase()]?.docs || [] };
};

function printDoc(title, name, text, signs) {
  let area = document.getElementById('print-area');
  if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
  const reg = getPatientRecord(name).regNumber;
  area.innerHTML = `
    <header><h1>Anderson Vale</h1><p>Cirurgião-Dentista · CRO-PI 006903</p></header>
    <h2>${esc(title)}</h2>
    <p><strong>Paciente:</strong> ${esc(name)}${reg ? ` · Registro ${esc(reg)}` : ''}</p>
    <div class="rx-text">${esc(text)}</div>
    <footer><p>Data: ${fmtDate(today())}</p>${signs.map(s => `<div class="rx-sign">${s}</div>`).join('')}</footer>`;
  window.print();
}

// ── Plano de tratamento: o que está em aberto, mais os dentes marcados ──
function renderPlanTab(body, name) {
  const data = getClinical(name);
  const open = live(data.procedures).filter(p => !p.done);
  const price = p => money(findPriceTableEntry(p.desc)?.price);
  const total = open.reduce((s, p) => s + price(p), 0);
  const missing = Object.entries(data.teeth).filter(([n, t]) => (t.state === 'treat' || t.state === 'caries') && !open.some(p => p.desc.startsWith(`Dente ${n}:`)));
  body.innerHTML = `
    <div class="modal-body">
      ${missing.length ? `<button class="btn btn-secondary fin-export" id="plan-teeth">Trazer ${missing.length} dente(s) marcado(s)</button>` : ''}
      ${open.length ? open.map((p, i) => `<div class="fin-row"><div class="fin-info"><div class="fin-name">${i + 1}. ${esc(p.desc)}</div><div class="fin-desc">${esc(p.notes || '')}</div></div><div class="fin-value">${price(p) ? fmtCurrency(price(p)) : ''}</div></div>`).join('')
        : empty('Nada em aberto. Marque dentes ou salve um procedimento sem finalizar.')}
      ${total ? `<div class="fin-note">Estimativa pela tabela de preços: ${fmtCurrency(total)}</div>` : ''}
      ${open.length ? '<button class="btn btn-primary fin-export" id="plan-print">Gerar PDF do plano</button>' : ''}
      <div class="fin-note">Para concluir um item, use a aba Procedimentos.</div>
    </div>`;
  body.querySelector('#plan-teeth')?.addEventListener('click', () => {
    missing.forEach(([n, t]) => data.procedures.push({ id: uid(), desc: `Dente ${n}: ${t.note || TOOTH_STATES[t.state]}`, notes: '', date: today(), done: false }));
    if (saveClinical(name, data)) renderPlanTab(body, name);
  });
  body.querySelector('#plan-print')?.addEventListener('click', () => printDoc('Plano de tratamento', name,
    open.map((p, i) => `${i + 1}. ${p.desc}${price(p) ? ' — ' + fmtCurrency(price(p)) : ''}`).join('\n') + (total ? `\n\nEstimativa: ${fmtCurrency(total)}` : ''),
    ['Assinatura do profissional', 'Assinatura do paciente']));
}

// ── Atestado e termo de consentimento ──
function renderDocsTab(body, name) {
  const data = getClinical(name);
  const atestado = days => `Atesto, para os devidos fins, que ${name} esteve em atendimento odontológico nesta data (${fmtDate(today())}) e necessita de ${days} dia(s) de afastamento de suas atividades.`;
  const termo = proc => `Declaro que fui informado(a), em linguagem clara, sobre o procedimento "${proc || '________'}", seus objetivos, riscos, alternativas e cuidados posteriores. Tive a oportunidade de tirar dúvidas e autorizo a sua realização. Sei que posso retirar este consentimento antes do início.`;
  body.innerHTML = `
    <div class="modal-body">
      <div class="sec-title">Atestado</div>
      <div class="form-group"><label>Dias de afastamento</label><input id="doc-days" type="number" min="1" max="90" value="1"></div>
      <div class="form-group"><textarea id="doc-at-text" rows="4" aria-label="Texto do atestado">${esc(atestado(1))}</textarea></div>
      <button class="btn btn-primary fin-export" id="doc-atestado">Salvar e gerar PDF</button>
      <div class="sec-title fin-sec">Termo de consentimento</div>
      <div class="form-group"><label>Procedimento</label><input id="doc-proc" type="text" placeholder="Ex: Extração do dente 38"></div>
      <div class="form-group"><textarea id="doc-tc-text" rows="5" aria-label="Texto do termo">${esc(termo(''))}</textarea></div>
      <button class="btn btn-primary fin-export" id="doc-tcle">Salvar e gerar PDF</button>
      <div class="fin-note">Os textos são um modelo: revise antes de assinar.</div>
      ${data.docs.length ? '<div class="sec-title fin-sec">Anteriores</div>' : ''}
      ${[...data.docs].reverse().map(d => `<div class="fin-row"><div class="fin-info"><div class="fin-name">${esc(d.title)}</div><div class="fin-desc">${fmtDate(d.date)}</div></div><div class="fin-acts"><button class="ac-btn" data-doc="${esc(d.id)}">Abrir PDF</button></div></div>`).join('')}
    </div>`;
  const signs = t => t === 'Atestado odontológico' ? ['Assinatura e carimbo'] : ['Assinatura do paciente', 'Assinatura do profissional'];
  const issue = (title, text) => {
    if (!text.trim()) return showToast('Escreva o texto.');
    data.docs.push({ id: uid(), title, date: today(), text });
    if (!saveClinical(name, data)) return;
    renderDocsTab(body, name);
    printDoc(title, name, text, signs(title));
  };
  body.querySelector('#doc-days').addEventListener('input', e => { body.querySelector('#doc-at-text').value = atestado(e.target.value || 1); });
  body.querySelector('#doc-proc').addEventListener('input', e => { body.querySelector('#doc-tc-text').value = termo(e.target.value.trim()); });
  body.querySelector('#doc-atestado').addEventListener('click', () => issue('Atestado odontológico', body.querySelector('#doc-at-text').value));
  body.querySelector('#doc-tcle').addEventListener('click', () => issue('Termo de consentimento', body.querySelector('#doc-tc-text').value));
  body.querySelectorAll('[data-doc]').forEach(b => b.addEventListener('click', () => {
    const d = data.docs.find(x => x.id === b.dataset.doc);
    printDoc(d.title, name, d.text, signs(d.title));
  }));
}
