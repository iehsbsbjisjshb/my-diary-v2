import { showToast } from './toast.js';

const STORAGE_KEY = 'diary-v2';
const SYNC_DIRTY_KEY = 'syncDirty';

export const SCHEDULE_10R_DEFAULT = {
  '1': [
    { subject: 'Разговор о важном', room: '408' },
    { subject: 'Химия', room: '317' },
    { subject: 'Алгебра', room: '408' },
    { subject: 'Геометрия', room: '408' },
    { subject: 'Физика', room: '314' },
    { subject: 'к.физич.яв.на пр.Удм', room: '314' },
    { subject: 'Литература', room: '306' }
  ],
  '2': [
    { subject: 'Англ. язык', room: '302/306' },
    { subject: 'Физика', room: '314' },
    { subject: 'Алгебра', room: '408' },
    { subject: 'Геометрия', room: '408' },
    { subject: 'Русский язык', room: '308' },
    { subject: 'Обществознание', room: '317' },
    { subject: 'Физкультура', room: '' }
  ],
  '3': [
    { subject: 'Англ. язык', room: '302/306' },
    { subject: 'Физика', room: '314' },
    { subject: 'Обществознание', room: '308' },
    { subject: 'ОБЗР', room: '405' },
    { subject: 'к.физич.яв.на пр.Удм', room: '314' },
    { subject: 'Литература', room: '309' },
    { subject: 'к.тр.вопр.математики', room: '408' },
    { subject: 'Инд. проект', room: '408' }
  ],
  '4': [
    { subject: 'Россия-мои горизонты', room: '408' },
    { subject: 'Русский язык', room: '308' },
    { subject: 'Геометрия', room: '408' },
    { subject: 'Алгебра', room: '408' },
    { subject: 'Физкультура', room: '' },
    { subject: 'к.тр.вопр.математики', room: '408' },
    { subject: 'к.черчен.в компас 3D', room: '205' },
    { subject: 'к.черчен.в компас 3D', room: '402' }
  ],
  '5': [
    { subject: 'Англ. язык', room: '304/306' },
    { subject: 'Физика', room: '314' },
    { subject: 'Алгебра', room: '408' },
    { subject: 'Вер. и статистика', room: '408' },
    { subject: 'История', room: '206' },
    { subject: 'Литература', room: '309' }
  ],
  '6': [
    { subject: 'Информатика', room: '302' },
    { subject: 'Биология', room: '313' },
    { subject: 'История', room: '206' },
    { subject: 'Физика', room: '314' },
    { subject: 'География', room: '406' },
    { subject: 'инд.пр/информ', room: '314/302' }
  ],
  '7': []
};

export const DEFAULT_BELLS_WEEKDAY = [
  { number: 1, start: '08:00', end: '08:40' },
  { number: 2, start: '08:50', end: '09:30' },
  { number: 3, start: '09:45', end: '10:25' },
  { number: 4, start: '10:40', end: '11:20' },
  { number: 5, start: '11:35', end: '12:15' },
  { number: 6, start: '12:25', end: '13:05' },
  { number: 7, start: '13:15', end: '13:55' },
  { number: 8, start: '14:05', end: '14:45' }
];

export const DEFAULT_BELLS_SATURDAY = [
  { number: 1, start: '08:00', end: '08:40' },
  { number: 2, start: '08:50', end: '09:30' },
  { number: 3, start: '09:40', end: '10:20' },
  { number: 4, start: '10:30', end: '11:10' },
  { number: 5, start: '11:20', end: '12:00' },
  { number: 6, start: '12:10', end: '12:50' },
  { number: 7, start: '13:00', end: '13:40' }
];

export const DEFAULT_STATE = {
  version: 2,
  updatedAt: new Date().toISOString(),
  goals: [
    { id: 'g1', title: 'Сдать HSK 4+ (китайский, самообучение)', deadline: '2027-05-01' },
    { id: 'g2', title: 'Аттестат 11 класса не ниже 4.0', deadline: '' },
    { id: 'g3', title: 'Грант на языковой год в Китае', deadline: '' }
  ],
  tasks: [],
  homework: [],
  notes: [],
  chinese: {
    dailyGoalMinutes: 30,
    currentDailyGoal: 30,
    lastGoalDate: null,
    maxGoalReached: false,
    wordsLearned: 0,
    wordsWritten: 0,
    wordsTarget: 3245,
    totalMinutes: 0,
    streak: 0,
    lastStudyDate: null,
    history: {},
    groups: [],
    dictionary: [],
    rival: null
  },
  schedule: {
    base: JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT)),
    overrides: {},
    bells: JSON.parse(JSON.stringify(DEFAULT_BELLS_WEEKDAY)),
    saturdayBells: JSON.parse(JSON.stringify(DEFAULT_BELLS_SATURDAY))
  },
  weekPlan: {
    plannedWeeks: []
  },
  reviews: []
};

const listeners = new Set();

export function updateDynamicDailyGoal(chinese, history = {}) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayISO = `${year}-${month}-${day}`;

  let currentGoal = parseInt(chinese?.currentDailyGoal, 10);
  if (!Number.isFinite(currentGoal) || currentGoal <= 0) {
    currentGoal = parseInt(chinese?.dailyGoalMinutes, 10) || 30;
  }

  let lastGoalDate = chinese?.lastGoalDate;
  let maxGoalReached = Boolean(chinese?.maxGoalReached && currentGoal >= 180);

  // Если динамическая цель ещё не инициализировалась датой
  if (!lastGoalDate) {
    return {
      ...(chinese || {}),
      currentDailyGoal: currentGoal,
      dailyGoalMinutes: currentGoal,
      lastGoalDate: todayISO,
      maxGoalReached
    };
  }

  if (lastGoalDate === todayISO) {
    return {
      ...(chinese || {}),
      currentDailyGoal: currentGoal,
      dailyGoalMinutes: currentGoal,
      lastGoalDate: todayISO,
      maxGoalReached
    };
  }

  const parseISO = (str) => {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const formatISO = (date) => {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  let curDate = parseISO(lastGoalDate);
  const targetDate = parseISO(todayISO);

  let daysCount = 0;
  while (curDate < targetDate && daysCount < 365) {
    const curISO = formatISO(curDate);
    const studiedMinutes = (history && history[curISO]) || 0;

    if (studiedMinutes >= currentGoal) {
      if (maxGoalReached || currentGoal >= 180) {
        maxGoalReached = true;
        // Колеблется: каждый день рандомно от 150 до 180 минут (2.5 - 3 часа)
        currentGoal = Math.floor(Math.random() * ((180 - 150) / 5 + 1)) * 5 + 150;
      } else {
        currentGoal = Math.min(180, currentGoal + 5);
        if (currentGoal >= 180) {
          maxGoalReached = true;
        }
      }
    } else if (studiedMinutes === 0) {
      currentGoal = Math.max(15, currentGoal - 10);
      if (currentGoal < 150) {
        maxGoalReached = false;
      }
    }

    curDate.setDate(curDate.getDate() + 1);
    daysCount++;
  }

  return {
    ...(chinese || {}),
    currentDailyGoal: currentGoal,
    dailyGoalMinutes: currentGoal,
    lastGoalDate: todayISO,
    maxGoalReached
  };
}

function rivalRand(seed, keyStr) {
  let h = 2166136261 ^ (Number(seed) || 1);
  const str = String(keyStr || '');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

function rivalRandInt(seed, keyStr, min, max) {
  const r = rivalRand(seed, keyStr);
  return min + Math.floor(r * (max - min + 1));
}

function getLocalDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseLocalISO(str) {
  const [y, m, d] = String(str).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getEffectiveUserMinutes(chinese) {
  const histSum = Object.values(chinese?.history || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
  return Math.max(Number(chinese?.totalMinutes) || 0, histSum);
}

function buildRivalDayPlan(seed, dateISO, userWords, userMinutes, rivalWords, rivalMinutes, minStartHour = 0) {
  const wordGap = userWords - rivalWords;
  const minGap = userMinutes - rivalMinutes;
  const userAhead = wordGap > 8 || minGap > 25;
  const rivalAhead = wordGap < -15 && minGap < -40;

  const r = rivalRand(seed, `${dateISO}:mood`);
  let mood = 'normal';
  let minutes = 0;
  let words = 0;

  if (userAhead) {
    if (r < 0.12) {
      mood = 'rest';
    } else if (r < 0.30) {
      mood = 'normal';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 25, 40);
      words = rivalRandInt(seed, `${dateISO}:w`, 10, 15);
    } else if (r < 0.68) {
      mood = 'push';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 45, 65);
      words = rivalRandInt(seed, `${dateISO}:w`, 16, 23);
    } else {
      mood = 'sprint';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 65, 95);
      words = rivalRandInt(seed, `${dateISO}:w`, 24, 34);
    }
  } else if (rivalAhead) {
    if (r < 0.28) {
      mood = 'rest';
    } else if (r < 0.76) {
      mood = 'normal';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 20, 35);
      words = rivalRandInt(seed, `${dateISO}:w`, 8, 13);
    } else {
      mood = 'sprint';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 45, 70);
      words = rivalRandInt(seed, `${dateISO}:w`, 18, 26);
    }
  } else {
    if (r < 0.16) {
      mood = 'rest';
    } else if (r < 0.58) {
      mood = 'normal';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 25, 40);
      words = rivalRandInt(seed, `${dateISO}:w`, 10, 15);
    } else if (r < 0.84) {
      mood = 'push';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 45, 65);
      words = rivalRandInt(seed, `${dateISO}:w`, 16, 23);
    } else {
      mood = 'sprint';
      minutes = rivalRandInt(seed, `${dateISO}:m`, 65, 90);
      words = rivalRandInt(seed, `${dateISO}:w`, 22, 32);
    }
  }

  minutes = Math.round(minutes / 5) * 5;
  const sessions = [];

  if (minutes > 0 && minStartHour <= 22) {
    const splitRoll = rivalRand(seed, `${dateISO}:split`);
    if (splitRoll < 0.25 && minStartHour <= 13 && minutes >= 45) {
      // 3 волны (утро/день + после обеда + неожиданный вечерний рывок)
      const h1 = Math.max(minStartHour, rivalRandInt(seed, `${dateISO}:h1`, 10, 13));
      const h2 = Math.max(h1 + 2, rivalRandInt(seed, `${dateISO}:h2`, 15, 18));
      const h3 = Math.max(h2 + 2, rivalRandInt(seed, `${dateISO}:h3`, 20, 22));
      const m1 = Math.max(5, Math.round((minutes * 0.25) / 5) * 5);
      const m2 = Math.max(5, Math.round((minutes * 0.30) / 5) * 5);
      const m3 = Math.max(5, minutes - m1 - m2);
      const w1 = Math.max(1, Math.round(words * 0.25));
      const w2 = Math.max(1, Math.round(words * 0.30));
      const w3 = Math.max(0, words - w1 - w2);
      sessions.push({ hour: Math.min(20, h1), minutes: m1, words: w1, applied: false, wave: 1 });
      sessions.push({ hour: Math.min(21, h2), minutes: m2, words: w2, applied: false, wave: 2 });
      sessions.push({ hour: Math.min(23, h3), minutes: m3, words: w3, applied: false, wave: 3, surprise: true });
    } else if (splitRoll < 0.70 && minStartHour <= 16) {
      // 2 волны: небольшая днём, потом внезапная добавка вечером
      const h1 = Math.max(minStartHour, rivalRandInt(seed, `${dateISO}:h1`, 11, 15));
      const h2 = Math.max(h1 + 3, rivalRandInt(seed, `${dateISO}:h2`, 19, 22));
      const m1 = Math.max(5, Math.round((minutes * 0.35) / 5) * 5);
      const m2 = Math.max(5, minutes - m1);
      const w1 = Math.max(1, Math.round(words * 0.35));
      const w2 = Math.max(0, words - w1);
      sessions.push({ hour: Math.min(21, h1), minutes: m1, words: w1, applied: false, wave: 1 });
      sessions.push({ hour: Math.min(23, h2), minutes: m2, words: w2, applied: false, wave: 2, surprise: true });
    } else {
      const low = Math.max(minStartHour, 13);
      const high = Math.max(low, 22);
      const h = Math.min(23, rivalRandInt(seed, `${dateISO}:h`, low, high));
      sessions.push({ hour: h, minutes, words, applied: false, wave: 1 });
    }
  }

  return {
    date: dateISO,
    mood,
    sessions,
    reacted: false
  };
}

export function createDefaultRival(chinese, options = {}, now = new Date()) {
  const todayISO = getLocalDateISO(now);
  const currentHour = now.getHours();
  const userWords = Number(chinese?.wordsLearned) || 0;
  const userMinutes = getEffectiveUserMinutes(chinese);
  const seed = Math.floor(Math.random() * 900000000) + 100000000;
  const name = (options.name || chinese?.rival?.name || 'Линь').trim() || 'Линь';
  const enabled = options.enabled !== undefined ? Boolean(options.enabled) : true;

  const todayPlan = buildRivalDayPlan(
    seed,
    todayISO,
    userWords,
    userMinutes,
    userWords,
    userMinutes,
    currentHour + 1
  );

  return {
    enabled,
    name,
    seed,
    startDate: todayISO,
    words: userWords,
    totalMinutes: userMinutes,
    streak: Number(chinese?.streak) || 0,
    lastSimulatedDate: todayISO,
    todayMinutes: 0,
    todayWords: 0,
    todayStreakCounted: false,
    pendingAlerts: [],
    todayPlan
  };
}

export function updateChineseRival(chinese, now = new Date()) {
  const existing = chinese?.rival;
  if (existing && existing.enabled === false) {
    return { rival: existing, changed: false };
  }

  if (!existing || typeof existing !== 'object' || !existing.startDate || !existing.seed) {
    return { rival: createDefaultRival(chinese, {}, now), changed: true };
  }

  const todayISO = getLocalDateISO(now);
  const currentHour = now.getHours();
  const userWords = Number(chinese?.wordsLearned) || 0;
  const userMinutes = getEffectiveUserMinutes(chinese);

  const rival = {
    ...existing,
    pendingAlerts: Array.isArray(existing.pendingAlerts) ? [...existing.pendingAlerts] : [],
    todayPlan: existing.todayPlan
      ? {
          ...existing.todayPlan,
          sessions: Array.isArray(existing.todayPlan.sessions)
            ? existing.todayPlan.sessions.map((s) => ({ ...s }))
            : []
        }
      : null
  };

  let changed = false;

  // 1. Завершаем вчерашний (или более старый) незакрытый todayPlan
  if (rival.todayPlan && rival.todayPlan.date && rival.todayPlan.date < todayISO) {
    let dayMinutes = Number(rival.todayMinutes) || 0;
    rival.todayPlan.sessions.forEach((s) => {
      if (!s.applied) {
        rival.totalMinutes += Number(s.minutes) || 0;
        rival.words += Number(s.words) || 0;
        dayMinutes += Number(s.minutes) || 0;
        s.applied = true;
      }
    });
    if (dayMinutes > 0) {
      if (!rival.todayStreakCounted) {
        rival.streak = (rival.streak || 0) + 1;
      }
    } else {
      rival.streak = 0;
    }

    // Симулируем промежуточные пропущенные дни (между rival.todayPlan.date и todayISO)
    const cur = parseLocalISO(rival.todayPlan.date);
    cur.setDate(cur.getDate() + 1);
    const target = parseLocalISO(todayISO);
    let safety = 0;
    while (cur < target && safety < 60) {
      const dISO = getLocalDateISO(cur);
      const dayPlan = buildRivalDayPlan(rival.seed, dISO, userWords, userMinutes, rival.words, rival.totalMinutes, 0);
      let simMin = 0;
      dayPlan.sessions.forEach((s) => {
        rival.totalMinutes += s.minutes;
        rival.words += s.words;
        simMin += s.minutes;
      });
      if (simMin > 0) rival.streak = (rival.streak || 0) + 1;
      else rival.streak = 0;

      cur.setDate(cur.getDate() + 1);
      safety++;
    }

    rival.todayPlan = null;
    rival.todayMinutes = 0;
    rival.todayWords = 0;
    rival.todayStreakCounted = false;
    changed = true;
  }

  // 2. Создаём план на сегодня, если его ещё нет
  if (!rival.todayPlan || rival.todayPlan.date !== todayISO) {
    rival.todayPlan = buildRivalDayPlan(rival.seed, todayISO, userWords, userMinutes, rival.words, rival.totalMinutes, 0);
    rival.todayMinutes = 0;
    rival.todayWords = 0;
    rival.todayStreakCounted = false;
    changed = true;
  }

  // 3. Применяем сессии сегодняшнего дня, время которых уже наступило
  const prevWords = Number(rival.words) || 0;
  const prevStreak = Number(rival.streak) || 0;
  let newlyAddedMin = 0;
  let newlyAddedWords = 0;
  let hadSurpriseWave = false;

  rival.todayPlan.sessions.forEach((s) => {
    if (!s.applied && Number(s.hour) <= currentHour) {
      const addM = Number(s.minutes) || 0;
      const addW = Number(s.words) || 0;
      rival.totalMinutes += addM;
      rival.words += addW;
      rival.todayMinutes = (Number(rival.todayMinutes) || 0) + addM;
      rival.todayWords = (Number(rival.todayWords) || 0) + addW;
      newlyAddedMin += addM;
      newlyAddedWords += addW;
      if (s.surprise) hadSurpriseWave = true;
      s.applied = true;
      if (rival.todayMinutes > 0 && !rival.todayStreakCounted) {
        rival.streak = (rival.streak || 0) + 1;
        rival.todayStreakCounted = true;
      }
      changed = true;
    }
  });

  if (newlyAddedMin > 0 || newlyAddedWords > 0) {
    const rName = rival.name || 'Линь';
    const parts = [];
    if (newlyAddedWords > 0) parts.push(`+${newlyAddedWords} сл.`);
    if (newlyAddedMin > 0) parts.push(`+${newlyAddedMin} мин`);
    const gainText = parts.join(', ');

    let alertText = '';
    if (prevWords <= userWords && rival.words > userWords) {
      alertText = `${rName} обогнал тебя! (${gainText}, всего ${rival.words} сл.)`;
    } else if (hadSurpriseWave) {
      alertText = `Сюрприз: ${rName} снова сел за китайский (${gainText})`;
    } else if (prevStreak === 0 && rival.streak === 1) {
      alertText = `${rName} вернулся к учёбе (${gainText})`;
    } else if (rival.words < userWords && userWords - rival.words <= 10) {
      alertText = `${rName} догоняет (${gainText}) — до тебя всего ${userWords - rival.words} сл.!`;
    } else {
      alertText = `${rName} позанимался китайским (${gainText})`;
    }

    rival.pendingAlerts.push(alertText);
    if (rival.pendingAlerts.length > 3) {
      rival.pendingAlerts = rival.pendingAlerts.slice(-3);
    }
  }

  if (rival.lastSimulatedDate !== todayISO) {
    rival.lastSimulatedDate = todayISO;
    changed = true;
  }

  return { rival, changed };
}

export function consumeRivalAlerts() {
  try {
    const state = getState();
    const alerts = state?.chinese?.rival?.pendingAlerts;
    if (!Array.isArray(alerts) || alerts.length === 0) return [];

    const next = {
      ...state,
      chinese: {
        ...state.chinese,
        rival: {
          ...state.chinese.rival,
          pendingAlerts: []
        }
      }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    return alerts;
  } catch (err) {
    console.warn('consumeRivalAlerts error:', err);
    return [];
  }
}

export function triggerRivalReaction(chinese, now = new Date()) {
  const { rival } = updateChineseRival(chinese, now);
  if (!rival || rival.enabled === false || !rival.todayPlan || rival.todayPlan.reacted) {
    return rival;
  }

  const todayISO = getLocalDateISO(now);
  const currentHour = now.getHours();
  const userWords = Number(chinese?.wordsLearned) || 0;
  const userMinutes = getEffectiveUserMinutes(chinese);

  const userPressuring = userWords >= rival.words - 10 || userMinutes >= rival.totalMinutes - 20;
  if (!userPressuring || currentHour >= 23) {
    return rival;
  }

  const r = rivalRand(rival.seed, `${todayISO}:react:${Math.floor(userWords / 5)}`);
  const updatedPlan = {
    ...rival.todayPlan,
    reacted: true,
    sessions: [...rival.todayPlan.sessions]
  };

  if (r < 0.48) {
    const delayHours = r < 0.24 ? 2 : 1;
    const targetHour = Math.min(23, currentHour + delayHours);
    const extraMin = Math.round(rivalRandInt(rival.seed, `${todayISO}:rm`, 15, 30) / 5) * 5;
    const extraWords = rivalRandInt(rival.seed, `${todayISO}:rw`, 7, 14);
    updatedPlan.sessions.push({
      hour: targetHour,
      minutes: extraMin,
      words: extraWords,
      applied: false,
      surprise: true
    });
  }

  return {
    ...rival,
    todayPlan: updatedPlan
  };
}

export function parseTaskHomeworkTitle(taskTitle) {
  const str = (taskTitle || '').trim();
  const colonIdx = str.indexOf(':');
  if (colonIdx > 0 && colonIdx < 30) {
    const subject = str.substring(0, colonIdx).trim();
    const title = str.substring(colonIdx + 1).trim() || str;
    return { subject, title };
  }
  return { subject: 'Домашка', title: str };
}

export function syncHomeworkAndTasks(state, prevState = null) {
  if (!state) return state;
  let tasks = Array.isArray(state.tasks) ? state.tasks.map((t) => ({ ...t })) : [];
  let homework = Array.isArray(state.homework) ? state.homework.map((h) => ({ ...h })) : [];

  const prevTasksMap = new Map();
  const prevHwMap = new Map();
  if (prevState) {
    (prevState.tasks || []).forEach((t) => { if (t && t.id) prevTasksMap.set(t.id, t); });
    (prevState.homework || []).forEach((h) => { if (h && h.id) prevHwMap.set(h.id, h); });
  }

  // 1. Обнаружение удалений, если передан предыдущий стейт
  if (prevState) {
    const currentHwIds = new Set(homework.map((h) => h.id));
    prevHwMap.forEach((prevHw, prevHwId) => {
      if (!currentHwIds.has(prevHwId)) {
        const linkedTaskId = prevHw.taskId;
        tasks = tasks.filter((t) => {
          const isLinked = t.id === linkedTaskId || t.homeworkId === prevHwId;
          if (!isLinked) return true;
          // Если задачу перевели из «Домашки» в другую категорию, сохраняем её
          return t.category !== 'homework';
        });
      }
    });

    const currentTaskIds = new Set(tasks.map((t) => t.id));
    prevTasksMap.forEach((prevTask, prevTaskId) => {
      if (!currentTaskIds.has(prevTaskId) && prevTask.category === 'homework') {
        const linkedHwId = prevTask.homeworkId;
        homework = homework.filter((h) => h.id !== linkedHwId && h.taskId !== prevTaskId);
      }
    });
  }

  const taskMap = new Map();
  const hwMap = new Map();
  tasks.forEach((t) => { if (t && t.id) taskMap.set(t.id, t); });
  homework.forEach((h) => { if (h && h.id) hwMap.set(h.id, h); });

  // 2. Для каждого элемента домашки проверяем наличие парной задачи
  homework.forEach((hw, idx) => {
    if (!hw) return;
    let pairedTask = hw.taskId ? taskMap.get(hw.taskId) : null;
    if (!pairedTask && hw.id) {
      pairedTask = tasks.find((t) => t && t.homeworkId === hw.id);
    }

    if (!pairedTask) {
      const taskId = hw.taskId || ('t_hw_' + hw.id);
      const title = hw.subject ? `${hw.subject}: ${hw.title}` : hw.title;
      pairedTask = {
        id: taskId,
        title,
        date: hw.dueDate || '',
        time: '',
        duration: 0,
        category: 'homework',
        done: Boolean(hw.done),
        note: '',
        homeworkId: hw.id
      };
      tasks.push(pairedTask);
      taskMap.set(taskId, pairedTask);
      hw.taskId = taskId;
    } else {
      pairedTask.homeworkId = hw.id;
      hw.taskId = pairedTask.id;

      const prevHw = hw.id ? prevHwMap.get(hw.id) : null;
      const prevT = pairedTask.id ? prevTasksMap.get(pairedTask.id) : null;

      if (prevHw && prevT) {
        if (hw.done !== prevHw.done) {
          pairedTask.done = hw.done;
        } else if (pairedTask.done !== prevT.done) {
          hw.done = pairedTask.done;
        } else {
          hw.done = pairedTask.done = Boolean(hw.done || pairedTask.done);
        }

        if (hw.dueDate !== prevHw.dueDate) {
          pairedTask.date = hw.dueDate;
        } else if (pairedTask.date !== prevT.date) {
          hw.dueDate = pairedTask.date;
        }

        if (hw.title !== prevHw.title || hw.subject !== prevHw.subject) {
          pairedTask.title = hw.subject ? `${hw.subject}: ${hw.title}` : hw.title;
        } else if (pairedTask.title !== prevT.title) {
          const parsed = parseTaskHomeworkTitle(pairedTask.title);
          hw.subject = parsed.subject;
          hw.title = parsed.title;
        }
      } else {
        pairedTask.done = hw.done = Boolean(hw.done || pairedTask.done);
        if (hw.dueDate) pairedTask.date = hw.dueDate;
        else if (pairedTask.date) hw.dueDate = pairedTask.date;
      }
    }
  });

  // 3. Для каждой задачи с категорией 'homework' проверяем наличие парной домашки
  tasks = tasks.filter((t) => {
    if (!t) return false;
    if (t.category !== 'homework') {
      if (t.homeworkId) {
        homework = homework.filter((h) => h.id !== t.homeworkId);
        hwMap.delete(t.homeworkId);
        delete t.homeworkId;
      }
      return true;
    }

    let pairedHw = t.homeworkId ? hwMap.get(t.homeworkId) : null;
    if (!pairedHw && t.id) {
      pairedHw = homework.find((h) => h && h.taskId === t.id);
    }

    if (!pairedHw) {
      const hwId = t.homeworkId || ('h_task_' + t.id);
      const parsed = parseTaskHomeworkTitle(t.title || '');
      pairedHw = {
        id: hwId,
        subject: parsed.subject,
        title: parsed.title,
        dueDate: t.date || '',
        done: Boolean(t.done),
        taskId: t.id
      };
      homework.push(pairedHw);
      hwMap.set(hwId, pairedHw);
      t.homeworkId = hwId;
    } else {
      t.homeworkId = pairedHw.id;
      pairedHw.taskId = t.id;
    }
    return true;
  });

  return {
    ...state,
    tasks,
    homework
  };
}

function normalizeState(parsed, prevStateForSync = null) {
  const rawBase = (parsed.schedule?.base && typeof parsed.schedule.base === 'object')
    ? parsed.schedule.base
    : DEFAULT_STATE.schedule.base;

  const base = {
    '1': Array.isArray(rawBase['1']) ? rawBase['1'] : [],
    '2': Array.isArray(rawBase['2']) ? rawBase['2'] : [],
    '3': Array.isArray(rawBase['3']) ? rawBase['3'] : [],
    '4': Array.isArray(rawBase['4']) ? rawBase['4'] : [],
    '5': Array.isArray(rawBase['5']) ? rawBase['5'] : [],
    '6': Array.isArray(rawBase['6']) ? rawBase['6'] : [],
    '7': Array.isArray(rawBase['7']) ? rawBase['7'] : []
  };

  // Если базовое расписание пустое — автоматически инициализируем шаблоном 10Р
  const hasLessons = Object.values(base).some((arr) => arr.length > 0);
  if (!hasLessons) {
    base['1'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['1']));
    base['2'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['2']));
    base['3'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['3']));
    base['4'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['4']));
    base['5'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['5']));
    base['6'] = JSON.parse(JSON.stringify(SCHEDULE_10R_DEFAULT['6']));
    base['7'] = [];
  }

  const rawChinese = (parsed.chinese && typeof parsed.chinese === 'object') ? parsed.chinese : {};
  const effectiveChinese = {
    ...DEFAULT_STATE.chinese,
    ...rawChinese,
    groups: Array.isArray(rawChinese.groups) ? rawChinese.groups : [],
    dictionary: Array.isArray(rawChinese.dictionary) ? rawChinese.dictionary : [],
    wordsWritten: Math.max(0, Number(rawChinese.wordsWritten) || 0),
    wordsTarget: (rawChinese.wordsTarget === 1200 || !rawChinese.wordsTarget) ? 3245 : rawChinese.wordsTarget,
    currentDailyGoal: rawChinese.currentDailyGoal || rawChinese.dailyGoalMinutes || 30
  };
  const { rival: updatedRival, changed: rivalChanged } = updateChineseRival(effectiveChinese);
  const updatedChinese = {
    ...effectiveChinese,
    rival: updatedRival
  };

  const { words: _legacyWords, ...cleanParsed } = parsed;

  const initialTasks = Array.isArray(cleanParsed.tasks) ? cleanParsed.tasks : [];
  const initialHw = Array.isArray(cleanParsed.homework) ? cleanParsed.homework : [];
  const synced = syncHomeworkAndTasks({ tasks: initialTasks, homework: initialHw }, prevStateForSync);

  const needsPersist =
    parsed.words !== undefined ||
    rivalChanged ||
    rawChinese.wordsTarget === 1200 ||
    !Array.isArray(rawChinese.groups) ||
    !Array.isArray(rawChinese.dictionary) ||
    synced.tasks.length !== initialTasks.length ||
    synced.homework.length !== initialHw.length;

  const normalized = {
    ...DEFAULT_STATE,
    ...cleanParsed,
    version: 2,
    updatedAt: parsed.updatedAt || new Date().toISOString(),
    goals: Array.isArray(parsed.goals) ? parsed.goals : DEFAULT_STATE.goals,
    tasks: synced.tasks,
    homework: synced.homework,
    notes: Array.isArray(parsed.notes) ? parsed.notes : [],
    reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    chinese: updatedChinese,
    schedule: {
      ...DEFAULT_STATE.schedule,
      ...(parsed.schedule && typeof parsed.schedule === 'object' ? parsed.schedule : {}),
      base,
      overrides: { ...(parsed.schedule?.overrides && typeof parsed.schedule.overrides === 'object' ? parsed.schedule.overrides : {}) },
      bells: (Array.isArray(parsed.schedule?.bells) && parsed.schedule.bells.length > 0)
        ? parsed.schedule.bells
        : JSON.parse(JSON.stringify(DEFAULT_BELLS_WEEKDAY)),
      saturdayBells: (Array.isArray(parsed.schedule?.saturdayBells) && parsed.schedule.saturdayBells.length > 0)
        ? parsed.schedule.saturdayBells
        : JSON.parse(JSON.stringify(DEFAULT_BELLS_SATURDAY))
    },
    weekPlan: {
      ...DEFAULT_STATE.weekPlan,
      plannedWeeks: Array.isArray(parsed.weekPlan?.plannedWeeks) ? parsed.weekPlan.plannedWeeks : []
    }
  };

  return { normalized, needsPersist };
}

export function getState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = {
        ...JSON.parse(JSON.stringify(DEFAULT_STATE)),
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ...JSON.parse(JSON.stringify(DEFAULT_STATE)),
        updatedAt: new Date().toISOString()
      };
    }

    const { normalized, needsPersist } = normalizeState(parsed, null);

    if (needsPersist) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } catch (e) {
        console.error('Ошибка сохранения мигрированного состояния в localStorage:', e);
      }
    }

    return normalized;
  } catch (err) {
    console.error('Ошибка чтения состояния из localStorage:', err);
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

export function setState(patch, options = {}) {
  try {
    const current = getState();
    const nextCandidate = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
    const synchronized = options.replace
      ? normalizeState(nextCandidate, null).normalized
      : syncHomeworkAndTasks(nextCandidate, current);
    const next = {
      ...synchronized,
      updatedAt: (options.preserveUpdatedAt && synchronized.updatedAt)
        ? synchronized.updatedAt
        : new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    if (options.fromRemote) {
      localStorage.removeItem(SYNC_DIRTY_KEY);
    } else {
      localStorage.setItem(SYNC_DIRTY_KEY, '1');
    }
    listeners.forEach((fn) => {
      try {
        fn(next, options);
      } catch (err) {
        console.error('Ошибка в подписчике state:', err);
      }
    });
    return next;
  } catch (err) {
    console.error('Ошибка записи состояния в localStorage:', err);
    if (typeof document !== 'undefined') {
      showToast('Не удалось сохранить данные (хранилище переполнено или недоступно)', { type: 'error', duration: 5000 });
    }
    return getState();
  }
}

export function resetState() {
  try {
    const initial = {
      ...JSON.parse(JSON.stringify(DEFAULT_STATE)),
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    localStorage.setItem(SYNC_DIRTY_KEY, '1');
    listeners.forEach((fn) => {
      try {
        fn(initial, { isReset: true });
      } catch (err) {
        console.error('Ошибка в подписчике state при сбросе:', err);
      }
    });
    return initial;
  } catch (err) {
    console.error('Ошибка сброса состояния:', err);
    return getState();
  }
}

export function onStateChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Доступ из глобальной области для отладки в консоли (только чтение, только для localhost)
if (typeof window !== 'undefined' && typeof location !== 'undefined' && location.hostname === 'localhost') {
  window.__diaryDebug = { getState };
}
