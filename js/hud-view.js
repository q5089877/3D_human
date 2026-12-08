export function initCollapsibleTools({ canvasEl, hintEl } = {}) {
    const wrap = document.getElementById('canvasToolsWrap');
    const toggleBtn = document.getElementById('btnToolsToggle');
    const panel = document.getElementById('toolsPanel');
    if (!wrap || !toggleBtn || !panel) return { setOpen: () => {} };

    const setOpen = (open) => {
        panel.hidden = !open;
        toggleBtn.setAttribute('aria-expanded', String(open));
        toggleBtn.textContent = open ? '✕ 關閉工具' : '⚙ 圖層與工具';
    };

    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(panel.hidden);
    });

    // 防穿透：在工具列內滑動透視滑桿或點擊按鈕時，阻斷事件傳給 Three.js OrbitControls
    ['pointerdown', 'touchstart', 'wheel'].forEach((evt) => {
        wrap.addEventListener(evt, (e) => e.stopPropagation(), { passive: true });
    });

    // 點擊工具列外部（例如直接去轉動 3D 模型）自動收合
    document.addEventListener('pointerdown', (e) => {
        if (!panel.hidden && !wrap.contains(e.target)) {
            setOpen(false);
        }
    });

    // 首次碰觸 3D 畫布後，淡出並收起頂部操作提示
    const targetCanvas = canvasEl || document.querySelector('#canvas-container canvas') || document.querySelector('canvas');
    if (targetCanvas && hintEl) {
        targetCanvas.addEventListener(
            'pointerdown',
            () => hintEl.classList.add('is-dismissed'),
            { once: true, passive: true }
        );
    }

    return { setOpen };
}

export class DiagnosisHUDView {
    constructor() {
        this._hideHudTimer = null;
        this._collapseHudTimer = null;
        this._toastTimer = null;

        // 呼吸按壓節拍器狀態（緩壓 5s ➔ 停留深呼吸 15s ➔ 緩放 5s）
        this._metronomeTimer = null;
        this._metronomeRunning = false;
        this._metronomeRound = 1;
        this._metronomeMaxRounds = 3;
        this._metronomePhaseIdx = 0;
        this._metronomeSecLeft = 5;
        this._metronomePhases = [
            { label: '緩慢加壓', sub: '吸氣準備，漸壓至微痠 5～6 分', sec: 5, scale: 1.25, cls: 'bg-sky-500/40 border-sky-400' },
            { label: '停留深呼吸', sub: '維持穩定力道不憋氣，深吸慢吐', sec: 15, scale: 1.48, cls: 'bg-emerald-500/45 border-emerald-300' },
            { label: '緩慢放鬆', sub: '慢慢放開手指，感受局部溫熱回流', sec: 5, scale: 0.9, cls: 'bg-amber-500/35 border-amber-400' }
        ];

        // 手機三段式 Bottom Sheet 狀態（peek 16% / half 48% / full 85%）
        this._sheetStage = 'closed';
        this._sheetHeights = { peek: 16, half: 48, full: 85 };
        this._dragStartY = 0;
        this._dragStartHeightVh = 48;
        this._isDraggingSheet = false;
        this._lastDebugJson = '';

        this.els = {
            loadingHud: document.getElementById('loading-hud'),
            loadingTitle: document.getElementById('loading-title'),
            loadingPercent: document.getElementById('loading-percent'),
            loadingSubtitle: document.getElementById('loading-subtitle'),
            loadingBar: document.getElementById('loading-bar'),
            loadingMeshCount: document.getElementById('loading-mesh-count'),
            hoverTooltip: document.getElementById('hover-tooltip'),
            tooltipBadge: document.getElementById('tooltip-badge'),
            tooltipText: document.getElementById('tooltip-text'),
            debugPanel: document.getElementById('debug-picker-panel'),
            debugOutput: document.getElementById('debug-picker-output'),
            btnCopyDebug: document.getElementById('btn-copy-debug'),
            searchInput: document.getElementById('anatomy-search'),
            searchResults: document.getElementById('search-results'),
            clearSearchBtn: document.getElementById('clear-search'),
            quickSymptomsBar: document.getElementById('quick-symptoms-bar'),
            btnRestoreHidden: document.getElementById('btn-restore-hidden'),
            hiddenCount: document.getElementById('hidden-count'),
            xraySlider: document.getElementById('xray-slider'),
            xrayValue: document.getElementById('xray-value'),
            toggleSkeleton: document.getElementById('toggle-skeleton'),
            toggleMuscles: document.getElementById('toggle-muscles'),
            toggleFascia: document.getElementById('toggle-fascia'),
            toggleAllAcupoints: document.getElementById('toggle-all-acupoints'),
            bottomToolbar: document.getElementById('bottom-toolbar'),
            drawer: document.getElementById('info-drawer'),
            drawerDragHandle: document.getElementById('drawer-drag-handle'),
            sheetStageHint: document.getElementById('sheet-stage-hint'),
            detailBadge: document.getElementById('detail-badge'),
            detailZoneTag: document.getElementById('detail-zone-tag'),
            detailTitle: document.getElementById('detail-title'),
            detailSub: document.getElementById('detail-sub'),
            triageSection: document.getElementById('triage-section'),
            triagePills: document.getElementById('triage-pills'),
            redFlagHardStop: document.getElementById('red-flag-hard-stop'),
            redFlagHardText: document.getElementById('red-flag-hard-text'),
            btnClearRedFlag: document.getElementById('btn-clear-red-flag'),
            safeCareContent: document.getElementById('safe-care-content'),
            culpritSection: document.getElementById('culprit-section'),
            culpritTabs: document.getElementById('culprit-tabs'),
            selfTestBox: document.getElementById('self-test-box'),
            detailSelfTest: document.getElementById('detail-self-test'),
            detailWhy: document.getElementById('detail-why'),
            detailLocate: document.getElementById('detail-locate'),
            detailMethod: document.getElementById('detail-method'),
            detailDosageBox: document.getElementById('detail-dosage-box'),
            detailDosageIntensity: document.getElementById('detail-dosage-intensity'),
            detailDosageCycles: document.getElementById('detail-dosage-cycles'),
            metronomeOrb: document.getElementById('metronome-orb'),
            metronomeSec: document.getElementById('metronome-sec'),
            metronomePhase: document.getElementById('metronome-phase'),
            metronomeSub: document.getElementById('metronome-sub'),
            btnToggleMetronome: document.getElementById('btn-toggle-metronome'),
            detailExerciseSection: document.getElementById('detail-exercise-section'),
            detailExerciseList: document.getElementById('detail-exercise-list'),
            detailRedFlag: document.getElementById('detail-red-flag'),
            detailAcupointSection: document.getElementById('detail-acupoint-section'),
            detailAcupointList: document.getElementById('detail-acupoint-list'),
            inputBeforeScore: document.getElementById('input-before-score'),
            inputAfterScore: document.getElementById('input-after-score'),
            beforeScoreVal: document.getElementById('before-score-val'),
            afterScoreVal: document.getElementById('after-score-val'),
            btnSaveReliefLog: document.getElementById('btn-save-relief-log'),
            logSaveToast: document.getElementById('log-save-toast'),
            reliefLogModal: document.getElementById('relief-log-modal'),
            reliefLogList: document.getElementById('relief-log-list'),
            btnCloseLogs: document.getElementById('btn-close-logs'),
            btnExportLogs: document.getElementById('btn-export-logs'),
            btnClearLogs: document.getElementById('btn-clear-logs'),
            btnHideMesh: document.getElementById('btn-hide-mesh'),
            btnFocusSelection: document.getElementById('btn-focus-selection'),
            btnCloseDrawer: document.getElementById('btn-close-drawer'),
            gestureHint: document.getElementById('gesture-hint'),
            glbUploader: document.getElementById('glb-uploader')
        };
    }

    bindPresenter(presenter) {
        this._presenter = presenter;

        document.querySelectorAll('[data-view]').forEach(btn => {
            btn.addEventListener('click', () => presenter.setCameraView(btn.dataset.view));
        });
        document.querySelectorAll('[data-zoom]').forEach(btn => {
            btn.addEventListener('click', () => presenter.zoomCamera(parseFloat(btn.dataset.zoom)));
        });
        document.querySelectorAll('[data-action="reset-all"]').forEach(btn => {
            btn.addEventListener('click', () => presenter.resetAll());
        });
        document.querySelectorAll('[data-action="open-logs"]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (this._toolsCtrl) this._toolsCtrl.setOpen(false);
                presenter.openReliefLogsModal();
            });
        });

        this.els.quickSymptomsBar.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-pain-zone-id]');
            if (btn) presenter.selectPainZoneById(btn.dataset.painZoneId);
        });

        this.els.toggleSkeleton.addEventListener('click', () => presenter.toggleLayer('skeleton'));
        this.els.toggleMuscles.addEventListener('click', () => presenter.toggleLayer('muscles'));
        this.els.toggleFascia.addEventListener('click', () => presenter.toggleLayer('fascia'));
        this.els.toggleAllAcupoints.addEventListener('click', () => presenter.toggleLayer('allAcupoints'));
        this.els.xraySlider.addEventListener('input', (e) => presenter.setXrayPercent(parseInt(e.target.value, 10)));

        this.els.btnRestoreHidden.addEventListener('click', () => presenter.restoreHiddenStructures());
        this.els.btnHideMesh.addEventListener('click', () => presenter.hideSelectedStructure());
        this.els.btnFocusSelection.addEventListener('click', () => presenter.focusCurrentSelection());
        this.els.btnCloseDrawer.addEventListener('click', () => this.closeDrawer());

        // 痛感性質分流與紅旗解除
        this.els.triagePills.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-triage]');
            if (btn) presenter.setPainQualityFilter(btn.dataset.triage);
        });
        this.els.btnClearRedFlag.addEventListener('click', () => presenter.setPainQualityFilter('ache'));

        // 視覺呼吸節拍器
        this.els.btnToggleMetronome.addEventListener('click', () => this.toggleMetronome());

        // 離線舒緩紀錄
        this.els.inputBeforeScore.addEventListener('input', (e) => {
            this.els.beforeScoreVal.textContent = e.target.value;
        });
        this.els.inputAfterScore.addEventListener('input', (e) => {
            this.els.afterScoreVal.textContent = e.target.value;
        });
        this.els.btnSaveReliefLog.addEventListener('click', () => {
            presenter.saveCurrentReliefLog(
                parseInt(this.els.inputBeforeScore.value, 10),
                parseInt(this.els.inputAfterScore.value, 10)
            );
        });
        this.els.btnCloseLogs.addEventListener('click', () => this.closeReliefLogsModal());
        this.els.reliefLogModal.addEventListener('click', (e) => {
            if (e.target === this.els.reliefLogModal) this.closeReliefLogsModal();
        });
        this.els.reliefLogList.addEventListener('click', (e) => {
            const delBtn = e.target.closest('[data-delete-log-id]');
            if (delBtn) presenter.deleteReliefLog(delBtn.dataset.deleteLogId);
        });
        this.els.btnExportLogs.addEventListener('click', () => presenter.copyReliefSummary());
        this.els.btnClearLogs.addEventListener('click', () => presenter.clearReliefLogs());

        // Debug 複製鈕
        this.els.btnCopyDebug.addEventListener('click', async () => {
            if (!this._lastDebugJson) return;
            try {
                await navigator.clipboard.writeText(this._lastDebugJson);
                this.els.btnCopyDebug.textContent = '已複製 ✓';
                setTimeout(() => { this.els.btnCopyDebug.textContent = '複製 JSON'; }, 1200);
            } catch (err) {
                console.log(this._lastDebugJson);
            }
        });

        // 搜尋與結果事件委派
        this.els.searchInput.addEventListener('input', (e) => presenter.handleSearchInput(e.target.value));
        this.els.clearSearchBtn.addEventListener('click', () => {
            this.els.searchInput.value = '';
            this.hideSearchResults();
        });
        this.els.searchResults.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-search-type]');
            if (!btn) return;
            this.hideSearchResults();
            const { searchType, searchId } = btn.dataset;
            if (searchType === 'painZone') presenter.selectPainZoneById(searchId);
            else if (searchType === 'culprit') presenter.selectCulpritById(searchId);
            else if (searchType === 'acupoint') presenter.selectAcupointById(searchId);
        });

        this.els.culpritTabs.addEventListener('click', (e) => {
            const tab = e.target.closest('[data-culprit-id]');
            if (tab) presenter.selectCulpritById(tab.dataset.culpritId);
        });

        this.els.detailAcupointList.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-acu-id]');
            if (btn) presenter.selectAcupointById(btn.dataset.acuId);
        });

        const onFileChange = (e) => {
            if (e.target.files && e.target.files[0]) {
                if (this._toolsCtrl) this._toolsCtrl.setOpen(false);
                presenter.handleLocalGLBUpload(e.target.files[0]);
                e.target.value = '';
            }
        };
        if (this.els.glbUploader) {
            this.els.glbUploader.addEventListener('change', onFileChange);
        }

        this._toolsCtrl = initCollapsibleTools({
            hintEl: this.els.gestureHint
        });
        this._bindMobileSheetDrag();
    }

    /**
     * 手機三段式可拖曳 Bottom Sheet（收合 16% / 半展 48% / 全展 85%）
     */
    _bindMobileSheetDrag() {
        const handle = this.els.drawerDragHandle;
        const drawer = this.els.drawer;

        const onStart = (e) => {
            if (window.innerWidth >= 640) return;
            this._isDraggingSheet = true;
            this._dragStartY = e.clientY;
            this._dragStartHeightVh = (drawer.getBoundingClientRect().height / window.innerHeight) * 100;
            drawer.classList.add('dragging');
            handle.setPointerCapture(e.pointerId);
        };

        const onMove = (e) => {
            if (!this._isDraggingSheet) return;
            const deltaY = this._dragStartY - e.clientY;
            const nextVh = Math.max(12, Math.min(88, this._dragStartHeightVh + (deltaY / window.innerHeight) * 100));
            drawer.style.height = `${nextVh}dvh`;
        };

        const onEnd = (e) => {
            if (!this._isDraggingSheet) return;
            this._isDraggingSheet = false;
            drawer.classList.remove('dragging');
            const movedPx = Math.abs(this._dragStartY - e.clientY);

            if (movedPx < 8) {
                // 輕點把手：循環切換 half ➔ full ➔ peek ➔ half
                const next = this._sheetStage === 'half' ? 'full' : (this._sheetStage === 'full' ? 'peek' : 'half');
                this.setMobileSheetStage(next);
                return;
            }

            const currentVh = (drawer.getBoundingClientRect().height / window.innerHeight) * 100;
            if (currentVh < 26) this.setMobileSheetStage('peek');
            else if (currentVh < 66) this.setMobileSheetStage('half');
            else this.setMobileSheetStage('full');
        };

        handle.addEventListener('pointerdown', onStart);
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onEnd);
        handle.addEventListener('pointercancel', onEnd);
    }

    setMobileSheetStage(stage) {
        this._sheetStage = stage;
        if (window.innerWidth < 640 && stage !== 'closed') {
            const vh = this._sheetHeights[stage] || 48;
            this.els.drawer.style.height = `${vh}dvh`;
            const label = stage === 'peek' ? '收合看全身' : (stage === 'full' ? '全展看細節' : '半展對照 3D');
            this.els.sheetStageHint.textContent = `上下拖曳調整高度（${label}）`;
        } else if (window.innerWidth >= 640) {
            this.els.drawer.style.height = '';
        }
        if (this._presenter && this._presenter.onMobileSheetStageChange) {
            this._presenter.onMobileSheetStageChange(stage);
        }
    }

    // ==================== 呼吸按壓節拍器 ====================

    toggleMetronome() {
        if (this._metronomeRunning) this.stopMetronome();
        else this.startMetronome();
    }

    startMetronome() {
        this.stopMetronome();
        this._metronomeRunning = true;
        this._metronomeRound = 1;
        this._metronomePhaseIdx = 0;
        this._metronomeSecLeft = this._metronomePhases[0].sec;
        this.els.btnToggleMetronome.textContent = '停止';
        this._renderMetronomeFrame();

        this._metronomeTimer = setInterval(() => {
            this._metronomeSecLeft--;
            if (this._metronomeSecLeft <= 0) {
                this._metronomePhaseIdx++;
                if (this._metronomePhaseIdx >= this._metronomePhases.length) {
                    this._metronomePhaseIdx = 0;
                    this._metronomeRound++;
                    if (this._metronomeRound > this._metronomeMaxRounds) {
                        this.stopMetronome(true);
                        return;
                    }
                }
                this._metronomeSecLeft = this._metronomePhases[this._metronomePhaseIdx].sec;
            }
            this._renderMetronomeFrame();
        }, 1000);
    }

    stopMetronome(completed = false) {
        if (this._metronomeTimer) {
            clearInterval(this._metronomeTimer);
            this._metronomeTimer = null;
        }
        this._metronomeRunning = false;
        this.els.btnToggleMetronome.textContent = completed ? '再來一組' : '開始';
        this.els.metronomeOrb.style.transform = 'scale(1)';
        this.els.metronomeOrb.className = 'metronome-orb w-7 h-7 rounded-full bg-emerald-500/30 border border-emerald-400/70 flex items-center justify-center';
        this.els.metronomeSec.textContent = completed ? '✓' : '5s';
        this.els.metronomePhase.textContent = completed ? '完成 3 輪安全按壓！' : '呼吸按壓節拍引導';
        this.els.metronomeSub.textContent = completed ? '可在下方記錄按壓前後痛度變化' : '緩壓 5s ➔ 停留深呼吸 15s ➔ 緩放 5s';
    }

    _renderMetronomeFrame() {
        const p = this._metronomePhases[this._metronomePhaseIdx];
        this.els.metronomeOrb.className = `metronome-orb w-7 h-7 rounded-full border flex items-center justify-center ${p.cls}`;
        this.els.metronomeOrb.style.transform = `scale(${p.scale})`;
        this.els.metronomeSec.textContent = `${this._metronomeSecLeft}s`;
        this.els.metronomePhase.textContent = `第 ${this._metronomeRound}/${this._metronomeMaxRounds} 輪 · ${p.label}`;
        this.els.metronomeSub.textContent = p.sub;
    }

    // ==================== 開發者取點面板 (?debug=1) ====================

    enableDebugPanel() {
        this.els.debugPanel.classList.remove('hidden');
    }

    showDebugPick(data) {
        this.els.debugPanel.classList.remove('hidden');
        const snippet = {
            zone: data.zone,
            meshKeywords: [data.normName],
            offsetRatio: data.offsetRatio,
            rayDir: data.rayDir
        };
        this._lastDebugJson = JSON.stringify(snippet, null, 4);
        this.els.debugOutput.textContent =
            `Mesh: ${data.rawName}\n中文: ${data.zhTitle}\n分區: ${data.zone}\n點位: [${data.worldPoint.join(', ')}]\n\n建議 JSON:\n${this._lastDebugJson}`;
    }

    // ==================== 快捷症狀 / Loading / Hover / 搜尋 ====================

    renderQuickSymptoms(painZones) {
        const bar = this.els.quickSymptomsBar;
        bar.querySelectorAll('[data-pain-zone-id]').forEach(el => el.remove());

        painZones.forEach(pz => {
            const btn = document.createElement('button');
            btn.dataset.painZoneId = pz.id;
            btn.className = 'shrink-0 px-3 py-1.5 rounded-full bg-slate-900/85 active:bg-slate-700 hover:bg-slate-800 border border-slate-700/80 text-xs text-slate-200 shadow-md backdrop-blur-md transition';
            btn.textContent = pz.quickSymptom;
            bar.appendChild(btn);
        });
    }

    setLoadingProgress(percent, title, subtitle, meshCount = 0) {
        clearTimeout(this._hideHudTimer);
        clearTimeout(this._collapseHudTimer);

        const hud = this.els.loadingHud;
        hud.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
        this.els.loadingPercent.textContent = `${Math.round(percent)}%`;
        this.els.loadingBar.style.width = `${percent}%`;
        this.els.loadingMeshCount.textContent = `${meshCount.toLocaleString()} 網格`;
        if (title) this.els.loadingTitle.textContent = title;
        if (subtitle) this.els.loadingSubtitle.textContent = subtitle;

        if (percent >= 100) {
            this._hideHudTimer = setTimeout(() => {
                hud.classList.add('opacity-0', 'pointer-events-none');
                this._collapseHudTimer = setTimeout(() => hud.classList.add('hidden'), 320);
            }, 350);
        }
    }

    showFatalError(title, subtitle) {
        clearTimeout(this._hideHudTimer);
        clearTimeout(this._collapseHudTimer);
        const hud = this.els.loadingHud;
        hud.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
        this.els.loadingPercent.textContent = 'ERR';
        this.els.loadingPercent.classList.replace('text-emerald-400', 'text-rose-400');
        this.els.loadingBar.style.width = '100%';
        this.els.loadingTitle.textContent = title;
        this.els.loadingSubtitle.textContent = subtitle;
    }

    updateHoverTooltip(mesh, clientX, clientY, painZoneTitle = null) {
        const tooltip = this.els.hoverTooltip;
        if (!mesh || !mesh.userData) {
            tooltip.classList.add('hidden');
            return;
        }
        const type = mesh.userData.type;
        const badgeColor = type === 'acupoint'
            ? 'bg-amber-400'
            : type === 'skeleton'
                ? 'bg-stone-300'
                : 'bg-rose-500';
        this.els.tooltipBadge.className = `inline-block w-2 h-2 rounded-full mr-1.5 ${badgeColor}`;

        const zhTitle = mesh.userData.zhTitle || mesh.userData.rawName;
        if (type === 'acupoint') {
            this.els.tooltipText.textContent = `${zhTitle}（點擊定位穴道）`;
        } else if (painZoneTitle) {
            this.els.tooltipText.textContent = `${painZoneTitle} · ${zhTitle}`;
        } else if (type === 'skeleton') {
            this.els.tooltipText.textContent = `${zhTitle}（骨骼結構）`;
        } else {
            this.els.tooltipText.textContent = `${zhTitle}（點擊排查痛源）`;
        }

        tooltip.classList.remove('hidden');
        this.moveHoverTooltip(clientX, clientY);
    }

    moveHoverTooltip(clientX, clientY) {
        this.els.hoverTooltip.style.left = `${Math.min(clientX + 14, window.innerWidth - 220)}px`;
        this.els.hoverTooltip.style.top = `${Math.max(clientY - 32, 12)}px`;
    }

    renderSearchResults(matches, rawQuery) {
        if (!rawQuery.trim()) {
            this.hideSearchResults();
            return;
        }
        this.els.clearSearchBtn.classList.remove('hidden');
        const container = this.els.searchResults;
        container.replaceChildren();

        if (matches.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'p-3 text-xs text-slate-400 text-center';
            empty.textContent = `找不到符合「${rawQuery}」的症狀、肌肉或穴道`;
            container.appendChild(empty);
        } else {
            matches.forEach(item => {
                const btn = document.createElement('button');
                btn.dataset.searchType = item.type;
                btn.dataset.searchId = item.id;
                btn.className = 'w-full text-left px-3.5 py-2.5 hover:bg-slate-800/90 transition flex items-center justify-between gap-2';

                const left = document.createElement('div');
                left.className = 'min-w-0';

                const titleEl = document.createElement('div');
                titleEl.className = 'text-xs font-semibold text-white truncate';
                titleEl.textContent = item.title;

                const subEl = document.createElement('div');
                subEl.className = 'text-[11px] text-slate-400 truncate';
                subEl.textContent = item.subtitle;

                left.append(titleEl, subEl);

                const badge = document.createElement('span');
                const badgeColor = item.type === 'painZone'
                    ? 'bg-rose-500/20 text-rose-300'
                    : item.type === 'culprit'
                        ? 'bg-sky-500/20 text-sky-300'
                        : 'bg-amber-500/20 text-amber-300';
                badge.className = `shrink-0 text-[10px] px-2 py-0.5 rounded ${badgeColor}`;
                badge.textContent = item.badge;

                btn.append(left, badge);
                container.appendChild(btn);
            });
        }
        container.classList.remove('hidden');
    }

    hideSearchResults() {
        this.els.searchResults.classList.add('hidden');
        this.els.clearSearchBtn.classList.add('hidden');
    }

    updateLayerButtons(layers) {
        const setStyle = (el, active, activeCls, inactiveCls) => {
            el.className = `min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-medium transition flex items-center justify-center gap-1.5 ${active ? activeCls : inactiveCls}`;
        };
        const off = 'bg-slate-800/60 text-slate-500 border border-slate-700/60';
        setStyle(this.els.toggleSkeleton, layers.skeleton, 'bg-stone-500/20 text-stone-200 border border-stone-400/40', off);
        setStyle(this.els.toggleMuscles, layers.muscles, 'bg-rose-500/20 text-rose-300 border border-rose-500/40', off);
        setStyle(this.els.toggleFascia, layers.fascia, 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40', off);
        setStyle(this.els.toggleAllAcupoints, layers.allAcupoints, 'bg-amber-500/20 text-amber-300 border border-amber-500/40', off);
    }

    updateXrayDisplay(percent) {
        this.els.xraySlider.value = percent;
        this.els.xrayValue.textContent = `${percent}%`;
    }

    updateHiddenCounter(count) {
        this.els.hiddenCount.textContent = String(count);
        this.els.btnRestoreHidden.classList.toggle('is-hidden', count === 0);
    }

    updateLogCountBadges(count) {
        document.querySelectorAll('.log-count-badge').forEach(el => {
            el.textContent = String(count);
        });
    }

    showLogSavedToast() {
        clearTimeout(this._toastTimer);
        this.els.logSaveToast.classList.remove('hidden');
        this._toastTimer = setTimeout(() => {
            this.els.logSaveToast.classList.add('hidden');
        }, 1800);
    }

    renderReliefLogsModal(logs) {
        const list = this.els.reliefLogList;
        list.replaceChildren();

        if (!logs || logs.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'py-8 text-center text-slate-400';
            empty.textContent = '尚無離線舒緩紀錄。點擊部位放鬆後，可在面板底部記錄按壓前後痛度。';
            list.appendChild(empty);
        } else {
            logs.forEach(item => {
                const row = document.createElement('div');
                row.className = 'bg-slate-800/70 border border-slate-700/80 rounded-xl p-3 flex items-start justify-between gap-2';

                const info = document.createElement('div');
                info.className = 'min-w-0 space-y-1';

                const top = document.createElement('div');
                top.className = 'flex items-center gap-1.5 flex-wrap';

                const titleEl = document.createElement('span');
                titleEl.className = 'font-semibold text-white';
                titleEl.textContent = item.painZoneTitle;

                const dtEl = document.createElement('span');
                dtEl.className = 'text-[10px] font-mono text-slate-400';
                dtEl.textContent = new Date(item.timestamp).toLocaleString('zh-TW', {
                    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
                });
                top.append(titleEl, dtEl);

                const sub = document.createElement('div');
                sub.className = 'text-[11px] text-slate-300 truncate';
                sub.textContent = `${item.culpritName} · ${item.painQualityLabel}`;

                const delta = item.beforeScore - item.afterScore;
                const scoreEl = document.createElement('div');
                scoreEl.className = `text-[11px] font-mono ${delta > 0 ? 'text-emerald-300' : (delta < 0 ? 'text-rose-300' : 'text-slate-300')}`;
                scoreEl.textContent = `痛度：${item.beforeScore} ➔ ${item.afterScore}/10 (${delta > 0 ? `改善 -${delta}` : (delta < 0 ? `加重 +${Math.abs(delta)}` : '持平')})`;

                info.append(top, sub, scoreEl);

                const delBtn = document.createElement('button');
                delBtn.dataset.deleteLogId = item.id;
                delBtn.className = 'shrink-0 w-7 h-7 rounded-lg bg-slate-900/80 hover:bg-rose-950 text-slate-400 hover:text-rose-300 flex items-center justify-center transition';
                delBtn.title = '刪除此筆';
                const icon = document.createElement('i');
                icon.className = 'fa-regular fa-trash-can text-[11px]';
                delBtn.appendChild(icon);

                row.append(info, delBtn);
                list.appendChild(row);
            });
        }

        this.els.reliefLogModal.classList.remove('hidden');
    }

    closeReliefLogsModal() {
        this.els.reliefLogModal.classList.add('hidden');
    }

    showExportCopiedFeedback() {
        this.els.btnExportLogs.textContent = '已複製就醫摘要 ✓';
        setTimeout(() => {
            this.els.btnExportLogs.textContent = '複製就醫純文字摘要';
        }, 1600);
    }

    // ==================== 診斷抽屜渲染 ====================

    _updateTriagePillsUI(activeTriage) {
        this.els.triagePills.querySelectorAll('.triage-btn').forEach(btn => {
            const val = btn.dataset.triage;
            const isActive = val === activeTriage;
            if (val === 'red_flag') {
                btn.className = isActive
                    ? 'triage-btn px-2 py-1.5 rounded-lg text-[11px] font-bold border border-rose-400 bg-rose-600 text-white transition'
                    : 'triage-btn px-2 py-1.5 rounded-lg text-[11px] font-medium border border-rose-500/40 bg-rose-950/30 text-rose-300 hover:bg-rose-900/40 transition';
            } else {
                btn.className = isActive
                    ? 'triage-btn px-2 py-1.5 rounded-lg text-[11px] font-bold border border-sky-400 bg-sky-500/25 text-sky-200 transition'
                    : 'triage-btn px-2 py-1.5 rounded-lg text-[11px] font-medium border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-800 transition';
            }
        });
    }

    renderDiagnosisDrawer(vm) {
        this.stopMetronome(false);

        this.els.detailBadge.textContent = vm.badgeText;
        this.els.detailZoneTag.textContent = vm.zoneTag;
        this.els.detailTitle.textContent = vm.title;
        this.els.detailSub.textContent = vm.subtitle;
        this.els.btnHideMesh.style.display = vm.canHideMesh ? 'flex' : 'none';

        // 痛感性質分流與紅旗強制攔截
        const activeTriage = vm.painQualityFilter || 'ache';
        this._updateTriagePillsUI(activeTriage);
        const isRedFlagBlocked = activeTriage === 'red_flag';

        if (isRedFlagBlocked) {
            this.els.redFlagHardStop.classList.remove('hidden');
            this.els.redFlagHardText.textContent = vm.redFlag;
            this.els.safeCareContent.classList.add('hidden');
        } else {
            this.els.redFlagHardStop.classList.add('hidden');
            this.els.safeCareContent.classList.remove('hidden');
        }

        // 嫌疑兇手切換卡
        const tabs = this.els.culpritTabs;
        tabs.replaceChildren();
        if (vm.culpritOptions && vm.culpritOptions.length > 0) {
            this.els.culpritSection.classList.remove('hidden');
            vm.culpritOptions.forEach(opt => {
                const btn = document.createElement('button');
                btn.dataset.culpritId = opt.id;
                const isActive = opt.id === vm.activeCulpritId;
                btn.className = isActive
                    ? 'w-full text-left px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/70 transition flex items-center justify-between gap-2'
                    : 'w-full text-left px-3 py-2 rounded-xl bg-slate-800/70 hover:bg-slate-800 border border-slate-700/70 transition flex items-center justify-between gap-2';

                const nameWrap = document.createElement('div');
                nameWrap.className = 'min-w-0';

                const nameRow = document.createElement('div');
                nameRow.className = 'flex items-center gap-1.5';

                const nameEl = document.createElement('span');
                nameEl.className = `text-xs font-semibold truncate ${isActive ? 'text-white' : 'text-slate-200'}`;
                nameEl.textContent = opt.name;
                nameRow.appendChild(nameEl);

                if (opt.triageMatch) {
                    const matchTag = document.createElement('span');
                    matchTag.className = 'shrink-0 text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-400/40';
                    matchTag.textContent = '吻合痛感';
                    nameRow.appendChild(matchTag);
                }

                const hintEl = document.createElement('div');
                hintEl.className = 'text-[11px] text-slate-400 truncate';
                hintEl.textContent = opt.isDeep ? '點擊自動透視表層查看深層肌群' : '點擊聚焦查看位置與按法';

                nameWrap.append(nameRow, hintEl);

                const roleBadge = document.createElement('span');
                const roleCls = opt.role === 'referred'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                    : opt.role === 'deep'
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-400/40';
                roleBadge.className = `shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-md ${roleCls}`;
                roleBadge.textContent = opt.tag;

                btn.append(nameWrap, roleBadge);
                tabs.appendChild(btn);
            });
        } else {
            this.els.culpritSection.classList.add('hidden');
        }

        // 1 句話自測
        if (vm.selfTest) {
            this.els.selfTestBox.classList.remove('hidden');
            this.els.detailSelfTest.textContent = vm.selfTest;
        } else {
            this.els.selfTestBox.classList.add('hidden');
        }

        this.els.detailWhy.textContent = vm.why;
        this.els.detailLocate.textContent = vm.locate;
        this.els.detailMethod.textContent = vm.method;
        this.els.detailRedFlag.textContent = vm.redFlag;

        // 安全按壓劑量
        if (vm.dosage) {
            this.els.detailDosageBox.classList.remove('hidden');
            this.els.detailDosageIntensity.textContent = vm.dosage.intensity;
            this.els.detailDosageCycles.textContent = vm.dosage.cycles;
        } else {
            this.els.detailDosageBox.classList.add('hidden');
        }

        // 依痛點動態顯示的治本運動卡片
        const exList = this.els.detailExerciseList;
        exList.replaceChildren();
        if (vm.exercises && vm.exercises.length > 0) {
            this.els.detailExerciseSection.classList.remove('hidden');
            vm.exercises.forEach(ex => {
                const card = document.createElement('div');
                card.className = 'bg-slate-800/65 border border-violet-500/30 rounded-xl p-3 space-y-1.5';

                const header = document.createElement('div');
                header.className = 'flex items-center justify-between gap-2';

                const titleWrap = document.createElement('div');
                titleWrap.className = 'flex items-center gap-1.5 min-w-0';

                const typeBadge = document.createElement('span');
                const isStretch = ex.type === 'stretch';
                typeBadge.className = isStretch
                    ? 'shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                    : 'shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-300 border border-violet-400/40';
                typeBadge.textContent = isStretch ? '拉筋伸展' : '強化防復發';

                const nameEl = document.createElement('div');
                nameEl.className = 'text-xs font-semibold text-white truncate';
                nameEl.textContent = ex.name;

                titleWrap.append(typeBadge, nameEl);

                const dosageEl = document.createElement('span');
                dosageEl.className = 'shrink-0 text-[10px] font-mono text-slate-300 bg-slate-900/80 px-2 py-0.5 rounded-md border border-slate-700/70';
                dosageEl.textContent = ex.dosage;

                header.append(titleWrap, dosageEl);

                const cueEl = document.createElement('p');
                cueEl.className = 'text-xs text-slate-200 leading-relaxed';
                cueEl.textContent = ex.cue;

                const whyEl = document.createElement('p');
                whyEl.className = 'text-[11px] text-violet-200/80 leading-relaxed';
                whyEl.textContent = `效果：${ex.whyItHelps}`;

                card.append(header, cueEl, whyEl);
                exList.appendChild(card);
            });
        } else {
            this.els.detailExerciseSection.classList.add('hidden');
        }

        // 對應穴道與得氣體感校對
        const acuList = this.els.detailAcupointList;
        acuList.replaceChildren();
        if (vm.acupoints && vm.acupoints.length > 0) {
            this.els.detailAcupointSection.classList.remove('hidden');
            vm.acupoints.forEach(acu => {
                const btn = document.createElement('button');
                btn.dataset.acuId = acu.id;
                const isSelectedAcu = acu.id === vm.activeAcuId;
                btn.className = isSelectedAcu
                    ? 'w-full text-left flex items-start justify-between p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/60 transition gap-2'
                    : 'w-full text-left flex items-start justify-between p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/80 transition gap-2';

                const left = document.createElement('div');
                left.className = 'min-w-0 space-y-0.5';

                const titleEl = document.createElement('div');
                titleEl.className = 'text-xs font-semibold text-amber-300 truncate';
                titleEl.textContent = acu.name;

                const locEl = document.createElement('div');
                locEl.className = 'text-[11px] text-slate-300 leading-snug';
                locEl.textContent = `骨性定位：${acu.location}`;

                left.append(titleEl, locEl);

                if (acu.deqiCue) {
                    const deqiEl = document.createElement('div');
                    deqiEl.className = 'text-[10px] text-amber-200/80 leading-snug';
                    deqiEl.textContent = `按對體感：${acu.deqiCue}`;
                    left.appendChild(deqiEl);
                }

                const arrow = document.createElement('i');
                arrow.className = 'fa-solid fa-location-crosshairs text-xs text-amber-400 mt-0.5 shrink-0';

                btn.append(left, arrow);
                acuList.appendChild(btn);
            });
        } else {
            this.els.detailAcupointSection.classList.add('hidden');
        }

        this.els.drawer.classList.remove('translate-y-full', 'sm:translate-x-[120%]');
        if (window.innerWidth < 640) {
            if (this._sheetStage === 'closed') this.setMobileSheetStage('half');
            this.els.bottomToolbar.classList.add('opacity-0', 'pointer-events-none');
        }
    }

    closeDrawer() {
        this.stopMetronome(false);
        this.els.drawer.classList.add('translate-y-full', 'sm:translate-x-[120%]');
        this.els.bottomToolbar.classList.remove('opacity-0', 'pointer-events-none');
        this.setMobileSheetStage('closed');
    }
}
