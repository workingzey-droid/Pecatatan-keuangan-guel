/* global $, Finance, money, esc, kindIcon, glyph, formatDay, localDay, today */

const inboxLimit = 100;
const inboxPageSize = 20;

// A transfer and a transaction may have the same id in their separate tables.
function notificationKey(row) {
  return (row.kind === 'transfer' ? 'transfer:' : 'transaction:') + row.id;
}

function notificationFeed(rows, saved, previous, now) {
  const known = new Map((saved || []).map(marker => [marker.key, marker]));
  const entries = [];
  for (const row of rows) {
    const key = notificationKey(row);
    const marker = known.get(key);
    const before = previous?.get(key);
    const edited = before && [
      'amount', 'kind', 'category', 'wallet', 'goal_id', 'transaction_date', 'source_wallet', 'destination_wallet'
    ].some(field => before[field] !== row[field]);
    if (marker && !edited) {
      entries.push(marker);
      continue;
    }

    // Backdated transactions are new when recorded, not on their accounting date.
    const created = Date.parse(row.created_at);
    const fresh = previous && !before;
    const at = edited ? now : Number.isFinite(created) ? created :
      fresh ? now : Date.parse(row.transaction_date + 'T00:00:00');
    // Import old history silently on first use. When the list is full, an
    // older row resurfacing after a deletion should also stay read.
    const historical = !saved || (before && !edited) ||
      (!previous && saved.length === inboxLimit && at <= saved[inboxLimit - 1].at);
    entries.push({ key, at, edited: Boolean(edited), read: Boolean(historical) });
  }
  return entries.sort((a, b) => b.at - a.at).slice(0, inboxLimit);
}

function createNotifications(householdId, visit) {
  const storageKey = 'guel:' + householdId + ':notifications';
  const bell = $('#notificationBell'), badge = $('#unreadCount');
  const dialog = $('#notificationDialog'), list = $('#notificationList');
  const readAll = $('#readAll'), status = $('#notificationStatus');
  const toast = $('#transactionToast');
  const clock = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });
  let rows, timer, limit = inboxPageSize, loadFailed = false;

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved) && saved.length <= inboxLimit && saved.every(m =>
          typeof m?.key === 'string' && Number.isFinite(m.at) && Number.isFinite(new Date(m.at).getTime()) &&
          typeof m.read === 'boolean' && typeof m.edited === 'boolean')) {
        return saved.map(({ key, at, read, edited }) => ({ key, at, read, edited }));
      }
    } catch { /* Private browsing may disable storage. */ }
    return null;
  }

  let markers = restore();

  function persist() {
    // No amounts, categories, or wallet names are cached on the device.
    try { localStorage.setItem(storageKey, JSON.stringify(markers)); }
    catch { /* The inbox still works in memory for this session. */ }
  }

  function description(row) {
    return row.kind === 'transfer'
      ? row.source_wallet + ' → ' + row.destination_wallet
      : row.category + ' · ' + row.wallet;
  }

  function dismiss() {
    clearTimeout(timer);
    toast.hidden = true;
    $('#toastAnnouncement').textContent = '';
  }

  function announce(title, detail) {
    if (document.hidden || $('dialog[open], #fab[aria-expanded=true]')) return;
    dismiss();
    $('#toastTitle').textContent = title;
    $('#toastDetail').textContent = detail;
    $('#toastAnnouncement').textContent = title + '. ' + detail;
    toast.hidden = false;
    timer = setTimeout(dismiss, 4800);
  }

  function dayHeading(at) {
    const date = localDay(new Date(at));
    if (date === today()) return 'Hari ini';
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return date === localDay(yesterday) ? 'Kemarin' : formatDay(date);
  }

  function render() {
    const feed = rows ? markers.filter(m => rows.has(m.key)) : [];
    const count = feed.filter(m => !m.read).length;
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : String(count);
    bell.setAttribute('aria-label', count ? `Notifikasi, ${count} belum dibaca` : 'Notifikasi');
    if (!dialog.open) return;

    status.textContent = count ? count + ' belum dibaca' : 'Semua sudah dibaca';
    readAll.hidden = !count;
    status.parentElement.hidden = !feed.length;
    if (!feed.length) {
      const message = loadFailed ? 'Gagal memuat notifikasi' : 'Memuat notifikasi…';
      list.innerHTML = `<div class="inbox-empty">${glyph('bell')}
        <strong>${rows ? 'Belum ada notifikasi' : message}</strong>
        ${rows ? '<p>Transaksi yang berhasil dicatat akan muncul di sini.</p>' : ''}</div>`;
      return;
    }

    const focused = document.activeElement?.dataset.notification;
    let heading = '';
    list.innerHTML = feed.slice(0, limit).map(marker => {
      const row = rows.get(marker.key);
      const day = dayHeading(marker.at);
      const group = day !== heading ? `<h3>${day}</h3>` : '';
      heading = day;
      const title = Finance.kinds[row.kind] + (marker.edited ? ' diubah' : '');
      return `${group}<button type="button" class="inbox-row row--${esc(row.kind)}"
        data-notification="${esc(marker.key)}" data-unread="${!marker.read}">
        <span class="row-badge" aria-hidden="true">${kindIcon(row.kind)}</span>
        <span class="inbox-copy">
          <strong>${esc(title)}</strong>
          <span>${esc(description(row))}</span>
          <b>${money(row.amount)}</b>
        </span>
        <span class="inbox-meta">
          <time datetime="${new Date(marker.at).toISOString()}">${clock.format(marker.at)}</time>
          ${marker.read ? '' : '<span class="unread-dot"><span class="sr-only">Belum dibaca</span></span>'}
        </span>
      </button>`;
    }).join('') + (feed.length > limit ? '<button type="button" class="secondary" id="moreNotifications">Tampilkan lagi</button>' : '');
    if (focused) list.querySelector(`[data-notification="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  function sync(entries) {
    const next = notificationFeed(entries, markers, rows, Date.now());
    // Unchanged items reuse the existing marker, including our own acknowledged writes.
    const known = new Set(markers);
    const incoming = rows ? next.filter(m => !m.read && (!rows.has(m.key) || !known.has(m))) : [];
    rows = new Map(entries.map(row => [notificationKey(row), row]));
    markers = next;
    persist();
    render();
    if (incoming.length > 1) announce(incoming.length + ' pembaruan transaksi', 'Ketuk untuk membuka notifikasi');
    if (incoming.length === 1) show(rows.get(incoming[0].key), incoming[0].edited);
  }

  function show(row, edited) {
    announce(Finance.kinds[row.kind] + (edited ? ' diubah' : ' tercatat'),
      money(row.amount) + ' · ' + description(row));
  }

  // Called only after the database acknowledges a write. Reconcile by id
  // when the next server snapshot arrives, even if the user saved twice.
  function saved(row, edited) {
    const key = notificationKey(row);
    rows ??= new Map();
    rows.set(key, row);
    markers = [{ key, at: Date.now(), read: false, edited },
      ...(markers || []).filter(m => m.key !== key)].slice(0, inboxLimit);
    persist();
    render();
    show(row, edited);
  }

  function open() {
    dismiss();
    limit = inboxPageSize;
    bell.focus({ preventScroll: true });
    dialog.showModal();
    render();
    list.scrollTop = 0;
  }

  bell.onclick = open;
  $('#openToast').onclick = open;
  $('#dismissToast').onclick = dismiss;
  toast.onfocusin = () => clearTimeout(timer);
  toast.onfocusout = () => { if (!toast.hidden) timer = setTimeout(dismiss, 4800); };
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
  });
  readAll.onclick = () => {
    for (const marker of markers) {
      if (rows.has(marker.key)) marker.read = true;
    }
    persist();
    render();
    dialog.querySelector('.close').focus({ preventScroll: true });
  };
  list.onclick = e => {
    if (e.target.closest('#moreNotifications')) {
      const previousLimit = limit;
      limit += inboxPageSize;
      render();
      list.querySelectorAll('.inbox-row')[previousLimit]?.focus();
      return;
    }
    const key = e.target.closest('[data-notification]')?.dataset.notification;
    if (!key || !rows.has(key)) return;
    markers.find(m => m.key === key).read = true;
    persist();
    dialog.close();
    render();
    visit(rows.get(key));
  };
  window.addEventListener('storage', e => {
    if (e.key !== storageKey || !rows) return;
    const other = restore();
    if (!other) return;
    markers = other;
    render();
  });

  function failed() {
    loadFailed = true;
    if (!rows) render();
  }

  return { sync, saved, dismiss, failed };
}

if (typeof module !== 'undefined') module.exports = { notificationFeed, notificationKey };
