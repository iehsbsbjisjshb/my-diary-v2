import { getState, setState, parseTaskHomeworkTitle, triggerRivalReaction } from '../storage.js';
import { showToast } from '../toast.js';
import { setupDatePicker } from './datepicker.js';

let selectedDate = new Date();
let isEditingReview = false;
let activeModal = null; // 'study' | null
let activeTaskModal = null; // null | { isNew: boolean, id?: string, date: string, title: string, time: string, duration: number|string, category: string, note: string }
let isCompletedTasksOpen = false;
let isReviewUserToggled = false;
let isReviewOpen = false;

const MONTHS_RU = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DAYS_FULL_RU = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
const MONTHS_FULL_RU = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function parseLocalDate(str) {
  if (!str) return new Date();
  const parts = str.split('-').map(Number);
  if (parts.length === 3) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  return new Date(str);
}

function formatScheduleSubtitle(d) {
  const days = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const dayName = days[d.getDay()] || '';
  const day = d.getDate();
  const month = months[d.getMonth()] || '';
  return `${dayName}, ${day} ${month}`;
}

function formatShortDate(isoStr) {
  if (!isoStr) return '';
  const parts = isoStr.split('-').map(Number);
  if (parts.length === 3) {
    return `${parts[2]} ${MONTHS_RU[parts[1] - 1] || ''}`;
  }
  return isoStr;
}

function formatDeadlineWithDays(deadlineISO, referenceDateISO) {
  if (!deadlineISO) return '';
  const parts = deadlineISO.split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return `<span class="goal-deadline">до ${escapeHtml(deadlineISO)}</span>`;
  }
  const [y, m, d] = parts;
  const dateFormatted = `${d} ${MONTHS_FULL_RU[m - 1] || ''} ${y}`;

  const refParts = referenceDateISO.split('-').map(Number);
  const utcRef = Date.UTC(refParts[0], refParts[1] - 1, refParts[2]);
  const utcDead = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((utcDead - utcRef) / (1000 * 60 * 60 * 24));

  let daysText = '';
  let badgeClass = 'goal-days-normal';
  if (diffDays > 0) {
    const word = getPluralDays(diffDays);
    const verb = (diffDays % 10 === 1 && diffDays % 100 !== 11) ? 'остался' : 'осталось';
    daysText = `${verb} ${diffDays} ${word}`;
    if (diffDays <= 7) badgeClass = 'goal-days-urgent';
  } else if (diffDays === 0) {
    daysText = 'сегодня';
    badgeClass = 'goal-days-today';
  } else {
    const absDays = Math.abs(diffDays);
    const word = getPluralDays(absDays);
    daysText = `просрочено на ${absDays} ${word}`;
    badgeClass = 'goal-days-overdue';
  }

  return `<span class="goal-deadline">до ${dateFormatted} <span class="goal-days-badge ${badgeClass}">(${daysText})</span></span>`;
}

const CATEGORIES = {
  chinese: { label: 'Китайский', className: 'chip-chinese' },
  homework: { label: 'Домашка', className: 'chip-homework' },
  school: { label: 'Школа', className: 'chip-school' },
  personal: { label: 'Личное', className: 'chip-personal' }
};

function formatDateISO(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d, days) {
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  res.setDate(res.getDate() + days);
  return res;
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
  activeTaskModal = null;
  isEditingReview = false;
  if (window._todayKeyHandler) {
    window.removeEventListener('keydown', window._todayKeyHandler);
    window._todayKeyHandler = null;
  }
}

export function render(container, state) {
  const now = new Date();
  const todayISO = formatDateISO(now);
  const selectedDateISO = formatDateISO(selectedDate);
  const isViewingToday = selectedDateISO === todayISO;
  const yesterdayISO = formatDateISO(addDays(now, -1));
  const tomorrowISO = formatDateISO(addDays(now, 1));
  const isEvening = now.getHours() >= 20;
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();
  const isEveningAlertTime = currentHour >= 19 && currentHour <= 23;
  const currentHHMM = `${String(currentHour).padStart(2, '0')}:${String(currentMinute).padStart(2, '0')}`;

  let displayDayTitle = 'Распорядок';
  if (isViewingToday) {
    displayDayTitle = 'Сегодня';
  } else if (selectedDateISO === tomorrowISO) {
    displayDayTitle = 'Завтра';
  } else if (selectedDateISO === yesterdayISO) {
    displayDayTitle = 'Вчера';
  } else {
    displayDayTitle = DAYS_FULL_RU[selectedDate.getDay()] || 'Распорядок';
  }

  // 1. Цели и китайский
  const goals = state.goals || [];
  const chinese = state.chinese || {
    dailyGoalMinutes: 30,
    currentDailyGoal: 30,
    wordsLearned: 0,
    wordsTarget: 3245,
    totalMinutes: 0,
    streak: 0,
    lastStudyDate: null,
    history: {}
  };

  const todayMinutes = (chinese.history && chinese.history[todayISO]) || 0;

  let currentStreak = 0;
  if (chinese.lastStudyDate === todayISO || chinese.lastStudyDate === yesterdayISO) {
    currentStreak = chinese.streak || 0;
  }

  const wordsLearned = chinese.wordsLearned || 0;
  const wordsWritten = chinese.wordsWritten || 0;
  const wordsTarget = chinese.wordsTarget || 3245;
  const wordsPercent = wordsTarget > 0 ? Math.min(100, Math.round((wordsLearned / wordsTarget) * 100)) : 0;
  const writtenPercent = wordsTarget > 0 ? Math.min(100, Math.round((Math.max(wordsWritten, wordsLearned) / wordsTarget) * 100)) : 0;
  const unlearnedWritten = Math.max(0, wordsWritten - wordsLearned);

  // Выученные за сегодня группы слов
  const allGroups = chinese.groups || [];
  const targetDateForGroups = isViewingToday ? todayISO : selectedDateISO;
  const groupsForDay = allGroups.filter((g) => g && g.date === targetDateForGroups);
  const todayGroupsText = groupsForDay
    .map((g) => `${g.name} (${g.wordCount} ${getPluralWords(g.wordCount)})`)
    .join(', ');

  // Общее время за китайским языком
  const historyMinutesSum = Object.values(chinese.history || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
  const effectiveTotalMinutes = Math.max(Number(chinese.totalMinutes) || 0, historyMinutesSum);
  const totalHours = (effectiveTotalMinutes / 60).toFixed(1).replace('.0', '');

  // Требуемый темп по словам до дедлайна цели по китайскому
  const chineseGoalWithDeadline =
    goals.find((g) => g?.deadline && /hsk|китай/i.test(g.title || '')) ||
    goals.find((g) => g?.deadline);
  let wordsPaceHint = '';
  if (chineseGoalWithDeadline && wordsTarget > wordsLearned) {
    const parts = chineseGoalWithDeadline.deadline.split('-').map(Number);
    const refParts = todayISO.split('-').map(Number);
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      const diffDays = Math.round(
        (Date.UTC(parts[0], parts[1] - 1, parts[2]) - Date.UTC(refParts[0], refParts[1] - 1, refParts[2])) / 86400000
      );
      if (diffDays > 0) {
        const perDay = ((wordsTarget - wordsLearned) / diffDays).toFixed(1).replace('.0', '');
        wordsPaceHint = `нужно ~${perDay}/день`;
      }
    }
  }

  // Данные дуэли с виртуальным соперником
  const rival = chinese.rival && chinese.rival.enabled !== false ? chinese.rival : null;
  let rivalHtml = '';
  if (rival) {
    const rivalName = escapeHtml(rival.name || 'Линь');
    const rivalWords = Number(rival.words) || 0;
    const rivalMinutes = Number(rival.totalMinutes) || 0;
    const rivalHours = (rivalMinutes / 60).toFixed(1).replace('.0', '');
    const rivalStreak = Number(rival.streak) || 0;

    const wordDiff = wordsLearned - rivalWords;
    const minDiff = effectiveTotalMinutes - rivalMinutes;
    const hoursDiffNum = (minDiff / 60).toFixed(1).replace('.0', '');

    let statusText = 'Идёте вровень';
    let statusClass = 'rival-status-tie';
    if (wordDiff > 0 || (wordDiff === 0 && minDiff > 10)) {
      statusText = wordDiff > 0 ? `Ты впереди (+${wordDiff})` : `Ты впереди (+${hoursDiffNum} ч)`;
      statusClass = 'rival-status-lead';
    } else if (wordDiff < 0 || (wordDiff === 0 && minDiff < -10)) {
      statusText = wordDiff < 0 ? `Отстаёшь (${wordDiff})` : `Отстаёшь (${hoursDiffNum} ч)`;
      statusClass = 'rival-status-behind';
    }

    const maxWords = Math.max(wordsLearned, rivalWords, 1);
    const youWordsPct = Math.round((wordsLearned / maxWords) * 100);
    const rivalWordsPct = Math.round((rivalWords / maxWords) * 100);

    const maxMins = Math.max(effectiveTotalMinutes, rivalMinutes, 1);
    const youMinsPct = Math.round((effectiveTotalMinutes / maxMins) * 100);
    const rivalMinsPct = Math.round((rivalMinutes / maxMins) * 100);

    const rTodayMin = Number(rival.todayMinutes) || 0;
    const rTodayWords = Number(rival.todayWords) || 0;
    const rivalTodayText =
      rTodayMin > 0 || rTodayWords > 0
        ? `Сегодня ${rivalName}: <strong>+${rTodayMin} мин</strong>${rTodayWords > 0 ? `, <strong>+${rTodayWords} ${getPluralWords(rTodayWords)}</strong>` : ''}`
        : `Сегодня ${rivalName}: пока тихо…`;

    rivalHtml = `
      <div class="rival-duel-box">
        <div class="rival-header">
          <div class="rival-title-group">
            <span class="rival-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/></svg>
            </span>
            <span class="rival-title">Дуэль: Ты vs ${rivalName}</span>
            <span class="rival-streak-pill" title="Серия соперника">${rivalStreak} дн.</span>
          </div>
          <span class="rival-status-badge ${statusClass}">${statusText}</span>
        </div>

        <div class="rival-metrics">
          <div class="rival-metric">
            <div class="rival-metric-labels">
              <span>Слова</span>
              <span class="rival-metric-values">
                <span class="rival-val-you">Ты: <strong>${wordsLearned}</strong></span>
                <span class="rival-val-sep">·</span>
                <span class="rival-val-opp">${rivalName}: <strong>${rivalWords}</strong></span>
              </span>
            </div>
            <div class="rival-dual-bars">
              <div class="rival-bar-track"><div class="rival-bar-fill rival-bar-you" style="width: ${youWordsPct}%"></div></div>
              <div class="rival-bar-track"><div class="rival-bar-fill rival-bar-opp" style="width: ${rivalWordsPct}%"></div></div>
            </div>
          </div>

          <div class="rival-metric">
            <div class="rival-metric-labels">
              <span>Время</span>
              <span class="rival-metric-values">
                <span class="rival-val-you">Ты: <strong>${totalHours} ч</strong></span>
                <span class="rival-val-sep">·</span>
                <span class="rival-val-opp">${rivalName}: <strong>${rivalHours} ч</strong></span>
              </span>
            </div>
            <div class="rival-dual-bars">
              <div class="rival-bar-track"><div class="rival-bar-fill rival-bar-you" style="width: ${youMinsPct}%"></div></div>
              <div class="rival-bar-track"><div class="rival-bar-fill rival-bar-opp" style="width: ${rivalMinsPct}%"></div></div>
            </div>
          </div>
        </div>

        <div class="rival-today-line">${rivalTodayText}</div>
      </div>
    `;
  }

  // 2. Просроченные задачи и домашка (дедупликация связанных сущностей)
  const overdueTasks = (state.tasks || []).filter((t) => t && t.date && t.date < todayISO && !t.done);
  const linkedOverdueHwIds = new Set(overdueTasks.map((t) => t.homeworkId).filter(Boolean));
  const overdueHomework = (state.homework || []).filter((h) => h && h.dueDate && h.dueDate < todayISO && !h.done && !linkedOverdueHwIds.has(h.id) && !overdueTasks.some((t) => t.id === h.taskId));
  const hasOverdue = overdueTasks.length > 0 || overdueHomework.length > 0;

  // 3. Задачи и домашка на сегодня (дедупликация связанных сущностей)
  const todayTasks = (state.tasks || []).filter((t) => t && t.date === selectedDateISO);
  const todayHomework = (state.homework || []).filter((h) => h && h.dueDate === selectedDateISO);

  const linkedHwIds = new Set(todayTasks.map((t) => t.homeworkId).filter(Boolean));
  const standaloneHomework = todayHomework.filter((h) => !linkedHwIds.has(h.id) && !todayTasks.some((t) => t.id === h.taskId));

  const timelineItems = [
    ...todayTasks.map((t) => ({ ...t, itemType: 'task' })),
    ...standaloneHomework.map((h) => ({
      id: h.id,
      title: `${h.subject ? `${h.subject}: ` : ''}${h.title}`,
      time: '',
      done: h.done,
      category: 'homework',
      itemType: 'homework'
    }))
  ];

  timelineItems.sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return (a.title || '').localeCompare(b.title || '');
  });

  const activeItems = timelineItems.filter((item) => !item.done);
  const completedItems = timelineItems.filter((item) => item.done);
  const todayDoneCount = completedItems.length;

  // 4. Баннер планирования следующей недели (в Сб/Вс)
  const dayOfWeek = now.getDay();
  const isWeekend = dayOfWeek === 6 || dayOfWeek === 0;
  let showNextWeekBanner = false;
  let nextIsoWeek = '';
  if (isWeekend) {
    const daysToNextMonday = dayOfWeek === 6 ? 2 : 1;
    const nextMonday = addDays(now, daysToNextMonday);
    nextIsoWeek = getIsoWeek(nextMonday);
    const plannedWeeks = state.weekPlan?.plannedWeeks || [];
    showNextWeekBanner = !plannedWeeks.includes(nextIsoWeek);
  }

  // 5. Разбор дня (reviews)
  const todayReview = (state.reviews || []).find((r) => r.date === selectedDateISO);
  const defaultReviewOpen = isEvening || !!todayReview;
  const currentReviewOpen = isReviewUserToggled ? isReviewOpen : defaultReviewOpen;

  container.innerHTML = `
    <div class="today-screen">
      <!-- Баннер планирования следующей недели (если сб/вс) -->
      ${
        showNextWeekBanner
          ? `
          <div class="week-plan-banner today-weekend-banner">
            <div class="week-plan-info">
              <span class="week-plan-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg></span>
              <span>Спланируй следующую неделю (<strong>${nextIsoWeek}</strong>)</span>
            </div>
            <button class="btn btn-accent btn-sm" id="btn-goto-week-plan">Перейти к планированию</button>
          </div>
          `
          : ''
      }

      <!-- 1. Шапка целей и китайского языка -->
      <section class="today-section goals-chinese-section">
        <div class="goals-card">
          <div class="section-badge">Главные цели</div>
          <ul class="goals-list">
            ${goals
              .map(
                (g, idx) => `
              <li class="goal-item">
                <span class="goal-num">${idx + 1}.</span>
                <span class="goal-title">${escapeHtml(g.title)}</span>
                ${g.deadline ? formatDeadlineWithDays(g.deadline, todayISO) : ''}
              </li>
            `
              )
              .join('')}
          </ul>
        </div>

        <div class="chinese-widget">
          <div class="chinese-header">
            <div class="streak-badge">
              <span class="fire-icon"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3z"/></svg></span>
              <span class="streak-text">${currentStreak} ${getPluralDays(currentStreak)} подряд</span>
            </div>
            <div class="chinese-header-right">
              <div class="chinese-total-badge" title="Всего времени за китайским: ${effectiveTotalMinutes} мин${todayMinutes > 0 ? ` (сегодня +${todayMinutes} мин)` : ''}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                <span>${totalHours} ч${todayMinutes > 0 ? ` (+${todayMinutes}м)` : ' пройдено'}</span>
              </div>
              <button class="btn btn-accent btn-sm" id="btn-open-minutes-modal">+ Отметить занятие</button>
            </div>
          </div>

          ${
            wordsTarget > 0
              ? `
            <div class="words-block">
              <div class="words-info">
                <span>Выучено: <strong>${wordsLearned} / ${wordsTarget}</strong> (${wordsPercent}%)</span>
                ${wordsPaceHint ? `<span class="words-pace-hint">${wordsPaceHint}</span>` : ''}
              </div>
              <div class="progress-bar-track track-words track-words-layered">
                ${wordsWritten > 0 ? `<div class="progress-bar-fill fill-words-written" style="width: ${writtenPercent}%"></div>` : ''}
                <div class="progress-bar-fill fill-words" style="width: ${wordsPercent}%"></div>
              </div>
              <div class="words-written-info">
                <span>В тетради написано: <strong>${wordsWritten}</strong> ${getPluralWords(wordsWritten)}</span>
                ${unlearnedWritten > 0 ? `<span class="words-unlearned-badge">осталось выучить: ${unlearnedWritten}</span>` : ''}
              </div>
              ${
                todayGroupsText
                  ? `
                <div class="today-learned-groups">
                  Сегодня: <strong>${escapeHtml(todayGroupsText)}</strong>
                </div>
                `
                  : ''
              }
            </div>
            `
              : ''
          }

          ${rivalHtml}
        </div>
      </section>

      <!-- 2. Блок «Просрочено» -->
      ${
        hasOverdue
          ? `
          <section class="today-section overdue-section">
            <div class="overdue-header">
              <span class="overdue-title"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> Просрочено (${overdueTasks.length + overdueHomework.length})</span>
            </div>
            <div class="overdue-list">
              ${overdueTasks
                .map(
                  (t) => {
                    const safeTaskId = escapeHtml(t.id);
                    return `
                <div class="overdue-item" data-id="${safeTaskId}" data-type="task">
                  <div class="overdue-item-info">
                    <span class="overdue-date">${escapeHtml(formatShortDate(t.date))}</span>
                    <span class="overdue-title-text">${escapeHtml(t.title)}</span>
                    ${
                      t.category === 'chinese' && (t.title || '').toLowerCase().includes('повторить')
                        ? '<span class="task-chip chip-chinese-repeat">Повторение</span>'
                        : `<span class="task-chip ${CATEGORIES[t.category]?.className || 'chip-personal'}">${CATEGORIES[t.category]?.label || 'Личное'}</span>`
                    }
                  </div>
                  <div class="overdue-actions">
                    <button class="btn-overdue btn-overdue-done" data-action="done" data-id="${safeTaskId}" data-type="task">Готово</button>
                    <button class="btn-overdue btn-overdue-tomorrow" data-action="tomorrow" data-id="${safeTaskId}" data-type="task">На завтра</button>
                    <button class="btn-overdue btn-overdue-delete" data-action="delete" data-id="${safeTaskId}" data-type="task">Удалить</button>
                  </div>
                </div>
              `;
                  }
                )
                .join('')}

              ${overdueHomework
                .map(
                  (h) => {
                    const safeHwId = escapeHtml(h.id);
                    return `
                <div class="overdue-item" data-id="${safeHwId}" data-type="homework">
                  <div class="overdue-item-info">
                    <span class="overdue-date">${escapeHtml(formatShortDate(h.dueDate))}</span>
                    <span class="overdue-title-text">${escapeHtml(h.subject ? `${h.subject}: ` : '')}${escapeHtml(h.title)}</span>
                    <span class="task-chip chip-homework">Домашка</span>
                  </div>
                  <div class="overdue-actions">
                    <button class="btn-overdue btn-overdue-done" data-action="done" data-id="${safeHwId}" data-type="homework">Готово</button>
                    <button class="btn-overdue btn-overdue-tomorrow" data-action="tomorrow" data-id="${safeHwId}" data-type="homework">На завтра</button>
                    <button class="btn-overdue btn-overdue-delete" data-action="delete" data-id="${safeHwId}" data-type="homework">Удалить</button>
                  </div>
                </div>
              `;
                  }
                )
                .join('')}
            </div>
          </section>
          `
          : ''
      }

      <!-- 3. Таймлайн дня -->
      <section class="today-section timeline-section">
        <div class="timeline-header">
          <div class="timeline-header-left">
            <div class="schedule-title-row">
              <h2 class="schedule-day-title">${displayDayTitle}</h2>
              <div class="schedule-day-nav-arrows">
                <button type="button" class="btn-schedule-arrow" id="day-prev" aria-label="Предыдущий день" title="Предыдущий день">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                </button>
                <button type="button" class="btn-schedule-arrow" id="day-next" aria-label="Следующий день" title="Следующий день">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                </button>
                ${!isViewingToday ? '<button type="button" class="btn-schedule-today" id="btn-day-today">Сегодня</button>' : ''}
              </div>
            </div>
            <div class="schedule-date-picker-wrap">
              <button type="button" class="schedule-date-btn" id="btn-trigger-day-picker" title="Выбрать дату в календаре">
                <span class="schedule-cal-icon">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>
                </span>
                <span class="schedule-day-subtitle">${formatScheduleSubtitle(selectedDate)}</span>
              </button>
              <input type="date" class="schedule-hidden-date-input" id="day-picker-input" value="${selectedDateISO}" tabindex="-1" aria-hidden="true" />
            </div>
          </div>
          <button type="button" class="btn btn-accent btn-sm btn-schedule-add" id="btn-today-add-task">+ Новая задача</button>
        </div>

        ${
          timelineItems.length === 0
            ? `
            <div class="timeline-empty">${isViewingToday ? 'На сегодня пока нет задач.' : `На ${formatShortDate(selectedDateISO)} задач нет.`}</div>
            `
            : `
            <div class="timeline-list">
              ${activeItems
                .map((item) => renderTimelineCard(item, { isEveningAlertTime, currentHHMM, isViewingToday }))
                .join('')}
            </div>

            ${
              completedItems.length > 0
                ? `
                <details class="completed-details" id="details-today-completed" ${isCompletedTasksOpen ? 'open' : ''}>
                  <summary class="completed-summary">Показать выполненные (${completedItems.length})</summary>
                  <div class="timeline-list timeline-completed-list">
                    ${completedItems.map((item) => renderTimelineCard(item, { isEveningAlertTime, currentHHMM, isViewingToday })).join('')}
                  </div>
                </details>
                `
                : ''
            }
          `
        }
      </section>

      <!-- 4. Блок «Разбор дня» -->
      <section class="today-section review-section">
        <details class="review-details" id="details-today-review" ${currentReviewOpen ? 'open' : ''}>
          <summary class="review-summary">
            <span>Разбор дня ${isEvening ? '(вечерний итог)' : ''}</span>
          </summary>
          
          <div class="review-content">
            <div class="review-stats">
              <span>Сегодня выполнено: <strong>${todayDoneCount}</strong> ${getPluralTasks(todayDoneCount)}</span>
            </div>

            ${
              todayReview && !isEditingReview
                ? `
                <div class="saved-review-box">
                  <div class="saved-review-note">«${escapeHtml(todayReview.note)}»</div>
                  <button class="btn btn-secondary btn-sm" id="btn-edit-review">Изменить</button>
                </div>
                `
                : `
                <form class="review-form" id="review-form">
                  <textarea class="form-input review-textarea" placeholder="1 строка рефлексии (как прошёл день, что удалось?)" rows="2" required>${escapeHtml(todayReview ? todayReview.note : '')}</textarea>
                  <div class="review-form-actions">
                    <button type="submit" class="btn btn-accent btn-sm btn-save-review" ${!todayReview?.note?.trim() ? 'disabled' : ''}>Сохранить</button>
                    ${isEditingReview ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-edit-review">Отмена</button>` : ''}
                  </div>
                </form>
                `
            }
          </div>
        </details>
      </section>

      <!-- Модальное окно: Отметить занятие китайским -->
      ${
        activeModal === 'study'
          ? `
          <div class="modal-overlay" id="study-modal-overlay">
            <div class="modal-card">
              <div class="modal-header">
                <h3>Отметить занятие китайским</h3>
                <button class="modal-close" id="btn-close-modal" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
              </div>
              <form id="form-add-study-session">
                <div class="modal-field-group">
                  <label class="form-label" for="input-study-words">Новых слов выучено</label>
                  <input 
                    type="number" 
                    inputmode="numeric" 
                    class="form-input modal-input" 
                    id="input-study-words" 
                    min="0" 
                    max="1000" 
                    placeholder="0 (если просто повторял)" 
                    autofocus 
                  />
                  <div class="quick-minutes-chips">
                    <button type="button" class="btn-words-chip" data-words="5">+5 слов</button>
                    <button type="button" class="btn-words-chip" data-words="10">+10 слов</button>
                    <button type="button" class="btn-words-chip" data-words="15">+15 слов</button>
                    <button type="button" class="btn-words-chip" data-words="20">+20 слов</button>
                  </div>
                </div>

                <div class="modal-field-group" style="margin-top: 10px;">
                  <label class="form-label" for="input-study-written">Написано в тетрадь (ещё не выучено, необязательно)</label>
                  <input 
                    type="number" 
                    inputmode="numeric" 
                    class="form-input modal-input" 
                    id="input-study-written" 
                    min="0" 
                    max="1000" 
                    placeholder="0 (сколько новых выписал в тетрадь)" 
                  />
                  <div class="quick-minutes-chips">
                    <button type="button" class="btn-written-chip" data-written="10">+10</button>
                    <button type="button" class="btn-written-chip" data-written="20">+20</button>
                    <button type="button" class="btn-written-chip" data-written="30">+30</button>
                  </div>
                </div>

                <div class="modal-field-group" style="margin-top: 10px;">
                  <label class="form-label" for="input-study-group">Тема/Группа (если учил новые слова)</label>
                  <input 
                    type="text" 
                    class="form-input modal-input" 
                    id="input-study-group" 
                    placeholder="например: Г-1, Урок 5, Глаголы движения" 
                  />
                  <p class="modal-hint">Группа сохранится, и для неё автоматически создадутся задачи на повторение (+1, +3, +7 дней).</p>
                </div>

                <div class="modal-field-group" style="margin-top: 10px;">
                  <label class="form-label" for="input-study-minutes">Сколько минут учился (для статистики, необязательно)</label>
                  <input 
                    type="number" 
                    inputmode="numeric" 
                    class="form-input modal-input" 
                    id="input-study-minutes" 
                    min="0" 
                    max="600" 
                    placeholder="например, 30" 
                  />
                  <div class="quick-minutes-chips">
                    <button type="button" class="btn-chip" data-min="15">+15 мин</button>
                    <button type="button" class="btn-chip" data-min="30">+30 мин</button>
                    <button type="button" class="btn-chip" data-min="45">+45 мин</button>
                    <button type="button" class="btn-chip" data-min="60">+60 мин</button>
                  </div>
                </div>

                <div class="modal-actions" style="margin-top: 16px;">
                  <button type="submit" class="btn btn-accent" id="btn-submit-study" disabled>Сохранить</button>
                  <button type="button" class="btn btn-secondary" id="btn-cancel-study">Отмена</button>
                </div>
              </form>
            </div>
          </div>
          `
          : ''
      }

      <!-- Модальное окно: Создание / Редактирование задачи на Сегодня -->
      ${activeTaskModal ? renderTodayTaskModalHtml(activeTaskModal) : ''}
    </div>
  `;

  document.body.classList.toggle('modal-open', Boolean(activeModal || activeTaskModal));
  attachEventListeners(container, state, { todayISO, selectedDateISO, isViewingToday, yesterdayISO, tomorrowISO, todayDoneCount });
}

function renderTimelineCard(item, meta = null) {
  const cat = CATEGORIES[item.category] || CATEGORIES.personal;
  const isHomework = item.itemType === 'homework';
  const isRepetition = item.category === 'chinese' && (item.title || '').toLowerCase().includes('повторить');

  const durationNum = parseInt(item.duration, 10);
  const hasDuration = Number.isFinite(durationNum) && durationNum > 0;
  const durationText = hasDuration ? `(${durationNum} мин)` : '';

  let timeDisplay = '—';
  if (item.time && durationText) {
    timeDisplay = `${escapeHtml(item.time)} ${durationText}`;
  } else if (item.time) {
    timeDisplay = escapeHtml(item.time);
  } else if (durationText) {
    timeDisplay = durationText;
  }

  let isEveningAlertTime = false;
  let currentHHMM = '';
  let isViewingToday = false;

  if (meta) {
    isEveningAlertTime = Boolean(meta.isEveningAlertTime);
    currentHHMM = meta.currentHHMM || '';
    isViewingToday = Boolean(meta.isViewingToday);
  } else {
    const now = new Date();
    const ch = now.getHours();
    isEveningAlertTime = ch >= 19 && ch <= 23;
    currentHHMM = `${String(ch).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    isViewingToday = formatDateISO(selectedDate) === formatDateISO(now);
  }

  const isTimePassed = !item.time || item.time <= currentHHMM;
  const isOverdueWarning = isViewingToday && !item.done && isEveningAlertTime && isTimePassed;
  const safeId = escapeHtml(item.id);

  return `
    <div class="timeline-card ${item.done ? 'timeline-card-done' : ''} ${isRepetition ? 'timeline-card-repetition' : ''}">
      <div class="timeline-time">${timeDisplay}</div>
      <div class="timeline-body ${!isHomework ? 'timeline-body-clickable' : ''}" data-task-id="${safeId}">
        <label class="task-checkbox-label" title="Отметить выполненной">
          <input type="checkbox" class="today-item-checkbox" data-id="${safeId}" data-type="${item.itemType}" ${item.done ? 'checked' : ''} />
        </label>
        <span class="timeline-title ${item.done ? 'title-done' : ''}">
          ${
            isOverdueWarning
              ? '<span class="task-overdue-alert" title="Внимание: вечер, а задача еще не выполнена!"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-icon alert-icon"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg></span> '
              : ''
          }${isRepetition ? '<span class="repetition-icon" title="Интервальное повторение"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-inline-icon"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg></span> ' : ''}${escapeHtml(item.title)}
        </span>
        ${
          isRepetition
            ? '<span class="task-chip chip-chinese-repeat">Повторение</span>'
            : `<span class="task-chip ${isHomework ? 'chip-homework' : cat.className}">${isHomework ? 'Домашка' : cat.label}</span>`
        }
      </div>
      ${
        !isHomework
          ? `<button class="btn-task-action btn-timeline-delete" data-delete-task-id="${safeId}" title="Удалить задачу" aria-label="Удалить"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>`
          : ''
      }
    </div>
  `;
}

function renderTodayTaskModalHtml(fields) {
  const isTitleEmpty = !fields.title || !fields.title.trim();
  return `
    <div class="modal-overlay task-modal-overlay" id="today-task-modal-overlay">
      <div class="modal-card task-modal-card">
        <div class="modal-header">
          <h3>${fields.isNew ? 'Новая задача на сегодня' : 'Редактирование задачи'}</h3>
          <button class="modal-close" id="btn-close-today-task-modal" type="button"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
        </div>

        <form class="task-modal-form" id="form-today-task-modal" data-form-mode="${fields.isNew ? 'new' : 'edit'}" data-task-id="${escapeHtml(fields.id || '')}">
          <div class="form-group">
            <label class="form-label" for="today-task-title-input">Название задачи *</label>
            <input 
              type="text" 
              id="today-task-title-input"
              class="form-input form-title-input" 
              placeholder="Что нужно сделать?" 
              value="${escapeHtml(fields.title)}" 
              required 
              autofocus 
            />
          </div>

          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="today-task-date-input">Дата *</label>
              <input 
                type="date" 
                id="today-task-date-input"
                class="form-input form-task-date-input" 
                value="${escapeHtml(fields.date)}" 
                required 
              />
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="today-task-time-input">Время (опционально)</label>
              <input 
                type="time" 
                id="today-task-time-input"
                class="form-input form-time-input" 
                value="${escapeHtml(fields.time || '')}" 
              />
            </div>
          </div>

          <div class="form-datetime-row">
            <div class="form-group form-col-half">
              <label class="form-label" for="today-task-duration-input">Длительность (минут)</label>
              <input 
                type="number" 
                inputmode="numeric" 
                id="today-task-duration-input"
                class="form-input form-duration-input" 
                placeholder="например, 30" 
                min="0" 
                max="999"
                step="1" 
                value="${fields.duration || ''}" 
              />
            </div>
            <div class="form-group form-col-half">
              <label class="form-label" for="today-task-category-select">Категория</label>
              <select id="today-task-category-select" class="form-input form-category-select">
                <option value="chinese" ${fields.category === 'chinese' ? 'selected' : ''}>Китайский</option>
                <option value="homework" ${fields.category === 'homework' ? 'selected' : ''}>Домашка</option>
                <option value="school" ${fields.category === 'school' ? 'selected' : ''}>Школа</option>
                <option value="personal" ${fields.category === 'personal' || !fields.category ? 'selected' : ''}>Личное</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="today-task-note-input">Заметка (опционально)</label>
            <input 
              type="text" 
              id="today-task-note-input"
              class="form-input form-note-input" 
              placeholder="Детали или ссылка" 
              value="${escapeHtml(fields.note || '')}" 
            />
          </div>

          <div class="modal-actions task-modal-actions">
            <button type="button" class="btn btn-secondary btn-cancel-task" id="btn-cancel-today-task-modal">Отмена</button>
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
  const { todayISO, selectedDateISO, isViewingToday, yesterdayISO, tomorrowISO, todayDoneCount } = meta;

  // Навигация по дням: Предыдущий день
  container.querySelector('#day-prev')?.addEventListener('click', () => {
    selectedDate = addDays(selectedDate, -1);
    render(container, getState());
  });

  // Навигация по дням: Следующий день
  container.querySelector('#day-next')?.addEventListener('click', () => {
    selectedDate = addDays(selectedDate, 1);
    render(container, getState());
  });

  // Навигация по дням: Вернуться на Сегодня
  container.querySelector('#btn-day-today')?.addEventListener('click', () => {
    selectedDate = new Date();
    render(container, getState());
  });

  // Навигация по дням: Выбор даты через кастомный flatpickr
  const dayPickerInput = container.querySelector('#day-picker-input');
  const triggerDayBtn = container.querySelector('#btn-trigger-day-picker');
  if (dayPickerInput && window.flatpickr) {
    if (dayPickerInput._flatpickr) dayPickerInput._flatpickr.destroy();
    const fp = window.flatpickr(dayPickerInput, {
      locale: window.flatpickr.l10ns?.ru || 'ru',
      dateFormat: 'Y-m-d',
      monthSelectorType: 'dropdown',
      defaultDate: selectedDateISO,
      positionElement: triggerDayBtn || dayPickerInput,
      disableMobile: true,
      onChange: (selectedDates, dateStr) => {
        if (dateStr) {
          selectedDate = parseLocalDate(dateStr);
          render(container, getState());
        }
      }
    });
    triggerDayBtn?.addEventListener('click', (e) => {
      e.preventDefault();
      fp.open();
    });
  }

  // Календарь для модалки задачи на сегодня
  setupDatePicker(container.querySelectorAll('#today-task-date-input'));

  // Escape key handler
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (activeModal || activeTaskModal) {
        activeModal = null;
        activeTaskModal = null;
        render(container, getState());
      }
    }
  };
  if (window._todayKeyHandler) window.removeEventListener('keydown', window._todayKeyHandler);
  window._todayKeyHandler = onKeyDown;
  window.addEventListener('keydown', onKeyDown);

  // Кнопка "+ Новая задача" на сегодня
  const openNewTaskModal = () => {
    activeTaskModal = {
      isNew: true,
      date: selectedDateISO,
      title: '',
      time: '',
      duration: '',
      category: 'personal',
      note: ''
    };
    render(container, getState());
  };

  container.querySelector('#btn-today-add-task')?.addEventListener('click', openNewTaskModal);

  // Клик по задаче в таймлайне для редактирования
  container.querySelectorAll('.timeline-body-clickable').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.task-checkbox-label')) return;
      const taskId = el.getAttribute('data-task-id');
      const task = (state.tasks || []).find((t) => t.id === taskId);
      if (task) {
        activeTaskModal = {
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

  // Закрытие модалки задачи на сегодня
  const closeTodayTaskModal = () => {
    activeTaskModal = null;
    render(container, getState());
  };

  container.querySelector('#btn-close-today-task-modal')?.addEventListener('click', closeTodayTaskModal);
  container.querySelector('#btn-cancel-today-task-modal')?.addEventListener('click', closeTodayTaskModal);

  // Закрытие модалки задачи по клику на фон
  let taskModalDownTarget = null;
  container.querySelectorAll('#today-task-modal-overlay').forEach((overlay) => {
    overlay.addEventListener('mousedown', (e) => {
      taskModalDownTarget = e.target;
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && taskModalDownTarget === overlay) {
        closeTodayTaskModal();
      }
      taskModalDownTarget = null;
    });
  });

  // Валидация заголовка задачи в модалке
  const todayTitleInput = container.querySelector('#today-task-title-input');
  const todaySaveBtn = container.querySelector('.btn-save-task');
  if (todayTitleInput && todaySaveBtn) {
    todayTitleInput.addEventListener('input', () => {
      todaySaveBtn.disabled = !todayTitleInput.value.trim();
    });
  }

  // Сабмит формы создания/редактирования задачи на сегодня
  container.querySelector('#form-today-task-modal')?.addEventListener('submit', (e) => {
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

    activeTaskModal = null;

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

  // Удаление задачи из таймлайна с Undo Toast
  container.querySelectorAll('.btn-timeline-delete').forEach((btn) => {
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

  // 1. Открытие модалки занятия китайским
  container.querySelector('#btn-open-minutes-modal')?.addEventListener('click', () => {
    activeModal = 'study';
    render(container, getState());
  });

  // Закрытие модалки занятия китайским
  const closeModal = () => {
    activeModal = null;
    render(container, getState());
  };

  container.querySelector('#btn-close-modal')?.addEventListener('click', closeModal);
  container.querySelector('#btn-cancel-study')?.addEventListener('click', closeModal);

  let modalMouseDownTarget = null;
  container.querySelectorAll('#study-modal-overlay').forEach((overlay) => {
    overlay.addEventListener('mousedown', (e) => {
      modalMouseDownTarget = e.target;
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && modalMouseDownTarget === overlay) {
        closeModal();
      }
      modalMouseDownTarget = null;
    });
  });

  const inputMinutes = container.querySelector('#input-study-minutes');
  const inputWords = container.querySelector('#input-study-words');
  const inputWritten = container.querySelector('#input-study-written');
  const btnSubStudy = container.querySelector('#btn-submit-study');
  const syncStudySubmitState = () => {
    if (!btnSubStudy) return;
    const m = parseInt(inputMinutes?.value, 10) || 0;
    const w = parseInt(inputWords?.value, 10) || 0;
    const wr = parseInt(inputWritten?.value, 10) || 0;
    btnSubStudy.disabled = m <= 0 && w <= 0 && wr <= 0;
  };

  // Чипы минут
  container.querySelectorAll('.btn-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (inputMinutes) {
        inputMinutes.value = chip.getAttribute('data-min');
        syncStudySubmitState();
      }
    });
  });

  // Чипы слов
  container.querySelectorAll('.btn-words-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (inputWords) {
        inputWords.value = chip.getAttribute('data-words');
        syncStudySubmitState();
      }
    });
  });

  // Чипы написанных слов
  container.querySelectorAll('.btn-written-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      if (inputWritten) {
        inputWritten.value = chip.getAttribute('data-written');
        syncStudySubmitState();
      }
    });
  });

  inputMinutes?.addEventListener('input', syncStudySubmitState);
  inputWords?.addEventListener('input', syncStudySubmitState);
  inputWritten?.addEventListener('input', syncStudySubmitState);

  // Сабмит формы занятия китайским
  container.querySelector('#form-add-study-session')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const minutesInput = container.querySelector('#input-study-minutes');
    const wordsInput = container.querySelector('#input-study-words');
    const writtenInput = container.querySelector('#input-study-written');
    const groupInput = container.querySelector('#input-study-group');

    let minutes = minutesInput?.value ? parseInt(minutesInput.value, 10) : 0;
    if (isNaN(minutes) || minutes < 0) minutes = 0;
    let wordsCount = wordsInput?.value ? parseInt(wordsInput.value, 10) : 0;
    if (isNaN(wordsCount) || wordsCount < 0) wordsCount = 0;
    let writtenCount = writtenInput?.value ? parseInt(writtenInput.value, 10) : 0;
    if (isNaN(writtenCount) || writtenCount < 0) writtenCount = 0;

    const groupName = (groupInput?.value || '').trim();

    // Если введены слова, но поле группы пустое — ошибка
    if (wordsCount > 0 && !groupName) {
      showToast('Укажите название группы (например, Г-1)', { type: 'error' });
      groupInput?.focus();
      return;
    }

    if (minutes <= 0 && wordsCount <= 0 && writtenCount <= 0) {
      showToast('Укажите слова или время занятия', { type: 'error' });
      return;
    }

    activeModal = null;

    setState((prev) => {
      const chinese = { ...(prev.chinese || {}) };
      const history = { ...(chinese.history || {}) };
      if (minutes > 0) {
        const currentTodayMinutes = history[todayISO] || 0;
        history[todayISO] = currentTodayMinutes + minutes;
      }

      const didStudy = minutes > 0 || wordsCount > 0 || writtenCount > 0;
      let newStreak = chinese.streak || 0;
      if (didStudy && chinese.lastStudyDate !== todayISO) {
        if (chinese.lastStudyDate === yesterdayISO) {
          newStreak += 1;
        } else {
          newStreak = 1;
        }
      }

      const existingGroups = Array.isArray(chinese.groups) ? [...chinese.groups] : [];
      let updatedTasks = [...(prev.tasks || [])];

      // Сохраняем группу и создаем задачи на повторение только если wordsCount > 0
      if (wordsCount > 0) {
        const newGroup = {
          id: 'grp_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6),
          name: groupName,
          wordCount: wordsCount,
          date: todayISO
        };
        existingGroups.push(newGroup);

        const nowObj = new Date();
        const wordDecl = getPluralWords(wordsCount);
        const taskTitle = `Повторить группу ${groupName} (${wordsCount} ${wordDecl})`;

        const repetitionOffsets = [1, 3, 7];
        const newRepetitionTasks = repetitionOffsets.map((offsetDays) => {
          const targetDateISO = formatDateISO(addDays(nowObj, offsetDays));
          return {
            id: 't' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6) + offsetDays,
            title: taskTitle,
            category: 'chinese',
            date: targetDateISO,
            time: '',
            duration: 15,
            done: false,
            note: `Группа ${groupName}`
          };
        });

        updatedTasks = [...updatedTasks, ...newRepetitionTasks];
      }

      const nextChinese = {
        ...chinese,
        groups: existingGroups,
        totalMinutes: (chinese.totalMinutes || 0) + minutes,
        wordsLearned: (chinese.wordsLearned || 0) + wordsCount,
        wordsWritten: (chinese.wordsWritten || 0) + writtenCount,
        streak: newStreak,
        lastStudyDate: didStudy ? todayISO : chinese.lastStudyDate,
        history
      };
      nextChinese.rival = triggerRivalReaction(nextChinese);

      return {
        ...prev,
        chinese: nextChinese,
        tasks: updatedTasks
      };
    });

    showToast(
      wordsCount > 0
        ? `Занятие сохранено! Добавлена группа «${groupName}»`
        : 'Занятие сохранено',
      { type: 'success' }
    );
  });

  // Чекбоксы таймлайна
  container.querySelectorAll('.today-item-checkbox').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const id = checkbox.getAttribute('data-id');
      const type = checkbox.getAttribute('data-type');
      const checked = checkbox.checked;

      setState((prev) => {
        if (type === 'task') {
          const targetTask = (prev.tasks || []).find((t) => t.id === id);
          const isRepetition = targetTask &&
            targetTask.category === 'chinese' &&
            (targetTask.title || '').toLowerCase().includes('повторить');

          let updatedChinese = { ...(prev.chinese || {}) };
          if (checked && isRepetition) {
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
            if (h.id === linkedHwId || h.taskId === id) {
              return { ...h, done: checked };
            }
            return h;
          });

          return {
            ...prev,
            chinese: updatedChinese,
            tasks: (prev.tasks || []).map((t) => (t.id === id ? { ...t, done: checked } : t)),
            homework: updatedHomework
          };
        } else {
          const targetHw = (prev.homework || []).find((h) => h.id === id);
          const linkedTaskId = targetHw?.taskId;
          return {
            ...prev,
            homework: (prev.homework || []).map((h) => (h.id === id ? { ...h, done: checked } : h)),
            tasks: (prev.tasks || []).map((t) => (t.homeworkId === id || (linkedTaskId && t.id === linkedTaskId) ? { ...t, done: checked } : t))
          };
        }
      });
    });
  });

  // Действия с просрочками с отменой через Toast
  container.querySelectorAll('.btn-overdue').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.getAttribute('data-action');
      const id = btn.getAttribute('data-id');
      const type = btn.getAttribute('data-type');

      if (action === 'delete') {
        const itemToDelete = type === 'task'
          ? (state.tasks || []).find((t) => t.id === id)
          : (state.homework || []).find((h) => h.id === id);

        if (!itemToDelete) return;
        const linkedId = type === 'task' ? (itemToDelete.homeworkId || ('h_' + id)) : (itemToDelete.taskId || ('t_' + id));
        const pairedToDelete = type === 'task'
          ? (state.homework || []).find((h) => h.id === linkedId || h.taskId === id)
          : (state.tasks || []).find((t) => t.id === linkedId || t.homeworkId === id);

        setState((prev) => {
          if (type === 'task') {
            return {
              ...prev,
              tasks: (prev.tasks || []).filter((t) => t.id !== id),
              homework: (prev.homework || []).filter((h) => h.id !== linkedId && h.taskId !== id)
            };
          } else {
            return {
              ...prev,
              homework: (prev.homework || []).filter((h) => h.id !== id),
              tasks: (prev.tasks || []).filter((t) => t.id !== linkedId && t.homeworkId !== id)
            };
          }
        });

        showToast('Просроченная задача удалена', {
          duration: 4000,
          action: {
            text: 'Отменить',
            onClick: () => {
              setState((prev) => ({
                ...prev,
                tasks: type === 'task'
                  ? [...(prev.tasks || []), itemToDelete]
                  : (pairedToDelete ? [...(prev.tasks || []), pairedToDelete] : prev.tasks),
                homework: type === 'homework'
                  ? [...(prev.homework || []), itemToDelete]
                  : (pairedToDelete ? [...(prev.homework || []), pairedToDelete] : prev.homework)
              }));
              showToast('Восстановлено', { type: 'success' });
            }
          }
        });
      } else if (action === 'done') {
        setState((prev) => {
          if (type === 'task') {
            const targetTask = (prev.tasks || []).find((t) => t.id === id);
            const linkedHwId = targetTask?.homeworkId;
            return {
              ...prev,
              tasks: (prev.tasks || []).map((t) => (t.id === id ? { ...t, done: true } : t)),
              homework: (prev.homework || []).map((h) => (h.id === linkedHwId || h.taskId === id ? { ...h, done: true } : h))
            };
          } else {
            const targetHw = (prev.homework || []).find((h) => h.id === id);
            const linkedTaskId = targetHw?.taskId;
            return {
              ...prev,
              homework: (prev.homework || []).map((h) => (h.id === id ? { ...h, done: true } : h)),
              tasks: (prev.tasks || []).map((t) => (t.homeworkId === id || (linkedTaskId && t.id === linkedTaskId) ? { ...t, done: true } : t))
            };
          }
        });
      } else if (action === 'tomorrow') {
        setState((prev) => {
          if (type === 'task') {
            const targetTask = (prev.tasks || []).find((t) => t.id === id);
            const linkedHwId = targetTask?.homeworkId;
            return {
              ...prev,
              tasks: (prev.tasks || []).map((t) => (t.id === id ? { ...t, date: tomorrowISO } : t)),
              homework: (prev.homework || []).map((h) => (h.id === linkedHwId || h.taskId === id ? { ...h, dueDate: tomorrowISO } : h))
            };
          } else {
            const targetHw = (prev.homework || []).find((h) => h.id === id);
            const linkedTaskId = targetHw?.taskId;
            return {
              ...prev,
              homework: (prev.homework || []).map((h) => (h.id === id ? { ...h, dueDate: tomorrowISO } : h)),
              tasks: (prev.tasks || []).map((t) => (t.homeworkId === id || (linkedTaskId && t.id === linkedTaskId) ? { ...t, date: tomorrowISO } : t))
            };
          }
        });
        showToast('Перенесено на завтра', { type: 'info' });
      }
    });
  });

  // Детали раскрытия
  container.querySelector('#details-today-completed')?.addEventListener('toggle', (e) => {
    isCompletedTasksOpen = e.target.open;
  });

  container.querySelector('#details-today-review')?.addEventListener('toggle', (e) => {
    isReviewUserToggled = true;
    isReviewOpen = e.target.open;
  });

  // Разбор дня: сохранение / редактирование
  container.querySelector('#btn-edit-review')?.addEventListener('click', () => {
    isEditingReview = true;
    render(container, getState());
  });

  container.querySelector('#btn-cancel-edit-review')?.addEventListener('click', () => {
    isEditingReview = false;
    render(container, getState());
  });

  const reviewTextarea = container.querySelector('.review-textarea');
  const btnSaveReview = container.querySelector('.btn-save-review');
  if (reviewTextarea && btnSaveReview) {
    reviewTextarea.addEventListener('input', () => {
      btnSaveReview.disabled = !reviewTextarea.value.trim();
    });
  }

  container.querySelector('#review-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const textarea = container.querySelector('.review-textarea');
    const note = textarea.value.trim();
    if (!note) return;

    isEditingReview = false;

    setState((prev) => {
      const reviews = [...(prev.reviews || [])];
      const existingIdx = reviews.findIndex((r) => r.date === selectedDateISO);

      const reviewEntry = {
        date: selectedDateISO,
        doneCount: todayDoneCount,
        note
      };

      if (existingIdx >= 0) {
        reviews[existingIdx] = reviewEntry;
      } else {
        reviews.push(reviewEntry);
      }

      return {
        ...prev,
        reviews
      };
    });

    showToast('Итог дня сохранён', { type: 'success' });
  });

  container.querySelector('#btn-goto-week-plan')?.addEventListener('click', () => {
    window.location.hash = '#/week?next=1';
  });
}

function getPluralDays(n) {
  const abs = Math.abs(n) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return 'дней';
  if (rem > 1 && rem < 5) return 'дня';
  if (rem === 1) return 'день';
  return 'дней';
}

function getPluralWords(n) {
  const abs = Math.abs(n) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return 'слов';
  if (rem > 1 && rem < 5) return 'слова';
  if (rem === 1) return 'слово';
  return 'слов';
}

function getPluralTasks(n) {
  const abs = Math.abs(n) % 100;
  const rem = abs % 10;
  if (abs > 10 && abs < 20) return 'задач';
  if (rem > 1 && rem < 5) return 'задачи';
  if (rem === 1) return 'задача';
  return 'задач';
}
