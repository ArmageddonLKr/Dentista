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

// ── Dentes: ele digita, sem escolher em lista. O mapa fica como atalho ──
function toothState(text) {
  const t = text.toLowerCase();
  if (/c[aá]rie/.test(t)) return 'caries';
  if (/restaurad/.test(t)) return 'filled';
  if (/ausente|extra[ií]d|perdid/.test(t)) return 'missing';
  if (/coroa/.test(t)) return 'crown';
  if (/canal feito|canal tratado/.test(t)) return 'root';
  return 'treat';
}
const toothText = t => t.note || (t.state === 'ok' ? '' : TOOTH_STATES[t.state]);

renderTeethTab = function (body, name) {
  const data = getClinical(name);
  const draw = () => {
    const marked = Object.entries(data.teeth);
    body.innerHTML = `
      <div class="modal-body">
        <div class="form-group"><label>Dente</label><input id="tooth-name" type="text" placeholder="Ex: 36 ou siso inferior" autocomplete="off"></div>
        <div class="form-group"><label>O que tem</label><input id="tooth-note" type="text" placeholder="Ex: cárie, fratura, precisa de canal" autocomplete="off"></div>
        <button class="btn btn-primary fin-export" id="tooth-save">Salvar dente</button>
        ${marked.map(([n, t]) => `<div class="fin-row"><div class="fin-info"><div class="fin-name">Dente ${esc(n)}</div><div class="fin-desc">${esc(toothText(t))}</div></div>
          <div class="fin-acts"><button class="ac-btn" data-fill="${esc(n)}">Corrigir</button></div></div>`).join('')}
        <div class="fin-note">Se preferir, toque no mapa para preencher o número. Para apagar um dente, deixe "O que tem" vazio e salve.</div>
        ${ARCHES.map(([label, teeth]) => `<div class="tooth-label">${label}</div><div class="tooth-row">${teeth.map(n =>
          `<button class="tooth t-${esc(data.teeth[n]?.state || 'ok')}" data-tooth="${n}" aria-label="Dente ${n}">${n}</button>`).join('')}</div>`).join('')}
      </div>`;
    const nameField = body.querySelector('#tooth-name'), noteField = body.querySelector('#tooth-note');
    const fill = n => {
      nameField.value = n;
      noteField.value = data.teeth[n] ? toothText(data.teeth[n]) : '';
      noteField.focus();
    };
    body.querySelectorAll('[data-tooth], [data-fill]').forEach(b => b.addEventListener('click', () => fill(b.dataset.tooth || b.dataset.fill)));
    const save = () => {
      const key = nameField.value.trim().replace(/^dente\s+/i, '').toLowerCase();
      const note = noteField.value.trim();
      if (!key) return showToast('Escreva qual é o dente.');
      if (note) data.teeth[key] = { state: toothState(note), note };
      else delete data.teeth[key];
      if (!saveClinical(name, data)) return;
      showToast(note ? `Dente ${key} salvo.` : `Dente ${key} apagado.`);
      draw();
    };
    body.querySelector('#tooth-save').addEventListener('click', save);
    [nameField, noteField].forEach(f => f.addEventListener('keydown', e => { if (e.key === 'Enter') save(); }));
  };
  draw();
};

// ── Proteção do que já está salvo no aparelho ──
const KEEP_KEYS = ['av_appointments', 'av_patient_records', 'av_patient_budgets', 'av_price_table'];
// Cópia única, feita antes de a versão nova mexer em qualquer coisa
if (!localStorage.getItem('av_copia_antes_v22')) {
  try { localStorage.setItem('av_copia_antes_v22', JSON.stringify(Object.fromEntries(KEEP_KEYS.map(k => [k, localStorage.getItem(k)])))); } catch {}
}
// Consulta que a sincronização tirar da tela fica guardada em av_resgate
const syncBeforeRescue = syncFromCloud;
syncFromCloud = async function (options) {
  const before = [...state.appointments];
  await syncBeforeRescue(options);
  const now = new Set(state.appointments.map(a => a.id)), deleted = new Set(loadDeleted());
  const gone = before.filter(a => !now.has(a.id) && !deleted.has(a.id));
  if (!gone.length) return;
  try {
    const kept = JSON.parse(localStorage.getItem('av_resgate') || '[]').filter(a => !gone.some(g => g.id === a.id));
    localStorage.setItem('av_resgate', JSON.stringify([...kept, ...gone].slice(-500)));
  } catch {}
};

// ── MENU: tudo num lugar só, com a explicação escrita (no celular não existe "passar o mouse") ──
const HUB = [
  ['Dia a dia', [
    ['today', 'calendar', 'Hoje', 'Quem você atende hoje', 'Abre a agenda do dia, com o botão Atender em cada paciente.'],
    ['week', 'calendar-empty', 'Semana', 'A semana inteira', 'Mostra os atendimentos dia por dia, para se organizar.'],
    ['month', 'grid', 'Calendário', 'O mês de uma vez', 'Toque em um dia para ver ou marcar consultas.'],
  ]],
  ['Pacientes', [
    ['patients', 'users', 'Pacientes', 'Buscar e abrir a ficha', 'Procure pelo nome ou registro e veja exames, dentes e receitas.'],
    ['records', 'file-text', 'Prontuário', 'Alergias e anotações', 'Lista quem tem alergia, medicação ou recado anotado.'],
    ['history', 'clock', 'Histórico', 'O que já foi feito', 'Todos os atendimentos anteriores, de todos os pacientes.'],
  ]],
  ['Dinheiro', [
    ['finance', 'dollar-sign', 'Financeiro', 'O que entrou e o que falta', 'Totais do mês e valores ainda a receber.'],
    ['budgets', 'edit', 'Orçamentos', 'Valores por paciente', 'Monte e acompanhe o orçamento de cada um.'],
    ['prices', 'tag', 'Meus preços', 'Um valor para cada procedimento', 'Cadastre uma vez e lance no orçamento com um toque.'],
  ]],
  ['Aplicativo', [
    ['settings', 'settings', 'Configurações', 'Tema, avisos e cópia', 'Troque a cor, o tamanho da letra e faça a cópia de segurança.'],
  ]],
];
const BIG_KEY = 'av_bigtext';
const applyBig = () => document.documentElement.classList.toggle('big-text', localStorage.getItem(BIG_KEY) === '1');
applyBig();

renderMore = function (wrap) {
  let i = 0;
  wrap.innerHTML = `
    <div class="today-title hub-title">Menu</div>
    <button type="button" class="hub-size" aria-pressed="${localStorage.getItem(BIG_KEY) === '1'}"><b>A+</b> Letra maior</button>
    ${HUB.map(([group, items]) => `<section class="hub-group"><h2>${group}</h2><div class="hub-grid">
      ${items.map(([view, icon, name, short, tip]) => `<button type="button" class="hub-card" data-go="${view}" style="--i:${i++}">
        <span class="hub-ico">${iconSVG(icon, 22)}</span><span class="hub-name">${name}</span>
        <span class="hub-short">${short}</span><span class="hub-tip">${tip}</span></button>`).join('')}
    </div></section>`).join('')}`;
  wrap.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.go)));
  wrap.querySelector('.hub-size').addEventListener('click', e => {
    localStorage.setItem(BIG_KEY, localStorage.getItem(BIG_KEY) === '1' ? '0' : '1');
    applyBig();
    e.currentTarget.setAttribute('aria-pressed', localStorage.getItem(BIG_KEY) === '1');
  });
};

document.getElementById('btn-find')?.addEventListener('click', () => {
  switchView('patients');
  setTimeout(() => document.getElementById('pat-search-inp')?.focus(), 350);
});

// ── Card da consulta: Atender à vista, o resto em "Opções" ──
const cardsBeforeOptions = bindApptCards;
bindApptCards = function (wrap) {
  cardsBeforeOptions(wrap);
  wrap.querySelectorAll('.appt-card .ac-actions').forEach(actions => {
    if (actions.querySelector('.ac-more')) return;
    actions.insertAdjacentHTML('beforeend', '<button type="button" class="ac-btn ac-more" aria-expanded="false">⋯ Opções</button>');
    actions.lastElementChild.addEventListener('click', e => {
      e.stopPropagation();
      e.currentTarget.setAttribute('aria-expanded', actions.classList.toggle('open'));
    });
  });
};
