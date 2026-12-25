/* Aprender: o app explica a si mesmo. "Me mostra" acende o botão; quem toca é ele. */
'use strict';

// ── Corrigir o nome de um paciente leva a ficha junto ──
const renameKeys = [RECORDS_KEY, BUDGETS_KEY, CLINICAL_KEY];
const readMap = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const saveBeforeRename = saveAppt;
saveAppt = function (data) {
  const before = data.id ? getApptById(data.id)?.patientName : null;
  const result = saveBeforeRename(data);
  const after = data.patientName;
  if (!before || !after || before.toLowerCase() === after.toLowerCase()) return result;
  const from = before.toLowerCase(), to = after.toLowerCase();
  const others = state.appointments.filter(a => a.id !== data.id && a.patientName?.toLowerCase() === from);
  if (renameKeys.every(k => !readMap(k)[from]) && !others.length) return result;
  if (renameKeys.some(k => readMap(k)[to])) {
    showToast(`Já existe ficha em "${after}". As fichas não foram juntadas.`, 6000);
    return result;
  }
  if (!confirm(`É o mesmo paciente, só corrigindo o nome?\n\nOK: "${before}" vira "${after}" em tudo.\nCancelar: é outra pessoa.`)) return result;
  renameKeys.forEach(k => {
    const all = readMap(k);
    if (!all[from]) return;
    all[to] = all[from]; delete all[from];
    try { localStorage.setItem(k, JSON.stringify(all)); } catch { showToast('Não foi possível mover a ficha.', 4000); }
  });
  others.forEach(a => saveBeforeRename({ ...a, patientName: after }));
  return result;
};

// ── Os guias ──
const step = (t, s, v) => ({ t, s, v });
const PAT = step('Toque no nome do paciente para abrir a ficha.', '.pat-item', 'patients');
const group = n => `[data-group="${n}"]`;
const tabSel = t => `.pat-tab[data-tab="${t}"]`;
const GUIDES = [
  ['Começar o dia', [
    ['Marcar uma consulta', [step('Toque no botão + para marcar.', '#fab-add', 'today'), step('Escreva o nome completo do paciente. Use sempre o mesmo nome, é por ele que o app junta a ficha.', '#f-patient'), step('Escolha o dia e a hora.', '#f-date'), step('Escreva o procedimento e toque em Salvar.', '#modal-save-btn')]],
    ['Atender um paciente', [step('No paciente do dia, toque em Atender. Se não houver ninguém hoje, marque uma consulta primeiro.', '.ac-btn.attend', 'today'), step('Escreva o que foi feito.', '#att-desc'), step('Se cobrou, confira o valor.', '#att-value'), step('Acabou? Finalizar. Vai continuar depois? Salvar e continuar depois.', '#att-done')]],
    ['Confirmar, editar ou cancelar', [step('No card do paciente, toque em Opções.', '.ac-more', 'today'), step('Aqui ficam Ver, Editar, Confirmar e Cancelar. Para concluir, use o botão Atender.', '.ac-actions.open')]],
    ['Ver a semana ou o mês', [step('Aqui aparece a semana, dia por dia.', '.view-wrap', 'week'), step('No calendário, toque em um dia para ver as consultas.', '.view-wrap', 'month')]],
  ]],
  ['A ficha do paciente', [
    ['Achar um paciente', [step('Toque na lupa, lá em cima.', '#btn-find'), step('Digite o nome ou o número de registro.', '#pat-search-inp', 'patients'), PAT]],
    ['Anotar alergia e saúde', [PAT, step('Toque em Clínico.', group(1)), step('Em Prontuário, escreva alergias e remédios, marque as perguntas de saúde e salve.', tabSel('record'))]],
    ['Anotar um dente', [PAT, step('Toque em Clínico.', group(1)), step('Toque em Dentes.', tabSel('teeth')), step('Escreva qual é o dente.', '#tooth-name'), step('Escreva o que ele tem e toque em Salvar dente.', '#tooth-save')]],
    ['Pedir e anexar exames', [PAT, step('Toque em Clínico.', group(1)), step('Toque em Exames.', tabSel('exams')), step('Escreva o nome do exame e, se quiser, dia e hora.', '#exam-name'), step('Aqui você anexa a foto ou o PDF.', 'label:has(#exam-file)'), step('Toque para salvar o exame.', '#exam-add')]],
    ['Deixar um procedimento para depois', [PAT, step('Toque em Tratamento.', group(2)), step('Toque em Procedimentos.', tabSel('procedures')), step('Escreva o que falta fazer e adicione. Depois é só tocar em Finalizar.', '#proc-add'), step('Em Plano você vê o tratamento inteiro e gera o PDF.', tabSel('plan'))]],
    ['Fazer uma receita', [PAT, step('Toque em Documentos.', group(3)), step('Escreva a receita.', '#rx-text'), step('Gere o PDF para imprimir ou enviar. Assine antes de entregar.', '#rx-print')]],
    ['Atestado e termo', [PAT, step('Toque em Documentos.', group(3)), step('Toque em Documentos, na segunda fileira.', tabSel('docs')), step('Confira o texto do atestado antes de gerar.', '#doc-atestado'), step('O termo de consentimento fica aqui.', '#doc-tcle')]],
  ]],
  ['Dinheiro', [
    ['Cadastrar meus preços', [step('Toque em adicionar.', '#price-table-add', 'prices'), step('Escreva o procedimento com o nome que você usa.', '.price-table-item:last-child .pt-name'), step('Coloque o valor. Salva sozinho.', '.price-table-item:last-child .pt-price')]],
    ['Fazer um orçamento', [PAT, step('Toque em Tratamento.', group(2)), step('Toque em Orçamento.', tabSel('budget')), step('Toque num preço pronto para lançar. Se preferir, adicione um item e digite.', '.price-chips, #budget-add')]],
    ['Ver o que entrou e o que falta', [step('Aqui ficam os totais do mês.', '.view-wrap', 'finance'), step('Quando receber, toque em Recebi ao lado do valor. O botão só aparece se houver valor a receber.', '[data-paid]')]],
  ]],
  ['Cuidar do app', [
    ['Fazer a cópia de segurança (importante)', [step('Toque em Exportar e guarde o arquivo fora do celular, por exemplo no e-mail. Faça toda semana: prontuários e exames só existem neste aparelho.', '#export-btn', 'settings')]],
    ['Recuperar uma cópia', [step('Toque em Importar e escolha o arquivo av-agenda. Ele junta com o que já existe.', '#import-btn', 'settings')]],
    ['Aumentar a letra', [step('Toque em A+ Letra maior.', '.hub-size', 'more')]],
    ['Trocar a cor e ligar os avisos', [step('Escolha o tema que preferir.', '#theme-picker', 'settings'), step('Ligue os avisos para ser lembrado antes das consultas.', '#notif-tog', 'settings')]],
  ]],
];

// Avisos que não são passo a passo, mas evitam susto
const TIPS = [
  ['O paciente faltou?', 'Cancele a consulta em Opções → Cancelar. Consulta que já passou sem cancelar aparece como "última visita".'],
  ['Onde vejo quando atendi?', 'Na lista de Pacientes, na tela Atender e no Histórico. Toque em Finalizar para ficar registrado certo.'],
  ['Dois pacientes com o mesmo nome', 'Ao marcar, o app avisa. Se for outra pessoa, toque em "É outra pessoa". Escreva sempre o nome completo.'],
  ['Concluir uma consulta', 'Use o Atender: nele você escreve o que fez e o valor. Onde aparecer Concluir, ele abre a mesma tela.'],
  ['Apaguei uma consulta', 'A ficha do paciente continua guardada, e ele continua na lista de Pacientes.'],
  ['Faça a cópia toda semana', 'Prontuários, dentes, exames, anexos e orçamentos ficam só neste aparelho. Se ele quebrar ou o navegador for limpo, só a cópia recupera. A agenda sincroniza.'],
  ['Receita e atestado', 'O app gera o PDF, mas não assina. Assine antes de entregar e confira o texto.'],
];

// ── A luz que aponta ──
let tour = null;
const visible = sel => sel && [...document.querySelectorAll(sel)].find(e => e.getClientRects().length);

function endTour() {
  if (!tour) return;
  clearInterval(tour.timer);
  tour.ring.remove(); tour.box.remove();
  tour = null;
}

function paintTour() {
  const el = visible(tour.steps[tour.i].s);
  tour.ring.hidden = !el;
  if (!el) return;
  if (tour.seen !== el) { tour.seen = el; el.scrollIntoView({ block: 'center' }); }
  const r = el.getBoundingClientRect();
  Object.assign(tour.ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` });
  tour.box.classList.toggle('top', r.top + r.height / 2 > innerHeight / 2);
}

function showStep(i) {
  if (i >= tour.steps.length) { endTour(); showToast('Pronto! Você aprendeu.'); return; }
  const s = tour.steps[i];
  tour.i = i; tour.seen = null;
  if (s.v && (state.view !== s.v || !visible(s.s))) { closeModal(); switchView(s.v); }
  tour.box.innerHTML = `<small>${tour.title} · passo ${i + 1} de ${tour.steps.length}</small><p></p>
    <div><button type="button" data-t="end">Sair</button>${i ? '<button type="button" data-t="back">Voltar</button>' : ''}<button type="button" data-t="next" class="go">${i === tour.steps.length - 1 ? 'Pronto' : 'Próximo'}</button></div>`;
  tour.box.querySelector('p').textContent = s.t;
  tour.box.querySelector('[data-t="end"]').onclick = endTour;
  tour.box.querySelector('[data-t="next"]').onclick = () => showStep(i + 1);
  const back = tour.box.querySelector('[data-t="back"]');
  if (back) back.onclick = () => showStep(i - 1);
  paintTour();
}

function startTour(title, steps) {
  endTour();
  closeModal();
  const ring = document.createElement('div'), box = document.createElement('div');
  ring.className = 'tour-ring'; box.className = 'tour-box';
  box.setAttribute('role', 'status');
  document.body.append(ring, box);
  tour = { title, steps, i: 0, ring, box, timer: setInterval(paintTour, 250) };
  showStep(0);
}

// Tocou no botão aceso: vai para o próximo passo (menos em campos de digitar)
document.addEventListener('click', e => {
  if (!tour) return;
  const i = tour.i, el = visible(tour.steps[i].s);
  if (!el?.contains(e.target) || e.target.closest('input, textarea, select, #theme-picker, .view-wrap > *:not(button)') && !el.matches('button, .pat-item')) return;
  setTimeout(() => { if (tour?.i === i) showStep(i + 1); }, 450);
}, true);

// ── A tela Aprender ──
function renderLearn() {
  const wrap = document.getElementById('view-wrap');
  if (!wrap) return;
  let n = 0;
  wrap.innerHTML = `
    <div class="today-title hub-title">Aprender</div>
    <p class="learn-intro">Toque em <b>Me mostra</b>: o app acende o botão certo e você toca nele. Nada é salvo sozinho.</p>
    <section class="hub-group"><h2>Bom saber</h2>${TIPS.map(([q, a]) => `<details class="learn-item tip"><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>
    ${GUIDES.map(([g, items]) => `<section class="hub-group"><h2>${g}</h2>${items.map(([title, steps]) => `
      <details class="learn-item"><summary>${title}</summary>
        <ol>${steps.map(s => `<li>${esc(s.t)}</li>`).join('')}</ol>
        <button type="button" class="btn btn-primary" data-guide="${n++}">Me mostra</button></details>`).join('')}</section>`).join('')}`;
  const all = GUIDES.flatMap(g => g[1]);
  wrap.querySelectorAll('[data-guide]').forEach(b => b.addEventListener('click', () => startTour(...all[b.dataset.guide])));
}
function openLearn() {
  endTour(); closeModal();
  switchView('more');
  // espera a transição de tela terminar antes de desenhar por cima
  setTimeout(renderLearn, 350);
}

const menuBeforeLearn = renderMore;
renderMore = function (wrap) {
  menuBeforeLearn(wrap);
  wrap.querySelector('.hub-size').insertAdjacentHTML('afterend', '<button type="button" class="learn-hero"><b>Aprender a usar</b><span>Passo a passo de tudo, mostrando onde tocar</span></button>');
  wrap.querySelector('.learn-hero').addEventListener('click', renderLearn);
};
document.getElementById('btn-help')?.addEventListener('click', openLearn);

// Aparece sozinho na versão nova. "Próximo acesso" não grava nada: volta quando o app for aberto de novo
const LEARN_KEY = 'av_learn_seen';
function showWelcome() {
  if (localStorage.getItem(LEARN_KEY) || document.getElementById('welcome')) return;
  // espera a senha do app e as outras telas de abertura saírem da frente
  if (document.querySelector('#lock, #onboard-ovl.vis')) return setTimeout(showWelcome, 800);
  const el = document.createElement('div');
  el.id = 'welcome';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Novidades no app');
  el.innerHTML = `<div class="welcome-card">
    <h2>Seu app está de cara nova</h2>
    <p>Preparei um passo a passo que <b>acende o botão certo</b> e mostra onde tocar. Nada é salvo sozinho e o que você já tinha continua aqui.</p>
    <button type="button" class="btn btn-primary" data-w="now">Ver agora</button>
    <button type="button" class="btn btn-secondary" data-w="later">Ver no próximo acesso</button>
    <small>Se escolher o próximo acesso, este aviso volta quando você <b>fechar o app e abrir de novo</b>. Quando quiser, o botão <b>? Ajuda</b>, lá em cima, também abre o passo a passo.</small>
  </div>`;
  document.body.appendChild(el);
  el.querySelector('[data-w="now"]').addEventListener('click', () => { localStorage.setItem(LEARN_KEY, '1'); el.remove(); openLearn(); });
  el.querySelector('[data-w="later"]').addEventListener('click', () => { el.remove(); showToast('Combinado. Aparece de novo quando você abrir o app outra vez.', 5000); });
}
addEventListener('load', () => setTimeout(showWelcome, 900));

// ── Paciente sem consulta continua na lista (a ficha não some) ──
const NAMES_KEY = 'av_patient_names';
function rememberNames() {
  const names = readMap(NAMES_KEY);
  state.appointments.forEach(a => { if (a.patientName) names[a.patientName.toLowerCase()] = a.patientName; });
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(names)); } catch {}
  return names;
}
const titleCase = k => k.replace(/(^|\s)(\p{L})/gu, (_, sp, c) => sp + c.toUpperCase());
const patientsFromAppts = uniquePatients;
uniquePatients = function () {
  const list = patientsFromAppts(), names = rememberNames();
  const have = new Set(list.map(p => p.name.toLowerCase()));
  renameKeys.forEach(k => Object.keys(readMap(k)).forEach(key => {
    if (have.has(key)) return;
    have.add(key);
    list.push({ name: names[key] || titleCase(key), phone: '', count: 0, last: '' });
  }));
  return list.sort((a, b) => a.name.localeCompare(b.name));
};
const deleteBeforeNames = deleteAppt;
deleteAppt = function (id) { rememberNames(); deleteBeforeNames(id); };

// ── Nome que já existe: perguntar se é a mesma pessoa, sem travar ──
function hintSameName(input) {
  if (state.modalType !== 'add') return;
  const wrap = input.closest('.ac-wrap');
  wrap.parentElement.querySelector('.same-name')?.remove();
  const typed = input.value.trim(), patients = uniquePatients();
  const found = patients.find(p => p.name.toLowerCase() === typed.toLowerCase());
  if (!found) return;
  wrap.insertAdjacentHTML('afterend', '<div class="same-name" role="status"><span></span><button type="button" class="ac-btn">É outra pessoa</button></div>');
  const box = wrap.nextElementSibling;
  box.querySelector('span').textContent = 'Já existe ficha com esse nome. Se for a mesma pessoa, é só continuar.';
  box.querySelector('button').addEventListener('click', () => {
    let n = 2;
    while (patients.some(p => p.name.toLowerCase() === `${found.name} (${n})`.toLowerCase())) n++;
    input.value = `${found.name} (${n})`;
    box.querySelector('span').textContent = `Vai ficar "${input.value}", com ficha separada.`;
    box.querySelector('button').remove();
  });
}
['input', 'focusout'].forEach(type => document.addEventListener(type, e => {
  if (e.target.id !== 'f-patient') return;
  // focusout espera o toque na sugestão preencher o campo
  setTimeout(() => e.target.isConnected && hintSameName(e.target), type === 'focusout' ? 200 : 0);
}));

// ── Concluir nunca deixa o procedimento sem registro: abre o Atender ──
const cardsBeforeFinish = bindApptCards;
bindApptCards = function (wrap) {
  cardsBeforeFinish(wrap);
  wrap.querySelectorAll('.appt-card [data-action="complete"]').forEach(old => {
    if (old.parentElement.querySelector('.attend')) return old.remove();
    const btn = old.cloneNode(true);
    old.replaceWith(btn);
    btn.addEventListener('click', e => { e.stopPropagation(); openModal('attend', { id: btn.dataset.id }); });
  });
};
