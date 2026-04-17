/* ============================================================
   Wish Architect - Application Logic (app.js)
   ============================================================
   セクション構成:
   1. 定数・初期状態
   2. 履歴管理 (Undo/Redo) & ストレージ保存
   3. ユーティリティ関数
   4. メイン描画 (render)
   5. アイテム操作 (追加・削除・選択・編集)
   6. カテゴリ操作
   7. シミュレーター
   8. 分析・チャート更新
   9. モーダル操作
   10. データ入出力 (JSON / CSV)
   11. ダークモード
   12. キーボードナビゲーション
   13. レスポンシブ / モバイルメニュー
   14. 初期化
   ============================================================ */

/* ==========================================================
   1. 定数・初期状態
   ========================================================== */

/** カラーパレット: カテゴリに割り当てる色の候補 */
const PRESET_COLORS = [
    "#ff4757", "#ff6348", "#ffa502", "#eccc68",
    "#2ed573", "#7bed9f", "#1e90ff", "#70a1ff",
    "#5352ed", "#3742fa", "#9b59b6", "#ff6b81",
    "#a4b0be", "#747d8c", "#2f3542", "#1e272e"
];

/** Undo履歴の最大保持数 */
const MAX_HISTORY = 50;

/** 未分類カテゴリの名前 */
const UNCATEGORIZED = "未分類";

/** モバイルブレークポイント */
const MOBILE_BREAKPOINT = 768;

/**
 * アプリケーションの全状態を保持するオブジェクト
 * LocalStorageから復元し、なければデフォルト値を使う
 */
let state = {
    categories: JSON.parse(localStorage.getItem('tm_cats')) || [{ name: "Gadgets", color: "#1e90ff" }],
    items: JSON.parse(localStorage.getItem('tm_items')) || [],
    selectedColor: PRESET_COLORS[0],
    sortMode: 'date',
    sortAsc: false,
    simBudget: parseInt(localStorage.getItem('tm_budget')) || 300000,
    lastCategory: localStorage.getItem('tm_lastcat') || "Gadgets",
    viewMode: localStorage.getItem('tm_viewmode') || 'md',
    showArchived: JSON.parse(localStorage.getItem('tm_showarchived')) || false,
    darkMode: JSON.parse(localStorage.getItem('tm_darkmode')) || false,
    monthlyIncome: parseInt(localStorage.getItem('tm_monthly')) || 0,
    lastSaveTime: parseInt(localStorage.getItem('tm_lastsave')) || Date.now()
};

/** Undo/Redo 履歴スタック */
let history = { undo: [], redo: [] };

/** 現在編集中のアイテムID */
let editingId = null;

/** Chart.js のインスタンス */
let myChart = null;

/** 編集モーダル内の一時的な優先度値 */
let editPriority = 0;

/** 編集モーダル内の一時的な値下がりフラグ */
let editPriceAlert = false;

/** 最終保存時刻の表示更新タイマーID */
let saveTimerInterval = null;


/* ==========================================================
   2. 履歴管理 (Undo/Redo) & ストレージ保存
   ========================================================== */

/** 現在のstateをUndo履歴に保存する（変更操作の直前に呼ぶ） */
function commit() {
    history.undo.push(JSON.stringify(state));
    history.redo = [];
    if (history.undo.length > MAX_HISTORY) {
        history.undo.shift();
    }
}

/** 直前の操作を取り消す */
function undo() {
    if (history.undo.length > 0) {
        history.redo.push(JSON.stringify(state));
        state = JSON.parse(history.undo.pop());
        render(true);
    }
}

/** 取り消した操作をやり直す */
function redo() {
    if (history.redo.length > 0) {
        history.undo.push(JSON.stringify(state));
        state = JSON.parse(history.redo.pop());
        render(true);
    }
}

/** LocalStorageにデータを永続化する */
function save() {
    try {
        localStorage.setItem('tm_items', JSON.stringify(state.items));
        localStorage.setItem('tm_cats', JSON.stringify(state.categories));
        localStorage.setItem('tm_lastcat', state.lastCategory);
        localStorage.setItem('tm_budget', state.simBudget);
        localStorage.setItem('tm_viewmode', state.viewMode);
        localStorage.setItem('tm_showarchived', JSON.stringify(state.showArchived));
        localStorage.setItem('tm_darkmode', JSON.stringify(state.darkMode));
        localStorage.setItem('tm_monthly', state.monthlyIncome);

        // 最終保存タイムスタンプを更新
        state.lastSaveTime = Date.now();
        localStorage.setItem('tm_lastsave', state.lastSaveTime);
    } catch (e) {
        console.warn('localStorage save failed:', e);
    }
}


/* ==========================================================
   3. ユーティリティ関数
   ========================================================== */

/** 現在モバイル幅かどうかを判定する */
function isMobile() {
    return window.innerWidth <= MOBILE_BREAKPOINT;
}

/** サイドパネルの開閉を切り替える */
function togglePanel(id) {
    const el = document.getElementById(id);
    const trigger = document.getElementById(id === 'leftPanel' ? 'leftTrigger' : 'rightTrigger');
    const overlay = document.getElementById('panelOverlay');

    const isCollapsing = !el.classList.contains('collapsed');
    el.classList.toggle('collapsed');

    if (trigger) {
        trigger.classList.toggle('hidden', !el.classList.contains('collapsed'));
    }

    // モバイル時: オーバーレイの制御
    if (isMobile()) {
        if (!isCollapsing) {
            // パネルを開く → もう一方のパネルを閉じる
            const otherId = id === 'leftPanel' ? 'rightPanel' : 'leftPanel';
            const otherEl = document.getElementById(otherId);
            if (!otherEl.classList.contains('collapsed')) {
                otherEl.classList.add('collapsed');
                const otherTrigger = document.getElementById(otherId === 'leftPanel' ? 'leftTrigger' : 'rightTrigger');
                if (otherTrigger) otherTrigger.classList.remove('hidden');
            }
            overlay.classList.add('active');
        } else {
            overlay.classList.remove('active');
        }
    }
}

/** オーバーレイをタップした時、開いているパネルを閉じる */
function closePanelOverlay() {
    const overlay = document.getElementById('panelOverlay');
    overlay.classList.remove('active');

    const leftPanel = document.getElementById('leftPanel');
    const rightPanel = document.getElementById('rightPanel');

    if (!leftPanel.classList.contains('collapsed')) {
        leftPanel.classList.add('collapsed');
        document.getElementById('leftTrigger').classList.remove('hidden');
    }
    if (!rightPanel.classList.contains('collapsed')) {
        rightPanel.classList.add('collapsed');
        document.getElementById('rightTrigger').classList.remove('hidden');
    }
}

/** 数値入力フィールドの値を指定量だけ増減する */
function adjValue(id, amt) {
    const el = document.getElementById(id);
    el.value = Math.max(0, (parseInt(el.value) || 0) + amt);
}

/** まだ使われていない色をパレットから取得する */
function getNextUniqueColor() {
    const used = state.categories.map(c => c.color.toLowerCase());
    const available = PRESET_COLORS.filter(c => !used.includes(c.toLowerCase()));
    return available.length > 0
        ? available[0]
        : PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)];
}

/** ソートモードを変更する（同じモードならASC/DESC切替） */
function changeSort(mode) {
    if (state.sortMode === mode) {
        state.sortAsc = !state.sortAsc;
    } else {
        state.sortMode = mode;
        state.sortAsc = false;
    }
    render();
}

/** ビューモードを変更する（sm / md / lg） */
function setViewMode(mode) {
    state.viewMode = mode;
    render();
}

/** アーカイブ（購入済み）表示のオン/オフを切り替える */
function toggleShowArchived() {
    state.showArchived = !state.showArchived;
    render();
}

/**
 * 優先度の★HTMLを生成する（カード表示用）
 * @param {number} priority - 0〜5 の優先度
 * @param {string} itemId - アイテムのID（クリックイベント用）
 * @returns {string} HTML文字列
 */
function renderPriorityStars(priority, itemId) {
    let html = '<div class="priority-stars" onclick="event.stopPropagation()">';
    for (let i = 1; i <= 5; i++) {
        html += `<span class="priority-star ${i <= priority ? 'active' : ''}" onclick="commit(); updateItemField('${itemId}', 'priority', ${i === priority ? 0 : i})">★</span>`;
    }
    html += '</div>';
    return html;
}

/**
 * 編集モーダル内の優先度★UIを更新する
 * @param {number} priority - 現在の優先度
 */
function renderEditPriorityStars(priority) {
    editPriority = priority;
    const container = document.getElementById('editPriorityStars');
    let html = '';
    for (let i = 1; i <= 5; i++) {
        html += `<span class="priority-star ${i <= priority ? 'active' : ''}" onclick="renderEditPriorityStars(${i === priority ? 0 : i})">★</span>`;
    }
    container.innerHTML = html;
}

/** 編集モーダル内の値下がりフラグを切り替える */
function toggleEditPriceAlert() {
    editPriceAlert = !editPriceAlert;
    updateEditPriceAlertBtn();
}

/** 編集モーダルの値下がりフラグボタンの見た目を更新する */
function updateEditPriceAlertBtn() {
    const btn = document.getElementById('editPriceAlertBtn');
    if (editPriceAlert) {
        btn.textContent = '🔔 ON';
        btn.className = 'px-4 py-2 rounded-xl text-xs font-black transition border bg-amber-50 text-amber-600 border-amber-200';
    } else {
        btn.textContent = '🔕 OFF';
        btn.className = 'px-4 py-2 rounded-xl text-xs font-black transition border bg-slate-50 text-slate-400 border-slate-200';
    }
}

/** 「最終保存: ◯分前」の表示を更新する */
function updateSaveTimeDisplay() {
    const el = document.getElementById('lastSaveTime');
    if (!el) return;

    const diff = Date.now() - (state.lastSaveTime || Date.now());
    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (seconds < 10) {
        el.textContent = 'たった今保存しました';
    } else if (seconds < 60) {
        el.textContent = `${seconds}秒前に保存`;
    } else if (minutes < 60) {
        el.textContent = `${minutes}分前に保存`;
    } else {
        el.textContent = `${hours}時間前に保存`;
    }
}


/* ==========================================================
   4. メイン描画 (render)
   ========================================================== */

/**
 * stateに基づいて画面全体を再描画する
 * @param {boolean} isFromHistory - Undo/Redo由来の呼び出しかどうか
 */
function render(isFromHistory = false) {
    if (!isFromHistory) {
        save();
    }

    // --- ダークモードの適用 ---
    document.body.classList.toggle('dark', state.darkMode);
    const darkBtn = document.getElementById('darkModeBtn');
    if (darkBtn) {
        darkBtn.innerHTML = state.darkMode
            ? '<i class="ri-sun-fill text-xl"></i>'
            : '<i class="ri-moon-fill text-xl"></i>';
    }

    // --- ソートボタンのアクティブ状態を更新 ---
    const sortModes = ['date', 'price', 'category', 'priority'];
    sortModes.forEach(m => {
        const btn = document.getElementById('sort' + m.charAt(0).toUpperCase() + m.slice(1));
        if (!btn) return;
        const active = state.sortMode === m;
        btn.className = `px-5 py-2 text-[10px] font-black uppercase rounded-xl transition ${active ? 'bg-slate-900 text-white shadow-sm' : 'text-slate-500 hover:bg-white'}`;
        const arrow = active ? (state.sortAsc ? ' <i class="ri-arrow-up-s-line"></i>' : ' <i class="ri-arrow-down-s-line"></i>') : '';
        btn.innerHTML = m + arrow;
    });

    // --- ビューモードボタンのアクティブ状態を更新 ---
    ['sm', 'md', 'lg'].forEach(m => {
        const btn = document.getElementById('view' + m.charAt(0).toUpperCase() + m.slice(1));
        if (!btn) return;
        const active = state.viewMode === m;
        btn.className = `px-3 py-2 text-[10px] font-black rounded-lg transition ${active ? 'text-white bg-slate-900' : 'text-slate-500 bg-white hover:bg-slate-200'}`;
    });

    // --- アーカイブトグルボタンの状態更新 ---
    const archBtn = document.getElementById('archiveToggleBtn');
    if (archBtn) {
        archBtn.className = state.showArchived
            ? 'archive-btn-active text-[10px] font-black text-white transition bg-emerald-500 px-4 py-2 rounded-xl border border-emerald-600'
            : 'archive-btn-inactive text-[10px] font-black text-emerald-600 hover:text-emerald-700 transition bg-emerald-50 px-4 py-2 rounded-xl border border-emerald-100';
    }

    // --- カテゴリ選択肢の更新（左パネル） ---
    const catOpts = state.categories.map(c =>
        `<option value="${c.name}" ${c.name === state.lastCategory ? 'selected' : ''}>${c.name}</option>`
    ).join('') + `<option value="${UNCATEGORIZED}">${UNCATEGORIZED}</option>`;
    document.getElementById('itemCatSelect').innerHTML = catOpts;

    // --- フィルターカテゴリの更新（メインヘッダー） ---
    const filterCatVal = document.getElementById('filterCategory').value || 'ALL';
    const filterCatHtml = `<option value="ALL">ALL CATEGORIES</option>` +
        state.categories.map(c => `<option value="${c.name}">${c.name}</option>`).join('') +
        `<option value="${UNCATEGORIZED}">${UNCATEGORIZED}</option>`;
    document.getElementById('filterCategory').innerHTML = filterCatHtml;
    document.getElementById('filterCategory').value = filterCatVal;

    // --- モバイルフィルターカテゴリの同期 ---
    const mobileFilterCat = document.getElementById('mobileFilterCategory');
    if (mobileFilterCat) {
        mobileFilterCat.innerHTML = filterCatHtml;
        mobileFilterCat.value = filterCatVal;
    }

    // --- シミュレーター予算入力の復元（フォーカス中は上書きしない） ---
    const simBudgetEl = document.getElementById('simBudgetInput');
    if (simBudgetEl && document.activeElement !== simBudgetEl) {
        simBudgetEl.value = state.simBudget || 0;
    }

    // --- カラーピッカーの描画 ---
    const pickerHtml = `
        <div class="cursor-pointer w-8 h-8 rounded-xl shadow-sm border-2 border-white" style="background:${state.selectedColor}"></div>
        <div class="color-grid">${PRESET_COLORS.map(c =>
        `<div class="color-tile" style="background:${c};" onclick="state.selectedColor='${c}'; render(true);"></div>`
    ).join('')}</div>
    `;
    document.getElementById('mainPicker').innerHTML = pickerHtml;
    document.getElementById('editPicker').innerHTML = pickerHtml;

    // --- カテゴリリスト（左パネル）の描画 ---
    document.getElementById('categoryList').innerHTML = state.categories.map((c, i) => `
        <div class="flex items-center gap-4 p-4 hover:bg-white rounded-2xl group transition border border-transparent hover:border-slate-200 shadow-sm bg-white/50">
            <div class="color-picker-container relative">
                <div class="w-4 h-4 rounded-full cursor-pointer shadow-sm border border-slate-200" style="background:${c.color}"></div>
                <div class="color-grid">${PRESET_COLORS.map(color =>
        `<div class="color-tile" style="background:${color};" onclick="commit(); updateCategory(${i}, 'color', '${color}')"></div>`
    ).join('')}</div>
            </div>
            <input class="bg-transparent border-none outline-none text-xs font-black flex-1 text-slate-700" value="${c.name}" onblur="commit(); updateCategory(${i}, 'name', this.value)">
            <button onclick="commit(); removeCategory(${i})" class="text-slate-300 opacity-0 group-hover:opacity-100 hover:text-red-500 transition px-1"><i class="ri-close-circle-fill text-xl"></i></button>
        </div>`).join('');

    // --- フィルタリング & ソート処理 ---
    let items = [...state.items];

    // 検索フィルター（インクリメンタルサーチ）
    const searchQuery = (document.getElementById('searchQuery').value || '').toLowerCase().trim();
    if (searchQuery) {
        items = items.filter(i => i.name.toLowerCase().includes(searchQuery));
    }

    // カテゴリフィルター
    const fCat = document.getElementById('filterCategory').value;
    if (fCat !== 'ALL') {
        items = items.filter(i => i.category === fCat);
    }

    // 価格範囲フィルター
    const fMin = parseInt(document.getElementById('filterPriceMin').value) || 0;
    const fMax = parseInt(document.getElementById('filterPriceMax').value) || Infinity;
    items = items.filter(i => i.price >= fMin && i.price <= fMax);

    // アーカイブ（購入済み）フィルター
    if (!state.showArchived) {
        items = items.filter(i => !i.purchased);
    }

    // ソート処理
    switch (state.sortMode) {
        case 'price':
            items.sort((a, b) => state.sortAsc ? a.price - b.price : b.price - a.price);
            break;
        case 'category':
            items.sort((a, b) => {
                if (a.category !== b.category) {
                    return state.sortAsc ? (a.category > b.category ? 1 : -1) : (a.category < b.category ? 1 : -1);
                }
                return a.price - b.price; // カテゴリ内は必ず安い順
            });
            break;
        case 'priority':
            items.sort((a, b) => {
                const pa = a.priority || 0;
                const pb = b.priority || 0;
                return state.sortAsc ? pa - pb : pb - pa;
            });
            break;
        default: // 'date'
            items.sort((a, b) => state.sortAsc ? a.id - b.id : b.id - a.id);
    }

    // --- グリッドの列数をビューモードに応じて変更 ---
    const grid = document.getElementById('wishlistGrid');
    grid.className = 'grid gap-6 auto-rows-max';
    if (!isMobile()) {
        switch (state.viewMode) {
            case 'sm':
                grid.classList.add('grid-cols-2', 'md:grid-cols-3', 'lg:grid-cols-5', 'view-sm');
                break;
            case 'lg':
                grid.classList.add('grid-cols-1', 'lg:grid-cols-2', 'view-lg');
                break;
            default: // 'md'
                grid.classList.add('grid-cols-1', 'md:grid-cols-2', 'lg:grid-cols-3');
                break;
        }
    } else {
        grid.classList.add('grid-cols-1');
    }

    // --- グリッドへの描画 ---
    const empty = document.getElementById('emptyState');

    if (items.length === 0) {
        grid.innerHTML = '';
        empty.classList.remove('hidden');
    } else {
        empty.classList.add('hidden');
        grid.innerHTML = items.map(item => {
            const cat = state.categories.find(c => c.name === item.category) || { color: '#cbd5e1', name: UNCATEGORIZED };
            const priority = item.priority || 0;

            // 画像表示
            const imgHtml = item.image
                ? `<div class="w-full card-image h-40 overflow-hidden border-b border-slate-100"><img src="${item.image}" class="w-full h-full object-cover" onerror="this.parentElement.style.display='none'"></div>`
                : '';

            // アイコン行（リンク・メモ・値下がりフラグ）
            const iconsHtml = `
                <div class="flex gap-2 items-center text-slate-400 mt-2 text-lg flex-wrap">
                    ${item.url ? `<a href="${item.url}" target="_blank" onclick="event.stopPropagation()" class="hover:text-blue-500 transition"><i class="ri-external-link-line"></i></a>` : ''}
                    ${item.memo ? `<button onclick="event.stopPropagation(); alert(${JSON.stringify(item.memo)})" class="hover:text-amber-500 transition"><i class="ri-sticky-note-line"></i></button>` : ''}
                    ${item.priceAlert ? '<span class="price-alert-badge"><i class="ri-notification-3-line"></i> ALERT</span>' : ''}
                </div>`;

            // 購入済みバッジ
            const purchasedBadge = item.purchased ? '<div class="purchased-badge">PURCHASED</div>' : '';

            // 購入済みボタン
            const purchaseBtn = `<button onclick="event.stopPropagation(); togglePurchased('${item.id}')" class="w-9 h-9 rounded-xl flex items-center justify-center transition backdrop-blur-md ${item.purchased ? 'bg-emerald-400 text-white shadow-lg' : 'bg-white/80 text-slate-400 hover:bg-white hover:text-emerald-600 shadow-sm'}" title="購入済みにする"><i class="ri-shopping-bag-3-${item.purchased ? 'fill' : 'line'} text-base"></i></button>`;

            return `
                <div class="item-card rounded-[2rem] overflow-hidden relative flex flex-col ${item.selected ? 'selected' : ''} ${item.purchased ? 'purchased' : ''}" onclick="toggleItem('${item.id}')" data-item-id="${item.id}">

                    ${purchasedBadge}

                    <div class="absolute top-4 right-4 z-10 flex gap-2" onclick="event.stopPropagation()">
                        ${purchaseBtn}
                        <button onclick="toggleLock('${item.id}')" class="w-9 h-9 rounded-xl flex items-center justify-center transition backdrop-blur-md ${item.locked ? 'bg-amber-400 text-white shadow-lg' : 'bg-white/80 text-slate-400 hover:bg-white hover:text-slate-900 shadow-sm'}">
                            <i class="${item.locked ? 'ri-lock-fill' : 'ri-lock-unlock-line'} text-base"></i>
                        </button>
                        <button onclick="openEdit('${item.id}')" class="w-9 h-9 rounded-xl bg-white/80 text-slate-400 hover:bg-white hover:text-slate-900 flex items-center justify-center transition shadow-sm backdrop-blur-md">
                            <i class="ri-edit-2-line text-base"></i>
                        </button>
                    </div>

                    <div class="absolute top-4 left-4 z-10" onclick="event.stopPropagation()">
                        <button onclick="toggleItem('${item.id}')" class="w-7 h-7 rounded-full border-2 flex items-center justify-center backdrop-blur-md transition ${item.selected ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white/70 border-white text-transparent shadow-sm'}">
                            <i class="ri-check-line font-bold text-xs"></i>
                        </button>
                    </div>

                    ${imgHtml}

                    <div class="card-body p-5 flex-1 flex flex-col pt-12">
                        <div onclick="event.stopPropagation()">
                            <select class="text-[9px] font-black uppercase tracking-widest bg-transparent outline-none cursor-pointer px-2 py-1 rounded-lg mb-2" style="color:${cat.color}; background:${cat.color}15" onchange="commit(); updateItemField('${item.id}', 'category', this.value)">
                                ${state.categories.map(c => `<option value="${c.name}" ${c.name === item.category ? 'selected' : ''}>${c.name}</option>`).join('')}
                                <option value="${UNCATEGORIZED}" ${item.category === UNCATEGORIZED ? 'selected' : ''}>${UNCATEGORIZED}</option>
                            </select>
                            <div class="card-name-wrapper">
                                <input class="editable-input card-name-text text-base font-black text-slate-900 mb-1 w-full" value="${item.name.replace(/"/g, '&quot;')}" onblur="commit(); updateItemField('${item.id}', 'name', this.value)" title="${item.name.replace(/"/g, '&quot;')}">
                                <span class="card-name-tooltip">${item.name.replace(/</g, '&lt;')}</span>
                            </div>
                            ${priority > 0 ? renderPriorityStars(priority, item.id) : ''}
                        </div>

                        <div class="mt-auto flex items-end justify-between" onclick="event.stopPropagation()">
                            <div>
                                ${iconsHtml}
                                <div class="flex items-baseline text-slate-900 mt-2">
                                    <span class="text-xs text-slate-300 font-black mr-1 italic">¥</span>
                                    <input type="number" class="editable-input card-price-input text-2xl font-black w-32 tracking-tighter p-0" value="${item.price}" onblur="commit(); updateItemField('${item.id}', 'price', this.value)">
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="h-1.5 w-full absolute bottom-0 left-0" style="background:${cat.color}; opacity:${item.selected ? 1 : 0.15}"></div>
                </div>`;
        }).join('');
    }

    // --- 分析パネルの更新 ---
    updateAnalytics();

    // --- 最終保存時刻の更新 ---
    updateSaveTimeDisplay();

    // --- モバイルヘッダーの合計金額を同期 ---
    const headerTotalMobile = document.getElementById('headerTotalMobile');
    const headerTotalDesktop = document.getElementById('headerTotal');
    if (headerTotalMobile && headerTotalDesktop) {
        headerTotalMobile.textContent = headerTotalDesktop.textContent;
        // over-budgetクラスも同期
        headerTotalMobile.classList.toggle('over-budget', headerTotalDesktop.classList.contains('over-budget'));
    }

    // --- モバイルメニューのソート状態を更新 ---
    updateMobileMenu();

    // --- キーボードフォーカスの再適用 ---
    if (focusedItemId != null) {
        setFocusedItem(focusedItemId, false);
    }
}


/* ==========================================================
   5. アイテム操作 (追加・削除・選択・編集)
   ========================================================== */

/** IDでアイテムを検索する */
function findItem(id) {
    return state.items.find(item => String(item.id) === String(id));
}

/** アイテムの選択状態をトグルする（ロック中は無効） */
function toggleItem(id) {
    const i = findItem(id);
    if (i && !i.locked) {
        commit();
        i.selected = !i.selected;
        render();
    }
}

/** アイテムのロック状態をトグルする（ロック時は自動選択） */
function toggleLock(id) {
    const i = findItem(id);
    if (i) {
        commit();
        i.locked = !i.locked;
        if (i.locked) {
            i.selected = true;
        }
        render();
    }
}

/** アイテムの購入済みフラグをトグルする */
function togglePurchased(id) {
    const i = findItem(id);
    if (i) {
        commit();
        i.purchased = !i.purchased;
        if (i.purchased) {
            i.selected = false; // 購入済みは選択から外す
        }
        render();
    }
}

/** 全アイテムの選択状態を一括変更する（ロック中は除外） */
function selectAll(bool) {
    commit();
    state.items.forEach(i => {
        if (!i.locked && !i.purchased) {
            i.selected = bool;
        }
    });
    render();
}

/**
 * 選択中のアイテムをアニメーション付きで削除する
 * 削除アニメーション → 完了後にstateから除去 → 再描画
 */
function removeSelectedItems() {
    const targetItems = state.items.filter(i => i.selected && !i.locked);
    if (targetItems.length === 0) return;

    if (confirm(`${targetItems.length}件の選択されたアイテムを削除しますか？`)) {
        commit();

        // 退場アニメーションを適用
        const cards = document.querySelectorAll('#wishlistGrid .item-card');
        let animCount = 0;
        let animated = false;

        cards.forEach(card => {
            const id = card.dataset.itemId;
            const item = findItem(id);
            if (item && item.selected && !item.locked) {
                animated = true;
                card.classList.add('removing');
                animCount++;
            }
        });

        // アニメーション完了後にstateから除去して再描画
        if (animated) {
            setTimeout(() => {
                state.items = state.items.filter(i => !i.selected || i.locked);
                render();
            }, 300); // cardOutアニメーションの長さに合わせる
        } else {
            state.items = state.items.filter(i => !i.selected || i.locked);
            render();
        }
    }
}

/** フィルターをすべてリセットする */
function resetFilters() {
    document.getElementById('filterCategory').value = 'ALL';
    document.getElementById('filterPriceMin').value = '';
    document.getElementById('filterPriceMax').value = '';
    document.getElementById('searchQuery').value = '';

    // モバイルフィルターも同期リセット
    const mfc = document.getElementById('mobileFilterCategory');
    if (mfc) mfc.value = 'ALL';
    const mfpMin = document.getElementById('mobileFilterPriceMin');
    if (mfpMin) mfpMin.value = '';
    const mfpMax = document.getElementById('mobileFilterPriceMax');
    if (mfpMax) mfpMax.value = '';

    render();
}

/** 新しいアイテムをリストに追加する */
function addNewItem() {
    const n = document.getElementById('itemName');
    const p = document.getElementById('itemPrice');
    const c = document.getElementById('itemCatSelect');

    if (n.value) {
        commit();
        state.items.unshift({
            id: Date.now(),
            name: n.value,
            price: parseInt(p.value) || 0,
            category: c.value,
            selected: true,
            locked: false,
            purchased: false,
            image: '',
            url: '',
            memo: '',
            priority: 0,
            priceAlert: false
        });
        state.lastCategory = c.value;
        n.value = '';
        p.value = '0';
        render();
        n.focus();
    }
}

/** アイテムの特定フィールドを更新する */
function updateItemField(id, k, v) {
    const i = findItem(id);
    if (i) {
        const val = (k === 'price' || k === 'priority') ? parseInt(v) || 0 : v;
        if (i[k] !== val) {
            i[k] = val;
            render();
        }
    }
}


/* ==========================================================
   6. カテゴリ操作
   ========================================================== */

/** 新しいカテゴリを追加する */
function addCategory(inputId, pickerId) {
    const name = document.getElementById(inputId).value;
    if (name && !state.categories.find(c => c.name === name)) {
        commit();
        state.categories.push({ name, color: state.selectedColor });
        state.selectedColor = getNextUniqueColor();
        document.getElementById(inputId).value = '';
        state.lastCategory = name;
        render();
    }
}

/** カテゴリの名前または色を更新する */
function updateCategory(i, k, v) {
    const old = state.categories[i].name;
    state.categories[i][k] = v;
    if (k === 'name') {
        // カテゴリ名を変更した場合、アイテム側も連動更新
        state.items.forEach(item => {
            if (item.category === old) item.category = v;
        });
    }
    render();
}

/** カテゴリを削除する（所属アイテムは「未分類」になる） */
function removeCategory(i) {
    if (confirm('このカテゴリのアイテムは「未分類」になります。')) {
        commit();
        const name = state.categories[i].name;
        state.items.forEach(item => {
            if (item.category === name) item.category = UNCATEGORIZED;
        });
        state.categories.splice(i, 1);
        render();
    }
}


/* ==========================================================
   7. シミュレーター
   ========================================================== */

/**
 * 予算内の最適な組み合わせを4パターン計算する
 * 1. High End Focus: 高価なものから優先
 * 2. Max Quantity: 安いものから優先（数量最大化）
 * 3. Balanced Blend: 中央価格帯から優先
 * 4. Compromise: ロック品を除外した妥協プラン
 */
function runSimulation() {
    const budget = state.simBudget;
    const lockedItems = state.items.filter(i => i.locked && !i.purchased);
    const lockedSum = lockedItems.reduce((sum, i) => sum + i.price, 0);
    const remainingBudget = budget - lockedSum;

    const availableItems = state.items.filter(i => !i.locked && !i.purchased);
    const resultsDiv = document.getElementById('simResults');

    if (remainingBudget < 0) {
        resultsDiv.innerHTML = `<div class="p-5 bg-red-50 text-red-600 rounded-2xl text-[10px] font-black border border-red-100 text-center shadow-inner uppercase tracking-widest">Locked Items > Budget</div>`;
        return;
    }

    let scs = [];

    // 1. High End Focus（高い順）
    let p1 = { name: "High End Focus", sum: lockedSum, items: [...lockedItems], icon: "ri-vip-diamond-line", color: "blue" };
    [...availableItems].sort((a, b) => b.price - a.price).forEach(i => {
        if (p1.sum + i.price <= budget) { p1.sum += i.price; p1.items.push(i); }
    });
    scs.push(p1);

    // 2. Max Quantity（安い順）
    let p2 = { name: "Max Quantity", sum: lockedSum, items: [...lockedItems], icon: "ri-stack-line", color: "emerald" };
    [...availableItems].sort((a, b) => a.price - b.price).forEach(i => {
        if (p2.sum + i.price <= budget) { p2.sum += i.price; p2.items.push(i); }
    });
    scs.push(p2);

    // 3. Balanced Blend（中央価格帯から）
    let p3 = { name: "Balanced Blend", sum: lockedSum, items: [...lockedItems], icon: "ri-scales-3-line", color: "amber" };
    [...availableItems].sort((a, b) => Math.abs((budget / 2) - a.price) - Math.abs((budget / 2) - b.price)).forEach(i => {
        if (p3.sum + i.price <= budget) { p3.sum += i.price; p3.items.push(i); }
    });
    scs.push(p3);

    // 4. Compromise（ロック品なしで最大数量）
    let allUnpurchased = state.items.filter(i => !i.purchased);
    let p4 = { name: "Compromise", sum: 0, items: [], icon: "ri-hand-heart-line", color: "purple" };
    [...allUnpurchased].sort((a, b) => a.price - b.price).forEach(i => {
        if (p4.sum + i.price <= budget) { p4.sum += i.price; p4.items.push(i); }
    });
    scs.push(p4);

    resultsDiv.innerHTML = scs.map((sc, idx) => `
        <div class="sim-result-card bg-white border border-slate-100 p-5 rounded-[2rem] shadow-sm hover:border-${sc.color}-400 transition group flex flex-col relative overflow-hidden">
            <div class="absolute right-0 top-0 h-full w-2 bg-${sc.color}-400 opacity-0 group-hover:opacity-100 transition-opacity"></div>
            <div class="flex justify-between items-center mb-2">
                <div class="flex items-center gap-2">
                    <div class="w-8 h-8 rounded-xl bg-${sc.color}-50 text-${sc.color}-600 flex items-center justify-center"><i class="${sc.icon} text-lg"></i></div>
                    <span class="text-[10px] font-black text-slate-500 uppercase tracking-widest">${sc.name}</span>
                </div>
                <button onclick="applySim(${idx})" class="bg-slate-900 text-white text-[9px] font-black px-4 py-2 rounded-xl opacity-0 group-hover:opacity-100 transition shadow-lg hover:bg-blue-600 active:scale-95 z-10">APPLY</button>
            </div>
            <div class="text-3xl font-black text-slate-900 tracking-tighter mb-4">¥${sc.sum.toLocaleString()}</div>

            <div class="text-[9px] text-slate-400 font-bold mb-1 ml-1 tracking-widest uppercase">${sc.items.length} items included:</div>
            <div class="max-h-32 overflow-y-auto no-scrollbar space-y-1.5 border-t border-slate-100 pt-3">
                ${sc.items.map(i => `
                    <div class="flex justify-between items-center bg-slate-50 px-3 py-2 rounded-xl border border-slate-100">
                        <span class="truncate text-[10px] font-bold text-slate-600 flex-1 mr-2">${i.locked ? '<i class="ri-lock-fill text-amber-500 mr-1"></i>' : ''}${i.name}</span>
                        <span class="text-[10px] font-black text-slate-900 shrink-0">¥${i.price.toLocaleString()}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `).join('');

    window.lastScenarios = scs;
}

/** シミュレーション結果をstateに適用する */
function applySim(idx) {
    commit();
    const sc = window.lastScenarios[idx];
    const ids = sc.items.map(i => String(i.id));
    state.items.forEach(i => {
        if (!i.locked && !i.purchased) {
            i.selected = ids.includes(String(i.id));
        }
    });
    render();
}


/* ==========================================================
   8. 分析・チャート更新
   ========================================================== */

/** 合計金額・予算進捗・チャートを更新する */
function updateAnalytics() {
    const selectedItems = state.items.filter(i => i.selected && !i.purchased);
    const total = selectedItems.reduce((sum, i) => sum + i.price, 0);

    // 右パネルの合計表示
    document.getElementById('totalDisplay').innerText = total.toLocaleString();

    // ヘッダーの合計表示
    const headerTotal = document.getElementById('headerTotal');
    if (headerTotal) {
        headerTotal.textContent = `¥${total.toLocaleString()}`;
        headerTotal.classList.toggle('over-budget', total > state.simBudget);
    }

    // 予算進捗バー
    const budget = state.simBudget || 1;
    const progress = (total / budget) * 100;
    document.getElementById('progressPercent').innerText = `${Math.round(progress)}% OF BUDGET`;
    document.getElementById('remainingValue').innerText = `¥${Math.max(0, budget - total).toLocaleString()} LEFT`;

    const bar = document.getElementById('budgetProgress');
    bar.style.width = Math.min(100, progress) + '%';
    bar.className = `h-full transition-all duration-700 ${progress > 100 ? 'bg-red-500 shadow-[0_0_15px_rgba(239,68,68,0.5)]' : 'bg-blue-500'}`;

    // シミュレーション実行
    runSimulation();

    // --- カテゴリ別ドーナツチャート ---
    const ctx = document.getElementById('categoryChart');
    if (selectedItems.length === 0) {
        if (myChart) myChart.destroy();
        myChart = null;
        return;
    }

    const catTotals = {};
    selectedItems.forEach(i => { catTotals[i.category] = (catTotals[i.category] || 0) + i.price; });
    const labels = Object.keys(catTotals);
    const data = Object.values(catTotals);
    const bgColors = labels.map(l => (state.categories.find(cat => cat.name === l) || { color: '#94a3b8' }).color);

    if (myChart) {
        myChart.data.labels = labels;
        myChart.data.datasets[0].data = data;
        myChart.data.datasets[0].backgroundColor = bgColors;
        myChart.update();
    } else {
        myChart = new Chart(ctx, {
            type: 'doughnut',
            data: { labels, datasets: [{ data, backgroundColor: bgColors, borderWidth: 0 }] },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '82%',
                plugins: { legend: { display: false } }
            }
        });
    }
}


/* ==========================================================
   9. モーダル操作
   ========================================================== */

/** アイテム編集モーダルを開く */
function openEdit(id) {
    editingId = String(id);
    const item = findItem(id);

    document.getElementById('editName').value = item.name;
    document.getElementById('editPrice').value = item.price;
    document.getElementById('editCatSelect').innerHTML =
        state.categories.map(c =>
            `<option value="${c.name}" ${c.name === item.category ? 'selected' : ''}>${c.name}</option>`
        ).join('') + `<option value="${UNCATEGORIZED}" ${item.category === UNCATEGORIZED ? 'selected' : ''}>${UNCATEGORIZED}</option>`;
    document.getElementById('editImage').value = item.image || '';
    document.getElementById('editUrl').value = item.url || '';
    document.getElementById('editMemo').value = item.memo || '';

    // 優先度の復元
    renderEditPriorityStars(item.priority || 0);

    // 値下がりフラグの復元
    editPriceAlert = item.priceAlert || false;
    updateEditPriceAlertBtn();

    document.getElementById('editModal').classList.add('active');
}

/** 編集モーダルの変更を保存する */
function saveEdit() {
    commit();
    const i = findItem(editingId);
    i.name = document.getElementById('editName').value;
    i.price = parseInt(document.getElementById('editPrice').value) || 0;
    i.category = document.getElementById('editCatSelect').value;
    i.image = document.getElementById('editImage').value;
    i.url = document.getElementById('editUrl').value;
    i.memo = document.getElementById('editMemo').value;
    i.priority = editPriority;
    i.priceAlert = editPriceAlert;
    closeModal();
    render();
}

/** バックアップモーダルを開く（JSON表示） */
function openBackup() {
    document.getElementById('backupArea').value = JSON.stringify(state, null, 2);
    document.getElementById('backupModal').classList.add('active');
}

/** すべてのモーダルを閉じる */
function closeModal() {
    document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
}


/* ==========================================================
   10. データ入出力 (JSON / CSV)
   ========================================================== */

/** バックアップテキストをクリップボードにコピーする */
function copyBackupText() {
    const a = document.getElementById('backupArea');
    a.select();
    document.execCommand('copy');
    alert('クリップボードにコピーしました！');
}

/** テキストエリアのJSONをインポートする */
function importBackupText() {
    try {
        const data = JSON.parse(document.getElementById('backupArea').value);
        if (data.items && data.categories) {
            commit();
            state = data;
            const budgetInput = document.getElementById('simBudgetInput');
            if (budgetInput && state.simBudget != null) budgetInput.value = state.simBudget;
            closeModal();
            render();
            alert('データを正常にインポートしました！');
        } else {
            alert('無効なデータ形式です。items または categories が見つかりません。');
        }
    } catch (e) {
        alert('JSON形式が無効です。');
    }
}

/** JSON形式でファイルをダウンロードする */
function downloadJsonFile() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wishlist_archive.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/** ファイル選択ダイアログを開く */
function triggerFileInput() {
    document.getElementById('fileInput').click();
}

/** アップロードされたJSONファイルを読み込む */
function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = JSON.parse(e.target.result);
            if (data.items && data.categories) {
                commit();
                state = data;
                const budgetInput = document.getElementById('simBudgetInput');
                if (budgetInput && state.simBudget != null) budgetInput.value = state.simBudget;
                closeModal();
                render();
                alert('ファイルを正常にインポートしました！');
            } else {
                alert('ファイル構造が無効です。items または categories が見つかりません。');
            }
        } catch (err) {
            alert('JSONファイルの解析に失敗しました。');
        }
    };
    reader.onerror = function () {
        alert('ファイルの読み込みに失敗しました。');
    };
    reader.readAsText(file);
    event.target.value = '';
}

/**
 * CSV形式でファイルをダウンロードする
 * Excelで開けるようにBOM付きUTF-8で出力
 */
function downloadCsvFile() {
    const headers = ['名前', 'カテゴリ', '価格', '優先度', '選択', 'ロック', '購入済み', '値下がりフラグ', 'URL', 'メモ'];
    const rows = state.items.map(i => [
        `"${(i.name || '').replace(/"/g, '""')}"`,
        `"${i.category || ''}"`,
        i.price || 0,
        i.priority || 0,
        i.selected ? 'YES' : 'NO',
        i.locked ? 'YES' : 'NO',
        i.purchased ? 'YES' : 'NO',
        i.priceAlert ? 'YES' : 'NO',
        `"${(i.url || '').replace(/"/g, '""')}"`,
        `"${(i.memo || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`
    ]);

    // BOM付きUTF-8（Excelで文字化け防止）
    const bom = '\uFEFF';
    const csv = bom + headers.join(',') + '\n' + rows.map(r => r.join(',')).join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wishlist_export.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

/** すべてのデータをリセットする */
function clearAllData() {
    if (confirm('本当にすべてのデータを削除しますか？ この操作は取り消せません。')) {
        localStorage.clear();
        location.reload();
    }
}


/* ==========================================================
   11. ダークモード
   ========================================================== */

/** ダークモードのオン/オフを切り替える */
function toggleDarkMode() {
    state.darkMode = !state.darkMode;
    render();
}


/* ==========================================================
   12. キーボードナビゲーション
   ========================================================== */

/** 現在フォーカスされているアイテムのID */
let focusedItemId = null;

/** グリッドに表示されているアイテムIDの配列を取得する */
function getVisibleItemIds() {
    return Array.from(document.querySelectorAll('#wishlistGrid .item-card'))
        .map(el => el.dataset.itemId);
}

/** 指定したアイテムにフォーカス枠を付ける */
function setFocusedItem(id, scroll = true) {
    // 以前のfocusクラスを外す
    document.querySelectorAll('#wishlistGrid .item-card.focused')
        .forEach(el => el.classList.remove('focused'));

    focusedItemId = id;
    if (id == null) return;

    const card = document.querySelector(`#wishlistGrid .item-card[data-item-id="${id}"]`);
    if (card) {
        card.classList.add('focused');
        if (scroll) {
            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }
}


/* ==========================================================
   13. レスポンシブ / モバイルメニュー
   ========================================================== */

/** モバイルメニューの開閉をトグルする */
function toggleMobileMenu() {
    const menu = document.getElementById('mobileMenuDropdown');
    const btn = document.getElementById('mobileMenuBtn');
    menu.classList.toggle('active');

    if (menu.classList.contains('active')) {
        btn.innerHTML = '<i class="ri-close-line"></i>';
        updateMobileMenu();
    } else {
        btn.innerHTML = '<i class="ri-menu-line"></i>';
    }
}

/** モバイルメニューを閉じる */
function closeMobileMenu() {
    const menu = document.getElementById('mobileMenuDropdown');
    const btn = document.getElementById('mobileMenuBtn');
    if (menu) menu.classList.remove('active');
    if (btn) btn.innerHTML = '<i class="ri-menu-line"></i>';
}

/** モバイルメニュー内のソートボタンの状態を更新する */
function updateMobileMenu() {
    const sortModes = ['date', 'price', 'category', 'priority'];
    sortModes.forEach(m => {
        const btn = document.getElementById('mSort' + m.charAt(0).toUpperCase() + m.slice(1));
        if (!btn) return;
        const active = state.sortMode === m;
        const arrow = active ? (state.sortAsc ? ' ↑' : ' ↓') : '';
        btn.textContent = m.toUpperCase() + arrow;
        if (active) {
            btn.classList.add('active-sort');
        } else {
            btn.classList.remove('active-sort');
        }
    });

    // アーカイブボタンの状態
    const archBtn = document.getElementById('mArchiveBtn');
    if (archBtn) {
        archBtn.innerHTML = state.showArchived
            ? '<i class="ri-archive-fill"></i> アーカイブ (表示中)'
            : '<i class="ri-archive-line"></i> アーカイブ';
        if (state.showArchived) {
            archBtn.classList.add('active-sort');
        } else {
            archBtn.classList.remove('active-sort');
        }
    }
}

/** モバイルフィルターとデスクトップフィルターを同期する */
function syncFilter(fromId, toId) {
    const fromEl = document.getElementById(fromId);
    const toEl = document.getElementById(toId);
    if (fromEl && toEl) {
        toEl.value = fromEl.value;
    }
}

/** 初期化時にモバイルかどうかでサイドパネルを制御する */
function initResponsive() {
    if (isMobile()) {
        const leftPanel = document.getElementById('leftPanel');
        const rightPanel = document.getElementById('rightPanel');

        if (!leftPanel.classList.contains('collapsed')) {
            leftPanel.classList.add('collapsed');
            document.getElementById('leftTrigger').classList.remove('hidden');
        }
        if (!rightPanel.classList.contains('collapsed')) {
            rightPanel.classList.add('collapsed');
            document.getElementById('rightTrigger').classList.remove('hidden');
        }
    }
}

/** ウィンドウリサイズ時の処理 */
let resizeTimer = null;
window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
        if (isMobile()) {
            // モバイルに切り替わった場合、パネルを閉じる
            const leftPanel = document.getElementById('leftPanel');
            const rightPanel = document.getElementById('rightPanel');
            const overlay = document.getElementById('panelOverlay');

            if (!leftPanel.classList.contains('collapsed')) {
                leftPanel.classList.add('collapsed');
                document.getElementById('leftTrigger').classList.remove('hidden');
            }
            if (!rightPanel.classList.contains('collapsed')) {
                rightPanel.classList.add('collapsed');
                document.getElementById('rightTrigger').classList.remove('hidden');
            }
            overlay.classList.remove('active');
            closeMobileMenu();
        } else {
            // デスクトップに戻った場合、オーバーレイを消す
            document.getElementById('panelOverlay').classList.remove('active');
            closeMobileMenu();
        }
        render(true);
    }, 200);
});


/* ==========================================================
   14. グローバルイベントリスナー & 初期化
   ========================================================== */

// マウス操作時はkeyboard-navクラスを外す
window.addEventListener('mousemove', () => {
    document.body.classList.remove('keyboard-nav');
});

// キーボードショートカット
window.addEventListener('keydown', e => {
    // Escapeでモーダルを閉じる + モバイルメニューを閉じる
    if (e.key === 'Escape') {
        closeModal();
        closeMobileMenu();
    }

    const isTyping = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
    const isModalOpen = document.querySelector('.modal.active');

    if (!isTyping && !isModalOpen) {
        // Ctrl+Z: Undo
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            undo();
        }
        // Ctrl+Y: Redo
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            redo();
        }

        // 矢印キーナビゲーション
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
            document.body.classList.add('keyboard-nav');
            const ids = getVisibleItemIds();
            if (ids.length === 0) return;

            let idx = ids.indexOf(String(focusedItemId));

            // グリッドの列数を取得
            const grid = document.getElementById('wishlistGrid');
            const gridStyle = window.getComputedStyle(grid);
            const cols = gridStyle.gridTemplateColumns.split(' ').length;

            if (idx === -1) {
                setFocusedItem(ids[0]);
                return;
            }

            let next = idx;
            if (e.key === 'ArrowRight') next = Math.min(idx + 1, ids.length - 1);
            if (e.key === 'ArrowLeft') next = Math.max(idx - 1, 0);
            if (e.key === 'ArrowDown') next = Math.min(idx + cols, ids.length - 1);
            if (e.key === 'ArrowUp') next = Math.max(idx - cols, 0);

            setFocusedItem(ids[next]);
        }

        // Enter / Space でチェックトグル
        if ((e.key === 'Enter' || e.key === ' ') && focusedItemId != null) {
            e.preventDefault();
            document.body.classList.add('keyboard-nav');
            toggleItem(focusedItemId);
        }
    }
});

// --- シミュレーター予算入力のイベントリスナー ---
document.getElementById('simBudgetInput').addEventListener('input', e => {
    state.simBudget = parseInt(e.target.value) || 0;
    runSimulation();
});

// --- 初期描画 ---
window.onload = () => {
    // レスポンシブ初期化
    initResponsive();

    render(true);

    // 最終保存時刻を10秒ごとに更新
    saveTimerInterval = setInterval(updateSaveTimeDisplay, 10000);
};
