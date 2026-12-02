import { getState, setState, onStateChange, consumeRivalAlerts } from './storage.js';
import { isConfigured, pullAndMerge, push, pushImmediate, setInitialLoadComplete, shouldPushAfterPull } from './sync.js';
import { showToast } from './toast.js';
import * as todayScreen from './ui/today.js';
import * as weekScreen from './ui/week.js';
import * as schoolScreen from './ui/school.js';
import * as dictionaryScreen from './ui/dictionary.js';
import * as notesScreen from './ui/notes.js';
import * as settingsScreen from './ui/settings.js';

const routes = {
  '#/today': todayScreen,
  '#/week': weekScreen,
  '#/school': schoolScreen,
  '#/dictionary': dictionaryScreen,
  '#/notes': notesScreen,
  '#/settings': settingsScreen
};

const DEFAULT_ROUTE = '#/today';

function getAppContainer() {
  return document.getElementById('app');
}

function getRouteKey(hash) {
  return (hash || DEFAULT_ROUTE).split('?')[0];
}

function updateNavActive(currentHash) {
  const routeKey = getRouteKey(currentHash);
  const navLinks = document.querySelectorAll('.app-nav .nav-link');
  navLinks.forEach((link) => {
    if (link.getAttribute('href') === routeKey) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });
}

let lastRenderedRouteKey = null;

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderCurrentRoute() {
  const hash = window.location.hash || DEFAULT_ROUTE;
  const routeKey = getRouteKey(hash);
  const screen = routes[routeKey];

  if (!screen) {
    window.location.hash = DEFAULT_ROUTE;
    return;
  }

  updateNavActive(hash);
  document.body.classList.remove('modal-open');

  const container = getAppContainer();
  if (container && typeof screen.render === 'function') {
    const isSameRoute = routeKey === lastRenderedRouteKey;
    const prevScrollY = isSameRoute ? window.scrollY : 0;

    // Очистка обработчиков и открытых модалок предыдущего экрана при смене вкладки
    if (!isSameRoute) {
      const prevScreen = lastRenderedRouteKey ? routes[lastRenderedRouteKey] : null;
      if (typeof prevScreen?.cleanup === 'function') {
        prevScreen.cleanup();
      }
      container.classList.remove('page-fade-in');
      void container.offsetWidth; // Force reflow
      container.classList.add('page-fade-in');
      container.addEventListener('animationend', () => {
        container.classList.remove('page-fade-in');
      }, { once: true });
      lastRenderedRouteKey = routeKey;
    }

    try {
      screen.render(container, getState());
      if (isSameRoute && prevScrollY > 0) {
        window.scrollTo(0, prevScrollY);
      }
    } catch (err) {
      console.error(`Ошибка при отображении раздела ${routeKey}:`, err);
      container.innerHTML = `
        <div class="route-error-box" style="padding: 2.5rem 1.5rem; text-align: center;">
          <div style="margin-bottom: 0.75rem; color: #ef4444; display: flex; justify-content: center;">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </div>
          <h3 style="color: #ef4444; margin-bottom: 0.5rem; font-size: 1.15rem;">Ошибка при отображении раздела</h3>
          <p style="color: var(--text-muted); font-size: 0.9rem; margin-bottom: 1.5rem; max-width: 480px; margin-left: auto; margin-right: auto;">${escapeHtml(err.message || 'Неизвестная ошибка')}</p>
          <button type="button" class="btn btn-accent btn-sm" id="btn-route-reload">Перезагрузить страницу</button>
        </div>
      `;
      container.querySelector('#btn-route-reload')?.addEventListener('click', () => {
        window.location.reload();
      });
    }
  }
}

// Слушатель роутинга
window.addEventListener('hashchange', renderCurrentRoute);

// Слушатель изменений локального состояния: перерисовка + debounced push
onStateChange((state, options) => {
  const isUserTyping = document.activeElement && 
    (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') &&
    document.activeElement.type !== 'checkbox' &&
    document.activeElement.type !== 'radio';

  if (options?.fromRemote && isUserTyping) {
    const activeEl = document.activeElement;
    const onBlur = () => {
      activeEl.removeEventListener('blur', onBlur);
      renderCurrentRoute();
    };
    activeEl.addEventListener('blur', onBlur);
  } else {
    renderCurrentRoute();
  }

  if (!options?.fromRemote && isConfigured()) {
    push(state);
  }
});

// Синхронизация при старте приложения: сначала pullAndMerge(), затем разблокировка push
async function syncOnStart() {
  if (!isConfigured()) {
    setInitialLoadComplete(true);
    return;
  }

  setInitialLoadComplete(false);
  try {
    const success = await pullAndMerge();
    if (success) {
      showToast('Синхронизировано', { type: 'success' });
    } else if (shouldPushAfterPull()) {
      setInitialLoadComplete(true);
      const pushed = await pushImmediate(getState());
      if (pushed) {
        showToast('Синхронизировано', { type: 'success' });
      }
    }
  } catch (err) {
    console.warn('Initial sync error:', err);
  } finally {
    setInitialLoadComplete(true);
  }
}

// Отображение тоста обновления PWA
function showUpdateToast(worker) {
  showToast('Доступна новая версия', {
    duration: 0,
    action: {
      text: 'Обновить',
      onClick: () => worker.postMessage({ type: 'SKIP_WAITING' })
    }
  });
}

// Регистрация Service Worker и обработка обновлений
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  let refreshing = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  const register = () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Если уже есть ожидающий новый воркер
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateToast(reg.waiting);
          return;
        }

        // Слушаем обнаружение новой версии
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateToast(newWorker);
            }
          });
        });
      })
      .catch((err) => {
        console.warn('Ошибка регистрации Service Worker:', err);
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register);
  }
}

// Инициализация при загрузке DOM
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

function showSystemRivalNotification(body) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (localStorage.getItem('rivalNotifications') === '0') return;

  const opts = {
    body,
    icon: './1.svg',
    tag: 'diary-rival-activity',
    renotify: true
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification('Ежедневник • Дуэль', opts);
        }
        new Notification('Ежедневник • Дуэль', opts);
      })
      .catch(() => {
        try {
          new Notification('Ежедневник • Дуэль', opts);
        } catch (e) {}
      });
  } else {
    try {
      new Notification('Ежедневник • Дуэль', opts);
    } catch (e) {}
  }
}

function checkRivalUpdates(rerenderIfToday = true) {
  const alerts = consumeRivalAlerts();
  if (!alerts.length) return;

  alerts.forEach((msg) => {
    showToast(msg, { type: 'info', duration: 6000 });
    showSystemRivalNotification(msg);
  });

  if (rerenderIfToday && getRouteKey(window.location.hash) === '#/today') {
    const isUserTyping =
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') &&
      document.activeElement.type !== 'checkbox' &&
      document.activeElement.type !== 'radio';
    if (!isUserTyping) {
      renderCurrentRoute();
    }
  }
}

function init() {
  const routeKey = getRouteKey(window.location.hash);
  if (!window.location.hash || !routes[routeKey]) {
    window.location.hash = DEFAULT_ROUTE;
  } else {
    renderCurrentRoute();
  }

  // Запуск фоновой синхронизации при старте
  syncOnStart().finally(() => {
    checkRivalUpdates(true);
  });

  // Проверка обновлений соперника при возвращении на вкладку и периодически
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      checkRivalUpdates(true);
    }
  });
  setInterval(() => checkRivalUpdates(true), 120000);

  // Регистрация PWA Service Worker
  registerServiceWorker();
}
