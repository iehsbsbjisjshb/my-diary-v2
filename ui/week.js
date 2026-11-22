import { getState, setState, parseTaskHomeworkTitle } from '../storage.js';
import { showToast } from '../toast.js';
import { setupDatePicker } from './datepicker.js';

let currentMondayDate = getMonday(new Date());
let activeModalTask = null; // null | { isNew: boolean, id?: string, date: string, title: string, time: string, duration: number|string, category: string, note: string }
let mobileSelectedDayIso = null; // null | 'all' | 'YYYY-MM-DD'

const MONTHS_RU = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DAYS_FULL_RU = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

const CATEGORIES = {
  chinese: { label: 'Китайский', className: 'chip-chinese' },
  homework: { label: 'Домашка', className: 'chip-homework' },
  school: { label: 'Школа', className: 'chip-school' },
  personal: { label: 'Личное', className: 'chip-personal' }
};

function getMonday(d) {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = date.getDay();
  const diff = date.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(date.setDate(diff));
}

function addDays(d, days) {
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  res.setDate(res.getDate() + days);
  return res;
}

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getIsoWeek(d) {
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.getTime();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay()) + 7) % 7);
  }
  const weekNum = 1 + Math.ceil((firstThursday - target.getTime()) / 604800000);
  return `${target.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

function formatWeekRange(mon, sun) {
  const m1 = mon.getDate();
  const month1 = MONTHS_RU[mon.getMonth()];
  const m2 = sun.getDate();
  const month2 = MONTHS_RU[sun.getMonth()];
  const y1 = mon.getFullYear();
  const y2 = sun.getFullYear();

  if (y1 === y2) {
    if (mon.getMonth() === sun.getMonth()) {
      return `Неделя ${m1} — ${m2} ${month1} ${y1}`;
    }
    return `Неделя ${m1} ${month1} — ${m2} ${month2} ${y1}`;
  }
  return `Неделя ${m1} ${month1} ${y1} — ${m2} ${month2} ${y2}`;
}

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
  activeModalTask = null;
  if (window._weekKeyHandler) {
    window.removeEventListener('keydown', window._weekKeyHandler);
    window._weekKeyHandler = null;
  }
}

export function render(container, state) {
  if (window.location.hash.includes('next=1')) {
    currentMondayDate = addDays(getMonday(new Date()), 7);
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', '#/week');
    }
  }

  const todayISO = formatDateISO(new Date());
  const sunday = addDays(currentMondayDate, 6);
  const weekIsoStr = getIsoWeek(currentMondayDate);
  const isWeekPlanned = (state.weekPlan?.plannedWeeks || []).includes(weekIsoStr);

  // Генерируем 7 дней недели
  const days = [];
  let isTodayInCurrentWeek = false;

  for (let i = 0; i < 7; i++) {
    const dayDate = addDays(currentMondayDate, i);
    const dayISO = formatDateISO(dayDate);
    const dayTasks = (state.tasks || []).filter((t) => t && t.date === dayISO);

    if (dayISO === todayISO) {
      isTodayInCurrentWeek = true;
    }

    dayTasks.sort((a, b) => {
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time && !b.time) return -1;
      if (!a.time && b.time) return 1;
      return (a.title || '').localeCompare(b.title || '');
    });

    days.push({
      date: dayDate,
      iso: dayISO,
      dayNameShort: DAYS_RU[i],
      dayNameFull: DAYS_FULL_RU[i],
      dayOfMonth: dayDate.getDate(),
      monthName: MONTHS_RU[dayDate.getMonth()],
      isToday: dayISO === todayISO,
      tasks: dayTasks
    });
  }

  // Если мобильный выбор еще не установлен: по умолчанию ставим сегодня (если в этой неделе) или понедельник
  if (mobileSelectedDayIso === null) {
    mobileSelectedDayIso = isTodayInCurrentWeek ? todayISO : days[0].iso;
  }

  container.innerHTML = `
    <div class="week-screen">
      <!-- Навигация по неделям -->
      <div class="week-toolbar">
        <div class="week-nav-group">
          <button class="btn btn-nav" id="week-prev" aria-label="Предыдущая неделя" title="Предыдущая неделя"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg></button>
          <span class="week-title-range">${formatWeekRange(currentMondayDate, sunday)}</span>
          <button class="btn btn-nav" id="week-next" aria-label="Следующая неделя" title="Следующая неделя"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>
        </div>
        <div class="week-toolbar-actions">
          <button class="btn btn-today" id="week-today-btn">Сегодня</button>
        </div>
      </div>

      <!-- Баннер планирования недели -->
      ${
        !isWeekPlanned
          ? `
          <div class="week-plan-banner">
            <div class="week-plan-info">
              <span class="week-plan-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>
              <span>Эта неделя (<strong>${weekIsoStr}</strong>) не спланирована</span>
            </div>
            <button class="btn btn-accent btn-sm" id="btn-mark-week-planned">Отметить как спланированную</button>
          </div>
          `
          : ''
      }

      <!-- Мобильная панель переключения дней -->
      <div class="week-mobile-days-strip">
        <button class="week-day-pill ${mobileSelectedDayIso === 'all' ? 'active' : ''}" data-day-pill="all">
          Все дни
        </button>
        ${days
          .map(
            (d) => `
          <button class="week-day-pill ${mobileSelectedDayIso === d.iso ? 'active' : ''} ${d.isToday ? 'pill-today' : ''}" data-day-pill="${d.iso}">
            <span>${d.dayNameShort} ${d.dayOfMonth}</span>
            ${d.tasks.length > 0 ? `<span class="week-day-pill-badge">${d.tasks.length}</span>` : ''}
          </button>
        `
          )
          .join('')}
      </div>

      <!-- Сетка дней -->
      <div class="week-grid">
        ${days
          .map((day) => {
            const isHiddenOnMobile = mobileSelectedDayIso !== 'all' && mobileSelectedDayIso !== day.iso;
            return `
            <div class="day-col ${day.isToday ? 'day-today' : ''} ${isHiddenOnMobile ? 'day-col-hidden-mobile' : ''}" data-day-iso="${day.iso}">
              <div class="day-header">
                <div class="day-title">
                  <span>${day.dayNameShort.toUpperCase()} ${day.dayOfMonth} ${day.monthName}</span>
                  ${day.isToday ? '<span class="day-today-tag">Сегодня</span>' : ''}
                </div>
                <button class="btn-add-task" data-day-iso="${day.iso}" title="Добавить задачу" aria-label="Добавить задачу">+</button>
              </div>

              <!-- Список задач -->
              <div class="day-task-list" data-day-iso="${day.iso}">
                ${day.tasks
                  .map((task) => renderTaskCardHtml(task))
                  .join('')}
              </div>
            </div>
            `;
          })
          .join('')}
      </div>

      <!-- Модальное окно создания / редактирования задачи -->
      ${activeModalTask ? renderTaskModalHtml(activeModalTask) : ''}
    </div>
  `;

  document.body.classList.toggle('modal-open', Boolean(activeModalTask));
  attachEventListeners(container, state, { todayISO, days });
}

function renderTaskCardHtml(task) {
  const cat = CATEGORIES[task.category] || CATEGORIES.personal;
  const isRepetition = task.category === 'chinese' && (task.title || '').toLowerCase().includes('повторить');
  const durationNum = parseInt(task.duration, 10);
  const hasDuration = Number.isFinite(durationNum) && durationNum > 0;
  const durationText = hasDuration ? `(${durationNum} мин)` : '';
  const timeLabel = task.time
    ? `${escapeHtml(task.time)}${durationText ? ` ${durationText}` : ''}`
    : durationText;

  const safeId = escapeHtml(task.id);
  const safeDate = escapeHtml(task.date);
  return `
    <div class="task-card ${task.done ? 'task-done' : ''} ${isRepetition ? 'task-card-repetition' : ''}" 
         data-task-id="${safeId}" 
         data-task-date="${safeDate}"
         draggable="true">
      <div class="task-card-top">
        <div class="task-card-title-wrap task-content-clickable" data-task-id="${safeId}">
          <label class="task-checkbox-label" title="Отметить выполненной">
            <input type="checkbox" class="task-checkbox" data-task-id="${safeId}" ${task.done ? 'checked' : ''} />
          </label>
          <span class="task-title ${task.done ? 'task-title-done' : ''}">
            ${isRepetition ? '<span class="repetition-icon" title="Интервальное повторение"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-icon"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></span> ' : ''}${escapeHtml(task.title)}
          </span>
        </div>
        <button class="btn-task-action" data-delete-task-id="${safeId}" title="Удалить задачу" aria-label="Удалить" type="button">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      ${timeLabel ? `
      <div class="task-time task-content-clickable" data-task-id="${safeId}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="task-time-icon"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        <span>${timeLabel}</span>
      </div>` : ''}

      <div class="task-chip-wrap task-content-clickable" data-task-id="${safeId}">
        ${
          isRepetition
            ? '<span class="task-chip chip-chinese-repeat">Повторение</span>'
            : `<span class="task-chip ${cat.className}">${cat.label}</span>`
        }
      </div>

      ${task.note ? `<div class="task-note task-content-clickable" data-task-id="${safeId}">${escapeHtml(task.note)}</div>` : ''}
    </div>
  `;
}

function renderTaskModalHtml(fields) {
  const isTitleEmpty = !fields.title || !fields.title.trim();
  return `
    <div class="modal-overlay task-modal-overlay" id="task-modal-overlay">
      <div class="modal-card task-modal-card">
        <div class="modal-header">
          <h3>${fields.isNew ? 'Новая задача' : 'Редактирование задачи'}</h3>
          <button class="modal-close" id="btn-close-task-modal" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
        </div>

        <form class="task-modal-form" id="form-task-modal" data-form-mode="${fields.isNew ? 'new' : 'edit'}" data-task-id="${escapeHtml(fields.id || '')}">
          <div class="form-group">
            <label class="form-label" for="task-title-input">Название задачи *</label>
            <input 
              type="text" 
              id="task-title-input"
              class="form-input form-title-input" 
              placeholder="Что нужно сделать?" 
              value="${escapeHtml(fields.title)}" 
              required 
              autofocus 
            />
          </div>

          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="task-date-input">Дата *</label>
              <input 
                type="date" 
                id="task-date-input"
                class="form-input form-task-date-input" 
                value="${escapeHtml(fields.date)}" 
                required 
              />
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="task-time-input">Время (опционально)</label>
              <input 
                type="time" 
                id="task-time-input"
                class="form-input form-time-input" 
                value="${escapeHtml(fields.time || '')}" 
              />
            </div>
          </div>

          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="task-duration-input">Длительность (минут)</label>
              <input 
                type="number" 
                inputmode="numeric" 
                id="task-duration-input"
                class="form-input form-duration-input" 
                placeholder="например, 30" 
                min="0" 
                max="999"
                step="1" 
                value="${fields.duration || ''}" 
              />
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="task-category-select">Категория</label>
              <select id="task-category-select" class="form-input form-category-select">
                <option value="chinese" ${fields.category === 'chinese' ? 'selected' : ''}>Китайский</option>
                <option value="homework" ${fields.category === 'homework' ? 'selected' : ''}>Домашка</option>
                <option value="school" ${fields.category === 'school' ? 'selected' : ''}>Школа</option>
                <option value="personal" ${fields.category === 'personal' || !fields.category ? 'selected' : ''}>Личное</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="task-note-input">Заметка (опционально)</label>
            <input 
              type="text" 
              id="task-note-input"
              class="form-input form-note-input" 
              placeholder="Детали или ссылка" 
              value="${escapeHtml(fields.note || '')}" 
            />
          </div>

          <div class="modal-actions task-modal-actions">
            <button type="button" class="btn btn-secondary btn-cancel-task" id="btn-cancel-task-modal">Отмена</button>
            <button type="submit" class="btn btn-accent btn-save-task" ${isTitleEmpty ? 'disabled' : ''}>
              ${fields.isNew ? 'Создать' : 'Сохранить'}
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

function attachEventListeners(container, state, meta) {
  const { todayISO, days } = meta;

  // Мобильная панель переключения дней
  container.querySelectorAll('.week-day-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      mobileSelectedDayIso = pill.getAttribute('data-day-pill');
      render(container, getState());
    });
  });

  // Навигация недели: Назад
  container.querySelector('#week-prev')?.addEventListener('click', () => {
    currentMondayDate = addDays(currentMondayDate, -7);
    activeModalTask = null;
    mobileSelectedDayIso = 'all';
    render(container, getState());
  });

  // Навигация недели: Вперед
  container.querySelector('#week-next')?.addEventListener('click', () => {
    currentMondayDate = addDays(currentMondayDate, 7);
    activeModalTask = null;
    mobileSelectedDayIso = 'all';
    render(container, getState());
  });

  // Навигация недели: Сегодня
  container.querySelector('#week-today-btn')?.addEventListener('click', () => {
    if (window.location.hash.includes('next=1')) {
      window.location.hash = '#/week';
      return;
    }
    currentMondayDate = getMonday(new Date());
    activeModalTask = null;
    mobileSelectedDayIso = todayISO;
    render(container, getState());
  });

  // Баннер: отметить неделю как спланированную
  container.querySelector('#btn-mark-week-planned')?.addEventListener('click', () => {
    const isoWeek = getIsoWeek(currentMondayDate);
    setState((prev) => {
      const plannedWeeks = prev.weekPlan?.plannedWeeks || [];
      if (plannedWeeks.includes(isoWeek)) return prev;
      return {
        ...prev,
        weekPlan: {
          ...prev.weekPlan,
          plannedWeeks: [...plannedWeeks, isoWeek]
        }
      };
    });
  });

  // Кнопка "+" в заголовке дня
  container.querySelectorAll('.btn-add-task').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dayIso = btn.getAttribute('data-day-iso');
      activeModalTask = {
        isNew: true,
        date: dayIso,
        title: '',
        time: '',
        duration: '',
        category: 'personal',
        note: ''
      };
      render(container, getState());
    });
  });

  // Клик по задаче для редактирования
  container.querySelectorAll('.task-content-clickable').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.task-checkbox-label') || e.target.closest('.task-checkbox')) return;
      e.stopPropagation();
      const taskId = el.getAttribute('data-task-id');
      const task = (state.tasks || []).find((t) => t.id === taskId);
      if (task) {
        activeModalTask = {
          isNew: false,
          id: task.id,
          date: task.date,
          title: task.title,
          time: task.time,
          duration: task.duration,
          category: task.category,
          note: task.note
        };
        render(container, getState());
      }
    });
  });

  // Закрытие модального окна задачи
  const closeTaskModal = () => {
    activeModalTask = null;
    render(container, getState());
  };

  container.querySelector('#btn-close-task-modal')?.addEventListener('click', closeTaskModal);
  container.querySelector('#btn-cancel-task-modal')?.addEventListener('click', closeTaskModal);

  // Закрытие по клику на фон
  let modalMouseDownTarget = null;
  container.querySelectorAll('#task-modal-overlay').forEach((overlay) => {
    overlay.addEventListener('mousedown', (e) => {
      modalMouseDownTarget = e.target;
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && modalMouseDownTarget === overlay) {
        closeTaskModal();
      }
      modalMouseDownTarget = null;
    });
  });

  // Закрытие по Escape
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && activeModalTask) {
      closeTaskModal();
    }
  };
  if (window._weekKeyHandler) window.removeEventListener('keydown', window._weekKeyHandler);
  window._weekKeyHandler = onKeyDown;
  window.addEventListener('keydown', onKeyDown);

  // Валидация заголовка задачи в модалке
  const modalTitleInput = container.querySelector('#task-title-input');
  const modalSaveBtn = container.querySelector('.btn-save-task');
  if (modalTitleInput && modalSaveBtn) {
    modalTitleInput.addEventListener('input', () => {
      modalSaveBtn.disabled = !modalTitleInput.value.trim();
    });
  }

  // Flatpickr кастомный календарь для модалки задачи
  setupDatePicker(container.querySelectorAll('#task-date-input'));

  // Сабмит модалки задачи
  container.querySelector('#form-task-modal')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const mode = form.getAttribute('data-form-mode');
    const taskId = form.getAttribute('data-task-id');

    const titleInput = form.querySelector('.form-title-input');
    const dateInput = form.querySelector('.form-task-date-input');
    const timeInput = form.querySelector('.form-time-input');
    const durationInput = form.querySelector('.form-duration-input');
    const categorySelect = form.querySelector('.form-category-select');
    const noteInput = form.querySelector('.form-note-input');

    const title = titleInput.value.trim();
    if (!title) return;

    const targetDate = dateInput ? dateInput.value : todayISO;
    const time = timeInput.value || '';
    const parsedDuration = parseInt(durationInput.value, 10);
    const duration = Number.isFinite(parsedDuration) && parsedDuration >= 0 ? parsedDuration : 0;
    const category = categorySelect.value || 'personal';
    const note = noteInput.value.trim();

    activeModalTask = null;

    if (mode === 'new') {
      const taskId = 't' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
      let hwId = null;
      let newHw = null;

      if (category === 'homework') {
        hwId = 'h_' + taskId;
        const parsed = parseTaskHomeworkTitle(title);
        newHw = {
          id: hwId,
          subject: parsed.subject,
          title: parsed.title,
          dueDate: targetDate,
          done: false,
          taskId
        };
      }

      const newTask = {
        id: taskId,
        title,
        date: targetDate,
        time,
        duration,
        category,
        done: false,
        note,
        ...(hwId ? { homeworkId: hwId } : {})
      };

      setState((prev) => ({
        ...prev,
        tasks: [...(prev.tasks || []), newTask],
        homework: newHw ? [...(prev.homework || []), newHw] : (prev.homework || [])
      }));
      showToast('Задача создана', { type: 'success' });
    } else {
      setState((prev) => {
        const existingTask = (prev.tasks || []).find((t) => t.id === taskId);
        let updatedHomework = [...(prev.homework || [])];

        if (category === 'homework') {
          const parsed = parseTaskHomeworkTitle(title);
          const hwId = existingTask?.homeworkId || ('h_' + taskId);
          const existingHwIdx = updatedHomework.findIndex((h) => h.id === hwId || h.taskId === taskId);

          if (existingHwIdx !== -1) {
            updatedHomework[existingHwIdx] = {
              ...updatedHomework[existingHwIdx],
              subject: parsed.subject,
              title: parsed.title,
              dueDate: targetDate,
              taskId
            };
          } else {
            updatedHomework.push({
              id: hwId,
              subject: parsed.subject,
              title: parsed.title,
              dueDate: targetDate,
              done: Boolean(existingTask?.done),
              taskId
            });
          }
        } else if (existingTask?.category === 'homework' || existingTask?.homeworkId) {
          const hwId = existingTask.homeworkId;
          updatedHomework = updatedHomework.filter((h) => h.id !== hwId && h.taskId !== taskId);
        }

        const updatedTasks = (prev.tasks || []).map((t) => {
          if (t.id !== taskId) return t;
          const updated = {
            ...t,
            title,
            date: targetDate,
            time,
            duration,
            category,
            note
          };
          if (category === 'homework') {
            updated.homeworkId = existingTask?.homeworkId || ('h_' + taskId);
          } else {
            delete updated.homeworkId;
          }
          return updated;
        });

        return {
          ...prev,
          tasks: updatedTasks,
          homework: updatedHomework
        };
      });
      showToast('Сохранено', { type: 'success' });
    }
  });

  // Чекбокс выполнения задачи
  container.querySelectorAll('.task-checkbox-label').forEach((lbl) => {
    lbl.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  });

  container.querySelectorAll('.task-checkbox').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      e.stopPropagation();
      const taskId = checkbox.getAttribute('data-task-id');
      const yesterdayISO = formatDateISO(addDays(new Date(), -1));

      setState((prev) => {
        const targetTask = (prev.tasks || []).find((t) => t.id === taskId);
        const isRepetition = targetTask &&
          targetTask.category === 'chinese' &&
          (targetTask.title || '').toLowerCase().includes('повторить');

        let updatedChinese = { ...(prev.chinese || {}) };
        if (checkbox.checked && isRepetition) {
          if (updatedChinese.lastStudyDate !== todayISO) {
            const newStreak = (updatedChinese.lastStudyDate === yesterdayISO)
              ? (updatedChinese.streak || 0) + 1
              : 1;
            updatedChinese.streak = newStreak;
            updatedChinese.lastStudyDate = todayISO;
          }
        }

        const linkedHwId = targetTask?.homeworkId;
        const updatedHomework = (prev.homework || []).map((h) => {
          if (h.id === linkedHwId || h.taskId === taskId) {
            return { ...h, done: checkbox.checked };
          }
          return h;
        });

        return {
          ...prev,
          chinese: updatedChinese,
          tasks: (prev.tasks || []).map((t) => (t.id === taskId ? { ...t, done: checkbox.checked } : t)),
          homework: updatedHomework
        };
      });
    });
  });

  // Кнопка удаления задачи с отменой через Toast (без блокирующего confirm)
  container.querySelectorAll('.btn-task-action').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const taskId = btn.getAttribute('data-delete-task-id');
      const taskToDelete = (state.tasks || []).find((t) => t.id === taskId);
      if (!taskToDelete) return;
      const linkedHwId = taskToDelete.homeworkId;
      const hwToDelete = (state.homework || []).find((h) => h.id === linkedHwId || h.taskId === taskId);

      setState((prev) => ({
        ...prev,
        tasks: (prev.tasks || []).filter((t) => t.id !== taskId),
        homework: (prev.homework || []).filter((h) => h.id !== linkedHwId && h.taskId !== taskId)
      }));

      showToast('Задача удалена', {
        duration: 4000,
        action: {
          text: 'Отменить',
          onClick: () => {
            setState((prev) => ({
              ...prev,
              tasks: [...(prev.tasks || []), taskToDelete],
              homework: hwToDelete ? [...(prev.homework || []), hwToDelete] : (prev.homework || [])
            }));
            showToast('Задача восстановлена', { type: 'success' });
          }
        }
      });
    });
  });

  // Drag-and-Drop
  setupDragAndDrop(container);
}

function setupDragAndDrop(container) {
  container.querySelectorAll('.task-card').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      const taskId = card.getAttribute('data-task-id');
      e.dataTransfer.setData('text/plain', taskId);
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('is-dragging');
    });

    card.addEventListener('dragend', () => {
      card.classList.remove('is-dragging');
      container.querySelectorAll('.day-col').forEach((col) => col.classList.remove('drag-over'));
    });
  });

  container.querySelectorAll('.day-col').forEach((col) => {
    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      col.classList.add('drag-over');
    });

    col.addEventListener('dragleave', (e) => {
      if (!col.contains(e.relatedTarget)) {
        col.classList.remove('drag-over');
      }
    });

    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const targetDate = col.getAttribute('data-day-iso');
      const taskId = e.dataTransfer.getData('text/plain');
      if (!taskId || !targetDate) return;

      setState((prev) => {
        const task = (prev.tasks || []).find((t) => t.id === taskId);
        if (!task || task.date === targetDate) return prev;
        const linkedHwId = task.homeworkId;
        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, date: targetDate } : t)),
          homework: (prev.homework || []).map((h) => (h.id === linkedHwId || h.taskId === taskId ? { ...h, dueDate: targetDate } : h))
        };
      });
    });
  });
}
