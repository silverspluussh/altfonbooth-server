(function (window, document) {
  'use strict';

  const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  const TOAST_ICONS = {
    success: 'circle-check',
    danger: 'circle-x',
    warning: 'triangle-alert',
    info: 'info'
  };

  const TOAST_TITLES = {
    success: 'Done',
    danger: 'Something went wrong',
    warning: 'Heads up',
    info: 'Notice'
  };

  const MOBILE_QUERY = '(max-width: 1023px)';
  const SIDEBAR_STORAGE_KEY = 'alt_portal_sidebar_collapsed';

  let modalDepth = 0;
  let layerSequence = 0;

  function nextId(prefix) {
    layerSequence += 1;
    return `${prefix}-${layerSequence}`;
  }

  function isNode(value) {
    return value instanceof window.Node;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => {
      switch (character) {
        case '&':
          return '&amp;';
        case '<':
          return '&lt;';
        case '>':
          return '&gt;';
        case '"':
          return '&quot;';
        case "'":
          return '&#39;';
        default:
          return character;
      }
    });
  }

  function attributesToString(attributes) {
    if (!attributes) return '';
    return Object.entries(attributes)
      .filter(([, value]) => value !== false && value !== null && value !== undefined)
      .map(([name, value]) => (value === true ? name : `${name}="${escapeHtml(value)}"`))
      .join(' ');
  }

  function mount(target, value) {
    if (value === null || value === undefined) return;
    if (isNode(value)) {
      target.appendChild(value);
      return;
    }
    target.innerHTML = String(value);
  }

  function lockScroll() {
    modalDepth += 1;
    document.body.classList.add('is-modal-open');
  }

  function unlockScroll() {
    modalDepth = Math.max(0, modalDepth - 1);
    if (modalDepth === 0) {
      document.body.classList.remove('is-modal-open');
    }
  }

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      return;
    }
  }

  const Portal = {};

  Portal.escapeHtml = escapeHtml;

  Portal.refreshIcons = function (root) {
    if (!window.lucide || typeof window.lucide.createIcons !== 'function') return;
    window.lucide.createIcons({
      nameAttr: 'data-lucide',
      attrs: {
        'stroke-width': 1.75,
        'aria-hidden': 'true',
        focusable: 'false'
      }
    });
    if (root) {
      root.dispatchEvent(new CustomEvent('portal:icons', { bubbles: true }));
    }
  };

  Portal.initials = function (name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  };

  Portal.formatMoney = function (amount, currency) {
    const value = typeof amount === 'number' ? amount : Number(amount);
    if (!Number.isFinite(value)) return '—';
    try {
      return new Intl.NumberFormat('en-GH', {
        style: 'currency',
        currency: currency || 'GHS',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(value);
    } catch (error) {
      return `GHS ${value.toFixed(2)}`;
    }
  };

  Portal.toDate = function (value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === 'number' && value > 0 && value < 1000000000000) {
      const fromSeconds = new Date(value * 1000);
      return Number.isNaN(fromSeconds.getTime()) ? null : fromSeconds;
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  Portal.formatDate = function (value, options) {
    const date = Portal.toDate(value);
    if (!date) return '—';
    const settings = options || {};
    const formatOptions = settings.time
      ? { dateStyle: 'medium', timeStyle: 'short' }
      : { dateStyle: 'medium' };
    try {
      return new Intl.DateTimeFormat('en-GH', formatOptions).format(date);
    } catch (error) {
      return date.toLocaleString();
    }
  };

  Portal.setButtonLoading = function (button, loading, loadingLabel) {
    if (!button) return;
    if (loading) {
      if (!button.dataset.portalOriginalHtml) {
        button.dataset.portalOriginalHtml = button.innerHTML;
        button.dataset.portalOriginalDisabled = button.disabled ? 'true' : 'false';
        button.dataset.portalOriginalMinWidth = button.style.minWidth;
      }
      const width = button.getBoundingClientRect().width;
      if (width > 0) {
        button.style.minWidth = `${Math.ceil(width)}px`;
      }
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.classList.add('alt-btn--loading');
      const label = loadingLabel || 'Working…';
      button.innerHTML = `<span class="alt-btn__spinner" aria-hidden="true"></span><span>${escapeHtml(label)}</span>`;
      return;
    }
    button.classList.remove('alt-btn--loading');
    button.removeAttribute('aria-busy');
    button.disabled = button.dataset.portalOriginalDisabled === 'true';
    button.style.minWidth = button.dataset.portalOriginalMinWidth || '';
    if (button.dataset.portalOriginalHtml) {
      button.innerHTML = button.dataset.portalOriginalHtml;
    }
    delete button.dataset.portalOriginalHtml;
    delete button.dataset.portalOriginalDisabled;
    delete button.dataset.portalOriginalMinWidth;
    Portal.refreshIcons();
  };

  Portal.ensureToastRegion = function () {
    let region = document.querySelector('.alt-toast-region');
    if (region) return region;
    region = document.createElement('div');
    region.className = 'alt-toast-region';
    region.setAttribute('role', 'region');
    region.setAttribute('aria-label', 'Notifications');
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
    return region;
  };

  Portal.dismissToast = function (toast) {
    if (!toast || !toast.isConnected || toast.classList.contains('is-leaving')) return;
    toast.classList.add('is-leaving');
    const remove = () => toast.remove();
    toast.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, 250);
  };

  Portal.toast = function (message, options) {
    const settings = typeof options === 'string' ? { type: options } : options || {};
    const type = Object.prototype.hasOwnProperty.call(TOAST_ICONS, settings.type) ? settings.type : 'info';
    const title = settings.title || TOAST_TITLES[type];
    const duration = settings.duration === undefined ? 4500 : Number(settings.duration);
    const region = Portal.ensureToastRegion();

    const toast = document.createElement('div');
    toast.className = `alt-toast alt-toast--${type}`;
    toast.setAttribute('role', type === 'danger' ? 'alert' : 'status');

    const icon = document.createElement('span');
    icon.className = 'alt-toast__icon';
    icon.innerHTML = `<i data-lucide="${TOAST_ICONS[type]}"></i>`;

    const content = document.createElement('div');
    content.className = 'alt-toast__content';
    const titleElement = document.createElement('div');
    titleElement.className = 'alt-toast__title';
    titleElement.textContent = title;
    const messageElement = document.createElement('div');
    messageElement.className = 'alt-toast__message';
    messageElement.textContent = String(message ?? '');
    content.append(titleElement, messageElement);

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'alt-icon-btn alt-icon-btn--sm alt-toast__close';
    closeButton.setAttribute('aria-label', 'Dismiss notification');
    closeButton.innerHTML = '<i data-lucide="x"></i>';
    closeButton.addEventListener('click', () => Portal.dismissToast(toast));

    toast.append(icon, content, closeButton);
    region.appendChild(toast);
    Portal.refreshIcons();

    let remaining = duration;
    let startedAt = Date.now();
    let timer = null;

    const stopTimer = () => {
      if (timer) {
        window.clearTimeout(timer);
        timer = null;
        remaining -= Date.now() - startedAt;
      }
    };

    const startTimer = () => {
      if (duration <= 0 || timer) return;
      startedAt = Date.now();
      timer = window.setTimeout(() => Portal.dismissToast(toast), Math.max(remaining, 800));
    };

    toast.addEventListener('mouseenter', stopTimer);
    toast.addEventListener('focusin', stopTimer);
    toast.addEventListener('mouseleave', startTimer);
    toast.addEventListener('focusout', startTimer);
    startTimer();

    return {
      element: toast,
      dismiss: () => Portal.dismissToast(toast)
    };
  };

  Portal.confirm = function (options) {
    const settings = options || {};
    const tone = settings.tone === 'primary' ? 'primary' : 'danger';
    const title = settings.title || 'Are you sure?';
    const message = settings.message || 'This action cannot be undone.';
    const confirmLabel = settings.confirmLabel || 'Confirm';
    const cancelLabel = settings.cancelLabel || 'Cancel';
    const icon = settings.icon || (tone === 'primary' ? 'info' : 'triangle-alert');
    const titleId = nextId('alt-confirm-title');
    const descriptionId = nextId('alt-confirm-description');

    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement('dialog');
      dialog.className = 'alt-dialog alt-dialog--sm alt-dialog--confirm';
      dialog.setAttribute('aria-labelledby', titleId);
      dialog.setAttribute('aria-describedby', descriptionId);
      dialog.innerHTML = `
        <div class="alt-confirm">
          <div class="alt-confirm__icon${tone === 'primary' ? ' alt-confirm__icon--neutral' : ''}">
            <i data-lucide="${icon}"></i>
          </div>
          <h2 class="alt-confirm__title" id="${titleId}">${escapeHtml(title)}</h2>
          <p class="alt-confirm__message" id="${descriptionId}">${escapeHtml(message)}</p>
        </div>
        <div class="alt-confirm__footer">
          <button type="button" class="alt-btn alt-btn--${tone === 'primary' ? 'primary' : 'destructive'}" data-confirm-accept>${escapeHtml(confirmLabel)}</button>
          <button type="button" class="alt-btn alt-btn--outline" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
        </div>
      `;

      let accepted = false;
      let settled = false;

      const finish = (value) => {
        if (settled) return;
        accepted = value;
        settled = true;
        dialog.close();
      };

      dialog.querySelector('[data-confirm-accept]').addEventListener('click', () => finish(true));
      dialog.querySelector('[data-confirm-cancel]').addEventListener('click', () => finish(false));
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) finish(false);
      });
      dialog.addEventListener('close', () => {
        dialog.remove();
        unlockScroll();
        if (previousFocus && document.contains(previousFocus) && typeof previousFocus.focus === 'function') {
          previousFocus.focus({ preventScroll: true });
        }
        resolve(accepted);
      });

      document.body.appendChild(dialog);
      Portal.refreshIcons();
      lockScroll();
      dialog.showModal();
      const cancelButton = dialog.querySelector('[data-confirm-cancel]');
      const acceptButton = dialog.querySelector('[data-confirm-accept]');
      const initialFocus = tone === 'danger' ? cancelButton : acceptButton;
      if (initialFocus) initialFocus.focus();
    });
  };

  function createLayer(kind, options) {
    const settings = options || {};
    const isDrawer = kind === 'drawer';
    const dismissible = settings.dismissible !== false;
    const title = settings.title || (isDrawer ? 'Panel' : 'Dialog');
    const titleId = nextId('alt-layer-title');
    const descriptionId = settings.description ? nextId('alt-layer-description') : '';
    const previousFocus = document.activeElement;

    const dialog = document.createElement('dialog');
    dialog.className = isDrawer
      ? `alt-drawer alt-drawer--${settings.size || 'md'}`
      : `alt-dialog alt-dialog--${settings.size || 'md'}`;
    if (settings.className) {
      dialog.className = `${dialog.className} ${settings.className}`;
    }
    if (settings.id) {
      dialog.id = settings.id;
    }
    if (settings.labelledBy) {
      dialog.setAttribute('aria-labelledby', settings.labelledBy);
    } else {
      dialog.setAttribute('aria-labelledby', titleId);
    }
    if (descriptionId) {
      dialog.setAttribute('aria-describedby', descriptionId);
    }

    const header = document.createElement('div');
    header.className = 'alt-dialog__header';
    header.innerHTML = `
      <div class="alt-dialog__heading">
        <h2 class="alt-dialog__title" id="${titleId}">${escapeHtml(title)}</h2>
        ${settings.description ? `<p class="alt-dialog__description" id="${descriptionId}">${escapeHtml(settings.description)}</p>` : ''}
      </div>
      ${dismissible ? '<button type="button" class="alt-icon-btn alt-dialog__close" data-portal-layer-close aria-label="Close"><i data-lucide="x"></i></button>' : ''}
    `;

    const body = document.createElement('div');
    body.className = 'alt-dialog__body';
    mount(body, settings.content);

    let footer = null;
    if (settings.footer) {
      footer = document.createElement('div');
      footer.className = 'alt-dialog__footer';
      mount(footer, settings.footer);
    }

    dialog.append(header, body);
    if (footer) dialog.appendChild(footer);

    let cleaned = false;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      unlockScroll();
      dialog.remove();
      if (previousFocus && document.contains(previousFocus) && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
      if (typeof settings.onClose === 'function') {
        settings.onClose();
      }
    };

    const close = () => {
      if (!dialog.open) return;
      dialog.close();
    };

    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      if (!dismissible || dialog.dataset.busy === 'true') return;
      close();
    });

    dialog.addEventListener('cancel', (event) => {
      if (!dismissible || dialog.dataset.busy === 'true') {
        event.preventDefault();
        return;
      }
    });

    dialog.addEventListener('close', cleanup);

    if (dismissible) {
      const closeButton = dialog.querySelector('[data-portal-layer-close]');
      if (closeButton) closeButton.addEventListener('click', close);
    }

    document.body.appendChild(dialog);
    Portal.refreshIcons();
    lockScroll();

    if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }

    const focusTarget = body.querySelector(FOCUSABLE_SELECTOR) || dialog.querySelector(FOCUSABLE_SELECTOR);
    if (focusTarget) focusTarget.focus();

    return {
      dialog,
      body,
      footer,
      close,
      setBusy: (busy) => {
        if (busy) {
          dialog.dataset.busy = 'true';
        } else {
          delete dialog.dataset.busy;
        }
      }
    };
  }

  Portal.openDialog = function (options) {
    return createLayer('dialog', options);
  };

  Portal.openDrawer = function (options) {
    return createLayer('drawer', options);
  };

  function closeMenus(exceptPanel) {
    document.querySelectorAll('[data-portal-menu]').forEach((panel) => {
      if (panel === exceptPanel) return;
      panel.hidden = true;
      const trigger = document.querySelector(`[data-portal-menu-trigger="${panel.dataset.portalMenu}"]`);
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }

  function menuItems(panel) {
    return Array.from(panel.querySelectorAll('.alt-menu__item')).filter((item) => !item.disabled);
  }

  function openMenu(trigger, panel, focusFirst) {
    closeMenus(panel);
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    if (focusFirst) {
      const items = menuItems(panel);
      if (items.length > 0) items[0].focus();
    }
  }

  Portal.closeMenus = closeMenus;

  Portal.initMenus = function (root) {
    const scope = root || document;
    scope.querySelectorAll('[data-portal-menu-trigger]').forEach((trigger) => {
      if (trigger.dataset.portalMenuReady === 'true') return;
      const menuId = trigger.dataset.portalMenuTrigger;
      const panel = menuId
        ? document.querySelector(`[data-portal-menu="${menuId}"]`)
        : trigger.closest('.alt-menu-wrap')?.querySelector('[data-portal-menu]');
      if (!panel) return;

      trigger.dataset.portalMenuReady = 'true';
      trigger.setAttribute('aria-expanded', 'false');
      trigger.setAttribute('aria-haspopup', 'menu');
      if (!panel.id) panel.id = `alt-menu-${menuId || nextId('panel')}`;
      trigger.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'menu');
      panel.hidden = true;

      panel.querySelectorAll('.alt-menu__item').forEach((item) => {
        if (!item.hasAttribute('role')) item.setAttribute('role', 'menuitem');
      });

      trigger.addEventListener('click', () => {
        if (panel.hidden) {
          openMenu(trigger, panel, true);
        } else {
          panel.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
        }
      });

      trigger.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          openMenu(trigger, panel, true);
        }
        if (event.key === 'Escape' && !panel.hidden) {
          event.preventDefault();
          panel.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
          trigger.focus();
        }
      });

      panel.addEventListener('keydown', (event) => {
        const items = menuItems(panel);
        const currentIndex = items.indexOf(document.activeElement);
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          items[(currentIndex + 1 + items.length) % items.length]?.focus();
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          items[(currentIndex - 1 + items.length) % items.length]?.focus();
        } else if (event.key === 'Home') {
          event.preventDefault();
          items[0]?.focus();
        } else if (event.key === 'End') {
          event.preventDefault();
          items[items.length - 1]?.focus();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          panel.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
          trigger.focus();
        } else if (event.key === 'Tab') {
          panel.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
        }
      });

      panel.addEventListener('click', (event) => {
        if (event.target.closest('.alt-menu__item')) {
          panel.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
        }
      });
    });

    if (document.documentElement.dataset.portalMenuGlobal !== 'true') {
      document.documentElement.dataset.portalMenuGlobal = 'true';
      document.addEventListener('click', (event) => {
        if (!event.target.closest('.alt-menu-wrap')) {
          closeMenus();
        }
      });
      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        const openPanel = Array.from(document.querySelectorAll('[data-portal-menu]')).find((panel) => !panel.hidden);
        if (openPanel) closeMenus();
      });
    }
  };

  Portal.initShell = function (root) {
    const scope = root || document;
    scope.querySelectorAll('[data-portal-shell]').forEach((shell) => {
      if (shell.dataset.portalShellReady === 'true') return;
      const sidebar = shell.querySelector('[data-portal-sidebar]');
      if (!sidebar) return;
      shell.dataset.portalShellReady = 'true';

      if (!sidebar.id) sidebar.id = 'alt-portal-sidebar';

      let scrim = shell.querySelector('[data-portal-sidebar-scrim]');
      if (!scrim) {
        scrim = document.createElement('div');
        scrim.className = 'alt-sidebar-scrim';
        scrim.dataset.portalSidebarScrim = '';
        shell.appendChild(scrim);
      }

      const getTriggers = () => Array.from(shell.querySelectorAll('[data-portal-sidebar-toggle]'));
      const setTriggersExpanded = (expanded) => {
        getTriggers().forEach((trigger) => {
          trigger.setAttribute('aria-controls', sidebar.id);
          trigger.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        });
      };
      const closeButtons = Array.from(sidebar.querySelectorAll('[data-portal-sidebar-close]'));
      const collapseButton = shell.querySelector('[data-portal-collapse]');
      const mediaQuery = window.matchMedia(MOBILE_QUERY);
      let lastTrigger = null;

      setTriggersExpanded(false);

      const isMobile = () => mediaQuery.matches;
      const isOpen = () => sidebar.classList.contains('is-open');

      const focusFirstInSidebar = () => {
        const target = sidebar.querySelector('.alt-nav__item[aria-current="page"]') || sidebar.querySelector(FOCUSABLE_SELECTOR);
        if (target) target.focus({ preventScroll: true });
      };

      const openSidebar = (trigger) => {
        lastTrigger = trigger || document.activeElement;
        sidebar.classList.add('is-open');
        scrim.classList.add('is-open');
        document.body.classList.add('is-sidebar-open');
        setTriggersExpanded(true);
        window.requestAnimationFrame(focusFirstInSidebar);
      };

      const closeSidebar = (restoreFocus) => {
        if (!isOpen()) return;
        sidebar.classList.remove('is-open');
        scrim.classList.remove('is-open');
        document.body.classList.remove('is-sidebar-open');
        setTriggersExpanded(false);
        if (restoreFocus && lastTrigger && document.contains(lastTrigger)) {
          lastTrigger.focus({ preventScroll: true });
        }
      };

      shell.addEventListener('click', (event) => {
        const trigger = event.target.closest('[data-portal-sidebar-toggle]');
        if (!trigger || !shell.contains(trigger)) return;
        if (isOpen()) {
          closeSidebar(true);
        } else {
          openSidebar(trigger);
        }
      });

      closeButtons.forEach((button) => {
        button.addEventListener('click', () => closeSidebar(true));
      });

      scrim.addEventListener('click', () => closeSidebar(true));

      sidebar.querySelectorAll('a[href]').forEach((link) => {
        link.addEventListener('click', () => {
          if (isMobile()) closeSidebar(false);
        });
      });

      const applyCollapsed = (collapsed) => {
        shell.classList.toggle('is-collapsed', collapsed);
        if (collapseButton) {
          collapseButton.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
          collapseButton.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
        }
      };

      if (storageGet(SIDEBAR_STORAGE_KEY) === 'true') {
        applyCollapsed(true);
      }

      if (collapseButton) {
        collapseButton.setAttribute('aria-pressed', shell.classList.contains('is-collapsed') ? 'true' : 'false');
        collapseButton.setAttribute('aria-label', shell.classList.contains('is-collapsed') ? 'Expand sidebar' : 'Collapse sidebar');
        collapseButton.addEventListener('click', () => {
          const collapsed = !shell.classList.contains('is-collapsed');
          applyCollapsed(collapsed);
          storageSet(SIDEBAR_STORAGE_KEY, collapsed ? 'true' : 'false');
        });
      }

      const handleBreakpoint = () => {
        if (!isMobile()) {
          closeSidebar(false);
          document.body.classList.remove('is-sidebar-open');
        } else if (isOpen()) {
          document.body.classList.add('is-sidebar-open');
        }
      };

      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleBreakpoint);
      } else if (typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(handleBreakpoint);
      }

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen()) {
          event.preventDefault();
          closeSidebar(true);
        }
      });
    });
  };

  Portal.states = {
    empty: function (options) {
      const settings = options || {};
      const action = settings.action;
      const actionHtml = action
        ? `<div class="alt-empty__actions">
            <button type="button" class="alt-btn alt-btn--${escapeHtml(action.variant || 'primary')}" ${attributesToString(action.attrs)}>
              ${action.icon ? `<i data-lucide="${escapeHtml(action.icon)}"></i>` : ''}
              ${escapeHtml(action.label || 'Continue')}
            </button>
          </div>`
        : '';
      return `<div class="alt-empty${settings.compact ? ' alt-empty--compact' : ''}" role="status">
        <div class="alt-empty__icon"><i data-lucide="${escapeHtml(settings.icon || 'inbox')}"></i></div>
        <h3 class="alt-empty__title">${escapeHtml(settings.title || 'Nothing here yet')}</h3>
        ${settings.message ? `<p class="alt-empty__message">${escapeHtml(settings.message)}</p>` : ''}
        ${actionHtml}
      </div>`;
    },

    error: function (options) {
      const settings = options || {};
      const action = settings.action === false
        ? null
        : settings.action || {
            label: 'Try again',
            variant: 'outline',
            icon: 'refresh-cw'
          };
      const actionHtml = action
        ? `<div class="alt-empty__actions">
            <button type="button" class="alt-btn alt-btn--${escapeHtml(action.variant || 'outline')}" ${attributesToString(action.attrs)}>
              ${action.icon ? `<i data-lucide="${escapeHtml(action.icon)}"></i>` : ''}
              ${escapeHtml(action.label || 'Try again')}
            </button>
          </div>`
        : '';
      return `<div class="alt-empty alt-empty--error" role="alert">
        <div class="alt-empty__icon"><i data-lucide="circle-x"></i></div>
        <h3 class="alt-empty__title">${escapeHtml(settings.title || 'Could not load this data')}</h3>
        <p class="alt-empty__message">${escapeHtml(settings.message || 'Check your connection and try again.')}</p>
        ${actionHtml}
      </div>`;
    },

    noPermission: function (options) {
      const settings = options || {};
      const action = settings.action;
      const actionHtml = action
        ? `<div class="alt-empty__actions">
            <a class="alt-btn alt-btn--${escapeHtml(action.variant || 'outline')}" href="${escapeHtml(action.href || '#')}" ${attributesToString(action.attrs)}>
              ${escapeHtml(action.label || 'Go back')}
            </a>
          </div>`
        : '';
      return `<div class="alt-empty" role="status">
        <div class="alt-empty__icon"><i data-lucide="shield-alert"></i></div>
        <h3 class="alt-empty__title">${escapeHtml(settings.title || 'Access restricted')}</h3>
        <p class="alt-empty__message">${escapeHtml(settings.message || 'You do not have permission to view this area.')}</p>
        ${actionHtml}
      </div>`;
    },

    skeletonRows: function (rows, columns) {
      const rowCount = Math.max(1, Number(rows) || 5);
      const columnCount = Math.max(1, Number(columns) || 4);
      return Array.from({ length: rowCount }, () => (
        `<tr aria-hidden="true">${Array.from({ length: columnCount }, (_, index) => {
          const widthClass = index === 0 ? 'alt-skeleton--w-75' : index === columnCount - 1 ? 'alt-skeleton--w-25' : 'alt-skeleton--w-50';
          return `<td><span class="alt-skeleton alt-skeleton--text ${widthClass}"></span></td>`;
        }).join('')}</tr>`
      )).join('');
    },

    skeletonCards: function (count) {
      const cardCount = Math.max(1, Number(count) || 3);
      return Array.from({ length: cardCount }, () => (
        `<div class="alt-card alt-card--pad" aria-hidden="true">
          <div class="alt-stack alt-stack--sm">
            <span class="alt-skeleton alt-skeleton--text alt-skeleton--w-50"></span>
            <span class="alt-skeleton alt-skeleton--text alt-skeleton--w-100"></span>
            <span class="alt-skeleton alt-skeleton--text alt-skeleton--w-75"></span>
          </div>
        </div>`
      )).join('');
    }
  };

  Portal.createHashRouter = function (options) {
    const settings = options || {};
    const routes = settings.routes || {};
    const routeNames = Object.keys(routes);
    const defaultRoute = settings.defaultRoute || routeNames[0] || '';
    let currentRoute = null;

    const readHash = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
      return raw || defaultRoute;
    };

    const resolve = async () => {
      let requested = readHash();
      if (!Object.prototype.hasOwnProperty.call(routes, requested)) {
        requested = defaultRoute;
      }

      if (typeof settings.beforeResolve === 'function') {
        const resolution = await settings.beforeResolve(requested);
        if (resolution === false) return;
        if (typeof resolution === 'string' && Object.prototype.hasOwnProperty.call(routes, resolution)) {
          requested = resolution;
        }
      }

      currentRoute = requested;
      if (typeof settings.onChange === 'function') {
        await settings.onChange(requested);
      }
      const handler = routes[requested];
      if (typeof handler === 'function') {
        await handler(requested);
      }
    };

    const navigate = (route) => {
      if (!Object.prototype.hasOwnProperty.call(routes, route)) return;
      if (readHash() === route) {
        resolve();
      } else {
        window.location.hash = route;
      }
    };

    const start = () => {
      window.addEventListener('hashchange', resolve);
      return resolve();
    };

    return {
      start,
      resolve,
      navigate,
      routes,
      get current() {
        return currentRoute;
      }
    };
  };

  Portal.setFieldError = function (input, error, message) {
    const inputElement = typeof input === 'string' ? document.getElementById(input) : input;
    const errorElement = typeof error === 'string' ? document.getElementById(error) : error;
    if (!inputElement || !errorElement) return;
    const textElement = errorElement.querySelector('[data-field-error-text]');
    if (message) {
      inputElement.setAttribute('aria-invalid', 'true');
      errorElement.hidden = false;
      if (textElement) {
        textElement.textContent = message;
      } else {
        errorElement.textContent = message;
      }
      Portal.refreshIcons();
    } else {
      inputElement.removeAttribute('aria-invalid');
      errorElement.hidden = true;
      if (textElement) textElement.textContent = '';
    }
  };

  Portal.initPasswordToggles = function (root) {
    const scope = root || document;
    scope.querySelectorAll('[data-password-toggle]').forEach((button) => {
      if (button.dataset.passwordToggleReady === 'true') return;
      button.dataset.passwordToggleReady = 'true';
      const targetId = button.dataset.passwordToggle;
      const input = document.getElementById(targetId);
      if (!input) return;
      button.setAttribute('aria-controls', targetId);
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', 'Show password');

      button.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.setAttribute('aria-pressed', show ? 'true' : 'false');
        button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        button.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`;
        Portal.refreshIcons();
      });
    });
  };

  Portal.init = function (root) {
    Portal.initShell(root);
    Portal.initMenus(root);
    Portal.initPasswordToggles(root);
    Portal.refreshIcons(root);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Portal.init());
  } else {
    Portal.init();
  }

  window.Portal = Portal;
})(window, document);
