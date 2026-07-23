/* ===== BSL 키즈 플래너 — 메인 로직 ===== */
/* localStorage 기반 프로토타입 */
(function () {
    'use strict';

    /* ===================================================
       상수
       =================================================== */
    var ADMIN_PIN = '100200';
    var PROFILE_KEY = 'bsl-active-profile';

    var STORAGE = {
        CHILDREN:  'bsl-kids-children',
        SCHEDULES: 'bsl-kids-schedules',
        TODOS:     'bsl-kids-todos',
        REWARDS:   'bsl-kids-rewards',
    };

    var DEFAULT_CHILDREN = [
        { id: 'c1', name: '전하나', emoji: '🌸', color: '#6366F1', colorBg: 'rgba(99,102,241,0.10)' },
        { id: 'c2', name: '전하율', emoji: '⚡', color: '#EC4899', colorBg: 'rgba(236,72,153,0.10)' },
        { id: 'c3', name: '전하연', emoji: '🌿', color: '#10B981', colorBg: 'rgba(16,185,129,0.10)' },
    ];

    var DAY_NAMES   = ['일', '월', '화', '수', '목', '금', '토'];
    var DAY_FULL    = ['일요일','월요일','화요일','수요일','목요일','금요일','토요일'];

    var CAT_EMOJI = {
        '학원': '🏫', '숙제': '📝', '운동': '🏃', '약속': '🤝', '기타': '📌'
    };

    /* ===================================================
       상태
       =================================================== */
    var state = {
        panel:           'today',
        children:        [],
        schedules:       [],
        todos:           [],
        rewards:         [],
        weekOffset:      0,
        scheduleFilter:  'all',
        todoFilter:      'all',
        todoDateFilter:  'today',
        mode:            'none', /* 'kid' | 'admin' | 'none' */
        activeChildId:   '',
    };

    /* ===================================================
       스토리지
       =================================================== */
    function loadData() {
        try {
            var c = localStorage.getItem(STORAGE.CHILDREN);
            state.children = c ? JSON.parse(c) : JSON.parse(JSON.stringify(DEFAULT_CHILDREN));
        } catch(e) {
            state.children = JSON.parse(JSON.stringify(DEFAULT_CHILDREN));
        }
        try { state.schedules = JSON.parse(localStorage.getItem(STORAGE.SCHEDULES)) || []; } catch(e) { state.schedules = []; }
        try { state.todos     = JSON.parse(localStorage.getItem(STORAGE.TODOS))     || []; } catch(e) { state.todos = [];  }
        try { state.rewards   = JSON.parse(localStorage.getItem(STORAGE.REWARDS))   || []; } catch(e) { state.rewards = []; }
    }

    function save(key, data) {
        try { localStorage.setItem(key, JSON.stringify(data)); } catch(e) { /* ignore */ }
    }

    function readProfile() {
        try {
            var raw = sessionStorage.getItem(PROFILE_KEY);
            if (!raw) return null;
            var p = JSON.parse(raw);
            if (!p || !p.mode) return null;
            return p;
        } catch (e) {
            return null;
        }
    }

    function writeProfile(p) {
        try {
            sessionStorage.setItem(PROFILE_KEY, JSON.stringify(p));
        } catch (e) {
            /* ignore */
        }
    }

    function clearProfile() {
        try {
            sessionStorage.removeItem(PROFILE_KEY);
        } catch (e) {
            /* ignore */
        }
    }

    function isAdmin() {
        return state.mode === 'admin';
    }

    function isKid() {
        return state.mode === 'kid';
    }

    function mustAdmin(actionLabel) {
        if (isAdmin()) return true;
        showToast((actionLabel || '이 기능') + '은(는) 관리자만 할 수 있어요');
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
        var dow = now.getDay(); /* 0=Sun → 일~토 */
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

    function isThisWeek(ds) {
        return getWeekDays(0).indexOf(ds) !== -1;
    }

    function genId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    }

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
        toastTimer = setTimeout(function () {
            el.classList.remove('is-visible');
        }, 2200);
    }

    /* ===================================================
       모달
       =================================================== */
    function openModal(id) {
        var el = document.getElementById(id);
        if (el) { el.hidden = false; el.querySelector('input,select')?.focus(); }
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
                + '<span class="gate-choice-hint">내 일정 · 내 할일</span>'
                + '</span>'
                + '</button>';
        });
        list.innerHTML = html;

        list.querySelectorAll('.gate-choice').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var cid = btn.dataset.child;
                selectKid(cid);
            });
        });
    }

    function selectKid(childId) {
        var c = getChild(childId);
        if (!c) return;
        state.mode = 'kid';
        state.activeChildId = childId;
        state.scheduleFilter = childId;
        state.todoFilter = childId;
        writeProfile({ mode: 'kid', childId: childId });
        hideGate();
        applyModeUI();
        switchPanel('today');
    }

    function selectAdmin() {
        state.mode = 'admin';
        state.activeChildId = '';
        state.scheduleFilter = 'all';
        state.todoFilter = 'all';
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
                pill.textContent = (c ? (c.emoji + ' ' + c.name) : '아이');
            } else {
                pill.hidden = true;
            }
        }

        /* 설정 탭: 아이 모드에서는 숨김(관리자만) */
        var settingsBtn = document.querySelector('.nav-btn--settings');
        if (settingsBtn) settingsBtn.style.display = isAdmin() ? '' : 'none';
    }

    /* ===================================================
       네비게이션
       =================================================== */
    function switchPanel(name) {
        /* 아이 모드는 설정 화면 진입 불가 */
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
            case 'schedule': renderSchedule(); break;
            case 'todo':     renderTodo();     break;
            case 'reward':   renderReward();   break;
            case 'settings': renderSettings(); break;
        }
    }

    /* ===================================================
       오늘 패널
       =================================================== */
    function renderToday() {
        var now   = new Date();
        var label = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAY_FULL[now.getDay()];
        var el    = document.getElementById('todayDateLabel');
        if (el) el.textContent = label;

        var today = todayStr();
        var grid  = document.getElementById('childrenGrid');
        if (!grid) return;

        /* 아이 모드에서는 오늘 상단 추가 버튼 숨김 */
        var btnAddScheduleToday = document.getElementById('btnAddScheduleToday');
        var btnAddTodoToday     = document.getElementById('btnAddTodoToday');
        if (btnAddScheduleToday) btnAddScheduleToday.style.display = isAdmin() ? '' : 'none';
        if (btnAddTodoToday)     btnAddTodoToday.style.display     = isAdmin() ? '' : 'none';

        var html = '';
        var list = isKid() ? [activeChild()].filter(Boolean) : state.children.slice();
        list.forEach(function (child) {

            /* 오늘 일정 (반복 포함) */
            var sched = state.schedules.filter(function (s) {
                if (s.childId !== child.id) return false;
                if (s.isRepeat && s.repeatDays && s.repeatDays.length) {
                    var dow = new Date(today + 'T00:00:00').getDay();
                    return s.repeatDays.indexOf(dow) !== -1;
                }
                return s.date === today;
            }).sort(function (a, b) {
                return (a.time || '99:99').localeCompare(b.time || '99:99');
            });

            /* 오늘 할일 */
            var todos    = state.todos.filter(function (t) { return t.childId === child.id && t.date === today; });
            var doneCnt  = todos.filter(function (t) { return t.isDone; }).length;

            /* 포인트 합계 */
            var pts = state.rewards.filter(function (r) { return r.childId === child.id; })
                          .reduce(function (s, r) { return s + (r.points || 0); }, 0);

            var schedHtml = sched.length === 0
                ? '<p class="child-empty">일정 없음</p>'
                : sched.slice(0, 4).map(function (s) {
                    return '<div class="schedule-chip">'
                        + (s.time ? '<span class="chip-time">' + s.time.slice(0, 5) + '</span>' : '')
                        + '<span class="chip-title">' + (CAT_EMOJI[s.category] || '📌') + ' ' + esc(s.title) + '</span>'
                        + '</div>';
                }).join('')
                + (sched.length > 4 ? '<p class="chip-more">+' + (sched.length - 4) + '개 더</p>' : '');

            var todoHtml = todos.length === 0
                ? '<p class="child-empty">할일 없음</p>'
                : todos.slice(0, 4).map(function (t) {
                    return '<div class="todo-chip' + (t.isDone ? ' is-done' : '') + '">'
                        + '<button class="todo-check" data-todo="' + t.id + '" title="완료 토글">'
                        + (t.isDone ? '✅' : '⬜') + '</button>'
                        + '<span class="todo-chip-title">' + esc(t.title) + '</span>'
                        + '</div>';
                }).join('')
                + (todos.length > 4 ? '<p class="chip-more">+' + (todos.length - 4) + '개 더</p>' : '');

            html += '<div class="child-card" style="--card-color:' + child.color + ';--card-bg:' + child.colorBg + '">'
                + '<div class="child-card-header">'
                + '<span class="child-emoji">' + child.emoji + '</span>'
                + '<div style="flex:1;min-width:0">'
                + '<h3 class="child-name">' + esc(child.name) + '</h3>'
                + '<span class="child-points">⭐ ' + pts + '점</span>'
                + '</div>'
                + (isAdmin() ? '<button class="btn-add-sticker" data-child="' + child.id + '" title="스티커 주기">+⭐</button>' : '')
                + '</div>'
                + '<div class="child-card-body">'
                + '<div>'
                + '<p class="child-section-title">📅 오늘 일정</p>'
                + schedHtml
                + '</div>'
                + '<div>'
                + '<p class="child-section-title">✅ 할일 (' + doneCnt + '/' + todos.length + ')</p>'
                + todoHtml
                + '</div>'
                + '</div>'
                + '</div>';
        });

        grid.innerHTML = html;

        /* 할일 체크 */
        grid.querySelectorAll('.todo-check').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                toggleTodo(btn.dataset.todo);
            });
        });

        /* 스티커 주기 */
        grid.querySelectorAll('.btn-add-sticker').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.stopPropagation();
                openRewardModal(btn.dataset.child);
            });
        });
    }

    /* ===================================================
       일정 패널 — 주간 캘린더
       =================================================== */
    function renderSchedule() {
        var days = getWeekDays(state.weekOffset);

        /* 주 레이블 */
        var s = new Date(days[0] + 'T00:00:00');
        var e = new Date(days[6] + 'T00:00:00');
        var wl = document.getElementById('weekLabel');
        if (wl) wl.textContent = (s.getMonth() + 1) + '.' + s.getDate() + ' ~ ' + (e.getMonth() + 1) + '.' + e.getDate();

        /* 필터 바 */
        if (isAdmin()) {
            renderFilterBar('scheduleFilterBar', 'schedule');
        } else {
            var fb = document.getElementById('scheduleFilterBar');
            if (fb) fb.innerHTML = '';
        }

        /* 캘린더 그리드 */
        var grid  = document.getElementById('weekGrid');
        if (!grid) return;

        var today = todayStr();
        var html  = '';

        days.forEach(function (ds) {
            var d        = new Date(ds + 'T00:00:00');
            var isToday  = ds === today;
            var dow      = d.getDay();
            var isSat    = dow === 6;
            var isSun    = dow === 0;

            var sched = state.schedules.filter(function (s) {
                if (isKid()) {
                    if (s.childId !== state.activeChildId) return false;
                } else {
                    if (state.scheduleFilter !== 'all' && s.childId !== state.scheduleFilter) return false;
                }
                if (s.isRepeat && s.repeatDays && s.repeatDays.length) {
                    return s.repeatDays.indexOf(dow) !== -1;
                }
                return s.date === ds;
            }).sort(function (a, b) {
                return (a.time || '99:99').localeCompare(b.time || '99:99');
            });

            var cls = 'week-day'
                + (isToday ? ' is-today' : '')
                + (isSat ? ' is-saturday' : '')
                + (isSun ? ' is-sunday' : '');

            var evHtml = sched.map(function (s) {
                var child = getChild(s.childId);
                var col   = child ? child.color : '#6366F1';
                return '<div class="event-chip" style="--event-color:' + col + '" data-sid="' + s.id + '">'
                    + (s.time ? '<span class="event-time">' + s.time.slice(0, 5) + '</span>' : '')
                    + '<span class="event-title">' + esc(s.title) + '</span>'
                    + (isAdmin() ? '<button class="event-del" data-sid="' + s.id + '" title="삭제">×</button>' : '')
                    + '</div>';
            }).join('');

            html += '<div class="' + cls + '" data-date="' + ds + '">'
                + '<div class="day-header">'
                + '<span class="day-name">' + DAY_NAMES[dow] + '</span>'
                + '<span class="day-num' + (isToday ? ' is-today-badge' : '') + '">' + d.getDate() + '</span>'
                + '</div>'
                + '<div class="day-events">'
                + evHtml
                + (isAdmin() ? '<button class="btn-add-event" data-date="' + ds + '" title="일정 추가">+</button>' : '')
                + '</div>'
                + '</div>';
        });

        grid.innerHTML = html;

        /* 이벤트 바인딩 */
        if (isAdmin()) {
            grid.querySelectorAll('.btn-add-event').forEach(function (btn) {
                btn.addEventListener('click', function () { openScheduleModal(null, btn.dataset.date); });
            });
            grid.querySelectorAll('.event-del').forEach(function (btn) {
                btn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    if (confirm('이 일정을 삭제할까요?')) deleteSchedule(btn.dataset.sid);
                });
            });
        }
    }

    /* ===================================================
       할일 패널
       =================================================== */
    function renderTodo() {
        if (isAdmin()) {
            renderFilterBar('todoFilterBar', 'todo');
        } else {
            var tb = document.getElementById('todoFilterBar');
            if (tb) tb.innerHTML = '';
        }

        var wrap = document.getElementById('todoListWrap');
        if (!wrap) return;

        /* 필터 적용 */
        var today = todayStr();
        var list  = state.todos.filter(function (t) {
            if (isKid()) {
                if (t.childId !== state.activeChildId) return false;
            } else {
                if (state.todoFilter !== 'all' && t.childId !== state.todoFilter) return false;
            }
            if (state.todoDateFilter === 'today') return t.date === today;
            if (state.todoDateFilter === 'week')  return isThisWeek(t.date);
            return true;
        });

        list.sort(function (a, b) {
            if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
            return a.date.localeCompare(b.date);
        });

        if (list.length === 0) {
            wrap.innerHTML = '<div class="empty-state">'
                + '<span class="empty-icon">✅</span>'
                + '<p class="empty-title">할일이 없어요!</p>'
                + '<p class="empty-hint">+ 할일 추가를 눌러 시작하세요</p>'
                + '</div>';
            return;
        }

        var html = '';
        list.forEach(function (t) {
            var child   = getChild(t.childId);
            var color   = child ? child.color   : '#888';
            var colorBg = child ? child.colorBg : '#f0f0f0';

            var checkStyle = t.isDone
                ? 'background:' + color + ';border-color:' + color
                : 'border-color:' + color;
            var checkInner = t.isDone
                ? '<svg width="13" height="13" viewBox="0 0 13 13" fill="none">'
                  + '<polyline points="2,7 5,11 11,3" stroke="white" stroke-width="2.2" '
                  + 'stroke-linecap="round" stroke-linejoin="round"/></svg>'
                : '';

            html += '<div class="todo-item' + (t.isDone ? ' is-done' : '') + '" data-id="' + t.id + '">'
                + '<button class="todo-checkbox" data-todo="' + t.id + '" style="' + checkStyle + '">'
                + checkInner + '</button>'
                + '<div class="todo-content">'
                + '<span class="todo-title">' + esc(t.title) + '</span>'
                + '<div class="todo-meta">'
                + (child ? '<span class="todo-child-badge" style="background:' + colorBg + ';color:' + color + '">'
                    + child.emoji + ' ' + esc(child.name) + '</span>' : '')
                + '<span class="todo-date">' + formatDate(t.date) + '</span>'
                + (t.points > 1 ? '<span class="todo-points">+' + t.points + '⭐</span>' : '')
                + '</div>'
                + '</div>'
                + (isAdmin() ? '<button class="todo-delete" data-todo="' + t.id + '" title="삭제">🗑</button>' : '')
                + '</div>';
        });

        wrap.innerHTML = html;

        wrap.querySelectorAll('.todo-checkbox').forEach(function (btn) {
            btn.addEventListener('click', function () { toggleTodo(btn.dataset.todo); });
        });
        if (isAdmin()) {
            wrap.querySelectorAll('.todo-delete').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    if (confirm('이 할일을 삭제할까요?')) deleteTodo(btn.dataset.todo);
                });
            });
        }
    }

    /* ===================================================
       필터 바 렌더링 (일정/할일 공통)
       =================================================== */
    function renderFilterBar(barId, type) {
        var bar = document.getElementById(barId);
        if (!bar) return;

        var filterKey    = type === 'schedule' ? 'scheduleFilter' : 'todoFilter';
        var currentChild = state[filterKey];

        var html = '<button class="filter-btn' + (currentChild === 'all' ? ' is-active' : '') + '" data-child="all">전체</button>';
        state.children.forEach(function (c) {
            var active = currentChild === c.id;
            var style  = active ? 'background:' + c.colorBg + ';border-color:' + c.color + ';color:' + c.color : '';
            html += '<button class="filter-btn' + (active ? ' is-active' : '') + '" data-child="' + c.id + '" style="' + style + '">'
                + c.emoji + ' ' + esc(c.name) + '</button>';
        });

        /* 할일일 때 날짜 필터 추가 */
        if (type === 'todo') {
            html += '<span class="filter-divider" aria-hidden="true"></span>';
            ['today', 'week', 'all'].forEach(function (df) {
                var label = { today: '오늘', week: '이번주', all: '전체' }[df];
                html += '<button class="filter-btn' + (state.todoDateFilter === df ? ' is-active' : '') + '" data-date="' + df + '">' + label + '</button>';
            });
        }

        bar.innerHTML = html;

        /* 클릭 이벤트 */
        bar.querySelectorAll('[data-child]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state[filterKey] = btn.dataset.child;
                renderPanel(state.panel);
            });
        });
        if (type === 'todo') {
            bar.querySelectorAll('[data-date]').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    state.todoDateFilter = btn.dataset.date;
                    renderTodo();
                });
            });
        }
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
            var filled       = mod10 === 0 && total > 0 ? 10 : mod10;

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
        var container = document.getElementById('childrenSettings');
        if (!container) return;

        var html = '';
        state.children.forEach(function (child) {
            html += '<div class="settings-child-row" data-cid="' + child.id + '">'
                + '<div class="emoji-wrap">'
                + '<span class="settings-label">이모지</span>'
                + '<input type="text" class="emoji-input" data-field="emoji" value="' + esc(child.emoji) + '" maxlength="2" placeholder="🦁">'
                + '</div>'
                + '<div class="name-wrap">'
                + '<span class="settings-label">이름</span>'
                + '<input type="text" class="settings-input" data-field="name" value="' + esc(child.name) + '" maxlength="10" placeholder="이름">'
                + '</div>'
                + '<div class="color-wrap">'
                + '<span class="settings-label">색상</span>'
                + '<input type="color" class="color-input" data-field="color" value="' + child.color + '">'
                + '</div>'
                + '<button class="btn-save-child" data-cid="' + child.id + '">저장</button>'
                + '</div>';
        });

        container.innerHTML = html;

        container.querySelectorAll('.btn-save-child').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var cid  = btn.dataset.cid;
                var row  = container.querySelector('[data-cid="' + cid + '"]');
                if (!row) return;

                var emoji = (row.querySelector('[data-field="emoji"]').value.trim() || '😊').slice(0, 2);
                var name  = row.querySelector('[data-field="name"]').value.trim()  || '아이';
                var color = row.querySelector('[data-field="color"]').value;

                /* hex → rgba */
                var r = parseInt(color.slice(1, 3), 16);
                var g = parseInt(color.slice(3, 5), 16);
                var b = parseInt(color.slice(5, 7), 16);
                var bg = 'rgba(' + r + ',' + g + ',' + b + ',0.10)';

                var child = getChild(cid);
                if (child) {
                    child.emoji    = emoji;
                    child.name     = name;
                    child.color    = color;
                    child.colorBg  = bg;
                    save(STORAGE.CHILDREN, state.children);
                    showToast(name + ' 프로필을 저장했어요!');
                }
            });
        });
    }

    /* ===================================================
       할일 토글
       =================================================== */
    function toggleTodo(id) {
        var todo = null;
        for (var i = 0; i < state.todos.length; i++) {
            if (state.todos[i].id === id) { todo = state.todos[i]; break; }
        }
        if (!todo) return;

        var wasDone = todo.isDone;
        todo.isDone = !todo.isDone;
        todo.doneAt = todo.isDone ? new Date().toISOString() : null;
        save(STORAGE.TODOS, state.todos);

        /* 완료 시 스티커 자동 지급 */
        if (!wasDone && todo.isDone && todo.points) {
            var reward = {
                id:        genId(),
                childId:   todo.childId,
                points:    todo.points,
                note:      '할일 완료: ' + todo.title,
                date:      todayStr(),
                createdAt: new Date().toISOString(),
            };
            state.rewards.push(reward);
            save(STORAGE.REWARDS, state.rewards);
            var child = getChild(todo.childId);
            if (child) showToast(child.emoji + ' ' + child.name + '에게 +' + todo.points + '⭐ 지급!');
        }

        renderPanel(state.panel);
    }

    function deleteSchedule(id) {
        if (!mustAdmin('일정 삭제')) return;
        state.schedules = state.schedules.filter(function (s) { return s.id !== id; });
        save(STORAGE.SCHEDULES, state.schedules);
        renderSchedule();
        showToast('일정을 삭제했어요');
    }

    function deleteTodo(id) {
        if (!mustAdmin('할일 삭제')) return;
        state.todos = state.todos.filter(function (t) { return t.id !== id; });
        save(STORAGE.TODOS, state.todos);
        renderTodo();
        showToast('할일을 삭제했어요');
    }

    /* ===================================================
       모달 열기 헬퍼
       =================================================== */
    function buildChildSelector(containerId, defaultChild) {
        var container = document.getElementById(containerId);
        if (!container) return;

        var html = '';
        state.children.forEach(function (c) {
            var sel = (!defaultChild && state.children.indexOf(c) === 0) || defaultChild === c.id;
            html += '<button type="button" class="child-select-btn' + (sel ? ' is-selected' : '') + '"'
                + ' data-child="' + c.id + '"'
                + ' style="--btn-color:' + c.color + ';--btn-bg:' + c.colorBg + '">'
                + c.emoji + ' ' + esc(c.name) + '</button>';
        });
        container.innerHTML = html;

        container.querySelectorAll('.child-select-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                container.querySelectorAll('.child-select-btn').forEach(function (b) { b.classList.remove('is-selected'); });
                btn.classList.add('is-selected');
            });
        });
    }

    function openScheduleModal(scheduleId, defaultDate) {
        if (!mustAdmin('일정 추가')) return;
        buildChildSelector('scheduleChildSelector', null);

        var di = document.getElementById('scheduleDate');
        var ti = document.getElementById('scheduleTitle');
        var tm = document.getElementById('scheduleTime');
        var rp = document.getElementById('scheduleRepeat');

        if (di) di.value = defaultDate || todayStr();
        if (ti) ti.value = '';
        if (tm) tm.value = '';
        if (rp) { rp.checked = false; document.getElementById('repeatDaysGroup').style.display = 'none'; }

        /* 요일 버튼 초기화 */
        document.querySelectorAll('.day-btn').forEach(function (b) { b.classList.remove('is-selected'); });

        openModal('modalSchedule');
        if (ti) setTimeout(function () { ti.focus(); }, 100);
    }

    function openTodoModal(defaultChild) {
        if (!mustAdmin('할일 추가')) return;
        buildChildSelector('todoChildSelector', defaultChild || null);

        var ti = document.getElementById('todoTitle');
        var di = document.getElementById('todoDate');
        var pi = document.getElementById('todoPoints');

        if (ti) ti.value = '';
        if (di) di.value = todayStr();
        if (pi) pi.value = '1';

        openModal('modalTodo');
        if (ti) setTimeout(function () { ti.focus(); }, 100);
    }

    function openRewardModal(childId) {
        if (!mustAdmin('스티커 주기')) return;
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

        /* 게이트: 관리자 모드 버튼 */
        document.getElementById('btnOpenAdminPin')?.addEventListener('click', function () {
            var err = document.getElementById('adminPinError');
            if (err) err.textContent = '';
            var input = document.getElementById('adminPinInput');
            if (input) input.value = '';
            openModal('modalAdminPin');
            if (input) setTimeout(function () { input.focus(); }, 80);
        });

        /* 관리자 PIN 제출 */
        document.getElementById('formAdminPin')?.addEventListener('submit', function (e) {
            e.preventDefault();
            var input = document.getElementById('adminPinInput');
            var err = document.getElementById('adminPinError');
            var v = input ? String(input.value || '').trim() : '';
            if (v !== ADMIN_PIN) {
                if (err) err.textContent = 'PIN이 올바르지 않아요.';
                if (input) input.focus();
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

        /* 모달 닫기 */
        document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
            btn.addEventListener('click', function () { closeModal(btn.dataset.closeModal); });
        });

        /* 모달 오버레이 클릭 */
        document.querySelectorAll('.modal-overlay').forEach(function (ov) {
            ov.addEventListener('click', function (e) {
                if (e.target === ov) ov.hidden = true;
            });
        });

        /* ESC 키 */
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-overlay:not([hidden])').forEach(function (ov) {
                    ov.hidden = true;
                });
            }
        });

        /* 일정 추가 버튼들 */
        document.getElementById('btnAddSchedule')?.addEventListener('click', function () { openScheduleModal(); });
        document.getElementById('btnAddScheduleToday')?.addEventListener('click', function () { openScheduleModal(); });

        /* 할일 추가 버튼들 */
        document.getElementById('btnAddTodo')?.addEventListener('click', function () { openTodoModal(); });
        document.getElementById('btnAddTodoToday')?.addEventListener('click', function () { openTodoModal(); });

        /* 주간 이동 */
        document.getElementById('btnPrevWeek')?.addEventListener('click', function () {
            state.weekOffset--;
            renderSchedule();
        });
        document.getElementById('btnNextWeek')?.addEventListener('click', function () {
            state.weekOffset++;
            renderSchedule();
        });

        /* 일정 폼 제출 */
        document.getElementById('formSchedule')?.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!mustAdmin('일정 추가')) return;

            var childBtn = document.querySelector('#scheduleChildSelector .child-select-btn.is-selected');
            if (!childBtn) { showToast('아이를 선택해주세요'); return; }

            var title = document.getElementById('scheduleTitle').value.trim();
            if (!title) { showToast('일정 이름을 입력해주세요'); return; }

            var date     = document.getElementById('scheduleDate').value;
            var time     = document.getElementById('scheduleTime').value;
            var category = document.getElementById('scheduleCategory').value;
            var isRepeat = document.getElementById('scheduleRepeat').checked;

            var repeatDays = [];
            if (isRepeat) {
                document.querySelectorAll('.day-btn.is-selected').forEach(function (b) {
                    repeatDays.push(parseInt(b.dataset.day, 10));
                });
                if (repeatDays.length === 0) { showToast('반복 요일을 선택해주세요'); return; }
            }

            state.schedules.push({
                id: genId(), childId: childBtn.dataset.child,
                title: title, date: date, time: time, category: category,
                isRepeat: isRepeat, repeatDays: repeatDays,
                createdAt: new Date().toISOString(),
            });
            save(STORAGE.SCHEDULES, state.schedules);
            closeModal('modalSchedule');
            showToast('일정을 추가했어요! 📅');
            renderPanel(state.panel);
        });

        /* 할일 폼 제출 */
        document.getElementById('formTodo')?.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!mustAdmin('할일 추가')) return;

            var childBtn = document.querySelector('#todoChildSelector .child-select-btn.is-selected');
            if (!childBtn) { showToast('아이를 선택해주세요'); return; }

            var title = document.getElementById('todoTitle').value.trim();
            if (!title) { showToast('할일 내용을 입력해주세요'); return; }

            state.todos.push({
                id: genId(), childId: childBtn.dataset.child,
                title: title, date: document.getElementById('todoDate').value,
                points: parseInt(document.getElementById('todoPoints').value, 10) || 1,
                isDone: false, doneAt: null, createdAt: new Date().toISOString(),
            });
            save(STORAGE.TODOS, state.todos);
            closeModal('modalTodo');
            showToast('할일을 추가했어요! ✅');
            renderPanel(state.panel);
        });

        /* 스티커 폼 제출 */
        document.getElementById('formReward')?.addEventListener('submit', function (e) {
            e.preventDefault();
            if (!mustAdmin('스티커 주기')) return;

            var childId = document.getElementById('rewardChildId').value;
            var note    = document.getElementById('rewardNote').value.trim();
            var points  = parseInt(document.getElementById('rewardPoints').value, 10) || 1;

            state.rewards.push({
                id: genId(), childId: childId,
                points: points, note: note || '스티커 획득!',
                date: todayStr(), createdAt: new Date().toISOString(),
            });
            save(STORAGE.REWARDS, state.rewards);
            closeModal('modalReward');

            var child = getChild(childId);
            showToast((child ? child.emoji + ' ' + child.name : '아이') + '에게 +' + points + '⭐ 주었어요!');
            renderPanel(state.panel);
        });

        /* 반복 체크박스 */
        document.getElementById('scheduleRepeat')?.addEventListener('change', function (e) {
            document.getElementById('repeatDaysGroup').style.display = e.target.checked ? 'block' : 'none';
        });

        /* 요일 버튼 토글 */
        document.querySelectorAll('.day-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { btn.classList.toggle('is-selected'); });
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
            [STORAGE.SCHEDULES, STORAGE.TODOS, STORAGE.REWARDS].forEach(function (k) {
                localStorage.removeItem(k);
            });
            state.schedules = [];
            state.todos     = [];
            state.rewards   = [];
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
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    /* ===================================================
       초기화
       =================================================== */
    function init() {
        loadData();

        /* 사이드바 날짜 */
        var now = new Date();
        var sd  = document.getElementById('sidebarDate');
        if (sd) {
            sd.textContent = now.getFullYear() + '.'
                + String(now.getMonth() + 1).padStart(2, '0') + '.'
                + String(now.getDate()).padStart(2, '0');
        }

        bindEvents();

        var p = readProfile();
        if (p && p.mode === 'admin') {
            state.mode = 'admin';
            applyModeUI();
            hideGate();
            switchPanel('today');
            return;
        }
        if (p && p.mode === 'kid' && p.childId) {
            state.mode = 'kid';
            state.activeChildId = p.childId;
            state.scheduleFilter = p.childId;
            state.todoFilter = p.childId;
            applyModeUI();
            hideGate();
            switchPanel('today');
            return;
        }

        /* 최초 진입: 게이트 표시 */
        state.mode = 'none';
        applyModeUI();
        showGate();
    }

    document.addEventListener('DOMContentLoaded', init);

})();
