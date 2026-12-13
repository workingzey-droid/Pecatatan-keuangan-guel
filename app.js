/* global supabase, createNotifications, notificationKey */
const client = supabase.createClient('https://drdacuwizhrrfqxwkwiu.supabase.co', 'sb_publishable_kA7stlDHnVRNRE-kPjKaHg_1l6C1NPg');
const $ = s => document.querySelector(s);
const currency = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const money = n => currency.format(n);
const moneyWidth = n => money(n).length > 13 ? 'wide' : '';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const localDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const today = () => localDay(new Date());
const household = '51f577b1-cdec-45e2-bf5d-a7985fbd0f78';

let transactions = [], goals = [], wallets = [], transfers = [];
let editing = null, pendingId = null, walletPendingId = null, transferPendingId = null, loading = false;

let noticeTimeout, lastSnapshot, refreshVersion = 0;
function notice(text) {
  const message = $('#message');
  const dialog = $('dialog[open] .dialogMessage');
  clearTimeout(noticeTimeout);
  message.textContent = dialog ? '' : text;
  if (dialog) dialog.textContent = text;
  if (!dialog && / (tersimpan|dihapus)\b/.test(text)) {
    message.classList.add('success');
    noticeTimeout = setTimeout(() => { message.textContent = ''; }, 3200);
  } else {
    message.classList.remove('success');
  }
}

const glyph = name => `<svg aria-hidden="true" class="glyph" viewBox="0 0 24 24"><use href="assets/lucide.svg?v=6#${name}"/></svg>`;
const dayLabel = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
const formatDay = value => dayLabel.format(new Date(value + 'T12:00:00'));

let historyDate = today(), historyCalendarYear, historyCalendarMonth;

const pageButtons = [...document.querySelectorAll('nav [data-page]')];
const dock = pageButtons[0].closest('nav');
let currentPage = 'home';

function page(name, resetDate = true) {
  const target = pageButtons.find(b => b.dataset.page === name);
  if (!target) return;
  const changed = currentPage !== name;
  if (name === 'history' && resetDate) {
    historyDate = today();
    updateHistoryDate();
    render();
  }
  if (changed) {
    const previous = pageButtons.findIndex(b => b.dataset.page === currentPage);
    const next = pageButtons.indexOf(target);
    const section = $('#' + name);
    $('#' + currentPage).hidden = true;
    section.dataset.enter = next > previous ? 'forward' : 'back';
    section.hidden = false;
    // Use alternating names so each navigation restarts the title transition.
    const intro = $('.title-copy');
    intro.dataset.phase = intro.dataset.phase === 'a' ? 'b' : 'a';
    dock.style.setProperty('--dock-index', [...dock.children].indexOf(target));
    currentPage = name;
  }
  const copy = {
    home: ['Ringkasan', 'Kayla & Ajay'],
    history: ['Riwayat', 'Transaksi harian dan pencarian'],
    savings: ['Tabungan', 'Progres semua target'],
    reports: ['Laporan', 'Arus kas dan anggaran'],
    wallets: ['Dompet', 'Saldo dan transfer antardompet']
  };
  [$('#pageTitle').textContent, $('#pageDesc').textContent] = copy[name];
  pageButtons.forEach(b => {
    if (b.dataset.page === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.dispatchEvent(new Event('page-change'));
  if (resetDate) window.scrollTo(0, 0);
}

function renderWeekStrip() {
  const strip = $('#weekStrip');
  if (!strip) return;

  const [year, month, day] = historyDate.split('-').map(Number);
  const selectedDate = new Date(year, month - 1, day);
  const startOfWeek = new Date(selectedDate);
  startOfWeek.setDate(selectedDate.getDate() - selectedDate.getDay());

  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const dates = new Set([...transactions.map(t => t.transaction_date), ...transfers.map(t => t.transfer_date)]);
  let html = '';
  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const isSelected = iso === historyDate;
    html += `<button type="button" class="week-day${isSelected ? ' is-selected' : ''}" data-week-date="${iso}" data-has-entries="${dates.has(iso)}" aria-label="${formatDay(iso)}${dates.has(iso) ? ', ada transaksi' : ''}" aria-pressed="${isSelected}">
      <span class="week-day-name">${dayNames[i]}</span>
      <span class="week-day-num">${d.getDate()}</span>
    </button>`;
  }
  if (strip.innerHTML !== html) {
    const focused = strip.contains(document.activeElement) && document.activeElement.dataset.weekDate;
    strip.innerHTML = html;
    if (focused) strip.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
  }
}

function renderHeaderAndWeek() {
  const now = new Date();
  const formattedToday = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now);
  const labelEl = $('#todayDateLabel');
  if (labelEl) labelEl.textContent = formattedToday;
  renderWeekStrip();
}
function totals(rows) {
  return rows.reduce((a, t) => {
    const n = Number(t.amount);
    if (t.kind === 'income') a.income += n;
    else if (t.kind === 'expense') a.expense += n;
    else if (t.kind === 'saving') a.saving += n;
    else if (t.kind === 'saving_withdrawal') a.withdrawal += n;
    return a;
  }, { income: 0, expense: 0, saving: 0, withdrawal: 0 });
}

function goalSaved(g) {
  return transactions
    .filter(t => t.goal_id === g.id)
    .reduce((n, t) => n + (t.kind === 'saving' ? Number(t.amount) : t.kind === 'saving_withdrawal' ? -Number(t.amount) : 0), 0);
}

function goalMarkup(g, home = false) {
  const saved = goalSaved(g), target = Number(g.target);
  const pct = target > 0 ? Math.round(saved / target * 100) : 0;
  const progress = Math.max(0, Math.min(100, pct));
  const iconSvg = `<span class="goal-icon">${glyph('goal')}</span>`;
  if (home) {
    return `<div class="goal-card">
      <div class="goal-ring" role="progressbar" aria-label="Progres ${esc(g.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="43"/>
          <circle cx="50" cy="50" r="43" pathLength="100" stroke-dasharray="${progress} 100" transform="rotate(-90 50 50)"/>
        </svg>
        <strong>${pct}%</strong>
      </div>
      <div class="goal-detail">
        <strong>${esc(g.name)}</strong>
        <span class="goal-amount">${money(saved)}</span>
        <span>dari ${money(target)}</span>
      </div>
    </div>`;
  }

  const remaining = Math.max(0, target - saved);
  return `<article class="savings-goal-card">
    <div class="savings-goal-head">
      ${iconSvg}
      <div class="savings-goal-title">
        <strong>${esc(g.name)}</strong>
        <span>Target ${money(target)}</span>
      </div>
      <strong class="savings-goal-percent">${pct}%</strong>
    </div>
    <div class="savings-goal-amount">
      <strong>${money(saved)}</strong>
      <span>terkumpul</span>
    </div>
    <div class="progress" role="progressbar" aria-label="Progres ${esc(g.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
      <i style="width:${progress}%"></i>
    </div>
    <div class="savings-goal-foot">
      <span>${remaining > 0 ? `Sisa ${money(remaining)}` : 'Target tercapai'}</span>
    </div>
  </article>`;
}

function kindIcon(kind) {
  if (kind === 'income') return glyph('arrow-down-left');
  if (kind === 'expense') return glyph('arrow-up-right');
  if (kind === 'transfer') return glyph('arrow-right-left');
  return glyph(kind === 'saving_withdrawal' ? 'hand-coins' : 'coins');
}

function transactionRow(t, withDate = false) {
  const transfer = t.kind === 'transfer';
  const label = transfer ? 'Transfer dompet' : t.category;
  const source = transfer ? t.source_wallet + ' → ' + t.destination_wallet : t.wallet;
  const meta = [withDate ? formatDay(t.transaction_date) : '', source, transfer ? '' : Finance.kinds[t.kind]];
  const sign = transfer ? '' : ['income', 'saving_withdrawal'].includes(t.kind) ? '+ ' : '− ';
  const row = `<div class="row-main">
    <span class="row-badge" aria-hidden="true">${kindIcon(t.kind)}</span>
    <div class="row-body">
      <strong>${esc(label)}</strong>
      <p>${esc(meta.filter(Boolean).join(' · '))}</p>
    </div>
    <strong class="row-amount ${moneyWidth(t.amount)}">${sign}${money(Number(t.amount))}</strong>
  </div>`;
  return `<div class="row row--${esc(t.kind)}" data-entry="${esc(notificationKey(t))}">${transfer ? row : `<button type="button" data-id="${esc(t.id)}">${row}</button>`}</div>`;
}

function render() {
  const all = totals(transactions);
  const period = $('#month').value;
  const rows = transactions.filter(t => t.transaction_date.startsWith(period));
  const monthly = totals(rows);
  const [year, month] = period.split('-').map(Number);
  for (const kind of ['income', 'expense']) {
    const days = Array(new Date(year, month, 0).getDate()).fill(0);
    rows.filter(t => t.kind === kind).forEach(t => { days[Number(t.transaction_date.slice(-2)) - 1] += Number(t.amount); });
    const max = Math.max(1, ...days);
    $('#' + kind + 'Trend').innerHTML = days.map(n => `<i style="--bar:${Math.max(3, 100 * n / max)}%"></i>`).join('');
  }

  const available = money(all.income - all.expense - all.saving + all.withdrawal);
  $('#balance').textContent = $('#walletCash').textContent = available;
  $('#walletSaved').textContent = money(all.saving - all.withdrawal);
  $('#netAmount').textContent = money(monthly.income - monthly.expense);
  $('#balance').classList.toggle('long', available.length > 15);
  $('#balance').classList.toggle('wide', available.length > 12);
  $('#income').textContent = money(monthly.income);
  $('#expense').textContent = money(monthly.expense);

  for (const id of ['income', 'expense', 'walletCash', 'walletSaved']) {
    const amount = $('#' + id);
    amount.classList.toggle('wide', amount.textContent.length > 13);
  }

  const savedTotal = goals.reduce((n, g) => n + goalSaved(g), 0);
  const targetTotal = goals.reduce((n, g) => n + Number(g.target), 0);
  const overallPct = targetTotal ? Math.round(savedTotal / targetTotal * 100) : 0;
  const overallProgress = Math.max(0, Math.min(100, overallPct));

  $('#savingsOverview').innerHTML = goals.length > 0
    ? `<div class="savings-overview-card">
        <div class="savings-overview-head">
          <div>
            <span>Total terkumpul</span>
            <strong>${money(savedTotal)}</strong>
          </div>
          <strong class="savings-overview-percent">${overallPct}%</strong>
        </div>
        <div class="progress" role="progressbar" aria-label="Progres seluruh tabungan" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${overallProgress}">
          <i style="width:${overallProgress}%"></i>
        </div>
        <div class="savings-overview-foot">
          <span>Target ${money(targetTotal)}</span>
          <span>${goals.length} target</span>
        </div>
      </div>`
    : '';

  const cards = goals.map(g => goalMarkup(g)).join('') || '<p class="empty">Belum ada target tabungan.<small>Mulai dari satu hal yang ingin kalian capai.</small></p>';
  $('#goals').innerHTML = cards;
  $('#homeGoals').innerHTML = goals.length ? goalMarkup(goals[0], true) : '<p class="empty">Belum ada target tabungan.<small>Mulai dari satu hal yang ingin kalian capai.</small></p>';

  const entries = Finance.ledger(transactions, transfers);
  const day = entries.filter(e => e.transaction_date === historyDate);
  $('#recent').innerHTML = entries.slice(0, 4).map(t => transactionRow(t, true)).join('') ||
    '<p class="empty">Belum ada aktivitas.<small>Tekan tombol tambah untuk mencatat transaksi.</small></p>';
  $('#ledgerSummary').textContent = day.length ? day.length + ' transaksi' : '';
  $('#transactions').innerHTML = day.map(t => transactionRow(t)).join('') ||
    '<p class="empty">Belum ada transaksi pada tanggal ini.</p>';
  renderWeekStrip();
  document.dispatchEvent(new CustomEvent('ledger-render', { detail: entries }));
  return entries;
}

async function readAll(table, order, ascending) {
  let rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('household_id', household)
      .order(order, { ascending })
      .order('id', { ascending })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

function allWallets() {
  const result = [...wallets];
  for (const t of transactions) {
    if (!result.some(w => w.name === t.wallet)) result.push({ name: t.wallet, kind: 'other' });
  }
  return result;
}

function walletBalance(name) {
  if (name.trim().toLowerCase() === 'tabungan') {
    const t = totals(transactions);
    return t.saving - t.withdrawal;
  }
  const t = totals(transactions.filter(t => t.wallet === name));
  return t.income - t.expense - t.saving + t.withdrawal + transfers.reduce(
    (sum, x) => sum + (x.destination_wallet === name ? Number(x.amount) : 0) - (x.source_wallet === name ? Number(x.amount) : 0),
    0
  );
}

function walletIcon(w) {
  const icons = { cash: 'banknote', bank: 'landmark', ewallet: 'smartphone', other: 'wallet' };
  const icon = Finance.norm(w.name) === 'tabungan' ? 'coins' : icons[w.kind] || 'wallet';
  return `<span class="wallet-icon">${glyph(icon)}</span>`;
}

function renderWallets() {
  const labels = { cash: 'Uang tunai', bank: 'Rekening bank', ewallet: 'E-wallet', other: 'Lainnya' };
  $('#walletList').innerHTML = allWallets().map(w => {
    const isSaving = Finance.norm(w.name) === 'tabungan';
    return `<article class="wallet-card">
      <div class="wallet-identity">${walletIcon(w)}<div><strong>${esc(w.name)}</strong>
      <p>${isSaving ? 'Dana tersimpan' : labels[w.kind] || 'Lainnya'}</p></div></div>
      <strong>${money(walletBalance(w.name))}</strong>
    </article>`;
  }).join('') || '<p class="empty">Belum ada dompet.<small>Tambahkan dompet untuk mencatat transaksi.</small></p>';
}

$('#balanceButton').onclick = () => {
  const entries = allWallets().filter(w => w.name.trim().toLowerCase() !== 'tabungan');
  $('#balanceWalletList').innerHTML = entries.map(w =>
    `<div class="balance-wallet-row">
      <span class="wallet-identity">${walletIcon(w)}<span>${esc(w.name)}</span></span>
      <strong>${money(walletBalance(w.name))}</strong>
    </div>`
  ).join('') || '<p class="balance-empty">Belum ada dompet.</p>';
  $('#balanceDialog').showModal();
};

$('#balanceClose').onclick = () => $('#balanceDialog').close();

function visitTransaction(row) {
  historyDate = row.transaction_date;
  $('#dailyTab').click();
  updateHistoryDate();
  render();
  page('history', false);
  const target = $('#transactions [data-entry="' + CSS.escape(notificationKey(row)) + '"]');
  if (!target) {
    window.scrollTo(0, 0);
    return;
  }
  target.classList.add('from-notification');
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'center' });
  setTimeout(() => target.classList.remove('from-notification'), 2400);
}

const inbox = createNotifications(household, visitTransaction);

async function refresh(afterWrite = false) {
  if (!household || (loading && !afterWrite)) return;
  // A read started before a successful write must not replace the newer state.
  const version = ++refreshVersion;
  if (afterWrite) lastSnapshot = undefined;
  loading = true;
  try {
    const [a, b, c, d] = await Promise.all([
      readAll('transactions', 'transaction_date', false),
      readAll('goals', 'created_at', true),
      readAll('wallets', 'created_at', true),
      readAll('wallet_transfers', 'transfer_date', false)
    ]);
    if (version !== refreshVersion) return;
    // Keep focus and in-progress animations intact during background polling.
    if ($('#message').textContent.startsWith('Gagal memuat data')) notice('');
    const snapshot = JSON.stringify([a, b, c, d]);
    if (snapshot === lastSnapshot) return;
    transactions = a;
    goals = b;
    wallets = c;
    transfers = d;
    const entries = render();
    renderWallets();
    inbox.sync(entries);
    lastSnapshot = snapshot;
  } catch (e) {
    if (version === refreshVersion) {
      inbox.failed();
      notice('Gagal memuat data. Periksa koneksi dan coba lagi.');
    }
  } finally {
    if (version === refreshVersion) {
      $('#content').setAttribute('aria-busy', 'false');
      loading = false;
    }
  }
}

renderHeaderAndWeek();
$('#content').hidden = false;
notice('');
refresh();

$('#weekStrip')?.addEventListener('click', e => {
  const btn = e.target.closest('[data-week-date]');
  if (!btn) return;
  historyDate = btn.dataset.weekDate;
  updateHistoryDate();
  render();
  page('history', false);
});

document.querySelectorAll('[data-page]').forEach(b => b.onclick = e => { e.preventDefault(); page(b.dataset.page); });
$('#month').value = today().slice(0, 7);
$('#month').onchange = render;

const monthNames = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
let monthYear;

function updateMonthButton() {
  const [y, m] = $('#month').value.split('-');
  $('#monthLabel').textContent = monthNames[Number(m) - 1] + ' ' + y;
}

function showMonths() {
  const selected = $('#month').value;
  $('#monthTitle').textContent = monthYear;
  $('#monthGrid').innerHTML = monthNames.map((name, i) => {
    const value = monthYear + '-' + String(i + 1).padStart(2, '0');
    return `<button type="button" data-month="${value}" aria-pressed="${value === selected}">${name.slice(0, 3)}</button>`;
  }).join('');
}

function updateHistoryDate() {
  const [y, m, d] = historyDate.split('-').map(Number);
  $('#historyDateLabel').textContent = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y, m - 1, d));
  renderWeekStrip();
}

function showHistoryCalendar() {
  const title = new Date(historyCalendarYear, historyCalendarMonth, 1);
  $('#historyCalendarTitle').textContent = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(title);
  const offset = title.getDay(), count = new Date(historyCalendarYear, historyCalendarMonth + 1, 0).getDate();
  let html = '<span></span>'.repeat(offset);
  for (let day = 1; day <= count; day++) {
    const value = historyCalendarYear + '-' + String(historyCalendarMonth + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    html += `<button type="button" data-date="${value}" aria-pressed="${value === historyDate}" aria-label="${day} ${monthNames[historyCalendarMonth]} ${historyCalendarYear}">${day}</button>`;
  }
  $('#historyCalendarGrid').innerHTML = html;
}

updateHistoryDate();

$('#historyDateButton').onclick = () => {
  const [y, m] = historyDate.split('-').map(Number);
  historyCalendarYear = y;
  historyCalendarMonth = m - 1;
  showHistoryCalendar();
  $('#historyDateDialog').showModal();
};

function changeHistoryMonth(delta) {
  const d = new Date(historyCalendarYear, historyCalendarMonth + delta, 1);
  historyCalendarYear = d.getFullYear();
  historyCalendarMonth = d.getMonth();
  showHistoryCalendar();
}

$('#historyPrevMonth').onclick = () => changeHistoryMonth(-1);
$('#historyNextMonth').onclick = () => changeHistoryMonth(1);

$('#historyCalendarGrid').onclick = e => {
  const b = e.target.closest('[data-date]');
  if (!b) return;
  historyDate = b.dataset.date;
  updateHistoryDate();
  render();
  $('#historyDateDialog').close();
};

$('#historyToday').onclick = () => {
  historyDate = today();
  updateHistoryDate();
  render();
  $('#historyDateDialog').close();
};

$('#historyDateClose').onclick = () => $('#historyDateDialog').close();

updateMonthButton();

$('#monthButton').onclick = () => {
  monthYear = Number($('#month').value.slice(0, 4));
  showMonths();
  $('#monthDialog').showModal();
};

$('#prevYear').onclick = () => { monthYear--; showMonths(); };
$('#nextYear').onclick = () => { monthYear++; showMonths(); };

$('#monthGrid').onclick = e => {
  const b = e.target.closest('[data-month]');
  if (!b) return;
  $('#month').value = b.dataset.month;
  updateMonthButton();
  render();
  $('#monthDialog').close();
};

$('#monthClose').onclick = () => $('#monthDialog').close();

function kindChanged() {
  const kind = $('#transactionForm').elements.kind.value;
  const recent = new Set();
  for (const t of transactions) {
    if (t.kind === kind) recent.add(t.category);
    if (recent.size === 60) break;
  }
  $('#recentCategories').innerHTML = [...recent].map(name => `<option value="${esc(name)}"></option>`).join('');
  const saving = kind === 'saving' || kind === 'saving_withdrawal';
  $('#goalField').hidden = !saving;
  $('#transactionForm').elements.goal_id.required = saving;
  $('#walletLabel').textContent = kind === 'saving' ? 'Dompet asal' : kind === 'saving_withdrawal' ? 'Dompet tujuan' : 'Dompet';
}

function openTransaction(t = null, kind = 'expense') {
  editing = t;
  pendingId = t?.id || crypto.randomUUID();
  const f = $('#transactionForm');
  f.reset();
  f.elements.kind.value = kind;
  const choices = allWallets().filter(w => w.name.trim().toLowerCase() !== 'tabungan');
  f.elements.wallet.innerHTML = '<option value="">Pilih dompet</option>' + choices.map(w => `<option value="${esc(w.name)}">${esc(w.name)}</option>`).join('');
  $('#walletHint').hidden = choices.length > 0;
  f.elements.goal_id.innerHTML = '<option value="">Pilih target</option>' + goals.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');
  f.elements.transaction_date.value = today();
  if (kind === 'saving_withdrawal') f.elements.category.value = 'Penarikan tabungan';
  if (t) {
    for (const k of ['kind', 'amount', 'transaction_date', 'category', 'wallet', 'goal_id']) {
      f.elements[k].value = t[k] || '';
    }
  }
  $('#transactionTitle').textContent = t ? 'Ubah transaksi' : kind === 'saving_withdrawal' ? 'Tarik tabungan' : 'Catat transaksi';
  $('#deleteTransaction').hidden = !t;
  kindChanged();
  $('#transactionDialog .dialogMessage').textContent = '';
  $('#transactionDialog').showModal();
}

async function openSavings(button) {
  if (fab.getAttribute('aria-busy') === 'true') return;
  if (wallets.some(w => w.name === 'Tabungan')) return openTransaction(null, 'saving');
  const origin = currentPage;
  fab.setAttribute('aria-busy', 'true');
  button.disabled = true;
  try {
    const { error } = await client
      .from('wallets')
      .upsert({ id: crypto.randomUUID(), household_id: household, name: 'Tabungan', kind: 'other' }, { onConflict: 'household_id,name', ignoreDuplicates: true });
    if (error) throw error;
    await refresh();
    if (origin === currentPage && !$('dialog[open]') && fabMenu.inert) openTransaction(null, 'saving');
  } catch {
    notice('Gagal menyiapkan dompet Tabungan. Coba lagi.');
  } finally {
    fab.removeAttribute('aria-busy');
    button.disabled = false;
  }
}

const fab = $('#fab'), fabMenu = $('#fabMenu');

function closeFab() {
  if (fabMenu.inert) return;
  if (fabMenu.contains(document.activeElement)) fab.focus({ preventScroll: true });
  fabMenu.inert = true;
  fab.setAttribute('aria-expanded', 'false');
}

fab.onclick = () => {
  if (!fabMenu.inert) return closeFab();
  fabMenu.inert = false;
  fab.setAttribute('aria-expanded', 'true');
  fabMenu.querySelector('button').focus({ preventScroll: true });
};

document.addEventListener('click', e => {
  if (!e.target.closest('.fab-wrap')) closeFab();
});
fab.closest('.fab-wrap').addEventListener('focusout', e => {
  if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) closeFab();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !fabMenu.inert) {
    closeFab();
    fab.focus({ preventScroll: true });
  }
});

document.querySelectorAll('[data-new-kind]').forEach(b => b.onclick = () => {
  closeFab();
  return b.dataset.newKind === 'saving' ? openSavings(b) : openTransaction(null, b.dataset.newKind);
});

$('#withdrawSavings').onclick = () => openTransaction(null, 'saving_withdrawal');
$('#newHistory').onclick = () => openTransaction();

$('#recent').onclick = $('#transactions').onclick = e => {
  const b = e.target.closest('[data-id]');
  if (b) openTransaction(transactions.find(t => t.id === b.dataset.id));
};

$('#transactionForm').elements.kind.onchange = kindChanged;

document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close());

// Make the confirmed entry available to the inbox even on a slow or failed reload.
function recordSaved(item, edited = false) {
  const transfer = 'transfer_date' in item;
  const records = transfer ? transfers : transactions;
  const index = records.findIndex(row => row.id === item.id);
  if (index < 0) records.push(item);
  else records[index] = { ...records[index], ...item };
  notice('');
  inbox.saved(transfer ? { ...item, kind: 'transfer', transaction_date: item.transfer_date } : item, edited);
  render();
  renderWallets();
  return refresh(true);
}

$('#transactionForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  const kind = f.elements.kind.value;
  const isEdit = Boolean(editing);
  const savings = kind === 'saving' || kind === 'saving_withdrawal';
  if (savings && !f.elements.goal_id.value) {
    notice('Pilih target tabungan terlebih dahulu.');
    return;
  }
  const item = {
    id: pendingId,
    household_id: household,
    kind,
    amount: Number(f.elements.amount.value),
    transaction_date: f.elements.transaction_date.value,
    category: f.elements.category.value.trim(),
    wallet: f.elements.wallet.value.trim(),
    goal_id: savings ? f.elements.goal_id.value : null
  };
  if (!item.category || !item.wallet) {
    notice('Kategori dan dompet wajib diisi.');
    return;
  }
  const button = f.querySelector('button[type=submit],button:not([type])');
  button.disabled = true;
  const { error } = await client.from('transactions').upsert(item);
  button.disabled = false;
  if (error) {
    notice(error.message?.includes('insufficient_goal_savings') ? 'Saldo target tabungan tidak cukup.' : 'Gagal menyimpan. Isian tetap ada; coba lagi.');
    return;
  }
  $('#transactionDialog').close();
  page('home');
  await recordSaved(item, isEdit);
};

$('#deleteTransaction').onclick = async () => {
  if (!editing || !confirm('Hapus transaksi ini?')) return;
  const deletedId = editing.id;
  const { error } = await client.from('transactions').delete().eq('id', deletedId).eq('household_id', household);
  if (error) {
    notice(error.message?.includes('insufficient_goal_savings') ? 'Setoran tidak dapat dihapus karena sebagian sudah ditarik.' : 'Gagal menghapus transaksi.');
    return;
  }
  $('#transactionDialog').close();
  inbox.dismiss();
  transactions = transactions.filter(row => row.id !== deletedId);
  inbox.sync(render());
  renderWallets();
  notice('Transaksi dihapus.');
  await refresh(true);
};

$('#newGoal').onclick = () => {
  pendingId = crypto.randomUUID();
  $('#goalForm').reset();
  $('#goalDialog .dialogMessage').textContent = '';
  $('#goalDialog').showModal();
};

$('#goalForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, name = f.elements.name.value.trim();
  if (!name) {
    notice('Nama target wajib diisi.');
    return;
  }
  const button = f.querySelector('button[type=submit],button:not([type])');
  button.disabled = true;
  const { error } = await client.from('goals').upsert({ id: pendingId, household_id: household, name, target: Number(f.elements.target.value) });
  button.disabled = false;
  if (error) {
    notice('Gagal menyimpan target. Isian tetap ada; coba lagi.');
    return;
  }
  $('#goalDialog').close();
  notice('Target tersimpan.');
  await refresh();
};

$('#newWallet').onclick = () => {
  walletPendingId = crypto.randomUUID();
  $('#walletForm').reset();
  $('#walletDialog .dialogMessage').textContent = '';
  $('#walletDialog').showModal();
};

$('#walletForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, name = f.elements.name.value.trim();
  if (!name) {
    notice('Nama dompet wajib diisi.');
    return;
  }
  const button = f.querySelector('button[type=submit],button:not([type])');
  button.disabled = true;
  const { error } = await client.from('wallets').upsert({ id: walletPendingId, household_id: household, name, kind: f.elements.kind.value }, { onConflict: 'id', ignoreDuplicates: true });
  button.disabled = false;
  if (error) {
    notice(error.code === '23505' ? 'Nama dompet sudah ada.' : 'Gagal menyimpan dompet. Isian tetap ada; coba lagi.');
    return;
  }
  $('#walletDialog').close();
  notice('Dompet tersimpan.');
  await refresh();
};

$('#newTransfer').onclick = () => {
  const choices = wallets.filter(w => w.name.trim().toLowerCase() !== 'tabungan');
  if (choices.length < 2) {
    notice('Tambahkan minimal dua dompet biasa untuk transfer. Gunakan menu Tabungan untuk setoran atau penarikan.');
    return;
  }
  transferPendingId = crypto.randomUUID();
  const f = $('#transferForm');
  f.reset();
  const options = '<option value="">Pilih dompet</option>' + choices.map(w => `<option value="${esc(w.name)}">${esc(w.name)}</option>`).join('');
  f.elements.source_wallet.innerHTML = options;
  f.elements.destination_wallet.innerHTML = options;
  f.elements.transfer_date.value = today();
  $('#transferDialog .dialogMessage').textContent = '';
  $('#transferDialog').showModal();
};

$('#transferForm').onsubmit = async e => {
  e.preventDefault();
  const f = e.target, source = f.elements.source_wallet.value, destination = f.elements.destination_wallet.value;
  if (source === destination) {
    notice('Dompet asal dan tujuan harus berbeda.');
    return;
  }
  const item = {
    id: transferPendingId,
    household_id: household,
    source_wallet: source,
    destination_wallet: destination,
    amount: Number(f.elements.amount.value),
    transfer_date: f.elements.transfer_date.value
  };
  const button = f.querySelector('button[type=submit],button:not([type])');
  button.disabled = true;
  const { error } = await client.from('wallet_transfers').upsert(item, { onConflict: 'id', ignoreDuplicates: true });
  button.disabled = false;
  if (error) {
    notice(error.message?.includes('insufficient_wallet_balance') ? 'Saldo dompet asal tidak cukup.' : 'Gagal menyimpan transfer. Periksa isian dan coba lagi.');
    return;
  }
  $('#transferDialog').close();
  await recordSaved(item);
};

setInterval(() => { if (!document.hidden) refresh(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
