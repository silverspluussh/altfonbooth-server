(function () {
  'use strict';

  const ROUTE_TITLES = {
    overview: 'Overview',
    'sip-accounts': 'SIP accounts',
    destinations: 'Destinations',
    billing: 'Billing',
    settings: 'Account settings'
  };

  const state = {
    profile: { loading: true, error: null },
    auth: { loading: true, loaded: false, error: null, items: [] },
    dest: { loading: true, loaded: false, error: null, items: [] },
    history: { loading: true, loaded: false, error: null, items: [] },
    pending: { loading: true, loaded: false, error: null, items: [] },
    destinationQuery: '',
    pages: {
      overviewSip: 1,
      overviewActivity: 1,
      destinations: 1,
      billingHistory: 1,
      billingPending: 1
    }
  };

  const PAGE_SIZES = {
    overviewSip: 4,
    overviewActivity: 5,
    destinations: 15,
    billingHistory: 15,
    billingPending: 15
  };

  let currentUser = null;
  let router = null;

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function setHtml(element, html) {
    if (!element) return;
    element.innerHTML = html;
    Portal.refreshIcons();
  }

  function isSessionExpired(error) {
    return !!(error && error.name === 'SessionExpiredError');
  }

  function extractArray(response) {
    if (Array.isArray(response)) return response;
    if (Array.isArray(response?.data)) return response.data;
    if (Array.isArray(response?.items)) return response.items;
    return [];
  }

  function extractDestinations(response) {
    if (Array.isArray(response?.destinations)) {
      return { items: response.destinations, count: response.count ?? response.destinations.length };
    }
    if (Array.isArray(response?.data?.destinations)) {
      return { items: response.data.destinations, count: response.data.count ?? response.data.destinations.length };
    }
    if (Array.isArray(response?.data)) {
      return { items: response.data, count: response.count ?? response.data.length };
    }
    return { items: [], count: 0 };
  }

  function displayStatus(status) {
    return String(status || 'unknown').replace(/[_-]+/g, ' ');
  }

  function transactionTone(status) {
    const value = String(status || '').toLowerCase();
    if (['completed', 'complete', 'success', 'successful', 'paid'].includes(value)) return 'success';
    if (['pending', 'processing', 'initialized', 'queued', 'awaiting'].includes(value)) return 'warning';
    if (['failed', 'cancelled', 'canceled', 'reversed', 'declined'].includes(value)) return 'danger';
    return 'neutral';
  }

  function accountTone(status) {
    const value = String(status || '').toLowerCase();
    if (value === 'active') return 'success';
    if (['suspended', 'disabled'].includes(value)) return 'danger';
    return 'neutral';
  }

  function badge(status, tone) {
    return `<span class="alt-badge alt-badge--${tone} user-capitalize">${Portal.escapeHtml(displayStatus(status))}</span>`;
  }

  function skeletonTable(rows, columns) {
    return `<div class="alt-table-wrap" aria-hidden="true"><table class="alt-table alt-table--compact"><tbody>${Portal.states.skeletonRows(rows, columns)}</tbody></table></div>`;
  }

  function tableStateWrap(html) {
    return `<div class="alt-table-state">${html}</div>`;
  }

  function sliceForPage(key, items) {
    const perPage = PAGE_SIZES[key] || 15;
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, state.pages[key] || 1), totalPages);
    state.pages[key] = page;
    const start = (page - 1) * perPage;
    const end = Math.min(start + perPage, total);
    return {
      page,
      totalPages,
      total,
      start,
      end,
      items: items.slice(start, end)
    };
  }

  function paginationMarkup(key, pageData) {
    if (!pageData.total) return '';
    const pages = [];
    if (pageData.totalPages <= 7) {
      for (let page = 1; page <= pageData.totalPages; page += 1) pages.push(page);
    } else {
      pages.push(1);
      if (pageData.page > 3) pages.push('dots');
      const from = Math.max(2, pageData.page - 1);
      const to = Math.min(pageData.totalPages - 1, pageData.page + 1);
      for (let page = from; page <= to; page += 1) pages.push(page);
      if (pageData.page < pageData.totalPages - 2) pages.push('dots');
      pages.push(pageData.totalPages);
    }

    const pageButton = (page, label, disabled, current) => `
      <button type="button" class="alt-btn ${current ? 'alt-btn--primary' : 'alt-btn--ghost'} alt-btn--sm alt-page-btn" data-action="paginate" data-table-key="${key}" data-page="${page}" ${disabled ? 'disabled' : ''} ${current ? 'aria-current="page"' : ''}>${label}</button>
    `;
    const prev = `<button type="button" class="alt-btn alt-btn--outline alt-btn--sm alt-page-btn" data-action="paginate" data-table-key="${key}" data-page="${pageData.page - 1}" ${pageData.page <= 1 ? 'disabled' : ''} aria-label="Previous page"><i data-lucide="chevron-left"></i></button>`;
    const next = `<button type="button" class="alt-btn alt-btn--outline alt-btn--sm alt-page-btn" data-action="paginate" data-table-key="${key}" data-page="${pageData.page + 1}" ${pageData.page >= pageData.totalPages ? 'disabled' : ''} aria-label="Next page"><i data-lucide="chevron-right"></i></button>`;
    const pageButtons = pages.map((page) => (page === 'dots'
      ? '<span class="alt-muted alt-text-xs" aria-hidden="true">…</span>'
      : pageButton(page, page, false, page === pageData.page))).join('');

    return `<div class="alt-pagination">${prev}${pageButtons}${next}<span class="alt-pagination__info">Showing ${pageData.start + 1}–${pageData.end} of ${pageData.total}</span></div>`;
  }

  function errorState(title, message, actionLabel, actionName) {
    return Portal.states.error({
      title,
      message,
      action: {
        label: actionLabel,
        variant: 'outline',
        icon: 'refresh-cw',
        attrs: { 'data-action': actionName }
      }
    });
  }

  function totalBalance() {
    return state.auth.items.reduce((sum, account) => sum + parseFloat(account.balance || 0), 0);
  }

  function activeAccountCount() {
    return state.auth.items.filter((account) => String(account.status || '').toLowerCase() === 'active').length;
  }

  function setNavCount(name, value) {
    document.querySelectorAll(`[data-nav-count="${name}"]`).forEach((badgeElement) => {
      if (value === null || value === undefined || value <= 0) {
        badgeElement.hidden = true;
        badgeElement.textContent = '';
      } else {
        badgeElement.hidden = false;
        badgeElement.textContent = String(value);
      }
    });
  }

  function updateNavCounts() {
    setNavCount('accounts', state.auth.loading || state.auth.error ? null : state.auth.items.length);
    setNavCount('destinations', state.dest.loading || state.dest.error ? null : state.dest.items.length);
    setNavCount('pending', state.pending.loading || state.pending.error ? null : state.pending.items.length);
  }

  function updateOverviewMetrics() {
    const auth = state.auth;
    const dest = state.dest;
    const pending = state.pending;

    if (auth.loading) {
      setText('metric-balance', '—');
      setText('metric-balance-meta', 'Loading balance…');
      setText('metric-accounts', '—');
      setText('metric-accounts-meta', 'Loading accounts…');
    } else if (auth.error) {
      setText('metric-balance', '—');
      setText('metric-balance-meta', 'Balance unavailable');
      setText('metric-accounts', '—');
      setText('metric-accounts-meta', 'Accounts unavailable');
    } else {
      const count = auth.items.length;
      const active = activeAccountCount();
      setText('metric-balance', Portal.formatMoney(totalBalance()));
      setText('metric-balance-meta', count ? `${active} active of ${count} account${count === 1 ? '' : 's'}` : 'No SIP accounts yet');
      setText('metric-accounts', String(count));
      setText('metric-accounts-meta', count ? `${active} active account${active === 1 ? '' : 's'}` : 'Create your first SIP account');
    }

    if (dest.loading) {
      setText('metric-destinations', '—');
      setText('metric-destinations-meta', 'Loading destinations…');
    } else if (dest.error) {
      setText('metric-destinations', '—');
      setText('metric-destinations-meta', 'Destinations unavailable');
    } else {
      const count = dest.items.length;
      setText('metric-destinations', String(count));
      setText('metric-destinations-meta', count ? `${count} routed number${count === 1 ? '' : 's'}` : 'No numbers routed yet');
    }

    if (pending.loading) {
      setText('metric-pending', '—');
      setText('metric-pending-meta', 'Loading pending top-ups…');
    } else if (pending.error) {
      setText('metric-pending', '—');
      setText('metric-pending-meta', 'Pending top-ups unavailable');
    } else {
      const count = pending.items.length;
      const amount = pending.items.reduce((sum, item) => sum + parseFloat(item.amount || 0), 0);
      setText('metric-pending', String(count));
      setText('metric-pending-meta', count ? `${Portal.formatMoney(amount)} awaiting confirmation` : 'Nothing awaiting confirmation');
    }
  }

  function renderOverviewSipWidget() {
    const element = document.getElementById('overview-sip-widget');
    if (!element) return;
    const auth = state.auth;

    if (auth.loading) {
      setHtml(element, skeletonTable(4, 4));
      return;
    }

    if (auth.error) {
      setHtml(element, tableStateWrap(errorState('Could not load SIP accounts', 'Check your connection and try again.', 'Try again', 'retry-accounts')));
      return;
    }

    if (!auth.items.length) {
      setHtml(element, tableStateWrap(Portal.states.empty({
        title: 'No SIP accounts yet',
        message: 'Create a SIP account to start receiving calls and adding destinations.',
        icon: 'phone',
        compact: true,
        action: { label: 'New SIP account', icon: 'plus', attrs: { 'data-action': 'new-sip' } }
      })));
      return;
    }

    const pageData = sliceForPage('overviewSip', auth.items);
    const rows = pageData.items.map((account) => `
      <tr>
        <td><span class="alt-mono alt-table__primary">${Portal.escapeHtml(account.authusername)}</span></td>
        <td class="alt-table__num">${Portal.formatMoney(account.balance)}</td>
        <td>${badge(account.status, accountTone(account.status))}</td>
        <td class="alt-table__actions">
          <button type="button" class="alt-table__action" data-action="top-up" data-username="${Portal.escapeHtml(account.authusername)}"><i data-lucide="wallet"></i><span>Top up</span></button>
        </td>
      </tr>
    `).join('');

    setHtml(element, `
      <div class="alt-table-wrap">
        <table class="alt-table alt-table--compact">
          <thead>
            <tr><th>SIP account</th><th class="alt-table__num">Balance</th><th>Status</th><th class="alt-table__actions">Action</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${paginationMarkup('overviewSip', pageData)}
    `);
  }

  function renderOverviewActivityWidget() {
    const element = document.getElementById('overview-activity-widget');
    if (!element) return;
    const history = state.history;

    if (history.loading) {
      setHtml(element, skeletonTable(4, 3));
      return;
    }

    if (history.error) {
      setHtml(element, tableStateWrap(errorState('Could not load recent top-ups', 'Check your connection and try again.', 'Try again', 'retry-history')));
      return;
    }

    if (!history.items.length) {
      setHtml(element, tableStateWrap(Portal.states.empty({
        title: 'No top-ups yet',
        message: 'Completed prepaid purchases will appear here.',
        icon: 'receipt',
        compact: true,
        action: { label: 'Buy credits', icon: 'wallet', attrs: { 'data-action': 'top-up' } }
      })));
      return;
    }

    const pageData = sliceForPage('overviewActivity', history.items);
    const rows = pageData.items.map((item) => `
      <tr>
        <td class="alt-muted">${Portal.formatDate(item.created_at)}</td>
        <td class="alt-table__num">${Portal.formatMoney(item.amount)}</td>
        <td>${badge(item.status, transactionTone(item.status))}</td>
      </tr>
    `).join('');

    setHtml(element, `
      <div class="alt-table-wrap">
        <table class="alt-table alt-table--compact">
          <thead>
            <tr><th>Date</th><th class="alt-table__num">Amount</th><th>Status</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${paginationMarkup('overviewActivity', pageData)}
    `);
  }

  function renderSipAccountsPage() {
    const element = document.getElementById('sip-accounts-content');
    if (!element) return;
    const auth = state.auth;

    if (auth.loading) {
      setHtml(element, `<div class="alt-grid alt-grid--3">${Portal.states.skeletonCards(3)}</div>`);
      return;
    }

    if (auth.error) {
      setHtml(element, errorState('Could not load SIP accounts', 'Check your connection and try again.', 'Try again', 'retry-accounts'));
      return;
    }

    if (!auth.items.length) {
      setHtml(element, Portal.states.empty({
        title: 'No SIP accounts yet',
        message: 'Create a SIP account to start receiving calls, adding destinations and buying credits.',
        icon: 'phone',
        action: { label: 'New SIP account', icon: 'plus', attrs: { 'data-action': 'new-sip' } }
      }));
      return;
    }

    let destinationCounts = null;
    if (state.dest.loaded && !state.dest.error) {
      destinationCounts = state.dest.items.reduce((map, destination) => {
        map[destination.authusername] = (map[destination.authusername] || 0) + 1;
        return map;
      }, {});
    }

    const cards = auth.items.map((account) => {
      const count = destinationCounts ? (destinationCounts[account.authusername] || 0) : null;
      const meta = count === null
        ? ''
        : `<div class="user-sip-card__meta"><i data-lucide="map-pin"></i><span>${count} destination${count === 1 ? '' : 's'}</span></div>`;

      return `
        <div class="alt-card alt-card--pad alt-card--interactive user-sip-card">
          <div class="user-sip-card__top">
            <div>
              <span class="alt-metric__label">SIP number</span>
              <div class="user-sip-number alt-mono">${Portal.escapeHtml(account.authusername)}</div>
            </div>
            ${badge(account.status, accountTone(account.status))}
          </div>
          <div>
            <span class="alt-metric__label">Available balance</span>
            <div class="user-sip-balance alt-num">${Portal.formatMoney(account.balance)}</div>
          </div>
          ${meta}
          <div class="user-sip-card__actions">
            <button type="button" class="alt-btn alt-btn--primary alt-btn--sm" data-action="top-up" data-username="${Portal.escapeHtml(account.authusername)}">
              <i data-lucide="wallet"></i>Top up
            </button>
            <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-action="copy-sip" data-value="${Portal.escapeHtml(account.authusername)}">
              <i data-lucide="copy"></i>Copy
            </button>
            <button type="button" class="alt-icon-btn alt-icon-btn--sm alt-icon-btn--danger" data-action="delete-sip" data-username="${Portal.escapeHtml(account.authusername)}" aria-label="Delete SIP account ${Portal.escapeHtml(account.authusername)}">
              <i data-lucide="trash-2"></i>
            </button>
          </div>
        </div>
      `;
    }).join('');

    setHtml(element, `<div class="alt-grid alt-grid--3">${cards}</div>`);
  }

  function renderDestinationsPage() {
    const element = document.getElementById('destinations-content');
    const countElement = document.getElementById('destination-count');
    if (!element) return;
    const dest = state.dest;

    if (dest.loading) {
      if (countElement) countElement.textContent = 'Loading…';
      setHtml(element, skeletonTable(5, 3));
      return;
    }

    if (dest.error) {
      if (countElement) countElement.textContent = 'Unavailable';
      setHtml(element, tableStateWrap(errorState('Could not load destinations', 'Check your connection and try again.', 'Try again', 'retry-destinations')));
      return;
    }

    if (!dest.items.length) {
      if (countElement) countElement.textContent = '0 destinations';
      setHtml(element, tableStateWrap(Portal.states.empty({
        title: 'No destinations yet',
        message: 'Add a destination number to route incoming calls to one of your SIP accounts.',
        icon: 'map-pin',
        action: { label: 'Add destination', icon: 'plus', attrs: { 'data-action': 'add-destination' } }
      })));
      return;
    }

    const query = state.destinationQuery.trim().toLowerCase();
    const filtered = query
      ? dest.items.filter((item) => String(item.authusername || '').toLowerCase().includes(query) || String(item.destination || '').toLowerCase().includes(query))
      : dest.items;

    if (countElement) {
      countElement.textContent = query
        ? `${filtered.length} of ${dest.items.length} destination${dest.items.length === 1 ? '' : 's'}`
        : `${dest.items.length} destination${dest.items.length === 1 ? '' : 's'}`;
    }

    if (!filtered.length) {
      setHtml(element, tableStateWrap(Portal.states.empty({
        title: 'No matching destinations',
        message: `No destinations match “${state.destinationQuery.trim()}”.`,
        icon: 'search',
        compact: true,
        action: { label: 'Clear search', icon: 'x', variant: 'outline', attrs: { 'data-action': 'clear-dest-search' } }
      })));
      return;
    }

    const pageData = sliceForPage('destinations', filtered);
    const rows = pageData.items.map((item) => `
      <tr>
        <td><span class="alt-mono alt-table__primary">${Portal.escapeHtml(item.authusername)}</span></td>
        <td><span class="alt-mono">${Portal.escapeHtml(item.destination)}</span></td>
        <td class="alt-table__actions">
          <button type="button" class="alt-table__action alt-table__action--danger" data-action="delete-destination" data-username="${Portal.escapeHtml(item.authusername)}" data-destination="${Portal.escapeHtml(item.destination)}" aria-label="Delete destination ${Portal.escapeHtml(item.destination)}">
            <i data-lucide="trash-2"></i><span>Delete</span>
          </button>
        </td>
      </tr>
    `).join('');

    setHtml(element, `
      <div class="alt-table-wrap">
        <table class="alt-table alt-table--compact">
          <thead>
            <tr><th>SIP account</th><th>Destination</th><th class="alt-table__actions">Action</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${paginationMarkup('destinations', pageData)}
    `);
  }

  function transactionRow(item) {
    return `
      <tr>
        <td class="alt-muted">${Portal.formatDate(item.created_at)}</td>
        <td><span class="alt-mono">${Portal.escapeHtml(item.authusername)}</span></td>
        <td class="alt-table__num">${Portal.formatMoney(item.amount)}</td>
        <td>${badge(item.status, transactionTone(item.status))}</td>
      </tr>
    `;
  }

  function renderBillingPanel(kind) {
    const isHistory = kind === 'history';
    const source = isHistory ? state.history : state.pending;
    const element = document.getElementById(isHistory ? 'billing-history-content' : 'billing-pending-content');
    if (!element) return;

    if (source.loading) {
      setHtml(element, skeletonTable(5, 4));
      return;
    }

    if (source.error) {
      setHtml(element, tableStateWrap(errorState(
        isHistory ? 'Could not load purchase history' : 'Could not load pending top-ups',
        'Check your connection and try again.',
        'Try again',
        isHistory ? 'retry-history' : 'retry-pending'
      )));
      return;
    }

    if (!source.items.length) {
      setHtml(element, tableStateWrap(Portal.states.empty({
        title: isHistory ? 'No purchase history yet' : 'No pending top-ups',
        message: isHistory ? 'Completed prepaid purchases will appear here.' : 'Top-ups that are still being confirmed will appear here.',
        icon: isHistory ? 'receipt' : 'clock',
        compact: true
      })));
      return;
    }

    const pageKey = isHistory ? 'billingHistory' : 'billingPending';
    const pageData = sliceForPage(pageKey, source.items);
    const rows = pageData.items.map(transactionRow).join('');
    setHtml(element, `
      <div class="alt-table-wrap">
        <table class="alt-table alt-table--compact">
          <thead>
            <tr><th>Date</th><th>Account</th><th class="alt-table__num">Amount</th><th>Status</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${paginationMarkup(pageKey, pageData)}
    `);
  }

  function updatePendingCountBadge() {
    document.querySelectorAll('[data-pending-count]').forEach((badgeElement) => {
      const pending = state.pending;
      if (pending.loading || pending.error || pending.items.length === 0) {
        badgeElement.hidden = true;
        badgeElement.textContent = '';
      } else {
        badgeElement.hidden = false;
        badgeElement.textContent = String(pending.items.length);
      }
    });
  }

  function renderBillingDependents() {
    renderBillingPanel('history');
    renderBillingPanel('pending');
    renderOverviewActivityWidget();
    updatePendingCountBadge();
    updateOverviewMetrics();
    updateNavCounts();
  }

  function renderProfileError() {
    const box = document.getElementById('profile-load-error');
    const message = document.getElementById('profile-load-error-message');
    if (!box) return;
    if (state.profile.error) {
      box.hidden = false;
      if (message) message.textContent = state.profile.error;
      Portal.refreshIcons();
    } else {
      box.hidden = true;
    }
  }

  function applyUser(user) {
    currentUser = user || null;
    const displayName = user?.fullname || 'Subscriber';
    const initials = Portal.initials(displayName);

    document.querySelectorAll('[data-user-name]').forEach((element) => { element.textContent = displayName; });
    document.querySelectorAll('[data-user-initial]').forEach((element) => { element.textContent = initials; });
    document.querySelectorAll('[data-user-email]').forEach((element) => { element.textContent = user?.emailaddress || 'Set your email address'; });

    const firstName = displayName.trim().split(/\s+/)[0] || 'there';
    const context = document.getElementById('overview-context');
    if (context) {
      context.textContent = `Welcome back, ${firstName}. Here is what is happening with your phone numbers.`;
    }

    const fullnameInput = document.getElementById('settingsFullname');
    const emailInput = document.getElementById('settingsEmail');
    if (fullnameInput) fullnameInput.value = user?.fullname || '';
    if (emailInput) emailInput.value = user?.emailaddress || '';
  }

  async function loadProfile() {
    state.profile.loading = true;
    state.profile.error = null;
    renderProfileError();

    try {
      const response = await apiRequest('/user');
      const user = response?.data || response;
      applyUser(user);
      state.profile.loading = false;
    } catch (error) {
      if (isSessionExpired(error)) return;
      state.profile.loading = false;
      state.profile.error = error?.message || 'Check your connection and try again.';
      renderProfileError();
    }
  }

  function renderAuthDependents() {
    renderSipAccountsPage();
    renderOverviewSipWidget();
    updateOverviewMetrics();
    updateNavCounts();
  }

  function renderDestinationDependents() {
    renderDestinationsPage();
    renderSipAccountsPage();
    updateOverviewMetrics();
    updateNavCounts();
  }

  async function loadAuthAccounts() {
    state.auth.loading = true;
    state.auth.error = null;
    renderAuthDependents();

    try {
      const response = await apiRequest('/auth-users');
      state.auth.items = extractArray(response);
      state.auth.loading = false;
      state.auth.loaded = true;
      renderAuthDependents();
    } catch (error) {
      if (isSessionExpired(error)) return;
      state.auth.loading = false;
      state.auth.error = error?.message || 'Could not load SIP accounts.';
      renderAuthDependents();
    }
  }

  async function loadDestinations() {
    state.dest.loading = true;
    state.dest.error = null;
    renderDestinationDependents();

    try {
      const response = await apiRequest('/my-destinations');
      const result = extractDestinations(response);
      state.dest.items = result.items;
      state.dest.loading = false;
      state.dest.loaded = true;
      renderDestinationDependents();
    } catch (error) {
      if (isSessionExpired(error)) return;
      state.dest.loading = false;
      state.dest.error = error?.message || 'Could not load destinations.';
      renderDestinationDependents();
    }
  }

  async function loadHistoryItems() {
    state.history.loading = true;
    state.history.error = null;
    renderBillingDependents();

    try {
      const response = await apiRequest('/purchase-history');
      state.history.items = extractArray(response);
      state.history.loading = false;
      state.history.loaded = true;
      renderBillingDependents();
    } catch (error) {
      if (isSessionExpired(error)) return;
      state.history.loading = false;
      state.history.error = error?.message || 'Could not load purchase history.';
      renderBillingDependents();
    }
  }

  async function loadPendingItems() {
    state.pending.loading = true;
    state.pending.error = null;
    renderBillingDependents();

    try {
      const response = await apiRequest('/purchase-history/pending');
      state.pending.items = extractArray(response);
      state.pending.loading = false;
      state.pending.loaded = true;
      renderBillingDependents();
    } catch (error) {
      if (isSessionExpired(error)) return;
      state.pending.loading = false;
      state.pending.error = error?.message || 'Could not load pending top-ups.';
      renderBillingDependents();
    }
  }

  async function loadBillingData() {
    await Promise.allSettled([loadHistoryItems(), loadPendingItems()]);
  }

  async function loadAll() {
    await Promise.allSettled([
      loadProfile(),
      loadAuthAccounts(),
      loadDestinations(),
      loadBillingData()
    ]);
  }

  function renderAll() {
    renderProfileError();
    renderAuthDependents();
    renderDestinationsPage();
    renderBillingDependents();
  }

  async function verifyPaymentRedirect() {
    const urlParams = new URLSearchParams(window.location.search);
    const reference = urlParams.get('trxref') || urlParams.get('reference');
    if (!reference) return false;

    window.history.replaceState({}, document.title, window.location.pathname + (window.location.hash || ''));

    try {
      Portal.toast('Verifying payment…', { type: 'info', title: 'Checking payment', duration: 4000 });
      const verifyRes = await apiRequest('/payments/verify', {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
        body: JSON.stringify({ reference })
      });

      if (verifyRes.status) {
        Portal.toast(
          verifyRes.pending ? 'Payment received. Your credit is being applied.' : 'Credits purchased successfully.',
          {
            type: verifyRes.pending ? 'info' : 'success',
            title: verifyRes.pending ? 'Payment processing' : 'Payment confirmed'
          }
        );
        localStorage.removeItem('pendingPayment');
      } else {
        Portal.toast(verifyRes.message || 'Contact support if you were charged.', {
          type: 'danger',
          title: 'Payment could not be verified'
        });
      }
    } catch (error) {
      Portal.toast(error?.message || 'Check your connection and try again.', {
        type: 'danger',
        title: 'Payment verification failed'
      });
    }

    return true;
  }

  async function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.className = 'alt-visually-hidden';
    area.value = text;
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) throw new Error('Copy failed');
  }

  async function copyText(text, label) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        await fallbackCopy(text);
      }
      Portal.toast(`${label} copied to clipboard.`, { type: 'success', title: 'Copied', duration: 2500 });
    } catch (error) {
      Portal.toast('Select the value and copy it manually.', { type: 'danger', title: 'Could not copy automatically' });
    }
  }

  function showSettingsFormError(message) {
    const box = document.getElementById('settings-form-error');
    const text = document.getElementById('settings-form-error-message');
    if (!box) return;
    if (text) text.textContent = message;
    box.hidden = false;
    Portal.refreshIcons();
  }

  function hideSettingsFormError() {
    const box = document.getElementById('settings-form-error');
    if (box) box.hidden = true;
  }

  function openCreateSipDialog() {
    const layer = Portal.openDialog({
      title: 'New SIP account',
      description: 'A unique 6-digit SIP number and password will be generated for you.',
      size: 'sm',
      content: `
        <div class="alt-stack">
          <div class="alt-alert alt-alert--info">
            <span class="alt-alert__icon"><i data-lucide="info"></i></span>
            <div class="alt-alert__content"><span>You can add destinations and prepaid credits after the account is created.</span></div>
          </div>
          <div class="alt-alert alt-alert--danger" data-create-error hidden role="alert">
            <span class="alt-alert__icon"><i data-lucide="circle-x"></i></span>
            <div class="alt-alert__content"><span data-create-error-message></span></div>
          </div>
        </div>
      `,
      footer: `
        <button type="button" class="alt-btn alt-btn--outline" data-create-cancel>Cancel</button>
        <button type="button" class="alt-btn alt-btn--primary" data-create-submit>Generate account</button>
      `
    });

    const errorBox = layer.body.querySelector('[data-create-error]');
    const errorMessage = layer.body.querySelector('[data-create-error-message]');
    const cancelButton = layer.footer.querySelector('[data-create-cancel]');
    const submitButton = layer.footer.querySelector('[data-create-submit]');

    cancelButton.addEventListener('click', layer.close);
    submitButton.addEventListener('click', async () => {
      errorBox.hidden = true;
      Portal.setButtonLoading(submitButton, true, 'Generating…');
      layer.setBusy(true);

      try {
        const response = await apiRequest('/auth-users', { method: 'POST', body: JSON.stringify({}) });
        layer.close();
        await loadAuthAccounts();
        Portal.toast('SIP account created.', { type: 'success', title: 'Created' });
        showCredentials(response.authusername, response.authpassword);
      } catch (error) {
        layer.setBusy(false);
        Portal.setButtonLoading(submitButton, false);
        if (isSessionExpired(error)) {
          layer.close();
          return;
        }
        errorMessage.textContent = error?.message || 'Could not create a SIP account. Try again.';
        errorBox.hidden = false;
        Portal.refreshIcons();
      }
    });
  }

  function showCredentials(username, password) {
    const layer = Portal.openDialog({
      title: 'SIP account created',
      description: 'Save these credentials now. The password will not be shown again.',
      size: 'md',
      content: `
        <div class="alt-stack">
          <div class="alt-alert alt-alert--warning">
            <span class="alt-alert__icon"><i data-lucide="triangle-alert"></i></span>
            <div class="alt-alert__content"><span>Store the SIP number and password somewhere safe before closing this dialog.</span></div>
          </div>
          <div class="user-credentials">
            <div class="user-credential-row">
              <div>
                <span class="alt-eyebrow">SIP number</span>
                <div class="user-credential-value alt-mono">${Portal.escapeHtml(username)}</div>
              </div>
              <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-copy-value="${Portal.escapeHtml(username)}" data-copy-label="SIP number">
                <i data-lucide="copy"></i>Copy
              </button>
            </div>
            <div class="user-credential-row">
              <div>
                <span class="alt-eyebrow">Password</span>
                <div class="user-credential-value alt-mono">${Portal.escapeHtml(password)}</div>
              </div>
              <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-copy-value="${Portal.escapeHtml(password)}" data-copy-label="Password">
                <i data-lucide="copy"></i>Copy
              </button>
            </div>
          </div>
        </div>
      `,
      footer: '<button type="button" class="alt-btn alt-btn--primary alt-btn--block" data-credentials-done>Done</button>'
    });

    layer.body.querySelectorAll('[data-copy-value]').forEach((button) => {
      button.addEventListener('click', () => copyText(button.dataset.copyValue, button.dataset.copyLabel || 'Value'));
    });
    layer.footer.querySelector('[data-credentials-done]').addEventListener('click', layer.close);
  }

  function openTopUpDialog(username) {
    if (state.auth.loading) {
      Portal.toast('Still loading your SIP accounts. Try again in a moment.', { type: 'info', title: 'Please wait' });
      return;
    }
    if (state.auth.error) {
      Portal.toast('Could not load your SIP accounts. Retry first.', { type: 'danger', title: 'Accounts unavailable' });
      return;
    }
    if (!state.auth.items.length) {
      Portal.toast('Create a SIP account before buying credits.', { type: 'warning', title: 'No SIP accounts yet' });
      return;
    }

    const selected = username && state.auth.items.some((account) => account.authusername === username)
      ? username
      : state.auth.items[0].authusername;

    const options = state.auth.items.map((account) => `
      <option value="${Portal.escapeHtml(account.authusername)}" ${account.authusername === selected ? 'selected' : ''}>
        ${Portal.escapeHtml(account.authusername)} — ${Portal.formatMoney(account.balance)}
      </option>
    `).join('');

    const layer = Portal.openDialog({
      title: 'Buy prepaid credits',
      description: 'Choose an account and amount. You will continue to Paystack to complete the payment securely.',
      size: 'md',
      className: 'alt-dialog--topup',
      content: `
        <form id="topup-form" class="alt-stack">
          <div class="alt-field">
            <label class="alt-label" for="topup-account">SIP account</label>
            <select id="topup-account" name="authusername" class="alt-select" required>${options}</select>
          </div>
          <div class="alt-field">
            <label class="alt-label" for="topup-amount">Amount (GHS) <span class="alt-required" aria-hidden="true">*</span></label>
            <input id="topup-amount" name="amount" class="alt-input" type="number" min="1" step="0.01" inputmode="decimal" required placeholder="e.g. 50">
            <span class="alt-field__help">Enter an amount or choose a quick option below.</span>
          </div>
          <div class="user-quick-amounts" role="group" aria-label="Quick amounts">
            <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-quick-amount="50">GH₵50</button>
            <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-quick-amount="100">GH₵100</button>
            <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-quick-amount="200">GH₵200</button>
            <button type="button" class="alt-btn alt-btn--outline alt-btn--sm" data-quick-amount="500">GH₵500</button>
          </div>
          <div class="alt-alert alt-alert--danger" data-topup-error hidden role="alert">
            <span class="alt-alert__icon"><i data-lucide="circle-x"></i></span>
            <div class="alt-alert__content"><span data-topup-error-message></span></div>
          </div>
        </form>
      `,
      footer: `
        <button type="button" class="alt-btn alt-btn--outline" data-topup-cancel>Cancel</button>
        <button type="submit" form="topup-form" class="alt-btn alt-btn--primary">Continue to payment</button>
      `
    });

    const form = layer.body.querySelector('#topup-form');
    const accountSelect = layer.body.querySelector('#topup-account');
    const amountInput = layer.body.querySelector('#topup-amount');
    const errorBox = layer.body.querySelector('[data-topup-error]');
    const errorMessage = layer.body.querySelector('[data-topup-error-message]');
    const cancelButton = layer.footer.querySelector('[data-topup-cancel]');
    const submitButton = layer.footer.querySelector('button[type="submit"]');

    cancelButton.addEventListener('click', layer.close);
    layer.body.querySelectorAll('[data-quick-amount]').forEach((button) => {
      button.addEventListener('click', () => {
        amountInput.value = button.dataset.quickAmount;
        amountInput.focus();
      });
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.hidden = true;

      const authusername = accountSelect.value;
      const amount = parseFloat(amountInput.value);

      if (!authusername) {
        errorMessage.textContent = 'Select a SIP account.';
        errorBox.hidden = false;
        accountSelect.focus();
        return;
      }
      if (!Number.isFinite(amount) || amount < 1) {
        errorMessage.textContent = 'Enter an amount of at least GH₵1.00.';
        errorBox.hidden = false;
        amountInput.focus();
        return;
      }

      Portal.setButtonLoading(submitButton, true, 'Initializing…');
      layer.setBusy(true);

      try {
        const email = currentUser?.emailaddress || '';
        const response = await apiRequest('/payments/initialize', {
          method: 'POST',
          body: JSON.stringify({ authusername, amount, email })
        });

        if (!response.status) throw new Error(response.message || 'Could not start payment.');
        const authorizationUrl = response.data?.authorization_url;
        if (!authorizationUrl) throw new Error('No payment link was returned. Try again.');

        localStorage.setItem('pendingPayment', JSON.stringify({
          authusername,
          reference: response.data?.reference || ''
        }));
        window.location.href = authorizationUrl;
      } catch (error) {
        layer.setBusy(false);
        Portal.setButtonLoading(submitButton, false);
        if (isSessionExpired(error)) {
          layer.close();
          return;
        }
        errorMessage.textContent = error?.message || 'Could not start payment. Try again.';
        errorBox.hidden = false;
        Portal.refreshIcons();
      }
    });
  }

  function openAddDestinationDrawer() {
    if (state.auth.loading) {
      Portal.toast('Still loading your SIP accounts. Try again in a moment.', { type: 'info', title: 'Please wait' });
      return;
    }
    if (state.auth.error) {
      Portal.toast('Could not load your SIP accounts. Retry first.', { type: 'danger', title: 'Accounts unavailable' });
      return;
    }
    if (!state.auth.items.length) {
      Portal.toast('Create a SIP account before adding a destination.', { type: 'warning', title: 'No SIP accounts yet' });
      return;
    }

    const options = state.auth.items.map((account) => `
      <option value="${Portal.escapeHtml(account.authusername)}">${Portal.escapeHtml(account.authusername)} — ${Portal.formatMoney(account.balance)}</option>
    `).join('');

    const layer = Portal.openDrawer({
      title: 'Add destination',
      description: 'Route incoming calls from a destination number to one of your SIP accounts.',
      size: 'md',
      content: `
        <form id="destination-form" class="alt-stack">
          <div class="alt-field">
            <label class="alt-label" for="destination-account">SIP account <span class="alt-required" aria-hidden="true">*</span></label>
            <select id="destination-account" name="authusername" class="alt-select" required>${options}</select>
          </div>
          <div class="alt-field">
            <label class="alt-label" for="destination-number">Destination number <span class="alt-required" aria-hidden="true">*</span></label>
            <input id="destination-number" name="destination" class="alt-input" type="tel" inputmode="tel" autocomplete="off" required placeholder="e.g. 233240000000">
            <span class="alt-field__help">Include the country code, for example 233240000000.</span>
          </div>
          <div class="alt-alert alt-alert--danger" data-destination-error hidden role="alert">
            <span class="alt-alert__icon"><i data-lucide="circle-x"></i></span>
            <div class="alt-alert__content"><span data-destination-error-message></span></div>
          </div>
        </form>
      `,
      footer: `
        <button type="button" class="alt-btn alt-btn--outline" data-destination-cancel>Cancel</button>
        <button type="submit" form="destination-form" class="alt-btn alt-btn--primary">Save route</button>
      `
    });

    const form = layer.body.querySelector('#destination-form');
    const accountSelect = layer.body.querySelector('#destination-account');
    const destinationInput = layer.body.querySelector('#destination-number');
    const errorBox = layer.body.querySelector('[data-destination-error]');
    const errorMessage = layer.body.querySelector('[data-destination-error-message]');
    const cancelButton = layer.footer.querySelector('[data-destination-cancel]');
    const submitButton = layer.footer.querySelector('button[type="submit"]');

    cancelButton.addEventListener('click', layer.close);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      errorBox.hidden = true;

      const authusername = accountSelect.value;
      const destination = destinationInput.value.trim();
      if (!destination) {
        errorMessage.textContent = 'Enter a destination number.';
        errorBox.hidden = false;
        destinationInput.focus();
        return;
      }

      Portal.setButtonLoading(submitButton, true, 'Saving…');
      layer.setBusy(true);

      try {
        await apiRequest('/destinations', {
          method: 'POST',
          body: JSON.stringify({ authusername, destination })
        });
        layer.close();
        Portal.toast('Destination added.', { type: 'success', title: 'Added' });
        await loadDestinations();
      } catch (error) {
        layer.setBusy(false);
        Portal.setButtonLoading(submitButton, false);
        if (isSessionExpired(error)) {
          layer.close();
          return;
        }
        errorMessage.textContent = error?.message || 'Could not add this destination. Try again.';
        errorBox.hidden = false;
        Portal.refreshIcons();
      }
    });
  }

  async function confirmDeleteSip(username) {
    const linked = state.dest.loaded && !state.dest.error
      ? state.dest.items.filter((item) => item.authusername === username).length
      : null;
    const linkedText = linked === null
      ? 'Any destinations linked to it will also be removed.'
      : `This also removes ${linked} linked destination${linked === 1 ? '' : 's'}.`;

    const accepted = await Portal.confirm({
      title: `Delete SIP account ${username}?`,
      message: `${linkedText} This action cannot be undone.`,
      confirmLabel: 'Delete SIP account'
    });
    if (!accepted) return;

    try {
      await apiRequest('/auth-users', {
        method: 'DELETE',
        body: JSON.stringify({ authusername: username })
      });
      Portal.toast('SIP account deleted.', { type: 'success', title: 'Deleted' });
      await Promise.all([loadAuthAccounts(), loadDestinations()]);
    } catch (error) {
      if (isSessionExpired(error)) return;
      Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete SIP account' });
    }
  }

  async function confirmDeleteDestination(username, destination) {
    const accepted = await Portal.confirm({
      title: `Delete destination ${destination}?`,
      message: `Calls to ${destination} will no longer route to SIP account ${username}. This action cannot be undone.`,
      confirmLabel: 'Delete destination'
    });
    if (!accepted) return;

    try {
      await apiRequest('/destinations', {
        method: 'DELETE',
        body: JSON.stringify({ authusername: username, destination })
      });
      Portal.toast('Destination deleted.', { type: 'success', title: 'Deleted' });
      await loadDestinations();
    } catch (error) {
      if (isSessionExpired(error)) return;
      Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete destination' });
    }
  }

  async function confirmLogout() {
    const accepted = await Portal.confirm({
      title: 'Log out of Altfon Portal?',
      message: 'You will need to sign in again to manage your SIP accounts.',
      confirmLabel: 'Log out',
      tone: 'primary'
    });
    if (accepted) Auth.logout();
  }

  function activateBillingTab(name, focusTab) {
    const selected = name === 'pending' ? 'pending' : 'history';
    document.querySelectorAll('[data-billing-tab]').forEach((tab) => {
      const active = tab.dataset.billingTab === selected;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    });
    const historyPanel = document.getElementById('billing-panel-history');
    const pendingPanel = document.getElementById('billing-panel-pending');
    if (historyPanel) historyPanel.hidden = selected !== 'history';
    if (pendingPanel) pendingPanel.hidden = selected !== 'pending';
  }

  function initBillingTabs() {
    const tabs = Array.from(document.querySelectorAll('[data-billing-tab]'));
    if (!tabs.length) return;

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activateBillingTab(tab.dataset.billingTab, false));
      tab.addEventListener('keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        let nextIndex = index;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = tabs.length - 1;
        activateBillingTab(tabs[nextIndex].dataset.billingTab, true);
      });
    });
  }

  function showUserRoute(route) {
    const resolved = Object.prototype.hasOwnProperty.call(ROUTE_TITLES, route) ? route : 'overview';

    document.querySelectorAll('[data-user-view]').forEach((view) => {
      view.hidden = view.dataset.userView !== resolved;
    });

    document.querySelectorAll('[data-user-nav]').forEach((link) => {
      const active = link.dataset.userNav === resolved;
      link.classList.toggle('is-active', active);
      if (active) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });

    const title = ROUTE_TITLES[resolved];
    document.title = `${title} | Altfon Portal`;
    Portal.closeMenus();
    window.scrollTo(0, 0);
  }

  async function handleContentAction(element) {
    const action = element.dataset.action;
    if (!action) return;

    if (action === 'new-sip') {
      openCreateSipDialog();
    } else if (action === 'top-up') {
      openTopUpDialog(element.dataset.username || '');
    } else if (action === 'add-destination') {
      openAddDestinationDrawer();
    } else if (action === 'retry-profile') {
      await loadProfile();
    } else if (action === 'retry-accounts') {
      await loadAuthAccounts();
    } else if (action === 'retry-destinations') {
      await loadDestinations();
    } else if (action === 'retry-history') {
      await loadHistoryItems();
    } else if (action === 'retry-pending') {
      await loadPendingItems();
    } else if (action === 'refresh-billing') {
      element.disabled = true;
      await loadBillingData();
      element.disabled = false;
      Portal.refreshIcons();
    } else if (action === 'delete-sip') {
      await confirmDeleteSip(element.dataset.username || '');
    } else if (action === 'delete-destination') {
      await confirmDeleteDestination(element.dataset.username || '', element.dataset.destination || '');
    } else if (action === 'copy-sip') {
      await copyText(element.dataset.value || '', 'SIP number');
    } else if (action === 'clear-dest-search') {
      state.destinationQuery = '';
      state.pages.destinations = 1;
      const searchInput = document.getElementById('dest-search');
      if (searchInput) {
        searchInput.value = '';
        searchInput.focus();
      }
      renderDestinationsPage();
    } else if (action === 'paginate') {
      const key = element.dataset.tableKey;
      const page = Number(element.dataset.page);
      if (!key || !Number.isFinite(page)) return;
      state.pages[key] = page;
      if (key === 'overviewSip') {
        renderOverviewSipWidget();
      } else if (key === 'overviewActivity') {
        renderOverviewActivityWidget();
      } else if (key === 'destinations') {
        renderDestinationsPage();
      } else if (key === 'billingHistory') {
        renderBillingPanel('history');
      } else if (key === 'billingPending') {
        renderBillingPanel('pending');
      }
    }
  }

  function bindEvents() {
    const content = document.getElementById('user-content');
    if (content) {
      content.addEventListener('click', (event) => {
        const actionElement = event.target.closest('[data-action]');
        if (!actionElement || !content.contains(actionElement)) return;
        handleContentAction(actionElement);
      });
    }

    const searchInput = document.getElementById('dest-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        state.destinationQuery = searchInput.value;
        state.pages.destinations = 1;
        renderDestinationsPage();
      });
    }

    const profileForm = document.getElementById('profileForm');
    if (profileForm) {
      profileForm.addEventListener('input', hideSettingsFormError);
      profileForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideSettingsFormError();

        const fullname = document.getElementById('settingsFullname').value.trim();
        const emailaddress = document.getElementById('settingsEmail').value.trim();
        const password = document.getElementById('settingsPassword').value;

        if (!fullname || !emailaddress) {
          showSettingsFormError('Enter your full name and email address.');
          return;
        }

        const submitButton = profileForm.querySelector('button[type="submit"]');
        Portal.setButtonLoading(submitButton, true, 'Saving…');
        try {
          await apiRequest('/update-profile', {
            method: 'POST',
            body: JSON.stringify({ fullname, emailaddress, password })
          });
          document.getElementById('settingsPassword').value = '';
          Portal.toast('Profile updated.', { type: 'success', title: 'Saved' });
          await loadProfile();
        } catch (error) {
          if (isSessionExpired(error)) return;
          showSettingsFormError(error?.message || 'Could not save your changes. Try again.');
        } finally {
          Portal.setButtonLoading(submitButton, false);
        }
      });
    }

    document.querySelectorAll('[data-user-logout]').forEach((button) => {
      button.addEventListener('click', confirmLogout);
    });

    initBillingTabs();
  }

  async function bootstrap() {
    renderAll();
    bindEvents();

    const paymentVerification = verifyPaymentRedirect();
    const active = await UserSession.ready();
    await paymentVerification;

    if (!active) {
      window.location.href = 'login?expired=1&next=' + encodeURIComponent('dashboard');
      return;
    }

    router = Portal.createHashRouter({
      defaultRoute: 'overview',
      routes: {
        overview: () => showUserRoute('overview'),
        'sip-accounts': () => showUserRoute('sip-accounts'),
        destinations: () => showUserRoute('destinations'),
        billing: () => showUserRoute('billing'),
        settings: () => showUserRoute('settings')
      }
    });

    await router.start();
    await loadAll();
  }

  bootstrap();
})();
