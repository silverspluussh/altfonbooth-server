const AdminSession = new SessionManager({
    apiBase: CONFIG.API_BASE,
    tokenKey: 'altfon_admin_token',
    userKey: 'altfon_admin_user',
    refreshPath: '/admin/refresh',
    logoutPath: '/admin/logout',
    loginUrl: 'admin#login',
    idleMs: 15 * 60 * 1000,
    warningMs: 13 * 60 * 1000,
    refreshLeadMs: 10 * 60 * 1000,
    toast: (message, type) => {
        const tone = type === 'error' ? 'danger' : (type || 'info');
        if (window.Portal && Portal.toast) {
            Portal.toast(message, { type: tone });
        } else {
            UI.showToast(message, type);
        }
    },
    onExpire: () => {
        showAdminLogin('Your session expired. Please sign in again.', 'warning');
        window.location.hash = 'login';
    }
});

function setAdminLoginAlert(message, tone, title) {
    const alert = document.getElementById('admin-login-alert');
    const alertIcon = document.getElementById('admin-login-alert-icon');
    const alertTitle = document.getElementById('admin-login-alert-title');
    const alertMessage = document.getElementById('admin-login-alert-message');
    if (!alert) return;

    if (!message) {
        alert.hidden = true;
        return;
    }

    const resolvedTone = tone || 'danger';
    const titles = {
        danger: 'Sign in failed',
        warning: 'Session expired',
        success: 'Signed in',
        info: 'Notice'
    };
    const icons = {
        danger: 'circle-x',
        warning: 'triangle-alert',
        success: 'circle-check',
        info: 'info'
    };

    alert.className = `alt-alert alt-alert--${resolvedTone}`;
    alert.hidden = false;
    if (alertTitle) alertTitle.textContent = title || titles[resolvedTone] || 'Notice';
    if (alertMessage) alertMessage.textContent = message;
    if (alertIcon) alertIcon.innerHTML = `<i data-lucide="${icons[resolvedTone] || 'info'}"></i>`;
    if (window.Portal) Portal.refreshIcons();
}

function hideAdminLoginAlert() {
    const alert = document.getElementById('admin-login-alert');
    if (alert) alert.hidden = true;
}

function showAdminLogin(message, tone) {
    const app = document.getElementById('app-view');
    const login = document.getElementById('login-view');
    if (app) app.classList.add('is-hidden');
    if (login) login.classList.remove('is-hidden');
    document.body.classList.remove('is-sidebar-open', 'is-modal-open');
    document.querySelectorAll('.alt-sidebar.is-open').forEach((sidebar) => sidebar.classList.remove('is-open'));
    document.querySelectorAll('.alt-sidebar-scrim.is-open').forEach((scrim) => scrim.classList.remove('is-open'));
    if (window.Portal && Portal.closeMenus) Portal.closeMenus();

    if (message) {
        setAdminLoginAlert(message, tone || 'danger');
    } else {
        hideAdminLoginAlert();
    }
}

function showAdminApp() {
    const app = document.getElementById('app-view');
    const login = document.getElementById('login-view');
    if (login) login.classList.add('is-hidden');
    if (app) app.classList.remove('is-hidden');
}

function syncAdminShell(user) {
    const name = user?.name || user?.username || 'Admin';
    const roleLabels = { super_admin: 'Super admin', manager: 'Manager' };
    const role = roleLabels[user?.role] || user?.role || 'Administrator';
    const initials = window.Portal && Portal.initials ? Portal.initials(name) : name.slice(0, 2).toUpperCase();

    document.querySelectorAll('[data-admin-name]').forEach((element) => { element.textContent = name; });
    document.querySelectorAll('[data-admin-role]').forEach((element) => { element.textContent = role; });
    document.querySelectorAll('[data-admin-initial]').forEach((element) => { element.textContent = initials; });
    document.querySelectorAll('[data-admin-super-only]').forEach((element) => {
        element.hidden = user?.role !== 'super_admin';
    });
}

const ADMIN_PAGE_TITLES = {
    dashboard: 'Dashboard',
    subscribers: 'Subscribers',
    countries: 'Countries',
    'auth-users': 'SIP accounts',
    destinations: 'Destinations',
    'purchase-history': 'Credits & history',
    admins: 'Admin management',
    settings: 'Settings',
    login: 'Sign in'
};

function setAdminPageTitle(view) {
    const title = ADMIN_PAGE_TITLES[view] || 'Admin';
    document.title = `${title} | Altfon Admin`;
}

const AdminAuth = {
    setToken(token) {
        AdminSession.setToken(token);
    },
    getToken() {
        return AdminSession.getToken();
    },
    setUser(user) {
        AdminSession.setUser(user);
    },
    getUser() {
        return AdminSession.getUser();
    },
    setSession(token, user) {
        AdminSession.setSession(token, user);
    },
    async logout() {
        await AdminSession.logout({ redirect: false });
        window.location.hash = 'login';
        showAdminLogin();
    },
    isAuthenticated() {
        return AdminSession.isAuthenticated();
    }
};

async function adminApiRequest(endpoint, options = {}) {
    return AdminSession.request(endpoint, options);
}

const AdminRouter = {
    currentView: null,
    routes: {
        login: renderLogin,
        dashboard: renderDashboard,
        subscribers: renderSubscribers,
        countries: renderCountries,
        'auth-users': renderAuthUsers,
        destinations: renderDestinations,
        'purchase-history': renderPurchaseHistory,
        admins: renderAdmins,
        settings: renderSettings
    },

    init() {
        window.addEventListener('hashchange', () => this.resolve());
        this.resolve();
    },

    navigate(view) {
        if (window.location.hash.replace('#', '') === view) {
            this.resolve();
        } else {
            window.location.hash = view;
        }
    },

    resolve() {
        const hash = window.location.hash.replace('#', '') || 'dashboard';

        if (!AdminAuth.isAuthenticated()) {
            const loginView = document.getElementById('login-view');
            if (loginView && loginView.classList.contains('is-hidden')) {
                showAdminLogin();
            }
            setAdminPageTitle('login');
            return;
        }

        const user = AdminAuth.getUser();
        syncAdminShell(user);

        let view = Object.prototype.hasOwnProperty.call(this.routes, hash) ? hash : 'dashboard';
        if (view === 'login') view = 'dashboard';
        if (view === 'admins' && user?.role !== 'super_admin') {
            this.navigate('dashboard');
            return;
        }

        showAdminApp();
        this.currentView = view;
        setActiveNav(view);
        setAdminPageTitle(view);

        const renderFn = this.routes[view] || renderDashboard;
        renderFn();
    }
};

function setActiveNav(view) {
    document.querySelectorAll('#admin-sidebar [data-view]').forEach((link) => {
        const active = link.dataset.view === view;
        link.classList.toggle('is-active', active);
        if (active) {
            link.setAttribute('aria-current', 'page');
        } else {
            link.removeAttribute('aria-current');
        }
    });
}

function renderLogin() {
    showAdminLogin();
}

function escapeHtml(value) {
    return window.Portal ? Portal.escapeHtml(value) : String(value ?? '');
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

function displayStatus(status) {
    return String(status || 'unknown').replace(/[_-]+/g, ' ');
}

function statusTone(status) {
    const value = String(status || '').toLowerCase();
    if (['active', 'completed', 'complete', 'success', 'successful', 'paid'].includes(value)) return 'success';
    if (['pending', 'processing', 'initialized', 'queued', 'awaiting', 'inactive'].includes(value)) return 'warning';
    if (['failed', 'cancelled', 'canceled', 'reversed', 'declined', 'suspended', 'disabled'].includes(value)) return 'danger';
    return 'neutral';
}

function statusBadge(status) {
    return `<span class="alt-badge alt-badge--${statusTone(status)} user-capitalize">${escapeHtml(displayStatus(status))}</span>`;
}

function setPage(html) {
    const container = document.getElementById('app-content');
    if (!container) return null;
    container.innerHTML = html;
    Portal.refreshIcons();
    return container;
}

function pageHeaderHtml(options) {
    const settings = options || {};
    return `
        <div class="alt-page__header">
            <div class="alt-page__heading">
                <div class="alt-page__title-row">
                    <button type="button" class="alt-icon-btn alt-page__nav-toggle" data-portal-sidebar-toggle aria-label="Open navigation">
                        <i data-lucide="menu"></i>
                    </button>
                    <h1 class="alt-page__title">${escapeHtml(settings.title)}</h1>
                </div>
                ${settings.description ? `<p class="alt-page__description">${escapeHtml(settings.description)}</p>` : ''}
            </div>
            ${settings.actions ? `<div class="alt-page__actions">${settings.actions}</div>` : ''}
        </div>
    `;
}

function toolbarHtml(options) {
    return `
        <div class="alt-toolbar">
            <label class="alt-search">
                <span class="alt-visually-hidden">${escapeHtml(options.label || options.placeholder)}</span>
                <i data-lucide="search"></i>
                <input class="alt-input" id="${escapeHtml(options.inputId)}" type="search" placeholder="${escapeHtml(options.placeholder)}" autocomplete="off">
            </label>
            <div class="alt-toolbar__spacer"></div>
            <span class="alt-muted alt-text-xs" data-table-count="${escapeHtml(options.tableId)}">Loading…</span>
        </div>
    `;
}

function drawerErrorHtml() {
    return `
        <div class="alt-alert alt-alert--danger" data-form-error hidden role="alert">
            <span class="alt-alert__icon"><i data-lucide="circle-x"></i></span>
            <div class="alt-alert__content"><span data-form-error-message></span></div>
        </div>
    `;
}

function showDrawerError(layer, message) {
    const box = layer.dialog.querySelector('[data-form-error]');
    const text = layer.dialog.querySelector('[data-form-error-message]');
    if (!box) {
        Portal.toast(message, { type: 'danger', title: 'Could not save' });
        return;
    }
    if (text) text.textContent = message;
    box.hidden = false;
    Portal.refreshIcons();
}

function clearDrawerError(layer) {
    const box = layer.dialog.querySelector('[data-form-error]');
    if (box) box.hidden = true;
}

async function runDrawerSubmit(layer, submitButton, loadingLabel, requestFn, fallbackMessage) {
    clearDrawerError(layer);
    Portal.setButtonLoading(submitButton, true, loadingLabel);
    layer.setBusy(true);

    try {
        const result = await requestFn();
        layer.close();
        return { ok: true, result };
    } catch (error) {
        layer.setBusy(false);
        Portal.setButtonLoading(submitButton, false);
        if (isSessionExpired(error)) {
            layer.close();
            return { ok: false, error };
        }
        showDrawerError(layer, error?.message || fallbackMessage);
        return { ok: false, error };
    }
}

function wireDrawerForm(layer, form, submitButton, cancelButton, loadingLabel, fallbackMessage, requestFn, onSuccess) {
    cancelButton.addEventListener('click', layer.close);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const outcome = await runDrawerSubmit(layer, submitButton, loadingLabel, requestFn, fallbackMessage);
        if (outcome.ok && typeof onSuccess === 'function') {
            await onSuccess(outcome.result);
        }
    });
}

function transactionTone(status) {
    return statusTone(status);
}

const _tables = {};

function configureTable(tableId, config) {
    _tables[tableId] = {
        containerId: config.containerId,
        columns: config.columns || [],
        actions: config.actions || [],
        perPage: config.perPage || 15,
        filterFn: config.filterFn || null,
        resultNoun: config.resultNoun || 'results',
        resultNounSingular: config.resultNounSingular || null,
        searchInputId: config.searchInputId || '',
        rowLabel: config.rowLabel || (() => ''),
        emptyState: config.emptyState || { title: 'No records found', message: 'Nothing to show yet.', icon: 'inbox' },
        errorTitle: config.errorTitle || 'Could not load records',
        onRetry: config.onRetry || null,
        data: [],
        query: '',
        currentPage: 1,
        loading: true,
        error: null
    };
    return _tables[tableId];
}

function setTableCount(tableId, text) {
    const element = document.querySelector(`[data-table-count="${tableId}"]`);
    if (element) element.textContent = text;
}

function tableNoun(table, count) {
    if (count === 1 && table.resultNounSingular) return table.resultNounSingular;
    return table.resultNoun;
}

function paginationHtml(totalPages, currentPage, start, end, total, pageAttribute = 'data-page') {
    const pages = [];
    if (totalPages <= 7) {
        for (let page = 1; page <= totalPages; page += 1) pages.push(page);
    } else {
        pages.push(1);
        if (currentPage > 3) pages.push('dots');
        const from = Math.max(2, currentPage - 1);
        const to = Math.min(totalPages - 1, currentPage + 1);
        for (let page = from; page <= to; page += 1) pages.push(page);
        if (currentPage < totalPages - 2) pages.push('dots');
        pages.push(totalPages);
    }

    const prevButton = `<button type="button" class="alt-btn alt-btn--outline alt-btn--sm alt-page-btn" ${pageAttribute}="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''} aria-label="Previous page"><i data-lucide="chevron-left"></i></button>`;
    const nextButton = `<button type="button" class="alt-btn alt-btn--outline alt-btn--sm alt-page-btn" ${pageAttribute}="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''} aria-label="Next page"><i data-lucide="chevron-right"></i></button>`;
    const pageButtons = pages.map((page) => {
        if (page === 'dots') {
            return '<span class="alt-muted alt-text-xs" aria-hidden="true">…</span>';
        }
        const active = page === currentPage;
        return `<button type="button" class="alt-btn ${active ? 'alt-btn--primary' : 'alt-btn--ghost'} alt-btn--sm alt-page-btn" ${pageAttribute}="${page}" ${active ? 'aria-current="page"' : ''}>${page}</button>`;
    }).join('');

    return `<div class="alt-pagination">${prevButton}${pageButtons}${nextButton}<span class="alt-pagination__info">Showing ${start + 1}–${end} of ${total}</span></div>`;
}

function renderTable(tableId) {
    const table = _tables[tableId];
    if (!table) return;
    const container = document.getElementById(table.containerId);
    if (!container) return;

    const actionColumn = table.actions.length > 0;
    const columnCount = table.columns.length + (actionColumn ? 1 : 0);
    const header = `<tr>${table.columns.map((column) => `<th${column.align === 'num' ? ' class="alt-table__num"' : ''}>${escapeHtml(column.label)}</th>`).join('')}${actionColumn ? '<th class="alt-table__actions">Actions</th>' : ''}</tr>`;

    if (table.loading) {
        setTableCount(tableId, 'Loading…');
        container.innerHTML = `<div class="alt-table-wrap" aria-hidden="true"><table class="alt-table alt-table--compact"><thead>${header}</thead><tbody>${Portal.states.skeletonRows(6, columnCount)}</tbody></table></div>`;
        Portal.refreshIcons();
        return;
    }

    if (table.error) {
        setTableCount(tableId, 'Unavailable');
        container.innerHTML = `<div class="alt-table-state">${Portal.states.error({
            title: table.errorTitle,
            message: table.error,
            compact: true,
            action: {
                label: 'Try again',
                variant: 'outline',
                icon: 'refresh-cw',
                attrs: { 'data-table-retry': '' }
            }
        })}</div>`;
        Portal.refreshIcons();
        const retryButton = container.querySelector('[data-table-retry]');
        if (retryButton) {
            retryButton.addEventListener('click', () => {
                table.loading = true;
                table.error = null;
                renderTable(tableId);
                if (typeof table.onRetry === 'function') table.onRetry();
            });
        }
        return;
    }

    const filtered = table.query && table.filterFn
        ? table.data.filter((row) => table.filterFn(row, table.query))
        : table.data;

    setTableCount(tableId, table.query
        ? `${filtered.length} of ${table.data.length} ${table.resultNoun}`
        : `${table.data.length} ${tableNoun(table, table.data.length)}`);

    if (!table.data.length) {
        container.innerHTML = `<div class="alt-table-state">${Portal.states.empty({
            ...table.emptyState,
            action: table.emptyState.action || undefined
        })}</div>`;
        Portal.refreshIcons();
        return;
    }

    if (!filtered.length) {
        container.innerHTML = `<div class="alt-table-state">${Portal.states.empty({
            title: 'No results match your search',
            message: `No ${table.resultNoun} match “${table.query}”.`,
            icon: 'search',
            compact: true,
            action: {
                label: 'Clear search',
                variant: 'outline',
                icon: 'x',
                attrs: { 'data-table-clear': '' }
            }
        })}</div>`;
        Portal.refreshIcons();
        const clearButton = container.querySelector('[data-table-clear]');
        if (clearButton) {
            clearButton.addEventListener('click', () => {
                table.query = '';
                const input = document.getElementById(table.searchInputId);
                if (input) {
                    input.value = '';
                    input.focus();
                }
                table.currentPage = 1;
                renderTable(tableId);
            });
        }
        return;
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / table.perPage));
    table.currentPage = Math.min(Math.max(1, table.currentPage), totalPages);
    const start = (table.currentPage - 1) * table.perPage;
    const end = Math.min(start + table.perPage, filtered.length);
    const pageRows = filtered.slice(start, end);

    const rows = pageRows.map((row, rowIndex) => {
        const fullIndex = start + rowIndex;
        const rowLabel = table.rowLabel(row) || '';
        const cells = table.columns.map((column) => {
            const value = column.render ? column.render(row) : escapeHtml(row[column.key] ?? '');
            return `<td${column.align === 'num' ? ' class="alt-table__num"' : ''}>${value}</td>`;
        }).join('');

        const actionsHtml = actionColumn
            ? `<td class="alt-table__actions"><div class="alt-table__actions-inner">${table.actions.filter((action) => !action.show || action.show(row)).map((action) => {
                const ariaLabel = `${action.label}${rowLabel ? ` ${rowLabel}` : ''}`;
                const actionTone = action.tone ? ` alt-table__action--${action.tone}` : '';
                return `<button type="button" class="alt-table__action${actionTone}" data-row-action="${escapeHtml(action.key)}" data-row-index="${fullIndex}" aria-label="${escapeHtml(ariaLabel)}" title="${escapeHtml(action.label)}"><i data-lucide="${escapeHtml(action.icon)}"></i><span>${escapeHtml(action.label)}</span></button>`;
            }).join('')}</div></td>`
            : '';

        return `<tr>${cells}${actionsHtml}</tr>`;
    }).join('');

    const pagination = paginationHtml(totalPages, table.currentPage, start, end, filtered.length);
    container.innerHTML = `<div class="alt-table-wrap"><table class="alt-table alt-table--compact"><thead>${header}</thead><tbody>${rows}</tbody></table></div>${pagination}`;
    Portal.refreshIcons();

    container.querySelectorAll('[data-row-action]').forEach((button) => {
        const action = table.actions.find((item) => item.key === button.dataset.rowAction);
        const row = filtered[Number(button.dataset.rowIndex)];
        if (action && row) {
            button.addEventListener('click', () => action.handler(row));
        }
    });

    container.querySelectorAll('[data-page]').forEach((button) => {
        button.addEventListener('click', () => {
            const page = Number(button.dataset.page);
            if (!Number.isFinite(page) || page < 1 || page > totalPages) return;
            table.currentPage = page;
            renderTable(tableId);
        });
    });
}

function bindTableSearch(inputId, tableId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    let timer = null;
    input.addEventListener('input', () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
            const table = _tables[tableId];
            if (!table) return;
            table.query = input.value.trim().toLowerCase();
            table.currentPage = 1;
            renderTable(tableId);
        }, 120);
    });
}

async function loadTableData(tableId, requestFn) {
    const table = _tables[tableId];
    if (!table) return null;
    table.loading = true;
    table.error = null;
    renderTable(tableId);
    try {
        const response = await requestFn();
        const data = extractArray(response);
        table.data = data;
        table.loading = false;
        renderTable(tableId);
        return data;
    } catch (error) {
        if (isSessionExpired(error)) return null;
        table.loading = false;
        table.error = error?.message || 'Check your connection and try again.';
        renderTable(tableId);
        return null;
    }
}

function metricSkeletonHtml() {
    return `
        <div class="alt-metric" aria-hidden="true">
            <div class="alt-stack alt-stack--sm">
                <span class="alt-skeleton alt-skeleton--text alt-skeleton--w-50"></span>
                <span class="alt-skeleton admin-skeleton-value"></span>
                <span class="alt-skeleton alt-skeleton--text alt-skeleton--w-75"></span>
            </div>
        </div>
    `;
}

function dashboardSkeletonTable(columns) {
    return `<div class="alt-table-wrap" aria-hidden="true"><table class="alt-table alt-table--compact"><tbody>${Portal.states.skeletonRows(4, columns)}</tbody></table></div>`;
}

function renderDashboard() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Dashboard',
                description: 'Platform activity across subscribers, SIP accounts, destinations and prepaid credits.',
                actions: `<button type="button" class="alt-btn alt-btn--outline" data-admin-action="dashboard:load"><i data-lucide="refresh-cw"></i>Refresh</button>`
            })}
            <div id="dashboard-metrics" class="alt-grid alt-grid--metrics"></div>
            <div class="alt-grid alt-grid--2">
                <section class="alt-card alt-card--flush">
                    <div class="alt-card__header alt-card__header--bordered">
                        <div class="alt-card__heading">
                            <h2 class="alt-card__title">Recent subscribers</h2>
                            <p class="alt-card__description">Newest accounts created on the platform.</p>
                        </div>
                        <div class="alt-card__actions"><a class="alt-btn alt-btn--ghost alt-btn--sm" href="#subscribers">View all</a></div>
                    </div>
                    <div id="dashboard-subs"></div>
                </section>
                <section class="alt-card alt-card--flush">
                    <div class="alt-card__header alt-card__header--bordered">
                        <div class="alt-card__heading">
                            <h2 class="alt-card__title">Recent transactions</h2>
                            <p class="alt-card__description">Latest credit activity across SIP accounts.</p>
                        </div>
                        <div class="alt-card__actions"><a class="alt-btn alt-btn--ghost alt-btn--sm" href="#purchase-history">View all</a></div>
                    </div>
                    <div id="dashboard-txns"></div>
                </section>
            </div>
        </div>
    `);
    loadDashboard();
}

function showDashboardLoading() {
    const metrics = document.getElementById('dashboard-metrics');
    const subs = document.getElementById('dashboard-subs');
    const txns = document.getElementById('dashboard-txns');
    if (metrics) metrics.innerHTML = Array.from({ length: 4 }, metricSkeletonHtml).join('');
    if (subs) subs.innerHTML = dashboardSkeletonTable(4);
    if (txns) txns.innerHTML = dashboardSkeletonTable(4);
    Portal.refreshIcons();
}

function dashboardErrorHtml(message) {
    return Portal.states.error({
        title: 'Could not load dashboard data',
        message: message || 'Check your connection and try again.',
        compact: true,
        action: {
            label: 'Try again',
            variant: 'outline',
            icon: 'refresh-cw',
            attrs: { 'data-admin-action': 'dashboard:load' }
        }
    });
}

function renderDashboardMetrics(data) {
    const metrics = document.getElementById('dashboard-metrics');
    if (!metrics) return;
    const cards = [
        {
            label: 'Subscribers',
            value: Number(data.total_subscribers || 0).toLocaleString('en-GH'),
            meta: 'Across mobile and booth accounts',
            icon: 'users',
            tone: ''
        },
        {
            label: 'SIP accounts',
            value: Number(data.total_auth_users || 0).toLocaleString('en-GH'),
            meta: 'Provisioned SIP numbers',
            icon: 'phone',
            tone: 'brand'
        },
        {
            label: 'Destinations',
            value: Number(data.total_destinations || 0).toLocaleString('en-GH'),
            meta: 'Routed destination numbers',
            icon: 'map-pin',
            tone: 'info'
        },
        {
            label: 'Total credits',
            value: Portal.formatMoney(data.total_credits_amount),
            meta: `${Number(data.total_transactions || 0).toLocaleString('en-GH')} completed transaction${Number(data.total_transactions || 0) === 1 ? '' : 's'}`,
            icon: 'wallet',
            tone: 'success'
        }
    ];

    metrics.innerHTML = cards.map((card) => `
        <div class="alt-metric">
            <div class="alt-metric__top">
                <span class="alt-metric__label">${escapeHtml(card.label)}</span>
                <span class="alt-metric__icon"${card.tone ? ` data-tone="${card.tone}"` : ''}><i data-lucide="${card.icon}"></i></span>
            </div>
            <div class="alt-metric__value">${escapeHtml(card.value)}</div>
            <div class="alt-metric__meta">${escapeHtml(card.meta)}</div>
        </div>
    `).join('');
    Portal.refreshIcons();
}

const _dashboardPaging = {
    subs: { page: 1, data: [] },
    txns: { page: 1, data: [] }
};
const DASHBOARD_PAGE_SIZE = 5;

function dashboardPageSlice(key, items) {
    const perPage = DASHBOARD_PAGE_SIZE;
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, _dashboardPaging[key].page || 1), totalPages);
    _dashboardPaging[key].page = page;
    const start = (page - 1) * perPage;
    const end = Math.min(start + perPage, total);
    return { page, totalPages, start, end, total, items: items.slice(start, end) };
}

function bindDashboardPagination(element, key, renderFn) {
    element.querySelectorAll('[data-dashboard-page]').forEach((button) => {
        button.addEventListener('click', () => {
            const page = Number(button.dataset.dashboardPage);
            if (!Number.isFinite(page) || page < 1) return;
            _dashboardPaging[key].page = page;
            renderFn(_dashboardPaging[key].data);
        });
    });
}

function renderDashboardRecentSubs(list) {
    const element = document.getElementById('dashboard-subs');
    if (!element) return;
    _dashboardPaging.subs.data = list;
    if (!list.length) {
        _dashboardPaging.subs.page = 1;
        element.innerHTML = `<div class="alt-table-state">${Portal.states.empty({
            title: 'No subscribers yet',
            message: 'New subscriber accounts will appear here.',
            icon: 'users',
            compact: true,
            action: { label: 'Add subscriber', icon: 'plus', attrs: { 'data-admin-action': 'subscriber:add' } }
        })}</div>`;
        Portal.refreshIcons();
        return;
    }

    const pageData = dashboardPageSlice('subs', list);
    const rows = pageData.items.map((subscriber) => `
        <tr>
            <td><div class="alt-table__primary">${escapeHtml(subscriber.fullname)}</div></td>
            <td class="alt-muted">${escapeHtml(subscriber.emailaddress)}</td>
            <td class="alt-mono">${escapeHtml(subscriber.username)}</td>
            <td class="alt-muted">${Portal.formatDate(subscriber.regdatetime)}</td>
        </tr>
    `).join('');

    element.innerHTML = `<div class="alt-table-wrap"><table class="alt-table alt-table--compact"><thead><tr><th>Name</th><th>Email</th><th>Username</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div>${paginationHtml(pageData.totalPages, pageData.page, pageData.start, pageData.end, pageData.total, 'data-dashboard-page')}`;
    Portal.refreshIcons();
    bindDashboardPagination(element, 'subs', renderDashboardRecentSubs);
}

function renderDashboardRecentTxns(list) {
    const element = document.getElementById('dashboard-txns');
    if (!element) return;
    _dashboardPaging.txns.data = list;
    if (!list.length) {
        _dashboardPaging.txns.page = 1;
        element.innerHTML = `<div class="alt-table-state">${Portal.states.empty({
            title: 'No transactions yet',
            message: 'Prepaid credit activity will appear here.',
            icon: 'receipt',
            compact: true,
            action: { label: 'Add credits', icon: 'wallet', attrs: { 'data-admin-action': 'credit:add' } }
        })}</div>`;
        Portal.refreshIcons();
        return;
    }

    const pageData = dashboardPageSlice('txns', list);
    const rows = pageData.items.map((transaction) => `
        <tr>
            <td><span class="alt-mono alt-table__primary">${escapeHtml(transaction.authusername)}</span></td>
            <td class="alt-table__num">${Portal.formatMoney(transaction.amount)}</td>
            <td><span class="alt-badge alt-badge--${transactionTone(transaction.status)} user-capitalize">${escapeHtml(displayStatus(transaction.status))}</span></td>
            <td class="alt-muted">${Portal.formatDate(transaction.created_at)}</td>
        </tr>
    `).join('');

    element.innerHTML = `<div class="alt-table-wrap"><table class="alt-table alt-table--compact"><thead><tr><th>SIP account</th><th class="alt-table__num">Amount</th><th>Status</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div>${paginationHtml(pageData.totalPages, pageData.page, pageData.start, pageData.end, pageData.total, 'data-dashboard-page')}`;
    Portal.refreshIcons();
    bindDashboardPagination(element, 'txns', renderDashboardRecentTxns);
}

async function loadDashboard() {
    showDashboardLoading();
    try {
        const response = await adminApiRequest('/admin/dashboard');
        const data = response?.data || {};
        renderDashboardMetrics(data);
        renderDashboardRecentSubs(Array.isArray(data.recent_subscribers) ? data.recent_subscribers : []);
        renderDashboardRecentTxns(Array.isArray(data.recent_transactions) ? data.recent_transactions : []);
    } catch (error) {
        if (isSessionExpired(error)) return;
        const message = error?.message || 'Check your connection and try again.';
        const metrics = document.getElementById('dashboard-metrics');
        const subs = document.getElementById('dashboard-subs');
        const txns = document.getElementById('dashboard-txns');
        if (metrics) {
            metrics.innerHTML = `<div class="alt-alert alt-alert--danger" role="alert"><span class="alt-alert__icon"><i data-lucide="circle-x"></i></span><div class="alt-alert__content"><span class="alt-alert__title">Could not load metrics</span><span>${escapeHtml(message)}</span></div><button type="button" class="alt-btn alt-btn--outline alt-btn--sm alt-alert__action" data-admin-action="dashboard:load">Try again</button></div>`;
        }
        if (subs) subs.innerHTML = `<div class="alt-table-state">${dashboardErrorHtml(message)}</div>`;
        if (txns) txns.innerHTML = `<div class="alt-table-state">${dashboardErrorHtml(message)}</div>`;
        Portal.refreshIcons();
    }
}

function renderSubscribers() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Subscribers',
                description: 'Manage subscriber accounts, domains and channel access.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="subscriber:add"><i data-lucide="plus"></i>Add subscriber</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'subs-search', placeholder: 'Search by name, email, username or ID', tableId: 'subs-table', label: 'Search subscribers' })}
                <div id="subs-content"></div>
            </section>
        </div>
    `);

    configureTable('subs-table', {
        containerId: 'subs-content',
        searchInputId: 'subs-search',
        resultNoun: 'subscribers',
        resultNounSingular: 'subscriber',
        perPage: 15,
        rowLabel: (subscriber) => subscriber.fullname || subscriber.subscriberid,
        filterFn: (subscriber, query) => [
            subscriber.subscriberid, subscriber.fullname, subscriber.emailaddress,
            subscriber.username, subscriber.phonenumber, subscriber.country, subscriber.domain
        ].some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No subscribers yet',
            message: 'Add a subscriber to provision their first mobile or booth account.',
            icon: 'users',
            action: { label: 'Add subscriber', icon: 'plus', attrs: { 'data-admin-action': 'subscriber:add' } }
        },
        errorTitle: 'Could not load subscribers',
        onRetry: loadSubscribers,
        columns: [
            {
                label: 'Subscriber',
                render: (subscriber) => `<div class="alt-table__primary">${escapeHtml(subscriber.fullname)}</div><div class="alt-muted alt-text-xs">${escapeHtml(subscriber.emailaddress)}</div>`
            },
            { label: 'ID', render: (subscriber) => `<span class="alt-mono">${escapeHtml(subscriber.subscriberid)}</span>` },
            { label: 'Username', key: 'username' },
            { label: 'Phone', render: (subscriber) => subscriber.phonenumber ? `<span class="alt-mono">${escapeHtml(subscriber.phonenumber)}</span>` : '<span class="alt-muted">—</span>' },
            {
                label: 'Accounts',
                render: (subscriber) => {
                    const tags = [];
                    if (subscriber.has_mobile_account) tags.push('<span class="alt-badge alt-badge--brand">Mobile</span>');
                    if (subscriber.has_booth_account) tags.push('<span class="alt-badge alt-badge--warning">Booth</span>');
                    return tags.length ? `<div class="alt-cluster">${tags.join('')}</div>` : '<span class="alt-badge alt-badge--neutral">None</span>';
                }
            },
            { label: 'Country', render: (subscriber) => escapeHtml(subscriber.country || '—') },
            { label: 'Domain', render: (subscriber) => subscriber.domain ? `<span class="alt-mono">${escapeHtml(subscriber.domain)}</span>` : '<span class="alt-muted">—</span>' }
        ],
        actions: [
            { key: 'edit', label: 'Edit', icon: 'pencil', handler: (subscriber) => openSubscriberDrawer(subscriber) },
            { key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', handler: (subscriber) => confirmDeleteSubscriber(subscriber) }
        ]
    });

    bindTableSearch('subs-search', 'subs-table');
    loadSubscribers();
}

async function loadSubscribers() {
    await loadTableData('subs-table', () => adminApiRequest('/admin/subscribers'));
}

async function openSubscriberDrawer(subscriber = null) {
    const isEdit = !!subscriber;
    let countries;
    try {
        const response = await adminApiRequest('/admin/countries');
        countries = extractArray(response);
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not open subscriber form' });
        return;
    }

    const countryOptions = countries.map((country) => `
        <option value="${escapeHtml(country.id)}" ${String(country.id) === String(subscriber?.country_id) ? 'selected' : ''}>
            ${escapeHtml(country.name)}${country.domain ? ` — ${escapeHtml(country.domain)}` : ''}
        </option>
    `).join('');

    const layer = Portal.openDrawer({
        title: isEdit ? 'Edit subscriber' : 'Add subscriber',
        description: isEdit ? 'Update account details, channel access or password.' : 'Create a subscriber account and choose their available channels.',
        size: 'md',
        content: `
            <form id="subscriber-form" class="alt-stack">
                <div class="alt-form-grid">
                    <div class="alt-field">
                        <label class="alt-label" for="sub-fullname">Full name <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="sub-fullname" name="fullname" value="${escapeHtml(subscriber?.fullname || '')}" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="sub-username">Username <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="sub-username" name="username" value="${escapeHtml(subscriber?.username || '')}" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="sub-email">Email address <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="sub-email" name="emailaddress" type="email" value="${escapeHtml(subscriber?.emailaddress || '')}" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="sub-phone">Phone number</label>
                        <input class="alt-input" id="sub-phone" name="phonenumber" type="tel" value="${escapeHtml(subscriber?.phonenumber || '')}" autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="sub-country">Mobile country</label>
                        <select class="alt-select" id="sub-country" name="country_id">
                            <option value="">Select country</option>
                            ${countryOptions}
                        </select>
                        <span class="alt-field__help">The mobile domain comes from this country. Booth accounts always use booth.altfon.net.</span>
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="sub-password">${isEdit ? 'New password <span class="alt-label__optional">(optional)</span>' : 'Password <span class="alt-required" aria-hidden="true">*</span>'}</label>
                        <input class="alt-input" id="sub-password" name="password" type="password" minlength="6" ${isEdit ? 'placeholder="Leave blank to keep current password"' : 'required'} autocomplete="new-password">
                    </div>
                    <div class="alt-field alt-field--full">
                        <span class="alt-label">Account types <span class="alt-required" aria-hidden="true">*</span></span>
                        <div class="admin-account-option-list">
                            <label class="alt-check"><input type="checkbox" name="has_mobile_account" ${subscriber?.has_mobile_account || !isEdit ? 'checked' : ''}><span>Mobile</span></label>
                            <label class="alt-check"><input type="checkbox" name="has_booth_account" ${subscriber?.has_booth_account ? 'checked' : ''}><span>Booth</span></label>
                        </div>
                    </div>
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="subscriber-form" class="alt-btn alt-btn--primary">${isEdit ? 'Update subscriber' : 'Create subscriber'}</button>
        `
    });

    const form = layer.body.querySelector('#subscriber-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    wireDrawerForm(layer, form, submitButton, cancelButton, isEdit ? 'Updating…' : 'Creating…', 'Could not save subscriber.', async () => {
        const raw = Object.fromEntries(new FormData(form));
        const mobile = form.querySelector('[name="has_mobile_account"]').checked;
        const booth = form.querySelector('[name="has_booth_account"]').checked;
        if (!mobile && !booth) throw new Error('Select at least one account type.');
        if (mobile && !raw.country_id) throw new Error('Select a mobile country for the mobile account.');

        const data = {
            fullname: raw.fullname,
            username: raw.username,
            emailaddress: raw.emailaddress,
            phonenumber: raw.phonenumber,
            country_id: raw.country_id || null,
            has_mobile_account: mobile,
            has_booth_account: booth
        };
        if (!isEdit) {
            data.password = raw.password;
            return adminApiRequest('/admin/subscribers', { method: 'POST', body: JSON.stringify(data) });
        }
        if (raw.password) data.password = raw.password;
        return adminApiRequest(`/admin/subscribers/${subscriber.subscriberid}`, { method: 'PUT', body: JSON.stringify(data) });
    }, async () => {
        Portal.toast(isEdit ? 'Subscriber updated.' : 'Subscriber created.', { type: 'success', title: isEdit ? 'Updated' : 'Created' });
        await loadSubscribers();
    });
}

async function confirmDeleteSubscriber(subscriber) {
    const accepted = await Portal.confirm({
        title: `Delete ${subscriber.fullname}?`,
        message: `Subscriber ${subscriber.subscriberid} and all their SIP accounts, destinations and credits will be removed. This action cannot be undone.`,
        confirmLabel: 'Delete subscriber'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/subscribers/${subscriber.subscriberid}`, { method: 'DELETE' });
        Portal.toast('Subscriber deleted.', { type: 'success', title: 'Deleted' });
        await loadSubscribers();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete subscriber' });
    }
}

function renderAuthUsers() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'SIP accounts',
                description: 'Create, activate and maintain SIP numbers for subscribers.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="sip:add"><i data-lucide="plus"></i>Add SIP account</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'auth-search', placeholder: 'Search by SIP number, subscriber or status', tableId: 'auth-table', label: 'Search SIP accounts' })}
                <div id="auth-users-content"></div>
            </section>
        </div>
    `);

    configureTable('auth-table', {
        containerId: 'auth-users-content',
        searchInputId: 'auth-search',
        resultNoun: 'SIP accounts',
        resultNounSingular: 'SIP account',
        perPage: 15,
        rowLabel: (auth) => auth.authusername,
        filterFn: (auth, query) => [
            auth.id, auth.subscriberid, auth.authusername, auth.channel, auth.domain, auth.status
        ].some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No SIP accounts yet',
            message: 'Add a SIP account for a subscriber to start routing calls.',
            icon: 'phone',
            action: { label: 'Add SIP account', icon: 'plus', attrs: { 'data-admin-action': 'sip:add' } }
        },
        errorTitle: 'Could not load SIP accounts',
        onRetry: loadAuthUsers,
        columns: [
            { label: 'SIP account', render: (auth) => `<span class="alt-mono alt-table__primary">${escapeHtml(auth.authusername)}</span>` },
            { label: 'Subscriber', render: (auth) => `<span class="alt-mono">${escapeHtml(auth.subscriberid)}</span>` },
            { label: 'Channel', render: (auth) => `<span class="alt-badge alt-badge--${auth.channel === 'booth' ? 'warning' : 'brand'} user-capitalize">${escapeHtml(auth.channel || 'mobile')}</span>` },
            { label: 'Domain', render: (auth) => auth.domain ? `<span class="alt-mono">${escapeHtml(auth.domain)}</span>` : '<span class="alt-muted">—</span>' },
            { label: 'Balance', align: 'num', render: (auth) => Portal.formatMoney(auth.balance) },
            { label: 'Status', render: (auth) => statusBadge(auth.status) },
            { label: 'Created', render: (auth) => `<span class="alt-muted">${Portal.formatDate(auth.created_at)}</span>` }
        ],
        actions: [
            { key: 'activate', label: 'Activate', icon: 'play', tone: 'success', show: (auth) => auth.status !== 'active', handler: (auth) => toggleAuthUserStatus(auth, 'active') },
            { key: 'deactivate', label: 'Deactivate', icon: 'pause', tone: 'warning', show: (auth) => auth.status === 'active', handler: (auth) => toggleAuthUserStatus(auth, 'inactive') },
            { key: 'edit', label: 'Edit', icon: 'pencil', handler: (auth) => openAuthUserDrawer(auth) },
            { key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', handler: (auth) => confirmDeleteAuthUser(auth) }
        ]
    });

    bindTableSearch('auth-search', 'auth-table');
    loadAuthUsers();
}

async function loadAuthUsers() {
    await loadTableData('auth-table', () => adminApiRequest('/admin/auth-users'));
}

async function toggleAuthUserStatus(auth, newStatus) {
    const label = newStatus === 'active' ? 'Activate' : 'Deactivate';
    const accepted = await Portal.confirm({
        title: `${label} SIP account ${auth.authusername}?`,
        message: newStatus === 'active'
            ? 'The account will be able to receive and route calls again.'
            : 'The account will stop routing calls until it is activated again.',
        confirmLabel: label,
        tone: 'primary'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/auth-users/${auth.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: newStatus })
        });
        Portal.toast(`SIP account ${newStatus === 'active' ? 'activated' : 'deactivated'}.`, { type: 'success', title: 'Updated' });
        await loadAuthUsers();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: `Could not ${label.toLowerCase()} SIP account` });
    }
}

async function openAuthUserDrawer(auth = null) {
    const isEdit = !!auth;
    let subscriberOptions = '';
    if (!isEdit) {
        try {
            const response = await adminApiRequest('/admin/subscribers');
            const subscribers = extractArray(response);
            subscriberOptions = subscribers.map((subscriber) => `
                <option value="${escapeHtml(subscriber.subscriberid)}">${escapeHtml(subscriber.fullname)} (${escapeHtml(subscriber.subscriberid)})</option>
            `).join('');
        } catch (error) {
            if (isSessionExpired(error)) return;
            Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not open SIP account form' });
            return;
        }
    }

    const layer = Portal.openDrawer({
        title: isEdit ? 'Edit SIP account' : 'Add SIP account',
        description: isEdit ? 'Update the channel, password or status for this SIP number.' : 'Assign a SIP number to a subscriber.',
        size: 'md',
        content: `
            <form id="auth-form" class="alt-stack">
                <div class="alt-form-grid">
                    ${isEdit ? `
                        <div class="alt-field alt-field--full">
                            <label class="alt-label" for="auth-subscriber-display">Subscriber</label>
                            <input class="alt-input alt-mono" id="auth-subscriber-display" value="${escapeHtml(auth.subscriberid)}" readonly>
                        </div>
                    ` : `
                        <div class="alt-field alt-field--full">
                            <label class="alt-label" for="auth-subscriber">Subscriber <span class="alt-required" aria-hidden="true">*</span></label>
                            <select class="alt-select" id="auth-subscriber" name="subscriberid" required>
                                <option value="">Select subscriber</option>
                                ${subscriberOptions}
                            </select>
                        </div>
                    `}
                    <div class="alt-field">
                        <label class="alt-label" for="auth-channel">Channel <span class="alt-required" aria-hidden="true">*</span></label>
                        <select class="alt-select" id="auth-channel" name="channel" required>
                            <option value="mobile" ${!auth || auth.channel === 'mobile' ? 'selected' : ''}>Mobile</option>
                            <option value="booth" ${auth?.channel === 'booth' ? 'selected' : ''}>Booth</option>
                        </select>
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="auth-status">Status</label>
                        <select class="alt-select" id="auth-status" name="status">
                            <option value="active" ${!auth || auth.status === 'active' ? 'selected' : ''}>Active</option>
                            <option value="inactive" ${auth?.status === 'inactive' ? 'selected' : ''}>Inactive</option>
                            <option value="suspended" ${auth?.status === 'suspended' ? 'selected' : ''}>Suspended</option>
                        </select>
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="auth-username">SIP number <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input alt-mono" id="auth-username" name="authusername" value="${escapeHtml(auth?.authusername || '')}" ${isEdit ? 'readonly' : 'required'} autocomplete="off">
                        ${isEdit ? '<span class="alt-field__help">The SIP number is fixed after creation.</span>' : ''}
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="auth-password">Password</label>
                        <input class="alt-input" id="auth-password" name="authpassword" type="password" placeholder="${isEdit ? 'Leave blank to keep current password' : 'Leave blank to generate one'}" autocomplete="new-password">
                    </div>
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="auth-form" class="alt-btn alt-btn--primary">${isEdit ? 'Update SIP account' : 'Create SIP account'}</button>
        `
    });

    const form = layer.body.querySelector('#auth-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    wireDrawerForm(layer, form, submitButton, cancelButton, isEdit ? 'Updating…' : 'Creating…', 'Could not save SIP account.', async () => {
        const data = Object.fromEntries(new FormData(form));
        if (!data.authpassword) delete data.authpassword;
        if (isEdit) {
            return adminApiRequest(`/admin/auth-users/${auth.id}`, { method: 'PUT', body: JSON.stringify(data) });
        }
        return adminApiRequest('/admin/auth-users', { method: 'POST', body: JSON.stringify(data) });
    }, async () => {
        Portal.toast(isEdit ? 'SIP account updated.' : 'SIP account created.', { type: 'success', title: isEdit ? 'Updated' : 'Created' });
        await loadAuthUsers();
    });
}

async function confirmDeleteAuthUser(auth) {
    const accepted = await Portal.confirm({
        title: `Delete SIP account ${auth.authusername}?`,
        message: 'This also removes all destinations and credits linked to this SIP account. This action cannot be undone.',
        confirmLabel: 'Delete SIP account'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/auth-users/${auth.id}`, { method: 'DELETE' });
        Portal.toast('SIP account deleted.', { type: 'success', title: 'Deleted' });
        await loadAuthUsers();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete SIP account' });
    }
}

function renderDestinations() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Destinations',
                description: 'Route destination numbers to subscribers’ SIP accounts.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="destination:add"><i data-lucide="plus"></i>Add destination</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'dest-search', placeholder: 'Search by SIP, subscriber or number', tableId: 'dests-table', label: 'Search destinations' })}
                <div id="dests-content"></div>
            </section>
        </div>
    `);

    configureTable('dests-table', {
        containerId: 'dests-content',
        searchInputId: 'dest-search',
        resultNoun: 'destinations',
        resultNounSingular: 'destination',
        perPage: 15,
        rowLabel: (destination) => destination.destination,
        filterFn: (destination, query) => [
            destination.id, destination.subscriberid, destination.authusername, destination.destination, destination.status
        ].some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No destinations yet',
            message: 'Add a destination number and route it to a subscriber’s SIP account.',
            icon: 'map-pin',
            action: { label: 'Add destination', icon: 'plus', attrs: { 'data-admin-action': 'destination:add' } }
        },
        errorTitle: 'Could not load destinations',
        onRetry: loadDestinations,
        columns: [
            { label: 'SIP account', render: (destination) => `<span class="alt-mono alt-table__primary">${escapeHtml(destination.authusername)}</span>` },
            { label: 'Subscriber', render: (destination) => `<span class="alt-mono">${escapeHtml(destination.subscriberid)}</span>` },
            { label: 'Destination', render: (destination) => `<span class="alt-mono">${escapeHtml(destination.destination)}</span>` },
            { label: 'Status', render: (destination) => statusBadge(destination.status) },
            { label: 'Created', render: (destination) => `<span class="alt-muted">${Portal.formatDate(destination.created_at)}</span>` }
        ],
        actions: [
            { key: 'edit', label: 'Edit', icon: 'pencil', handler: (destination) => openDestinationDrawer(destination) },
            { key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', handler: (destination) => confirmDeleteDestination(destination) }
        ]
    });

    bindTableSearch('dest-search', 'dests-table');
    loadDestinations();
}

async function loadDestinations() {
    await loadTableData('dests-table', () => adminApiRequest('/admin/destinations'));
}

async function openDestinationDrawer(destination = null) {
    const isEdit = !!destination;
    let subscribers = [];
    let authAccounts = [];

    if (!isEdit) {
        try {
            const [subscriberResponse, authResponse] = await Promise.all([
                adminApiRequest('/admin/subscribers'),
                adminApiRequest('/admin/auth-users')
            ]);
            subscribers = extractArray(subscriberResponse);
            authAccounts = extractArray(authResponse);
        } catch (error) {
            if (isSessionExpired(error)) return;
            Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not open destination form' });
            return;
        }
    }

    const createFields = `
        <div class="alt-field">
            <label class="alt-label" for="dest-subscriber">Subscriber <span class="alt-required" aria-hidden="true">*</span></label>
            <select class="alt-select" id="dest-subscriber" name="subscriberid" required>
                <option value="">Select subscriber</option>
                ${subscribers.map((subscriber) => `<option value="${escapeHtml(subscriber.subscriberid)}">${escapeHtml(subscriber.fullname)} (${escapeHtml(subscriber.subscriberid)})</option>`).join('')}
            </select>
        </div>
        <div class="alt-field">
            <label class="alt-label" for="dest-sip">SIP account <span class="alt-required" aria-hidden="true">*</span></label>
            <select class="alt-select" id="dest-sip" name="authusername" required>
                <option value="">Select subscriber first</option>
            </select>
            <span class="alt-field__help">Only SIP accounts belonging to the selected subscriber are shown.</span>
        </div>
    `;

    const editInfo = isEdit
        ? `
            <div class="alt-alert alt-alert--info">
                <span class="alt-alert__icon"><i data-lucide="info"></i></span>
                <div class="alt-alert__content">
                    <span>Subscriber <strong>${escapeHtml(destination.subscriberid)}</strong> · SIP account <strong class="alt-mono">${escapeHtml(destination.authusername)}</strong></span>
                </div>
            </div>
        `
        : '';

    const layer = Portal.openDrawer({
        title: isEdit ? 'Edit destination' : 'Add destination',
        description: isEdit ? 'Update the destination number or its routing status.' : 'Choose a subscriber, their SIP account and the destination number to route.',
        size: 'md',
        content: `
            <form id="destination-form" class="alt-stack">
                ${isEdit ? editInfo : createFields}
                <div class="alt-form-grid">
                    <div class="alt-field">
                        <label class="alt-label" for="destination-number">Destination number <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input alt-mono" id="destination-number" name="destination" value="${escapeHtml(destination?.destination || '')}" required placeholder="e.g. 233240000000" autocomplete="off" inputmode="tel">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="destination-status">Status</label>
                        <select class="alt-select" id="destination-status" name="status">
                            <option value="active" ${!destination || destination.status === 'active' ? 'selected' : ''}>Active</option>
                            <option value="inactive" ${destination?.status === 'inactive' ? 'selected' : ''}>Inactive</option>
                        </select>
                    </div>
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="destination-form" class="alt-btn alt-btn--primary">${isEdit ? 'Update destination' : 'Create destination'}</button>
        `
    });

    const form = layer.body.querySelector('#destination-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    if (!isEdit) {
        const subscriberSelect = form.querySelector('#dest-subscriber');
        const sipSelect = form.querySelector('#dest-sip');
        subscriberSelect.addEventListener('change', () => {
            const selected = subscriberSelect.value;
            const matches = authAccounts.filter((auth) => String(auth.subscriberid) === String(selected));
            if (!selected) {
                sipSelect.innerHTML = '<option value="">Select subscriber first</option>';
            } else if (!matches.length) {
                sipSelect.innerHTML = '<option value="">No SIP accounts for this subscriber</option>';
            } else {
                sipSelect.innerHTML = matches.map((auth) => `<option value="${escapeHtml(auth.authusername)}">${escapeHtml(auth.authusername)}${auth.channel ? ` — ${escapeHtml(auth.channel)}` : ''}</option>`).join('');
            }
        });
    }

    wireDrawerForm(layer, form, submitButton, cancelButton, isEdit ? 'Updating…' : 'Creating…', 'Could not save destination.', async () => {
        const data = Object.fromEntries(new FormData(form));
        if (isEdit) {
            return adminApiRequest(`/admin/destinations/${destination.id}`, { method: 'PUT', body: JSON.stringify(data) });
        }
        return adminApiRequest('/admin/destinations', { method: 'POST', body: JSON.stringify(data) });
    }, async () => {
        Portal.toast(isEdit ? 'Destination updated.' : 'Destination created.', { type: 'success', title: isEdit ? 'Updated' : 'Created' });
        await loadDestinations();
    });
}

async function confirmDeleteDestination(destination) {
    const accepted = await Portal.confirm({
        title: `Delete destination ${destination.destination}?`,
        message: `Calls to ${destination.destination} will no longer route to SIP account ${destination.authusername}. This action cannot be undone.`,
        confirmLabel: 'Delete destination'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/destinations/${destination.id}`, { method: 'DELETE' });
        Portal.toast('Destination deleted.', { type: 'success', title: 'Deleted' });
        await loadDestinations();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete destination' });
    }
}

function renderPurchaseHistory() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Credits & history',
                description: 'Review prepaid transactions and add manual credits to a SIP account.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="credit:add"><i data-lucide="plus"></i>Add credits</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'purchase-search', placeholder: 'Search by SIP, transaction ID or status', tableId: 'purchase-table', label: 'Search transactions' })}
                <div id="purchase-content"></div>
            </section>
        </div>
    `);

    configureTable('purchase-table', {
        containerId: 'purchase-content',
        searchInputId: 'purchase-search',
        resultNoun: 'transactions',
        resultNounSingular: 'transaction',
        perPage: 15,
        rowLabel: (transaction) => transaction.transaction_id || transaction.authusername,
        filterFn: (transaction, query) => [
            transaction.id, transaction.authusername, transaction.amount, transaction.transaction_id, transaction.source, transaction.status
        ].some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No transactions yet',
            message: 'Prepaid credit activity will appear here once credits are added or purchased.',
            icon: 'receipt',
            action: { label: 'Add credits', icon: 'wallet', attrs: { 'data-admin-action': 'credit:add' } }
        },
        errorTitle: 'Could not load credits and history',
        onRetry: loadPurchaseHistory,
        columns: [
            { label: 'SIP account', render: (transaction) => `<span class="alt-mono alt-table__primary">${escapeHtml(transaction.authusername)}</span>` },
            { label: 'Amount', align: 'num', render: (transaction) => Portal.formatMoney(transaction.amount) },
            { label: 'Transaction ID', render: (transaction) => `<span class="alt-mono">${escapeHtml(transaction.transaction_id)}</span>` },
            { label: 'Source', render: (transaction) => `<span class="user-capitalize">${escapeHtml(transaction.source || 'unknown')}</span>` },
            { label: 'Status', render: (transaction) => statusBadge(transaction.status) },
            { label: 'Date', render: (transaction) => `<span class="alt-muted">${Portal.formatDate(transaction.created_at, { time: true })}</span>` }
        ],
        actions: []
    });

    bindTableSearch('purchase-search', 'purchase-table');
    loadPurchaseHistory();
}

async function loadPurchaseHistory() {
    await loadTableData('purchase-table', () => adminApiRequest('/admin/purchase-history'));
}

function openCreditsDrawer() {
    const layer = Portal.openDrawer({
        title: 'Add credits',
        description: 'Add prepaid credits directly to a subscriber’s SIP account.',
        size: 'sm',
        content: `
            <form id="credits-form" class="alt-stack">
                <div class="alt-field">
                    <label class="alt-label" for="credit-sip">SIP number <span class="alt-required" aria-hidden="true">*</span></label>
                    <input class="alt-input alt-mono" id="credit-sip" name="authusername" placeholder="e.g. 694622" required autocomplete="off" inputmode="numeric">
                    <span class="alt-field__help">Enter the subscriber’s existing SIP number.</span>
                </div>
                <div class="alt-field">
                    <label class="alt-label" for="credit-amount">Amount (GH₵) <span class="alt-required" aria-hidden="true">*</span></label>
                    <input class="alt-input" id="credit-amount" name="amount" type="number" step="0.01" min="0.01" required placeholder="e.g. 50">
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="credits-form" class="alt-btn alt-btn--primary">Add credits</button>
        `
    });

    const form = layer.body.querySelector('#credits-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    wireDrawerForm(layer, form, submitButton, cancelButton, 'Adding…', 'Could not add credits.', async () => {
        const raw = Object.fromEntries(new FormData(form));
        const data = {
            authusername: String(raw.authusername || '').trim(),
            amount: parseFloat(raw.amount)
        };
        return adminApiRequest('/admin/credits', { method: 'POST', body: JSON.stringify(data) });
    }, async (response) => {
        Portal.toast(
            response.pending ? 'Credits queued; the top-up will be retried.' : `Credits added. New balance: GH₵${response.balance}`,
            { type: response.pending ? 'info' : 'success', title: response.pending ? 'Queued' : 'Credits added' }
        );
        await loadPurchaseHistory();
    });
}

function renderCountries() {
    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Countries',
                description: 'Configure country domains and dial codes used by mobile accounts.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="country:add"><i data-lucide="plus"></i>Add country</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'country-search', placeholder: 'Search by name, ISO code or domain', tableId: 'countries-table', label: 'Search countries' })}
                <div id="countries-content"></div>
            </section>
        </div>
    `);

    configureTable('countries-table', {
        containerId: 'countries-content',
        searchInputId: 'country-search',
        resultNoun: 'countries',
        resultNounSingular: 'country',
        perPage: 15,
        rowLabel: (country) => country.name,
        filterFn: (country, query) => [
            country.name, country.iso_code, country.dial_code, country.domain, country.is_active ? 'active' : 'inactive'
        ].some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No countries yet',
            message: 'Add a country to start provisioning mobile accounts with a domain.',
            icon: 'globe',
            action: { label: 'Add country', icon: 'plus', attrs: { 'data-admin-action': 'country:add' } }
        },
        errorTitle: 'Could not load countries',
        onRetry: loadCountries,
        columns: [
            { label: 'Country', render: (country) => `<div class="alt-table__primary">${escapeHtml(country.name)}</div>` },
            { label: 'ISO', render: (country) => country.iso_code ? `<span class="alt-mono">${escapeHtml(country.iso_code)}</span>` : '<span class="alt-muted">—</span>' },
            { label: 'Dial code', render: (country) => country.dial_code ? `<span class="alt-mono">${escapeHtml(country.dial_code)}</span>` : '<span class="alt-muted">—</span>' },
            { label: 'Domain', render: (country) => `<span class="alt-mono">${escapeHtml(country.domain)}</span>` },
            { label: 'Status', render: (country) => country.is_active ? '<span class="alt-badge alt-badge--success">Active</span>' : '<span class="alt-badge alt-badge--danger">Inactive</span>' },
            { label: 'Sort order', align: 'num', render: (country) => escapeHtml(country.sort_order ?? 0) }
        ],
        actions: [
            { key: 'edit', label: 'Edit', icon: 'pencil', handler: (country) => openCountryDrawer(country) },
            { key: 'apply', label: 'Apply domain', icon: 'refresh-cw', tone: 'warning', handler: (country) => applyCountryDomain(country) },
            { key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', handler: (country) => deleteCountry(country) }
        ]
    });

    bindTableSearch('country-search', 'countries-table');
    loadCountries();
}

async function loadCountries() {
    await loadTableData('countries-table', () => adminApiRequest('/admin/countries'));
}

function openCountryDrawer(country = null) {
    const isEdit = !!country;
    const layer = Portal.openDrawer({
        title: isEdit ? 'Edit country' : 'Add country',
        description: isEdit ? 'Update the country details and domain used for mobile accounts.' : 'Add a country and the domain used by its mobile accounts.',
        size: 'md',
        content: `
            <form id="country-form" class="alt-stack">
                <div class="alt-form-grid">
                    <div class="alt-field">
                        <label class="alt-label" for="country-name">Name <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="country-name" name="name" value="${escapeHtml(country?.name || '')}" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="country-iso">ISO code</label>
                        <input class="alt-input alt-mono" id="country-iso" name="iso_code" maxlength="3" value="${escapeHtml(country?.iso_code || '')}" placeholder="e.g. GH" autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="country-dial">Dial code</label>
                        <input class="alt-input alt-mono" id="country-dial" name="dial_code" value="${escapeHtml(country?.dial_code || '')}" placeholder="e.g. 233" autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="country-sort">Sort order</label>
                        <input class="alt-input" id="country-sort" name="sort_order" type="number" value="${escapeHtml(country?.sort_order ?? 0)}">
                    </div>
                    <div class="alt-field alt-field--full">
                        <label class="alt-label" for="country-domain">Domain <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input alt-mono" id="country-domain" name="domain" value="${escapeHtml(country?.domain || '')}" placeholder="e.g. ghana.altfon.net" required autocomplete="off">
                        <span class="alt-field__help">Use a lowercase domain, for example ghana.altfon.net.</span>
                    </div>
                    <div class="alt-field alt-field--full">
                        <label class="alt-check"><input type="checkbox" name="is_active" ${country?.is_active === false ? '' : 'checked'}><span>Active — available for new mobile accounts</span></label>
                    </div>
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="country-form" class="alt-btn alt-btn--primary">${isEdit ? 'Update country' : 'Create country'}</button>
        `
    });

    const form = layer.body.querySelector('#country-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    wireDrawerForm(layer, form, submitButton, cancelButton, isEdit ? 'Updating…' : 'Creating…', 'Could not save country.', async () => {
        const raw = Object.fromEntries(new FormData(form));
        const data = {
            name: raw.name,
            iso_code: raw.iso_code || null,
            dial_code: raw.dial_code || null,
            domain: raw.domain,
            sort_order: parseInt(raw.sort_order || '0', 10),
            is_active: form.querySelector('[name="is_active"]').checked
        };
        if (isEdit) {
            return adminApiRequest(`/admin/countries/${country.id}`, { method: 'PUT', body: JSON.stringify(data) });
        }
        return adminApiRequest('/admin/countries', { method: 'POST', body: JSON.stringify(data) });
    }, async () => {
        Portal.toast(isEdit ? 'Country updated.' : 'Country created.', { type: 'success', title: isEdit ? 'Updated' : 'Created' });
        await loadCountries();
    });
}

async function deleteCountry(country) {
    const accepted = await Portal.confirm({
        title: `Delete ${country.name}?`,
        message: `Country ${country.name} and its domain ${country.domain} will be removed. Countries in use by existing mobile accounts must be deactivated instead. This action cannot be undone.`,
        confirmLabel: 'Delete country'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/countries/${country.id}`, { method: 'DELETE' });
        Portal.toast('Country deleted.', { type: 'success', title: 'Deleted' });
        await loadCountries();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete country' });
    }
}

async function applyCountryDomain(country) {
    const accepted = await Portal.confirm({
        title: `Apply ${country.domain} to mobile accounts?`,
        message: `This updates the domain for all existing mobile accounts in ${country.name}. This cannot be undone automatically.`,
        confirmLabel: 'Apply domain',
        tone: 'primary'
    });
    if (!accepted) return;

    try {
        const response = await adminApiRequest(`/admin/countries/${country.id}/apply-domain`, { method: 'POST' });
        Portal.toast(`Domain applied to ${response.updated ?? 0} account(s).`, { type: 'success', title: 'Domain applied' });
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not apply domain' });
    }
}

function renderAdmins() {
    const user = AdminAuth.getUser();
    if (user?.role !== 'super_admin') {
        setPage(`
            <div class="alt-page">
                ${pageHeaderHtml({ title: 'Admin management', description: 'Administrator access is restricted to super admins.' })}
                <section class="alt-card">
                    ${Portal.states.noPermission({
                        title: 'Access restricted',
                        message: 'Only super admins can manage administrator accounts.',
                        action: { label: 'Back to dashboard', href: '#dashboard' }
                    })}
                </section>
            </div>
        `);
        Portal.refreshIcons();
        return;
    }

    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Admin management',
                description: 'Manage administrator access. Only super admins can create or remove admins.',
                actions: `<button type="button" class="alt-btn alt-btn--primary" data-admin-action="admin:add"><i data-lucide="plus"></i>Add admin</button>`
            })}
            <section class="alt-card alt-card--flush">
                ${toolbarHtml({ inputId: 'admin-search', placeholder: 'Search by name, username, email or role', tableId: 'admins-table', label: 'Search admins' })}
                <div id="admins-content"></div>
            </section>
        </div>
    `);

    configureTable('admins-table', {
        containerId: 'admins-content',
        searchInputId: 'admin-search',
        resultNoun: 'admins',
        resultNounSingular: 'admin',
        perPage: 10,
        rowLabel: (admin) => admin.name,
        filterFn: (admin, query) => [admin.id, admin.name, admin.username, admin.email, admin.role]
            .some((value) => String(value || '').toLowerCase().includes(query)),
        emptyState: {
            title: 'No admins found',
            message: 'Add an administrator to give someone access to this portal.',
            icon: 'shield',
            action: { label: 'Add admin', icon: 'plus', attrs: { 'data-admin-action': 'admin:add' } }
        },
        errorTitle: 'Could not load admins',
        onRetry: loadAdmins,
        columns: [
            { label: 'Admin', render: (admin) => `<div class="alt-table__primary">${escapeHtml(admin.name)}</div><div class="alt-muted alt-text-xs">${escapeHtml(admin.email)}</div>` },
            { label: 'Username', render: (admin) => `<span class="alt-mono">${escapeHtml(admin.username)}</span>` },
            { label: 'Role', render: (admin) => `<span class="alt-badge alt-badge--${admin.role === 'super_admin' ? 'warning' : 'info'}">${escapeHtml(admin.role === 'super_admin' ? 'Super admin' : 'Manager')}</span>` },
            { label: 'Created', render: (admin) => `<span class="alt-muted">${Portal.formatDate(admin.created_at)}</span>` }
        ],
        actions: [
            { key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', handler: (admin) => confirmDeleteAdmin(admin) }
        ]
    });

    bindTableSearch('admin-search', 'admins-table');
    loadAdmins();
}

async function loadAdmins() {
    await loadTableData('admins-table', () => adminApiRequest('/admin/admins'));
}

function openAdminDrawer() {
    const layer = Portal.openDrawer({
        title: 'Add admin',
        description: 'Create an administrator account and choose its role.',
        size: 'md',
        content: `
            <form id="admin-form" class="alt-stack">
                <div class="alt-form-grid">
                    <div class="alt-field">
                        <label class="alt-label" for="admin-name">Name <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="admin-name" name="name" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="admin-username">Username <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="admin-username" name="username" required autocomplete="off">
                    </div>
                    <div class="alt-field alt-field--full">
                        <label class="alt-label" for="admin-email">Email address <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="admin-email" name="email" type="email" required autocomplete="off">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="admin-password">Password <span class="alt-required" aria-hidden="true">*</span></label>
                        <input class="alt-input" id="admin-password" name="password" type="password" minlength="6" required autocomplete="new-password">
                    </div>
                    <div class="alt-field">
                        <label class="alt-label" for="admin-role">Role <span class="alt-required" aria-hidden="true">*</span></label>
                        <select class="alt-select" id="admin-role" name="role">
                            <option value="manager">Manager</option>
                            <option value="super_admin">Super admin</option>
                        </select>
                    </div>
                </div>
                ${drawerErrorHtml()}
            </form>
        `,
        footer: `
            <button type="button" class="alt-btn alt-btn--outline" data-drawer-cancel>Cancel</button>
            <button type="submit" form="admin-form" class="alt-btn alt-btn--primary">Create admin</button>
        `
    });

    const form = layer.body.querySelector('#admin-form');
    const submitButton = layer.footer.querySelector('button[type="submit"]');
    const cancelButton = layer.footer.querySelector('[data-drawer-cancel]');

    wireDrawerForm(layer, form, submitButton, cancelButton, 'Creating…', 'Could not create admin.', async () => {
        const data = Object.fromEntries(new FormData(form));
        return adminApiRequest('/admin/admins', { method: 'POST', body: JSON.stringify(data) });
    }, async () => {
        Portal.toast('Admin created.', { type: 'success', title: 'Created' });
        await loadAdmins();
    });
}

async function confirmDeleteAdmin(admin) {
    const accepted = await Portal.confirm({
        title: `Delete admin ${admin.name}?`,
        message: `Administrator ${admin.username} will lose access to the admin portal. This action cannot be undone.`,
        confirmLabel: 'Delete admin'
    });
    if (!accepted) return;

    try {
        await adminApiRequest(`/admin/admins/${admin.id}`, { method: 'DELETE' });
        Portal.toast('Admin deleted.', { type: 'success', title: 'Deleted' });
        await loadAdmins();
    } catch (error) {
        if (isSessionExpired(error)) return;
        Portal.toast(error?.message || 'Try again.', { type: 'danger', title: 'Could not delete admin' });
    }
}

function renderSettings() {
    const user = AdminAuth.getUser() || {};
    const roleLabel = user.role === 'super_admin' ? 'Super admin' : (user.role === 'manager' ? 'Manager' : (user.role || 'Administrator'));
    const initials = Portal.initials(user.name || user.username || 'Admin');

    setPage(`
        <div class="alt-page">
            ${pageHeaderHtml({
                title: 'Settings',
                description: 'Update your admin profile and password.'
            })}
            <div class="alt-grid alt-grid--split">
                <section class="alt-card alt-card--pad-lg">
                    <div class="admin-profile-summary">
                        <span class="alt-avatar">${escapeHtml(initials)}</span>
                        <div class="admin-profile-meta">
                            <h2 class="alt-card__title">${escapeHtml(user.name || 'Admin')}</h2>
                            <p class="alt-card__description">@${escapeHtml(user.username || '')}</p>
                        </div>
                        <span class="alt-badge alt-badge--${user.role === 'super_admin' ? 'warning' : 'info'}">${escapeHtml(roleLabel)}</span>
                    </div>
                </section>
                <section class="alt-card alt-card--pad-lg">
                    <div class="alt-card__heading">
                        <h2 class="alt-card__title">Profile details</h2>
                        <p class="alt-card__description">Leave the password blank to keep your current one.</p>
                    </div>
                    <form id="settings-form" class="alt-stack admin-settings-form">
                        <div class="alt-alert alt-alert--danger" data-form-error hidden role="alert">
                            <span class="alt-alert__icon"><i data-lucide="circle-x"></i></span>
                            <div class="alt-alert__content">
                                <span class="alt-alert__title">Could not save your changes</span>
                                <span data-form-error-message></span>
                            </div>
                        </div>
                        <div class="alt-field">
                            <label class="alt-label" for="settings-name">Full name</label>
                            <input class="alt-input" id="settings-name" name="name" value="${escapeHtml(user.name || '')}" placeholder="Enter your name" autocomplete="name">
                        </div>
                        <div class="alt-field">
                            <label class="alt-label" for="settings-email">Email address</label>
                            <input class="alt-input" id="settings-email" name="email" type="email" value="${escapeHtml(user.email || '')}" placeholder="Enter your email" autocomplete="email">
                        </div>
                        <div class="alt-field">
                            <label class="alt-label" for="settings-password">New password <span class="alt-label__optional">(optional)</span></label>
                            <input class="alt-input" id="settings-password" name="password" type="password" minlength="6" placeholder="Leave blank to keep current password" autocomplete="new-password">
                        </div>
                        <div class="alt-btn-group">
                            <button type="submit" class="alt-btn alt-btn--primary">Save changes</button>
                            <button type="reset" class="alt-btn alt-btn--outline">Reset</button>
                        </div>
                    </form>
                </section>
            </div>
        </div>
    `);

    const form = document.getElementById('settings-form');
    const errorBox = form.querySelector('[data-form-error]');
    const errorMessage = form.querySelector('[data-form-error-message]');
    const submitButton = form.querySelector('button[type="submit"]');

    const hideError = () => { errorBox.hidden = true; };
    form.addEventListener('input', hideError);
    form.addEventListener('reset', () => {
        window.setTimeout(hideError, 0);
    });
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        hideError();

        const data = Object.fromEntries(new FormData(form));
        if (!data.password) delete data.password;

        Portal.setButtonLoading(submitButton, true, 'Saving…');
        try {
            const response = await adminApiRequest('/admin/profile', {
                method: 'PUT',
                body: JSON.stringify(data)
            });
            if (response?.data) {
                AdminAuth.setUser(response.data);
                syncAdminShell(response.data);
            }
            Portal.toast('Profile updated successfully.', { type: 'success', title: 'Saved' });
            renderSettings();
        } catch (error) {
            if (isSessionExpired(error)) return;
            errorMessage.textContent = error?.message || 'Could not save your changes. Try again.';
            errorBox.hidden = false;
            Portal.refreshIcons();
        } finally {
            Portal.setButtonLoading(submitButton, false);
        }
    });
}

async function handleAdminAction(action) {
    if (action === 'dashboard:load') {
        await loadDashboard();
    } else if (action === 'subscriber:add') {
        await openSubscriberDrawer();
    } else if (action === 'sip:add') {
        await openAuthUserDrawer();
    } else if (action === 'destination:add') {
        await openDestinationDrawer();
    } else if (action === 'credit:add') {
        openCreditsDrawer();
    } else if (action === 'country:add') {
        openCountryDrawer();
    } else if (action === 'admin:add') {
        openAdminDrawer();
    }
}

document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-admin-action]');
    if (!trigger) return;
    event.preventDefault();
    handleAdminAction(trigger.dataset.adminAction);
});

document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');
    if (loginForm) {
        const usernameInput = document.getElementById('login-username');
        const passwordInput = document.getElementById('login-password');
        const usernameError = document.getElementById('login-username-error');
        const passwordError = document.getElementById('login-password-error');
        let loginSubmitting = false;

        const validateUsername = () => {
            if (!usernameInput.value.trim()) {
                Portal.setFieldError(usernameInput, usernameError, 'Enter your username.');
                return false;
            }
            Portal.setFieldError(usernameInput, usernameError, '');
            return true;
        };

        const validatePassword = () => {
            if (!passwordInput.value) {
                Portal.setFieldError(passwordInput, passwordError, 'Enter your password.');
                return false;
            }
            Portal.setFieldError(passwordInput, passwordError, '');
            return true;
        };

        usernameInput.addEventListener('blur', validateUsername);
        passwordInput.addEventListener('blur', validatePassword);
        usernameInput.addEventListener('input', () => {
            hideAdminLoginAlert();
            if (usernameInput.getAttribute('aria-invalid') === 'true') validateUsername();
        });
        passwordInput.addEventListener('input', () => {
            hideAdminLoginAlert();
            if (passwordInput.getAttribute('aria-invalid') === 'true') validatePassword();
        });

        loginForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (loginSubmitting) return;

            hideAdminLoginAlert();
            const usernameOk = validateUsername();
            const passwordOk = validatePassword();
            if (!usernameOk || !passwordOk) {
                (usernameOk ? passwordInput : usernameInput).focus();
                return;
            }

            loginSubmitting = true;
            const button = loginForm.querySelector('button[type="submit"]');
            Portal.setButtonLoading(button, true, 'Signing in…');

            try {
                const response = await adminApiRequest('/admin/login', {
                    method: 'POST',
                    retryOnUnauthorized: false,
                    auth: false,
                    body: JSON.stringify({
                        username: usernameInput.value.trim(),
                        password: passwordInput.value
                    })
                });
                AdminAuth.setSession(response.token, response.admin);
                syncAdminShell(response.admin);
                AdminRouter.navigate('dashboard');
            } catch (error) {
                setAdminLoginAlert(error?.message || 'Check your credentials and try again.', 'danger', 'Sign in failed');
            } finally {
                loginSubmitting = false;
                Portal.setButtonLoading(button, false);
            }
        });
    }

    document.querySelectorAll('[data-admin-logout]').forEach((button) => {
        button.addEventListener('click', async () => {
            const accepted = await Portal.confirm({
                title: 'Log out of Altfon Admin?',
                message: 'You will need to sign in again to access the admin portal.',
                confirmLabel: 'Log out',
                tone: 'primary'
            });
            if (accepted) await AdminAuth.logout();
        });
    });

    AdminSession.init().then(() => {
        AdminRouter.init();
    });
});
