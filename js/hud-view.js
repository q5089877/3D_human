export class DiagnosisHUDView {
    constructor() {
        this._hideHudTimer = null;
        this._collapseHudTimer = null;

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
            detailBadge: document.getElementById('detail-badge'),
            detailZoneTag: document.getElementById('detail-zone-tag'),
            detailTitle: document.getElementById('detail-title'),
            detailSub: document.getElementById('detail-sub'),
            culpritSection: document.getElementById('culprit-section'),
            culpritTabs: document.getElementById('culprit-tabs'),
            selfTestBox: document.getElementById('self-test-box'),
            detailSelfTest: document.getElementById('detail-self-test'),
            detailWhy: document.getElementById('detail-why'),
            detailLocate: document.getElementById('detail-locate'),
            detailMethod: document.getElementById('detail-method'),
            detailExerciseSection: document.getElementById('detail-exercise-section'),
            detailExerciseList: document.getElementById('detail-exercise-list'),
            detailRedFlag: document.getElementById('detail-red-flag'),
            detailAcupointSection: document.getElementById('detail-acupoint-section'),
            detailAcupointList: document.getElementById('detail-acupoint-list'),
            btnHideMesh: document.getElementById('btn-hide-mesh'),
            btnFocusSelection: document.getElementById('btn-focus-selection'),
            btnCloseDrawer: document.getElementById('btn-close-drawer'),
            drawerDragHandle: document.getElementById('drawer-drag-handle'),
            glbUploader: document.getElementById('glb-uploader'),
            glbUploaderMobile: document.getElementById('glb-uploader-mobile')
        };
    }

    bindPresenter(presenter) {
        document.querySelectorAll('[data-view]').forEach(btn => {
            btn.addEventListener('click', () => presenter.setCameraView(btn.dataset.view));
        });
        document.querySelectorAll('[data-zoom]').forEach(btn => {
            btn.addEventListener('click', () => presenter.zoomCamera(parseFloat(btn.dataset.zoom)));
        });
        document.querySelectorAll('[data-action="reset-all"]').forEach(btn => {
            btn.addEventListener('click', () => presenter.resetAll());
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
        this.els.drawerDragHandle.addEventListener('click', () => this.closeDrawer());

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
                presenter.handleLocalGLBUpload(e.target.files[0]);
                e.target.value = '';
            }
        };
        this.els.glbUploader.addEventListener('change', onFileChange);
        this.els.glbUploaderMobile.addEventListener('change', onFileChange);
    }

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

    /**
     * 安全 DOM 渲染：完全避免 innerHTML 拼接，徹底消除 DOM XSS
     */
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
            el.className = `px-2.5 py-1.5 rounded-xl text-xs font-medium transition flex items-center gap-1 ${active ? activeCls : inactiveCls}`;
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
        if (count > 0) this.els.btnRestoreHidden.classList.remove('hidden');
        else this.els.btnRestoreHidden.classList.add('hidden');
    }

    renderDiagnosisDrawer(vm) {
        this.els.detailBadge.textContent = vm.badgeText;
        this.els.detailZoneTag.textContent = vm.zoneTag;
        this.els.detailTitle.textContent = vm.title;
        this.els.detailSub.textContent = vm.subtitle;
        this.els.btnHideMesh.style.display = vm.canHideMesh ? 'flex' : 'none';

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

                const nameEl = document.createElement('div');
                nameEl.className = `text-xs font-semibold truncate ${isActive ? 'text-white' : 'text-slate-200'}`;
                nameEl.textContent = opt.name;

                const hintEl = document.createElement('div');
                hintEl.className = 'text-[11px] text-slate-400 truncate';
                hintEl.textContent = opt.isDeep ? '點擊自動透視表層查看深層肌群' : '點擊聚焦查看位置與按法';

                nameWrap.append(nameEl, hintEl);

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

        // 依痛點動態顯示的運動改善卡片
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

        // 對應穴道按鈕
        const acuList = this.els.detailAcupointList;
        acuList.replaceChildren();
        if (vm.acupoints && vm.acupoints.length > 0) {
            this.els.detailAcupointSection.classList.remove('hidden');
            vm.acupoints.forEach(acu => {
                const btn = document.createElement('button');
                btn.dataset.acuId = acu.id;
                const isSelectedAcu = acu.id === vm.activeAcuId;
                btn.className = isSelectedAcu
                    ? 'w-full text-left flex items-center justify-between p-2.5 rounded-xl bg-amber-500/20 border border-amber-400/60 transition'
                    : 'w-full text-left flex items-center justify-between p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/80 transition';

                const left = document.createElement('div');
                left.className = 'min-w-0';

                const titleEl = document.createElement('div');
                titleEl.className = 'text-xs font-semibold text-amber-300 truncate';
                titleEl.textContent = acu.name;

                const subEl = document.createElement('div');
                subEl.className = 'text-[11px] text-slate-400 truncate';
                subEl.textContent = acu.location;

                left.append(titleEl, subEl);

                const arrow = document.createElement('i');
                arrow.className = 'fa-solid fa-location-crosshairs text-xs text-amber-400 ml-2 shrink-0';

                btn.append(left, arrow);
                acuList.appendChild(btn);
            });
        } else {
            this.els.detailAcupointSection.classList.add('hidden');
        }

        this.els.drawer.classList.remove('translate-y-full', 'sm:translate-x-[120%]');
        if (window.innerWidth < 640) {
            this.els.bottomToolbar.classList.add('opacity-0', 'pointer-events-none');
        }
    }

    closeDrawer() {
        this.els.drawer.classList.add('translate-y-full', 'sm:translate-x-[120%]');
        this.els.bottomToolbar.classList.remove('opacity-0', 'pointer-events-none');
    }
}
