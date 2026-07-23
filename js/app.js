/* ===== BSL 키즈 플래너 — 학습 체크리스트 ===== */
(function () {
    'use strict';

    /* ===================================================
       상수
       =================================================== */
    var ADMIN_PIN   = '100200';
    var PROFILE_KEY = 'bsl-active-profile';

    var STORAGE = {
        CHILDREN: 'bsl-kids-children',
        TASKS:    'bsl-kids-tasks',    /* 학습 항목 템플릿 */
        LOGS:     'bsl-kids-logs',     /* 날짜별 체크 기록 */
        REWARDS:  'bsl-kids-rewards',
    };

    var DEFAULT_CHILDREN = [
        { id: 'c1', name: '전하나', emoji: '🌸', color: '#6366F1', colorBg: 'rgba(99,102,241,0.10)' },
        { id: 'c2', name: '전하율', emoji: '⚡', color: '#EC4899', colorBg: 'rgba(236,72,153,0.10)' },
        { id: 'c3', name: '전하연', emoji: '🌿', color: '#10B981', colorBg: 'rgba(16,185,129,0.10)' },
    ];

    var DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
    var DAY_FULL  = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

    /* ===================================================
       상태
       =================================================== */
    var state = {
        panel:          'today',
        children:       [],
        tasks:          [],
        logs:           [],
        rewards:        [],
        weekOffset:     0,
        historyMonth:   null,
        historyDate:    null,
        weeklyChildId:  '',
        mode:           'none',
        activeChildId:  '',
    };

    /* ===================================================
       스토리지
       =================================================== */
    function loadData() {
        try {
            var c = localStorage.getItem(STORAGE.CHILDREN);
            state.children = c ? JSON.parse(c) : JSON.parse(JSON.stringify(DEFAULT_CHILDREN));
        } catch (e) {
            state.children = JSON.parse(JSON.stringify(DEFAULT_CHILDREN));
        }
        try { state.tasks   = JSON.parse(localStorage.getItem(STORAGE.TASKS))   || []; } catch (e) { state.tasks = [];   }
        try { state.logs    = JSON.parse(localStorage.getItem(STORAGE.LOGS))    || []; } catch (e) { state.logs = [];    }
        try { state.rewards = JSON.parse(localStorage.getItem(STORAGE.REWARDS)) || []; } catch (e) { state.rewards = []; }
    }

    function save(key, data) {
        try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) { /* ignore */ }
    }

    function readProfile() {
        try {
            var raw = sessionStorage.getItem(PROFILE_KEY);
            if (!raw) return null;
            var p = JSON.parse(raw);
            return (p && p.mode) ? p : null;
        } catch (e) { return null; }
    }

    function writeProfile(p) {
        try { sessionStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) {}
    }

    function clearProfile() {
        try { sessionStorage.removeItem(PROFILE_KEY); } catch (e) {}
    }

    /* ===================================================
       모드 헬퍼
       =================================================== */
    function isAdmin() { return state.mode === 'admin'; }
    function isKid()   { return state.mode === 'kid';   }

    function mustAdmin(label) {
        if (isAdmin()) return true;
        showToast((label || '이 기능') + '은(는) 관리자만 할 수 있어요');
        return false;
    }

    /* ===================================================
       날짜 유틸
       =================================================== */
    function todayStr() {
        return new Date().toISOString().slice(0, 10);
    }

    function formatDate(ds) {
        if (!ds) return '';
        var d = new Date(ds + 'T00:00:00');
        return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAY_NAMES[d.getDay()] + ')';
    }

    function getWeekDays(offset) {
        var now = new Date();
        var dow = now.getDay();
        var sun = new Date(now);
        sun.setDate(now.getDate() - dow + (offset || 0) * 7);
        var days = [];
        for (var i = 0; i < 7; i++) {
            var d = new Date(sun);
            d.setDate(sun.getDate() + i);
            days.push(d.toISOString().slice(0, 10));
        }
        return days;
    }

    function genId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    }

    /* 학습 항목 제목 → 카드 아이콘 */
    function taskEmoji(title) {
        var t = String(title || '');
        if (/국어|한글|독서|책/.test(t)) return '📖';
        if (/영어|잉글|listening|듣기/.test(t)) return '🎧';
        if (/강의|수업|영상/.test(t)) return '🎬';
        if (/수학|산수|연산/.test(t)) return '🧮';
        if (/과학|실험/.test(t)) return '🔬';
        if (/쓰기|일기|작문/.test(t)) return '✏️';
        if (/암기|단어|외우/.test(t)) return '📝';
        return '📚';
    }

    /* ===================================================
       데이터 헬퍼
       =================================================== */
    function getChild(id) {
        for (var i = 0; i < state.children.length; i++) {
            if (state.children[i].id === id) return state.children[i];
        }
        return null;
    }

    function activeChild() {
        if (!isKid()) return null;
        return getChild(state.activeChildId);
    }

    /* 특정 아이의 특정 요일 학습 항목 */
    function getTasksForDay(childId, dow) {
        return state.tasks.filter(function (t) {
            if (t.childId !== childId) return false;
            if (!t.days || t.days.length === 0) return true; /* 매일 */
            return t.days.indexOf(dow) !== -1;
        }).sort(function (a, b) {
            return (a.order || 0) - (b.order || 0);
        });
    }

    /* 특정 항목+날짜의 로그 조회 */
    function getLog(taskId, date) {
        for (var i = 0; i < state.logs.length; i++) {
            if (state.logs[i].taskId === taskId && state.logs[i].date === date) {
                return state.logs[i];
            }
        }
        return null;
    }

    /* ===================================================
       토스트
       =================================================== */
    var toastTimer;
    function showToast(msg) {
        var el = document.getElementById('toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.add('is-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 2200);
    }

    /* ===================================================
       모달
       =================================================== */
    function openModal(id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.hidden = false;
        var inp = el.querySelector('input:not([type=hidden]),select,textarea');
        if (inp) setTimeout(function () { inp.focus(); }, 80);
    }

    function closeModal(id) {
        var el = document.getElementById(id);
        if (el) el.hidden = true;
    }

    /* ===================================================
       게이트(계정 선택)
       =================================================== */
    function showGate() {
        var gate = document.getElementById('profileGate');
        if (gate) gate.hidden = false;
        document.body.style.overflow = 'hidden';
        renderGateChoices();
    }

    function hideGate() {
        var gate = document.getElementById('profileGate');
        if (gate) gate.hidden = true;
        document.body.style.overflow = '';
    }

    function renderGateChoices() {
        var list = document.getElementById('kidChoiceList');
        if (!list) return;
        var html = '';
        state.children.forEach(function (c) {
            html += '<button type="button" class="gate-choice" data-child="' + c.id + '" style="--card-color:' + c.color + ';">'
                + '<span class="gate-choice-emoji" aria-hidden="true">' + c.emoji + '</span>'
                + '<span style="display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0">'
                + '<span class="gate-choice-name">' + esc(c.name) + '</span>'
                + '<span class="gate-choice-hint">오늘 학습 확인하기</span>'
                + '</span>'
                + '</button>';
        });
        list.innerHTML = html;
        list.querySelectorAll('.gate-choice').forEach(function (btn) {
            btn.addEventListener('click', function () { selectKid(btn.dataset.child); });
        });
    }

    function selectKid(childId) {
        var c = getChild(childId);
        if (!c) return;
        state.mode = 'kid';
        state.activeChildId = childId;
        state.weeklyChildId = childId;
        writeProfile({ mode: 'kid', childId: childId });
        hideGate();
        applyModeUI();
        switchPanel('today');
    }

    function selectAdmin() {
        state.mode = 'admin';
        state.activeChildId = '';
        state.weeklyChildId = state.children.length > 0 ? state.children[0].id : '';
        writeProfile({ mode: 'admin' });
        hideGate();
        applyModeUI();
        switchPanel('today');
    }

    function applyModeUI() {
        var pill = document.getElementById('activeProfilePill');
        if (pill) {
            if (isAdmin()) {
                pill.hidden = false;
                pill.textContent = '🛠 관리자';
            } else if (isKid()) {
                var c = activeChild();
                pill.hidden = false;
                pill.textContent = c ? (c.emoji + ' ' + c.name) : '아이';
            } else {
                pill.hidden = true;
            }
        }
        var settingsBtn = document.querySelector('.nav-btn--settings');
        if (settingsBtn) settingsBtn.style.display = isAdmin() ? '' : 'none';
    }

    /* ===================================================
       네비게이션
       =================================================== */
    function switchPanel(name) {
        if (name === 'settings' && !isAdmin()) {
            showToast('설정은 관리자만 볼 수 있어요');
            name = 'today';
        }
        state.panel = name;
        document.querySelectorAll('.panel').forEach(function (p) {
            p.classList.toggle('is-active', p.dataset.panel === name);
        });
        document.querySelectorAll('.nav-btn[data-panel]').forEach(function (b) {
            b.classList.toggle('is-active', b.dataset.panel === name);
            b.setAttribute('aria-selected', b.dataset.panel === name ? 'true' : 'false');
        });
        renderPanel(name);
    }

    function renderPanel(name) {
        switch (name) {
            case 'today':    renderToday();    break;
            case 'weekly':   renderWeekly();   break;
            case 'history':  renderHistory();  break;
            case 'reward':   renderReward();   break;
            case 'settings': renderSettings(); break;
        }
    }

    /* ===================================================
       오늘 패널 — 학습 토글 버튼
       =================================================== */
    function renderToday() {
        var now   = new Date();
        var label = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAY_FULL[now.getDay()];
        var el    = document.getElementById('todayDateLabel');
        if (el) el.textContent = label;

        var today = todayStr();
        var dow   = now.getDay();
        var wrap  = document.getElementById('todayContent');
        if (!wrap) return;

        /* 관리자 전용 버튼 */
        var actions = document.getElementById('todayActions');
        if (actions) {
            actions.innerHTML = isAdmin()
                ? '<button class="btn-primary" id="btnGiveRewardToday">⭐ 스티커 주기</button>'
                : '';
            if (isAdmin()) {
                document.getElementById('btnGiveRewardToday')?.addEventListener('click', function () {
                    openRewardModal(state.children[0]?.id || '');
                });
            }
        }

        var html = '';

        if (isKid()) {
            /* ─── 아이 모드: 본인 학습 항목만 토글 버튼으로 표시 ─── */
            var child = activeChild();
            if (!child) { wrap.innerHTML = ''; return; }

            var tasks   = getTasksForDay(child.id, dow);
            var doneCnt = tasks.filter(function (t) {
                var log = getLog(t.id, today);
                return log && log.isDone;
            }).length;
            var pct = tasks.length > 0 ? Math.round(doneCnt / tasks.length * 100) : 0;

            html += '<div class="today-kid-view">';

            if (tasks.length === 0) {
                html += '<div class="empty-state">'
                    + '<span class="empty-icon">📚</span>'
                    + '<p class="empty-title">오늘 학습 항목이 없어요</p>'
                    + '</div>';
            } else {
                /* 얇은 진행 바 */
                html += '<div class="today-progress-wrap">'
                    + '<div class="today-progress-label">'
                    + '<span>' + doneCnt + ' / ' + tasks.length + '</span>'
                    + '</div>'
                    + '<div class="today-progress-bar">'
                    + '<div class="today-progress-fill" style="width:' + pct + '%;background:' + child.color + '"></div>'
                    + '</div>'
                    + '</div>';

                html += '<div class="task-card-grid">';
                tasks.forEach(function (t) {
                    var log    = getLog(t.id, today);
                    var isDone = !!(log && log.isDone);
                    html += '<button type="button" class="task-card' + (isDone ? ' is-done' : '') + '"'
                        + ' data-task="' + t.id + '"'
                        + ' style="--task-color:' + child.color + ';--task-bg:' + child.colorBg + '">'
                        + '<span class="task-card-check" aria-hidden="true">' + (isDone ? '✓' : '') + '</span>'
                        + '<span class="task-card-emoji" aria-hidden="true">' + taskEmoji(t.title) + '</span>'
                        + '<span class="task-card-label">' + esc(t.title) + '</span>'
                        + '</button>';
                });
                html += '</div>';
            }

            html += '</div>';

        } else {
            /* ─── 관리자 모드: 전체 아이 카드 요약 ─── */
            html += '<div class="children-grid">';
            state.children.forEach(function (child) {
                var tasks   = getTasksForDay(child.id, dow);
                var doneCnt = tasks.filter(function (t) {
                    var log = getLog(t.id, today);
                    return log && log.isDone;
                }).length;
                var pct = tasks.length > 0 ? Math.round(doneCnt / tasks.length * 100) : 0;

                html += '<div class="child-card" style="--card-color:' + child.color + ';--card-bg:' + child.colorBg + '">'
                    + '<div class="child-card-header">'
                    + '<span class="child-emoji">' + child.emoji + '</span>'
                    + '<div style="flex:1;min-width:0">'
                    + '<h3 class="child-name">' + esc(child.name) + '</h3>'
                    + '<span class="child-points">' + doneCnt + ' / ' + tasks.length + ' 완료</span>'
                    + '</div>'
                    + '<button class="btn-add-sticker" data-child="' + child.id + '" title="스티커 주기">+⭐</button>'
                    + '</div>';

                if (tasks.length > 0) {
                    html += '<div class="today-progress-bar" style="margin:10px 0 12px">'
                        + '<div class="today-progress-fill" style="width:' + pct + '%;background:' + child.color + '"></div>'
                        + '</div>';
                    html += '<div class="admin-task-summary">';
                    tasks.forEach(function (t) {
                        var log    = getLog(t.id, today);
                        var isDone = !!(log && log.isDone);
                        html += '<div class="admin-task-row' + (isDone ? ' is-done' : '') + '">'
                            + '<span>' + (isDone ? '✅' : '⬜') + '</span>'
                            + '<span>' + esc(t.title) + '</span>'
                            + '</div>';
                    });
                    html += '</div>';
                } else {
                    html += '<p class="child-empty">학습 항목 없음 — 설정에서 추가하세요</p>';
                }

                html += '</div>';
            });
            html += '</div>';
        }

        wrap.innerHTML = html;

        /* 토글 카드 이벤트 */
        wrap.querySelectorAll('.task-card, .task-toggle-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { toggleLog(btn.dataset.task, today); });
        });

        /* 관리자: 스티커 버튼 */
        wrap.querySelectorAll('.btn-add-sticker').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                openRewardModal(btn.dataset.child);
            });
        });
    }

    /* ===================================================
       로그 토글
       =================================================== */
    function toggleLog(taskId, date) {
        var task = null;
        for (var i = 0; i < state.tasks.length; i++) {
            if (state.tasks[i].id === taskId) { task = state.tasks[i]; break; }
        }
        if (!task) return;

        var found = false;
        for (var i = 0; i < state.logs.length; i++) {
            if (state.logs[i].taskId === taskId && state.logs[i].date === date) {
                state.logs[i].isDone = !state.logs[i].isDone;
                state.logs[i].doneAt = state.logs[i].isDone ? new Date().toISOString() : null;
                found = true;
                break;
            }
        }
        if (!found) {
            state.logs.push({
                id:        genId(),
                childId:   task.childId,
                taskId:    taskId,
                date:      date,
                isDone:    true,
                doneAt:    new Date().toISOString(),
            });
        }
        save(STORAGE.LOGS, state.logs);
        renderPanel(state.panel);
    }

    /* ===================================================
       주간 패널 — 7일 이행 보드
       =================================================== */
    function renderWeekly() {
        var days = getWeekDays(state.weekOffset);
        var s    = new Date(days[0] + 'T00:00:00');
        var e    = new Date(days[6] + 'T00:00:00');
        var wl   = document.getElementById('weekLabel');
        if (wl) wl.textContent = (s.getMonth() + 1) + '.' + s.getDate() + ' ~ ' + (e.getMonth() + 1) + '.' + e.getDate();

        renderWeeklyFilterBar();

        var childId = isKid() ? state.activeChildId : state.weeklyChildId;
        var child   = getChild(childId);
        var grid    = document.getElementById('weeklyGrid');
        if (!grid) return;

        var today = todayStr();
        var html  = '';

        days.forEach(function (ds) {
            var d        = new Date(ds + 'T00:00:00');
            var dow      = d.getDay();
            var isToday  = ds === today;
            var isFuture = ds > today;
            var tasks    = child ? getTasksForDay(child.id, dow) : [];
            var doneCnt  = tasks.filter(function (t) {
                var log = getLog(t.id, ds);
                return log && log.isDone;
            }).length;

            var cls = 'week-day'
                + (isToday  ? ' is-today'    : '')
                + (dow === 0 ? ' is-sunday'   : '')
                + (dow === 6 ? ' is-saturday' : '');

            html += '<div class="' + cls + '">'
                + '<div class="day-header">'
                + '<span class="day-name">' + DAY_NAMES[dow] + '</span>'
                + '<span class="day-num' + (isToday ? ' is-today-badge' : '') + '">' + d.getDate() + '</span>'
                + '</div>'
                + '<div class="day-events">';

            if (!child || tasks.length === 0) {
                html += '<p class="weekly-no-task">-</p>';
            } else if (isFuture) {
                html += '<p class="weekly-future">' + tasks.length + '개 예정</p>';
            } else {
                var color = child.color;
                var isAll = doneCnt === tasks.length;
                html += '<p class="weekly-fraction' + (isAll ? ' is-complete' : '') + '" style="color:' + color + '">'
                    + doneCnt + '<span>/' + tasks.length + '</span></p>';
                tasks.forEach(function (t) {
                    var log    = getLog(t.id, ds);
                    var isDone = !!(log && log.isDone);
                    html += '<div class="weekly-task-row' + (isDone ? ' is-done' : '') + '">'
                        + '<span class="weekly-dot" style="background:' + (isDone ? color : '#d1d5db') + '"></span>'
                        + '<span class="weekly-task-name">' + esc(t.title) + '</span>'
                        + '</div>';
                });
            }

            html += '</div></div>';
        });

        grid.innerHTML = html;
    }

    function renderWeeklyFilterBar() {
        var bar = document.getElementById('weeklyFilterBar');
        if (!bar) return;
        if (isKid()) { bar.innerHTML = ''; return; }

        var html = '';
        state.children.forEach(function (c) {
            var active = state.weeklyChildId === c.id;
            var style  = active ? 'background:' + c.colorBg + ';border-color:' + c.color + ';color:' + c.color : '';
            html += '<button class="filter-btn' + (active ? ' is-active' : '') + '" data-wcid="' + c.id + '" style="' + style + '">'
                + c.emoji + ' ' + esc(c.name) + '</button>';
        });
        bar.innerHTML = html;

        bar.querySelectorAll('[data-wcid]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.weeklyChildId = btn.dataset.wcid;
                renderWeekly();
            });
        });
    }

    /* ===================================================
       기록 패널 — 달력 + 일별 상세
       =================================================== */
    function renderHistory() {
        if (!state.historyMonth) {
            var n = new Date();
            state.historyMonth = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0');
        }
        if (!state.historyDate) state.historyDate = todayStr();

        renderHistoryFilterBar();
        renderHistoryCalendar();
        renderHistoryDetail();
    }

    function renderHistoryFilterBar() {
        var bar = document.getElementById('historyFilterBar');
        if (!bar) return;
        if (isKid()) { bar.innerHTML = ''; return; }

        var html = '';
        state.children.forEach(function (c) {
            var active = state.weeklyChildId === c.id;
            var style  = active ? 'background:' + c.colorBg + ';border-color:' + c.color + ';color:' + c.color : '';
            html += '<button class="filter-btn' + (active ? ' is-active' : '') + '" data-hcid="' + c.id + '" style="' + style + '">'
                + c.emoji + ' ' + esc(c.name) + '</button>';
        });
        bar.innerHTML = html;

        bar.querySelectorAll('[data-hcid]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.weeklyChildId = btn.dataset.hcid;
                renderHistory();
            });
        });
    }

    function renderHistoryCalendar() {
        var calWrap = document.getElementById('historyCalendar');
        if (!calWrap) return;

        var parts        = state.historyMonth.split('-');
        var year         = parseInt(parts[0], 10);
        var month        = parseInt(parts[1], 10) - 1;
        var today        = todayStr();
        var childId      = isKid() ? state.activeChildId : state.weeklyChildId;
        var child        = getChild(childId);
        var firstDow     = new Date(year, month, 1).getDay();
        var daysInMonth  = new Date(year, month + 1, 0).getDate();

        var html = '<div class="cal-header">'
            + '<button class="btn-icon" id="btnPrevMonth">‹</button>'
            + '<span class="cal-month-label">' + year + '년 ' + (month + 1) + '월</span>'
            + '<button class="btn-icon" id="btnNextMonth">›</button>'
            + '</div>'
            + '<div class="cal-grid">';

        DAY_NAMES.forEach(function (n, i) {
            html += '<div class="cal-dow' + (i === 0 ? ' is-sunday' : i === 6 ? ' is-saturday' : '') + '">' + n + '</div>';
        });

        for (var i = 0; i < firstDow; i++) {
            html += '<div class="cal-cell cal-cell--empty"></div>';
        }

        for (var d = 1; d <= daysInMonth; d++) {
            var ds       = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
            var dow      = new Date(ds + 'T00:00:00').getDay();
            var tasks    = child ? getTasksForDay(child.id, dow) : [];
            var doneCnt  = tasks.filter(function (t) {
                var log = getLog(t.id, ds);
                return log && log.isDone;
            }).length;
            var isSel    = ds === state.historyDate;
            var isFuture = ds > today;
            var isToday  = ds === today;

            var cls = 'cal-cell'
                + (isSel    ? ' is-selected' : '')
                + (isToday  ? ' is-today'    : '')
                + (isFuture ? ' is-future'   : '');

            html += '<div class="' + cls + '" data-date="' + ds + '">'
                + '<span class="cal-day-num' + (dow === 0 ? ' is-sunday' : dow === 6 ? ' is-saturday' : '') + '">' + d + '</span>';

            if (!isFuture && tasks.length > 0) {
                var color   = child ? child.color : '#888';
                var allDone = doneCnt === tasks.length;
                html += '<span class="cal-fraction" style="color:' + (allDone ? color : 'var(--text-muted)') + '">'
                    + doneCnt + '/' + tasks.length + '</span>';
            }
            html += '</div>';
        }
        html += '</div>';

        calWrap.innerHTML = html;

        document.getElementById('btnPrevMonth')?.addEventListener('click', function () {
            var d = new Date(year, month - 1, 1);
            state.historyMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            renderHistoryCalendar();
        });
        document.getElementById('btnNextMonth')?.addEventListener('click', function () {
            var d = new Date(year, month + 1, 1);
            state.historyMonth = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            renderHistoryCalendar();
        });

        calWrap.querySelectorAll('.cal-cell[data-date]').forEach(function (cell) {
            cell.addEventListener('click', function () {
                state.historyDate = cell.dataset.date;
                calWrap.querySelectorAll('.cal-cell').forEach(function (c) { c.classList.remove('is-selected'); });
                cell.classList.add('is-selected');
                renderHistoryDetail();
            });
        });
    }

    function renderHistoryDetail() {
        var detail  = document.getElementById('historyDetail');
        if (!detail) return;

        var ds      = state.historyDate;
        if (!ds) { detail.innerHTML = ''; return; }

        var childId = isKid() ? state.activeChildId : state.weeklyChildId;
        var child   = getChild(childId);
        if (!child) { detail.innerHTML = ''; return; }

        var dow   = new Date(ds + 'T00:00:00').getDay();
        var tasks = getTasksForDay(child.id, dow);

        var html = '<div class="history-detail-card" style="--card-color:' + child.color + ';border-color:' + child.color + '">';
        html += '<h4 class="history-detail-date">' + child.emoji + ' ' + esc(child.name) + ' — ' + formatDate(ds) + '</h4>';

        if (tasks.length === 0) {
            html += '<p class="child-empty">이 날의 학습 항목이 없어요</p>';
        } else {
            var doneCnt = 0;
            tasks.forEach(function (t) {
                var log    = getLog(t.id, ds);
                var isDone = !!(log && log.isDone);
                if (isDone) doneCnt++;
                html += '<div class="history-task-row' + (isDone ? ' is-done' : '') + '">'
                    + '<span class="history-task-icon">' + (isDone ? '✅' : '⬜') + '</span>'
                    + '<span class="history-task-title">' + esc(t.title) + '</span>'
                    + (isDone && log && log.doneAt
                        ? '<span class="history-task-time">'
                          + new Date(log.doneAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
                          + '</span>'
                        : '')
                    + '</div>';
            });
            html += '<p class="history-summary" style="color:' + child.color + '">'
                + doneCnt + ' / ' + tasks.length + ' 완료</p>';
        }
        html += '</div>';
        detail.innerHTML = html;
    }

    /* ===================================================
       칭찬판 패널
       =================================================== */
    function renderReward() {
        var grid = document.getElementById('rewardGrid');
        if (!grid) return;

        var html = '';
        var list = isKid() ? [activeChild()].filter(Boolean) : state.children.slice();
        list.forEach(function (child) {
            var childRewards = state.rewards.filter(function (r) { return r.childId === child.id; });
            var total        = childRewards.reduce(function (s, r) { return s + (r.points || 0); }, 0);
            var recent       = childRewards.slice().reverse().slice(0, 5);
            var mod10        = total % 10;
            var filled       = (mod10 === 0 && total > 0) ? 10 : mod10;

            var stickerHtml = '';
            for (var i = 0; i < 10; i++) {
                stickerHtml += '<span class="sticker-slot ' + (i < filled ? 'filled' : 'empty') + '">' + (i < filled ? '⭐' : '☆') + '</span>';
            }

            var histHtml = recent.length === 0
                ? '<p class="child-empty" style="padding:8px 0">아직 스티커가 없어요</p>'
                : recent.map(function (r) {
                    return '<div class="reward-item">'
                        + '<span class="reward-note">' + esc(r.note || '스티커 획득!') + '</span>'
                        + '<span class="reward-points">+' + r.points + '⭐</span>'
                        + '<span class="reward-date">' + formatDate(r.date) + '</span>'
                        + '</div>';
                }).join('');

            html += '<div class="reward-card" style="--card-color:' + child.color + ';--card-bg:' + child.colorBg + '">'
                + '<div class="reward-card-header">'
                + '<span class="child-emoji">' + child.emoji + '</span>'
                + '<div class="reward-info">'
                + '<h3 class="child-name">' + esc(child.name) + '</h3>'
                + '<span class="reward-total">⭐ 총 ' + total + '개</span>'
                + '</div>'
                + (isAdmin() ? '<button class="btn-give-reward" data-child="' + child.id + '">+ 스티커</button>' : '')
                + '</div>'
                + '<div class="sticker-board">'
                + '<div class="sticker-progress">' + stickerHtml + '</div>'
                + '<p class="sticker-hint">10개 모으면 선물! (' + filled + '/10)</p>'
                + '</div>'
                + '<div class="reward-history">' + histHtml + '</div>'
                + '</div>';
        });

        grid.innerHTML = html;

        if (isAdmin()) {
            grid.querySelectorAll('.btn-give-reward').forEach(function (btn) {
                btn.addEventListener('click', function () { openRewardModal(btn.dataset.child); });
            });
        }
    }

    /* ===================================================
       설정 패널
       =================================================== */
    function renderSettings() {
        if (!isAdmin()) return;
        renderChildSettings();
        renderTaskSettings();
    }

    function renderChildSettings() {
        var container = document.getElementById('childrenSettings');
        if (!container) return;
        var html = '';
        state.children.forEach(function (child) {
            html += '<div class="settings-child-row" data-cid="' + child.id + '">'
                + '<div class="emoji-wrap"><span class="settings-label">이모지</span>'
                + '<input type="text" class="emoji-input" data-field="emoji" value="' + esc(child.emoji) + '" maxlength="2" placeholder="🦁"></div>'
                + '<div class="name-wrap"><span class="settings-label">이름</span>'
                + '<input type="text" class="settings-input" data-field="name" value="' + esc(child.name) + '" maxlength="10" placeholder="이름"></div>'
                + '<div class="color-wrap"><span class="settings-label">색상</span>'
                + '<input type="color" class="color-input" data-field="color" value="' + child.color + '"></div>'
                + '<button class="btn-save-child" data-cid="' + child.id + '">저장</button>'
                + '</div>';
        });
        container.innerHTML = html;

        container.querySelectorAll('.btn-save-child').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var cid   = btn.dataset.cid;
                var row   = container.querySelector('[data-cid="' + cid + '"]');
                if (!row) return;
                var emoji = (row.querySelector('[data-field="emoji"]').value.trim() || '😊').slice(0, 2);
                var name  = row.querySelector('[data-field="name"]').value.trim() || '아이';
                var color = row.querySelector('[data-field="color"]').value;
                var r     = parseInt(color.slice(1, 3), 16);
                var g     = parseInt(color.slice(3, 5), 16);
                var b     = parseInt(color.slice(5, 7), 16);
                var bg    = 'rgba(' + r + ',' + g + ',' + b + ',0.10)';
                var child = getChild(cid);
                if (child) {
                    child.emoji   = emoji;
                    child.name    = name;
                    child.color   = color;
                    child.colorBg = bg;
                    save(STORAGE.CHILDREN, state.children);
                    showToast(name + ' 프로필을 저장했어요!');
                }
            });
        });
    }

    function renderTaskSettings() {
        var container = document.getElementById('taskSettings');
        if (!container) return;
        var html = '';
        state.children.forEach(function (child) {
            var tasks = state.tasks
                .filter(function (t) { return t.childId === child.id; })
                .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });

            html += '<div class="task-settings-section">'
                + '<div class="task-settings-header">'
                + '<h4 style="color:' + child.color + ';margin:0">' + child.emoji + ' ' + esc(child.name) + '</h4>'
                + '<button class="btn-primary btn-sm btn-add-task" data-cid="' + child.id + '">+ 항목 추가</button>'
                + '</div>';

            if (tasks.length === 0) {
                html += '<p class="child-empty">아직 학습 항목이 없어요</p>';
            } else {
                tasks.forEach(function (t) {
                    var dayLabel = (!t.days || t.days.length === 0 || t.days.length === 7)
                        ? '매일'
                        : t.days.map(function (d) { return DAY_NAMES[d]; }).join('·');
                    html += '<div class="task-settings-row">'
                        + '<div class="task-settings-info">'
                        + '<span class="task-settings-title">' + esc(t.title) + '</span>'
                        + '<span class="task-settings-days">' + dayLabel + '</span>'
                        + '</div>'
                        + '<button class="btn-icon btn-delete-task" data-tid="' + t.id + '" title="삭제">🗑</button>'
                        + '</div>';
                });
            }
            html += '</div>';
        });
        container.innerHTML = html;

        container.querySelectorAll('.btn-add-task').forEach(function (btn) {
            btn.addEventListener('click', function () { openTaskModal(btn.dataset.cid); });
        });

        container.querySelectorAll('.btn-delete-task').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (confirm('이 학습 항목을 삭제할까요?')) deleteTask(btn.dataset.tid);
            });
        });
    }

    function openTaskModal(childId) {
        var child   = getChild(childId);
        var titleEl = document.querySelector('#modalTask .modal-head h3');
        if (titleEl && child) titleEl.textContent = child.emoji + ' ' + child.name + ' — 학습 항목 추가';
        document.getElementById('taskChildId').value = childId;
        document.getElementById('taskTitle').value   = '';
        document.querySelectorAll('.task-day-btn').forEach(function (b) { b.classList.add('is-selected'); });
        openModal('modalTask');
    }

    function deleteTask(id) {
        state.tasks = state.tasks.filter(function (t) { return t.id !== id; });
        save(STORAGE.TASKS, state.tasks);
        renderTaskSettings();
        showToast('항목을 삭제했어요');
    }

    /* ===================================================
       스티커 모달
       =================================================== */
    function openRewardModal(childId) {
        if (!mustAdmin('스티커 주기')) return;
        if (!childId && state.children.length > 0) childId = state.children[0].id;
        document.getElementById('rewardChildId').value = childId;
        document.getElementById('rewardNote').value    = '';
        document.getElementById('rewardPoints').value  = '1';
        document.querySelectorAll('.point-btn').forEach(function (b) {
            b.classList.toggle('is-active', b.dataset.points === '1');
        });
        var child = getChild(childId);
        var title = document.querySelector('#modalReward .modal-head h3');
        if (title && child) title.textContent = child.emoji + ' ' + child.name + ' 스티커 주기';
        openModal('modalReward');
    }

    /* ===================================================
       이벤트 바인딩
       =================================================== */
    function bindEvents() {
        /* 계정 바꾸기 */
        document.getElementById('btnSwitchProfile')?.addEventListener('click', function () {
            clearProfile();
            state.mode = 'none';
            state.activeChildId = '';
            applyModeUI();
            showGate();
        });

        /* 게이트: 관리자 버튼 */
        document.getElementById('btnOpenAdminPin')?.addEventListener('click', function () {
            var err = document.getElementById('adminPinError');
            if (err) err.textContent = '';
            var inp = document.getElementById('adminPinInput');
            if (inp) inp.value = '';
            openModal('modalAdminPin');
        });

        /* 관리자 PIN 제출 */
        document.getElementById('formAdminPin')?.addEventListener('submit', function (e) {
            e.preventDefault();
            var inp = document.getElementById('adminPinInput');
            var err = document.getElementById('adminPinError');
            var v   = inp ? String(inp.value || '').trim() : '';
            if (v !== ADMIN_PIN) {
                if (err) err.textContent = 'PIN이 올바르지 않아요.';
                if (inp) inp.focus();
                return;
            }
            if (err) err.textContent = '';
            closeModal('modalAdminPin');
            selectAdmin();
        });

        /* 네비게이션 */
        document.querySelectorAll('.nav-btn[data-panel]').forEach(function (btn) {
            btn.addEventListener('click', function () { switchPanel(btn.dataset.panel); });
        });

        /* 모달 닫기 버튼 */
        document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
            btn.addEventListener('click', function () { closeModal(btn.dataset.closeModal); });
        });

        /* 모달 오버레이 클릭 */
        document.querySelectorAll('.modal-overlay').forEach(function (ov) {
            ov.addEventListener('click', function (e) { if (e.target === ov) ov.hidden = true; });
        });

        /* ESC 키 */
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-overlay:not([hidden])').forEach(function (ov) { ov.hidden = true; });
            }
        });

        /* 주간 이전/다음 */
        document.getElementById('btnPrevWeek')?.addEventListener('click', function () { state.weekOffset--; renderWeekly(); });
        document.getElementById('btnNextWeek')?.addEventListener('click', function () { state.weekOffset++; renderWeekly(); });

        /* 학습 항목 폼 제출 */
        document.getElementById('formTask')?.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!mustAdmin('학습 항목 추가')) return;
            var childId = document.getElementById('taskChildId').value;
            var title   = document.getElementById('taskTitle').value.trim();
            if (!title) { showToast('항목 이름을 입력해주세요'); return; }

            var days = [];
            document.querySelectorAll('.task-day-btn.is-selected').forEach(function (b) {
                days.push(parseInt(b.dataset.day, 10));
            });

            var maxOrder = state.tasks
                .filter(function (t) { return t.childId === childId; })
                .reduce(function (m, t) { return Math.max(m, t.order || 0); }, -1);

            state.tasks.push({
                id:        genId(),
                childId:   childId,
                title:     title,
                days:      days.length === 7 ? [] : days,
                order:     maxOrder + 1,
                createdAt: new Date().toISOString(),
            });
            save(STORAGE.TASKS, state.tasks);
            closeModal('modalTask');
            showToast('학습 항목을 추가했어요! 📚');
            renderTaskSettings();
        });

        /* task-day-btn 토글 */
        document.querySelectorAll('.task-day-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { btn.classList.toggle('is-selected'); });
        });

        /* 스티커 폼 제출 */
        document.getElementById('formReward')?.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!mustAdmin('스티커 주기')) return;
            var childId = document.getElementById('rewardChildId').value;
            var note    = document.getElementById('rewardNote').value.trim();
            var points  = parseInt(document.getElementById('rewardPoints').value, 10) || 1;
            state.rewards.push({
                id:        genId(),
                childId:   childId,
                points:    points,
                note:      note || '스티커 획득!',
                date:      todayStr(),
                createdAt: new Date().toISOString(),
            });
            save(STORAGE.REWARDS, state.rewards);
            closeModal('modalReward');
            var child = getChild(childId);
            showToast((child ? child.emoji + ' ' + child.name : '아이') + '에게 +' + points + '⭐ 주었어요!');
            renderPanel(state.panel);
        });

        /* 포인트 선택 */
        document.querySelectorAll('.point-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                document.querySelectorAll('.point-btn').forEach(function (b) { b.classList.remove('is-active'); });
                btn.classList.add('is-active');
                document.getElementById('rewardPoints').value = btn.dataset.points;
            });
        });

        /* 데이터 초기화 */
        document.getElementById('btnResetAll')?.addEventListener('click', function () {
            if (!mustAdmin('데이터 초기화')) return;
            if (!confirm('정말로 모든 데이터를 초기화할까요? 이 작업은 되돌릴 수 없습니다.')) return;
            [STORAGE.TASKS, STORAGE.LOGS, STORAGE.REWARDS].forEach(function (k) { localStorage.removeItem(k); });
            state.tasks = [];
            state.logs  = [];
            state.rewards = [];
            showToast('데이터를 초기화했어요');
            renderPanel(state.panel);
        });
    }

    /* ===================================================
       HTML 이스케이프
       =================================================== */
    function esc(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g,  '&amp;')
            .replace(/</g,  '&lt;')
            .replace(/>/g,  '&gt;')
            .replace(/"/g,  '&quot;');
    }

    /* ===================================================
       초기화
       =================================================== */
    function init() {
        loadData();

        var now = new Date();
        state.historyMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
        state.historyDate  = todayStr();

        var sd = document.getElementById('sidebarDate');
        if (sd) {
            sd.textContent = now.getFullYear() + '.'
                + String(now.getMonth() + 1).padStart(2, '0') + '.'
                + String(now.getDate()).padStart(2, '0');
        }

        bindEvents();

        var p = readProfile();
        if (p && p.mode === 'admin') {
            state.mode = 'admin';
            state.weeklyChildId = state.children.length > 0 ? state.children[0].id : '';
            applyModeUI();
            hideGate();
            switchPanel('today');
            return;
        }
        if (p && p.mode === 'kid' && p.childId) {
            state.mode = 'kid';
            state.activeChildId = p.childId;
            state.weeklyChildId = p.childId;
            applyModeUI();
            hideGate();
            switchPanel('today');
            return;
        }

        state.mode = 'none';
        applyModeUI();
        showGate();
    }

    document.addEventListener('DOMContentLoaded', init);

})();
