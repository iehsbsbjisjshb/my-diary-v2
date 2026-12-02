import { getState, setState } from '../storage.js';
import { showToast } from '../toast.js';

let searchQuery = '';
let filterType = 'all'; // 'all' | 'word' | 'radical'
let filterGroup = 'all';
let hideHanzi = false;
let hidePinyin = false;
let hideTranslation = false;
let activeModal = null; // null | { isNew, id?, hanzi, pinyin, translation, inText, type, group }

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cleanup() {
  activeModal = null;
  if (window._dictKeyHandler) {
    window.removeEventListener('keydown', window._dictKeyHandler);
    window._dictKeyHandler = null;
  }
}

function getAllGroups(state) {
  const set = new Set();
  const dict = state?.chinese?.dictionary || [];
  dict.forEach((item) => {
    if (item?.group && item.group.trim()) set.add(item.group.trim());
  });
  const studyGroups = state?.chinese?.groups || [];
  studyGroups.forEach((g) => {
    if (g?.name && g.name.trim()) set.add(g.name.trim());
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'ru'));
}

function getFilteredEntries(entries) {
  const q = (searchQuery || '').trim().toLowerCase();
  return (entries || []).filter((item) => {
    if (!item) return false;
    if (filterType !== 'all' && (item.type || 'word') !== filterType) return false;
    if (filterGroup !== 'all' && (item.group || '').trim() !== filterGroup) return false;
    if (!q) return true;
    return (
      (item.hanzi || '').toLowerCase().includes(q) ||
      (item.pinyin || '').toLowerCase().includes(q) ||
      (item.translation || '').toLowerCase().includes(q) ||
      (item.inText || '').toLowerCase().includes(q) ||
      (item.group || '').toLowerCase().includes(q)
    );
  });
}

function renderTableHtml(filteredEntries, totalCount) {
  if (totalCount === 0) {
    return `
      <div class="dict-empty">
        Словарь пока пуст. Нажмите <strong>«+ Добавить»</strong>, чтобы перенести слова или ключи из тетради.
      </div>
    `;
  }

  if (filteredEntries.length === 0) {
    return `
      <div class="dict-empty">
        По текущему фильтру ничего не найдено.
      </div>
    `;
  }

  const rowsHtml = filteredEntries
    .map((item) => {
      const safeId = escapeHtml(item.id);
      const isRadical = item.type === 'radical';
      const hanziMasked = hideHanzi ? 'dict-cell-masked' : '';
      const pinyinMasked = hidePinyin ? 'dict-cell-masked' : '';
      const transMasked = hideTranslation ? 'dict-cell-masked' : '';

      return `
        <tr class="dict-row" data-dict-id="${safeId}">
          <td class="dict-td-hanzi" data-label="Иероглиф">
            <div class="dict-hanzi-wrap">
              <span class="dict-hanzi-text ${hanziMasked}" ${hideHanzi ? 'title="Нажмите, чтобы показать"' : ''}>${escapeHtml(item.hanzi)}</span>
              <div class="dict-row-tags">
                ${isRadical ? '<span class="dict-type-badge dict-type-radical">ключ</span>' : ''}
                ${item.group ? `<span class="dict-group-badge">${escapeHtml(item.group)}</span>` : ''}
              </div>
            </div>
          </td>
          <td class="dict-td-pinyin" data-label="Пиньинь">
            <span class="dict-pinyin-text ${pinyinMasked}" ${hidePinyin ? 'title="Нажмите, чтобы показать"' : ''}>${escapeHtml(item.pinyin || '—')}</span>
          </td>
          <td class="dict-td-translation" data-label="Перевод">
            <span class="dict-translation-text ${transMasked}" ${hideTranslation ? 'title="Нажмите, чтобы показать"' : ''}>${escapeHtml(item.translation)}</span>
          </td>
          <td class="dict-td-intext" data-label="Как пишется в текстах">
            <span class="dict-intext-text">${escapeHtml(item.inText || '—')}</span>
          </td>
          <td class="dict-td-actions">
            <div class="dict-row-actions">
              <button type="button" class="btn-dict-action btn-dict-edit" data-edit-dict-id="${safeId}" title="Редактировать" aria-label="Редактировать">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
              </button>
              <button type="button" class="btn-dict-action btn-dict-delete" data-delete-dict-id="${safeId}" title="Удалить" aria-label="Удалить">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="dict-table-card">
      <table class="dict-table">
        <thead>
          <tr>
            <th>Иероглиф</th>
            <th>Пиньинь</th>
            <th>Перевод</th>
            <th>Как пишется в текстах</th>
            <th class="dict-th-actions"></th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  `;
}

function renderModalHtml(fields, allGroups) {
  const isSaveDisabled = !fields.hanzi?.trim() || !fields.translation?.trim();
  return `
    <div class="modal-overlay" id="dict-modal-overlay">
      <div class="modal-card dict-modal-card">
        <div class="modal-header">
          <h3>${fields.isNew ? 'Новая запись в словарь' : 'Редактирование записи'}</h3>
          <button class="modal-close" id="btn-close-dict-modal" type="button" aria-label="Закрыть">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <form class="dict-modal-form" id="form-dict-modal" data-mode="${fields.isNew ? 'new' : 'edit'}" data-dict-id="${escapeHtml(fields.id || '')}">
          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="dict-hanzi-input">Иероглиф *</label>
              <input
                type="text"
                id="dict-hanzi-input"
                class="form-input dict-hanzi-input"
                placeholder="например: 人 или 学习"
                value="${escapeHtml(fields.hanzi)}"
                required
                autofocus
              />
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="dict-pinyin-input">Пиньинь</label>
              <input
                type="text"
                id="dict-pinyin-input"
                class="form-input"
                placeholder="например: rén / xuéxí"
                value="${escapeHtml(fields.pinyin)}"
              />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="dict-translation-input">Перевод *</label>
            <input
              type="text"
              id="dict-translation-input"
              class="form-input"
              placeholder="например: человек / учиться"
              value="${escapeHtml(fields.translation)}"
              required
            />
          </div>

          <div class="form-group">
            <label class="form-label" for="dict-intext-input">Как пишется в текстах</label>
            <input
              type="text"
              id="dict-intext-input"
              class="form-input"
              placeholder="например: 亻 (слева), или пример в тексте"
              value="${escapeHtml(fields.inText)}"
            />
          </div>

          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="dict-type-select">Тип</label>
              <select id="dict-type-select" class="form-input">
                <option value="word" ${(fields.type || 'word') === 'word' ? 'selected' : ''}>Слово</option>
                <option value="radical" ${fields.type === 'radical' ? 'selected' : ''}>Ключ</option>
              </select>
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="dict-group-input">Группа (опционально)</label>
              <input
                type="text"
                id="dict-group-input"
                class="form-input"
                list="dict-groups-datalist"
                placeholder="например: 0-10, Ключи"
                value="${escapeHtml(fields.group)}"
              />
            </div>
          </div>

          <datalist id="dict-groups-datalist">
            ${allGroups.map((g) => `<option value="${escapeHtml(g)}"></option>`).join('')}
          </datalist>

          <div class="modal-actions dict-modal-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-dict-modal">Отмена</button>
            ${
              fields.isNew
                ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-save-dict-more" ${isSaveDisabled ? 'disabled' : ''}>Сохранить и ещё</button>`
                : ''
            }
            <button type="submit" class="btn btn-accent btn-sm" id="btn-save-dict" ${isSaveDisabled ? 'disabled' : ''}>
              ${fields.isNew ? 'Добавить' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

export function render(container, state) {
  const entries = [...(state?.chinese?.dictionary || [])];
  const wordsCount = entries.filter((e) => (e?.type || 'word') === 'word').length;
  const radicalsCount = entries.filter((e) => e?.type === 'radical').length;
  const allGroups = getAllGroups(state);

  if (filterGroup !== 'all' && !allGroups.includes(filterGroup)) {
    filterGroup = 'all';
  }

  const filteredEntries = getFilteredEntries(entries);
  const hasAnyMask = hideHanzi || hidePinyin || hideTranslation;

  container.innerHTML = `
    <div class="dictionary-screen">
      <div class="dict-header">
        <div>
          <h1>Словарь (${entries.length})</h1>
          <p class="dict-subtitle">Слов: ${wordsCount} · Ключей: ${radicalsCount}</p>
        </div>
        <button type="button" class="btn btn-accent btn-sm" id="btn-open-add-dict">+ Добавить</button>
      </div>

      <!-- Поиск и фильтры -->
      <div class="dict-toolbar">
        <div class="notes-search-box dict-search-box">
          <span class="notes-search-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></span>
          <input
            type="search"
            class="form-input notes-search-input"
            id="dict-search-input"
            placeholder="Поиск по иероглифу, пиньиню, переводу..."
            value="${escapeHtml(searchQuery)}"
          />
          <button class="notes-search-clear" id="btn-clear-dict-search" type="button" title="Очистить" ${searchQuery ? '' : 'hidden'}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>

        <div class="dict-filters-row">
          <div class="dict-type-pills" role="group" aria-label="Фильтр по типу">
            <button type="button" class="dict-pill ${filterType === 'all' ? 'active' : ''}" data-filter-type="all">Все</button>
            <button type="button" class="dict-pill ${filterType === 'word' ? 'active' : ''}" data-filter-type="word">Слова</button>
            <button type="button" class="dict-pill ${filterType === 'radical' ? 'active' : ''}" data-filter-type="radical">Ключи</button>
          </div>

          ${
            allGroups.length > 0
              ? `
            <select id="dict-group-filter" class="form-input dict-group-select" aria-label="Фильтр по группе">
              <option value="all" ${filterGroup === 'all' ? 'selected' : ''}>Все группы</option>
              ${allGroups.map((g) => `<option value="${escapeHtml(g)}" ${filterGroup === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
            </select>
            `
              : ''
          }
        </div>
      </div>

      <!-- Режим повторения: скрыть столбцы как в тетради -->
      <div class="dict-study-bar">
        <span class="dict-study-label">Повторение:</span>
        <button type="button" class="dict-toggle-btn ${hideHanzi ? 'active' : ''}" id="btn-toggle-hide-hanzi">
          ${hideHanzi ? 'Показать иероглифы' : 'Скрыть иероглифы'}
        </button>
        <button type="button" class="dict-toggle-btn ${hidePinyin ? 'active' : ''}" id="btn-toggle-hide-pinyin">
          ${hidePinyin ? 'Показать пиньинь' : 'Скрыть пиньинь'}
        </button>
        <button type="button" class="dict-toggle-btn ${hideTranslation ? 'active' : ''}" id="btn-toggle-hide-translation">
          ${hideTranslation ? 'Показать перевод' : 'Скрыть перевод'}
        </button>
        ${hasAnyMask ? '<span class="dict-study-hint">Нажмите на скрытую ячейку, чтобы подсмотреть</span>' : ''}
      </div>

      <!-- Таблица словаря -->
      <div class="dict-table-wrap" id="dict-table-wrap">
        ${renderTableHtml(filteredEntries, entries.length)}
      </div>

      <!-- Модальное окно добавления / редактирования -->
      ${activeModal ? renderModalHtml(activeModal, allGroups) : ''}
    </div>
  `;

  document.body.classList.toggle('modal-open', Boolean(activeModal));
  attachEventListeners(container);
}

function attachEventListeners(container) {
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && activeModal) {
      activeModal = null;
      render(container, getState());
    }
  };
  if (window._dictKeyHandler) window.removeEventListener('keydown', window._dictKeyHandler);
  window._dictKeyHandler = onKeyDown;
  window.addEventListener('keydown', onKeyDown);

  const tableWrap = container.querySelector('#dict-table-wrap');
  const searchInput = container.querySelector('#dict-search-input');
  const clearSearchBtn = container.querySelector('#btn-clear-dict-search');

  const refreshTableOnly = () => {
    if (clearSearchBtn) clearSearchBtn.hidden = !searchQuery;
    if (!tableWrap) return;
    const latestEntries = [...(getState()?.chinese?.dictionary || [])];
    tableWrap.innerHTML = renderTableHtml(getFilteredEntries(latestEntries), latestEntries.length);
  };

  searchInput?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    refreshTableOnly();
  });

  clearSearchBtn?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    refreshTableOnly();
  });

  container.querySelectorAll('.dict-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      filterType = pill.getAttribute('data-filter-type') || 'all';
      render(container, getState());
    });
  });

  container.querySelector('#dict-group-filter')?.addEventListener('change', (e) => {
    filterGroup = e.target.value || 'all';
    render(container, getState());
  });

  container.querySelector('#btn-toggle-hide-hanzi')?.addEventListener('click', () => {
    hideHanzi = !hideHanzi;
    render(container, getState());
  });

  container.querySelector('#btn-toggle-hide-pinyin')?.addEventListener('click', () => {
    hidePinyin = !hidePinyin;
    render(container, getState());
  });

  container.querySelector('#btn-toggle-hide-translation')?.addEventListener('click', () => {
    hideTranslation = !hideTranslation;
    render(container, getState());
  });

  container.querySelector('#btn-open-add-dict')?.addEventListener('click', () => {
    activeModal = {
      isNew: true,
      hanzi: '',
      pinyin: '',
      translation: '',
      inText: '',
      type: filterType === 'radical' ? 'radical' : 'word',
      group: filterGroup !== 'all' ? filterGroup : ''
    };
    render(container, getState());
  });

  // Делегирование кликов по таблице (подсматривание, редактирование, удаление)
  tableWrap?.addEventListener('click', (e) => {
    const maskedEl = e.target.closest('.dict-cell-masked');
    if (maskedEl) {
      maskedEl.classList.toggle('is-revealed');
      return;
    }

    const editBtn = e.target.closest('.btn-dict-edit');
    if (editBtn) {
      const id = editBtn.getAttribute('data-edit-dict-id');
      const entry = (getState()?.chinese?.dictionary || []).find((item) => item.id === id);
      if (entry) {
        activeModal = {
          isNew: false,
          id: entry.id,
          hanzi: entry.hanzi || '',
          pinyin: entry.pinyin || '',
          translation: entry.translation || '',
          inText: entry.inText || '',
          type: entry.type || 'word',
          group: entry.group || ''
        };
        render(container, getState());
      }
      return;
    }

    const deleteBtn = e.target.closest('.btn-dict-delete');
    if (deleteBtn) {
      const id = deleteBtn.getAttribute('data-delete-dict-id');
      const entryToDelete = (getState()?.chinese?.dictionary || []).find((item) => item.id === id);
      if (!entryToDelete) return;

      setState((prev) => ({
        ...prev,
        chinese: {
          ...(prev.chinese || {}),
          dictionary: (prev.chinese?.dictionary || []).filter((item) => item.id !== id)
        }
      }));

      showToast('Запись удалена', {
        duration: 4000,
        action: {
          text: 'Отменить',
          onClick: () => {
            setState((prev) => ({
              ...prev,
              chinese: {
                ...(prev.chinese || {}),
                dictionary: [...(prev.chinese?.dictionary || []), entryToDelete]
              }
            }));
            showToast('Запись восстановлена', { type: 'success' });
          }
        }
      });
    }
  });

  // Модалка
  const closeModal = () => {
    activeModal = null;
    render(container, getState());
  };

  container.querySelector('#btn-close-dict-modal')?.addEventListener('click', closeModal);
  container.querySelector('#btn-cancel-dict-modal')?.addEventListener('click', closeModal);

  let modalDownTarget = null;
  container.querySelectorAll('#dict-modal-overlay').forEach((overlay) => {
    overlay.addEventListener('mousedown', (e) => {
      modalDownTarget = e.target;
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && modalDownTarget === overlay) {
        closeModal();
      }
      modalDownTarget = null;
    });
  });

  const hanziInput = container.querySelector('#dict-hanzi-input');
  const transInput = container.querySelector('#dict-translation-input');
  const btnSave = container.querySelector('#btn-save-dict');
  const btnSaveMore = container.querySelector('#btn-save-dict-more');

  const syncSaveDisabled = () => {
    const disabled = !hanziInput?.value.trim() || !transInput?.value.trim();
    if (btnSave) btnSave.disabled = disabled;
    if (btnSaveMore) btnSaveMore.disabled = disabled;
  };
  hanziInput?.addEventListener('input', syncSaveDisabled);
  transInput?.addEventListener('input', syncSaveDisabled);

  const saveEntry = (keepOpenForNext = false) => {
    const form = container.querySelector('#form-dict-modal');
    if (!form) return;
    const mode = form.getAttribute('data-mode');
    const dictId = form.getAttribute('data-dict-id');

    const hanzi = (container.querySelector('#dict-hanzi-input')?.value || '').trim();
    const pinyin = (container.querySelector('#dict-pinyin-input')?.value || '').trim();
    const translation = (container.querySelector('#dict-translation-input')?.value || '').trim();
    const inText = (container.querySelector('#dict-intext-input')?.value || '').trim();
    const type = container.querySelector('#dict-type-select')?.value === 'radical' ? 'radical' : 'word';
    const group = (container.querySelector('#dict-group-input')?.value || '').trim();

    if (!hanzi || !translation) return;

    if (mode === 'new') {
      const newEntry = {
        id: 'd_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
        hanzi,
        pinyin,
        translation,
        inText,
        type,
        group,
        created: new Date().toISOString()
      };

      activeModal = keepOpenForNext
        ? { isNew: true, hanzi: '', pinyin: '', translation: '', inText: '', type, group }
        : null;

      setState((prev) => ({
        ...prev,
        chinese: {
          ...(prev.chinese || {}),
          dictionary: [newEntry, ...(prev.chinese?.dictionary || [])]
        }
      }));
      showToast('Добавлено в словарь', { type: 'success' });
    } else {
      activeModal = null;
      setState((prev) => ({
        ...prev,
        chinese: {
          ...(prev.chinese || {}),
          dictionary: (prev.chinese?.dictionary || []).map((item) =>
            item.id === dictId
              ? { ...item, hanzi, pinyin, translation, inText, type, group }
              : item
          )
        }
      }));
      showToast('Сохранено', { type: 'success' });
    }
  };

  container.querySelector('#form-dict-modal')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveEntry(false);
  });

  btnSaveMore?.addEventListener('click', () => {
    saveEntry(true);
  });
}
