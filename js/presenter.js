import { AnatomyDataModel } from './model.js';
import { AnatomySceneView } from './scene-view.js';
import { DiagnosisHUDView } from './hud-view.js';

export class DiagnosisPresenter {
    constructor() {
        this.state = {
            layers: { skeleton: true, muscles: true, fascia: false, allAcupoints: false },
            xrayPercent: 0,
            selectedPainZoneId: null,
            selectedCulpritId: null,
            selectedAcuId: null,
            selectedMesh: null,
            preferredSideSign: null,
            originPainPoint: null,
            originPainNormal: null,
            highlightedMeshes: new Set(),
            relatedAcuIds: [],
            hiddenMeshes: new Set()
        };

        this.model = new AnatomyDataModel();
        this.hudView = new DiagnosisHUDView();
        this.sceneView = new AnatomySceneView(
            document.getElementById('canvas-container'),
            this.model,
            {
                onLoadProgress: (pct, title, sub, count) => this.hudView.setLoadingProgress(pct, title, sub, count),
                onHoverChange: (prevMesh, nextMesh, x, y) => {
                    this.sceneView.updateHoverMaterialOnly(prevMesh, nextMesh, this.state);
                    const pz = (nextMesh && nextMesh.userData && nextMesh.userData.type !== 'acupoint')
                        ? this.model.resolvePainZoneForMesh(nextMesh.userData.rawName)
                        : null;
                    this.hudView.updateHoverTooltip(nextMesh, x, y, pz ? pz.title : null);
                },
                onHoverPosition: (x, y) => this.hudView.moveHoverTooltip(x, y),
                onBodySurfaceClicked: (hit) => this.handleBodySurfaceClick(hit),
                onAcupointMarkerClicked: (acuId, sideSign) => this.selectAcupointById(acuId, sideSign)
            }
        );

        this.hudView.bindPresenter(this);
    }

    async start() {
        if (window.location.protocol === 'file:') {
            this.hudView.showFatalError(
                '請透過本機伺服器開啟（方案 B JSON 架構）',
                '瀏覽器禁止 file:// 讀取本地 JSON。請在資料夾執行：python -m http.server 8080 或 npx serve .'
            );
            return;
        }

        this.sceneView.startRenderLoop();

        try {
            this.hudView.setLoadingProgress(5, '正在讀取痛點與穴道資料檔', '載入 data/*.json...', 0);
            await this.model.loadLocalData();

            this.state.layers.fascia = Boolean(this.model.config.defaults && this.model.config.defaults.showFascia);
            this.sceneView.setLayerVisibility('fascia', this.state.layers.fascia);
            this.hudView.updateLayerButtons(this.state.layers);
            this.hudView.renderQuickSymptoms(this.model.getQuickSymptoms());

            await this.sceneView.loadCloudAssets();
            this.sceneView.updateAllMaterials(this.state);
        } catch (err) {
            console.error('[Presenter] 初始化失敗:', err);
            this.hudView.showFatalError('資料載入失敗', err.message || '請確認 data/*.json 檔案存在且格式正確');
        }
    }

    handleBodySurfaceClick(hit) {
        const clickPoint = hit.point;
        const hitMesh = hit.object;
        const broadZone = this.model.classifyAnatomicalZone(
            hitMesh.userData.rawName,
            clickPoint,
            this.sceneView.humanBodyBounds
        );

        let hitNormal = new THREE.Vector3(0, 0, 1);
        if (hit.face) {
            hitNormal = hit.face.normal.clone().transformDirection(hitMesh.matrixWorld).normalize();
        }

        this.state.selectedMesh = hitMesh;
        this.state.preferredSideSign = clickPoint.x >= this.sceneView.humanBodyCenter.x ? 1 : -1;
        this.state.originPainPoint = clickPoint.clone();
        this.state.originPainNormal = hitNormal.clone();

        const painZone = this.model.resolvePainZoneForMesh(hitMesh.userData.rawName);

        if (painZone && painZone.culprits && painZone.culprits.length > 0) {
            this.state.selectedPainZoneId = painZone.id;
            const primaryCulpritId = painZone.culprits[0].id;
            this._activateCulprit(primaryCulpritId, painZone, hitMesh.userData.zhTitle, false, hit);
            return;
        }

        const fb = this.model.getZoneFallback(broadZone);
        const fbCulprit = fb.fallbackCulpritId ? this.model.getCulpritById(fb.fallbackCulpritId) : null;
        const isBone = hitMesh.userData.type === 'skeleton';

        this.state.selectedPainZoneId = null;
        this.state.selectedCulpritId = null;
        this.state.selectedAcuId = null;
        this.state.highlightedMeshes = new Set([hitMesh]);
        this.state.relatedAcuIds = fbCulprit ? (fbCulprit.acupointIds || []) : [];

        this.sceneView.placeOriginPainPin(null, null);
        this.sceneView.updateReferralLine(null, null);
        this.sceneView.placeSurfacePin(clickPoint, hitNormal);
        this.sceneView.updateAllMaterials(this.state);
        this.sceneView.focusOnPoint(clickPoint, clickPoint.z < this.sceneView.humanBodyCenter.z ? 'back' : 'front');

        const acus = this.state.relatedAcuIds.map(id => this.model.getAcupointById(id)).filter(Boolean);
        const fbExercises = (fbCulprit && fbCulprit.exerciseIds ? fbCulprit.exerciseIds : [])
            .map(id => this.model.getExerciseById(id)).filter(Boolean);
        this.hudView.renderDiagnosisDrawer({
            badgeText: isBone ? '骨骼支撐結構' : '局部激痛點（阿是穴）',
            zoneTag: fb.region,
            title: hitMesh.userData.zhTitle || (isBone ? '骨骼結構' : '局部肌群反應點'),
            subtitle: isBone ? '這是骨頭本體，放鬆請按壓周圍附著肌肉而非直接硬壓骨頭' : (hitMesh.userData.funcDesc || '按壓有明顯痠痛的局部激痛點'),
            canHideMesh: true,
            culpritOptions: fbCulprit ? [{ id: fbCulprit.id, name: fbCulprit.name, role: 'local', tag: '鄰近常見兇手', isDeep: fbCulprit.isDeep }] : [],
            activeCulpritId: null,
            selfTest: null,
            why: isBone ? '骨頭表面痛多半來自「附著在骨頭上的肌腱拉扯」或骨膜發炎，直接按壓骨頭反而容易加重發炎。' : fb.why,
            locate: fb.locate,
            method: fb.method,
            exercises: fbExercises,
            redFlag: this.model.getDefaultRedFlag(),
            acupoints: acus,
            activeAcuId: null
        });
    }

    selectPainZoneById(painZoneId) {
        const painZone = this.model.getPainZoneById(painZoneId);
        if (!painZone || !painZone.culprits || painZone.culprits.length === 0) return;

        this.state.selectedPainZoneId = painZone.id;
        this.state.selectedMesh = null;
        this.state.originPainPoint = null;
        this.state.originPainNormal = null;
        this._activateCulprit(painZone.culprits[0].id, painZone, null, true);
    }

    selectCulpritById(culpritId) {
        const painZone = this.state.selectedPainZoneId ? this.model.getPainZoneById(this.state.selectedPainZoneId) : null;
        const belongsToCurrentZone = painZone && painZone.culprits.some(c => c.id === culpritId);
        this._activateCulprit(culpritId, belongsToCurrentZone ? painZone : null, null, true);
    }

    _activateCulprit(culpritId, painZone, clickedMeshTitle, allowAutoXray, directHit = null) {
        const culprit = this.model.getCulpritById(culpritId);
        if (!culprit) return;

        this.state.selectedCulpritId = culprit.id;
        const matchedMeshes = this.sceneView.findMeshesForCulprit(culprit, this.state.preferredSideSign);
        this.state.highlightedMeshes = new Set(matchedMeshes);
        if (directHit && directHit.object) {
            this.state.highlightedMeshes.add(directHit.object);
        }

        const acuIds = culprit.acupointIds || [];
        this.state.selectedAcuId = acuIds[0] || null;
        this.state.relatedAcuIds = acuIds;

        // 深層肌肉自動開啟透視，讓表層變透明、直接看清深層兇手
        const deepXray = (this.model.config && this.model.config.defaults && this.model.config.defaults.deepCulpritXrayPercent) || 86;
        if (culprit.isDeep && allowAutoXray) {
            this.state.xrayPercent = deepXray;
            this.hudView.updateXrayDisplay(this.state.xrayPercent);
        } else if (!culprit.isDeep && allowAutoXray && this.state.xrayPercent >= deepXray) {
            this.state.xrayPercent = 0;
            this.hudView.updateXrayDisplay(0);
        }

        const primaryMarker = this.state.selectedAcuId
            ? this.sceneView.findAcupointMarkerById(this.state.selectedAcuId, this.state.preferredSideSign)
            : null;

        const meshCenter = this.sceneView.getCenterOfMeshes(matchedMeshes);

        if (directHit) {
            // 直接點擊身體時：光標停在使用者實際點擊處，避免鏡頭突襲翻面
            let hitNormal = new THREE.Vector3(0, 0, 1);
            if (directHit.face) {
                hitNormal = directHit.face.normal.clone().transformDirection(directHit.object.matrixWorld).normalize();
            }
            this.sceneView.placeOriginPainPin(null, null);
            this.sceneView.updateReferralLine(null, null);
            this.sceneView.placeSurfacePin(directHit.point, hitNormal);
            const clickSide = directHit.point.z < this.sceneView.humanBodyCenter.z ? 'back' : 'front';
            this.sceneView.focusOnPoint(directHit.point, clickSide);
        } else {
            const focusTarget = primaryMarker ? primaryMarker.pos : meshCenter;
            if (primaryMarker) {
                this.sceneView.placeSurfacePin(primaryMarker.pos, primaryMarker.normal);
            } else if (meshCenter) {
                this.sceneView.placeSurfacePin(meshCenter, null);
            } else {
                this.sceneView.hideAllPinsAndLine();
            }

            // 切換至遠端 / 深層兇手時：保留原本紅點痛處，並拉出 3D 虛線連接至金色兇手位置
            if (this.state.originPainPoint && focusTarget && this.state.originPainPoint.distanceTo(focusTarget) >= 0.14) {
                this.sceneView.placeOriginPainPin(this.state.originPainPoint, this.state.originPainNormal);
                this.sceneView.updateReferralLine(this.state.originPainPoint, focusTarget);
            } else {
                this.sceneView.placeOriginPainPin(null, null);
                this.sceneView.updateReferralLine(null, null);
            }

            if (focusTarget) {
                this.sceneView.focusOnPoint(focusTarget, culprit.viewSide || 'front');
            }
        }

        this.sceneView.updateAllMaterials(this.state);

        const culpritOptions = painZone
            ? painZone.culprits
                .map(ref => {
                    const c = this.model.getCulpritById(ref.id);
                    return c ? { id: c.id, name: c.name, role: ref.role, tag: ref.tag, isDeep: c.isDeep } : null;
                })
                .filter(Boolean)
            : [];

        const acus = acuIds.map(id => this.model.getAcupointById(id)).filter(Boolean);
        const exercises = (culprit.exerciseIds || []).map(id => this.model.getExerciseById(id)).filter(Boolean);

        this.hudView.renderDiagnosisDrawer({
            badgeText: culprit.isDeep ? '深層隱藏兇手（已自動透視）' : '痛點排查結果',
            zoneTag: painZone ? painZone.title : '關鍵肌群定位',
            title: culprit.name,
            subtitle: clickedMeshTitle ? `你點選的位置：${clickedMeshTitle}` : (culprit.isDeep ? '已自動將表層肌群半透明化，方便觀察深層位置' : '高亮處為主要肇事肌群，光標為建議按壓點'),
            canHideMesh: Boolean(this.state.selectedMesh),
            culpritOptions,
            activeCulpritId: culprit.id,
            selfTest: culprit.selfTest,
            why: culprit.why,
            locate: culprit.howToRelease ? culprit.howToRelease.locate : '',
            method: culprit.howToRelease ? culprit.howToRelease.method : '',
            exercises,
            redFlag: culprit.redFlag || this.model.getDefaultRedFlag(),
            acupoints: acus,
            activeAcuId: this.state.selectedAcuId
        });
    }

    selectAcupointById(acuId, preferredSideSign = null) {
        const acu = this.model.getAcupointById(acuId);
        if (!acu) return;

        const sideSign = preferredSideSign !== null ? preferredSideSign : this.state.preferredSideSign;
        const marker = this.sceneView.findAcupointMarkerById(acuId, sideSign);

        this.state.selectedAcuId = acu.id;
        this.state.relatedAcuIds = [acu.id];

        if (marker) {
            this.sceneView.placeSurfacePin(marker.pos, marker.normal);
            this.sceneView.focusOnPoint(marker.pos, acu.viewSide || 'front');
        }

        // 若目前已有選中兇手且包含此穴道，只移動焦點與更新按鈕高亮；否則開穴道專頁
        const currentCulprit = this.state.selectedCulpritId ? this.model.getCulpritById(this.state.selectedCulpritId) : null;
        if (currentCulprit && (currentCulprit.acupointIds || []).includes(acu.id)) {
            this.state.relatedAcuIds = currentCulprit.acupointIds;
            this.sceneView.updateAllMaterials(this.state);
            return;
        }

        this.state.selectedPainZoneId = null;
        this.state.selectedCulpritId = null;
        this.state.selectedMesh = null;
        this.state.highlightedMeshes.clear();
        this.sceneView.updateAllMaterials(this.state);

        // 找出引用此穴道的首要兇手，帶出對應的改善運動
        const linkedCulprit = this.model.culprits.find(c => (c.acupointIds || []).includes(acu.id));
        const acuExercises = linkedCulprit
            ? (linkedCulprit.exerciseIds || []).map(id => this.model.getExerciseById(id)).filter(Boolean)
            : [];

        this.hudView.renderDiagnosisDrawer({
            badgeText: '經絡穴道定位',
            zoneTag: acu.meridian,
            title: acu.name,
            subtitle: '點擊 3D 模型上的金黃色光標位置進行按壓',
            canHideMesh: false,
            culpritOptions: [],
            activeCulpritId: null,
            selfTest: null,
            why: `屬於「${acu.meridian}」，按壓此處有明顯痠脹感通常代表對應經絡與周邊肌筋膜氣血瘀滯。`,
            locate: acu.location,
            method: acu.method,
            exercises: acuExercises,
            redFlag: this.model.getDefaultRedFlag(),
            acupoints: [acu],
            activeAcuId: acu.id
        });
    }

    handleSearchInput(query) {
        const matches = this.model.searchAll(query);
        this.hudView.renderSearchResults(matches, query);
    }

    toggleLayer(layerName) {
        this.state.layers[layerName] = !this.state.layers[layerName];
        this.sceneView.setLayerVisibility(layerName, this.state.layers[layerName]);
        this.hudView.updateLayerButtons(this.state.layers);
    }

    setXrayPercent(percent) {
        this.state.xrayPercent = percent;
        this.hudView.updateXrayDisplay(percent);
        this.sceneView.updateAllMaterials(this.state);
    }

    hideSelectedStructure() {
        if (!this.state.selectedMesh || !this.state.selectedMesh.visible) return;
        this.state.selectedMesh.visible = false;
        this.state.hiddenMeshes.add(this.state.selectedMesh);
        this.state.highlightedMeshes.delete(this.state.selectedMesh);
        this.state.selectedMesh = null;
        this.sceneView.invalidateVisibleCandidates();
        this.sceneView.hideAllPinsAndLine();
        this.hudView.updateHiddenCounter(this.state.hiddenMeshes.size);
        this.hudView.closeDrawer();
        this.sceneView.updateAllMaterials(this.state);
    }

    restoreHiddenStructures() {
        this.state.hiddenMeshes.forEach(m => { m.visible = true; });
        this.state.hiddenMeshes.clear();
        this.sceneView.invalidateVisibleCandidates();
        this.hudView.updateHiddenCounter(0);
    }

    focusCurrentSelection() {
        this.sceneView.focusActivePin();
    }

    setCameraView(side) {
        this.sceneView.setCameraView(side);
    }

    zoomCamera(delta) {
        this.sceneView.zoomCamera(delta);
    }

    async handleLocalGLBUpload(file) {
        this.state.selectedPainZoneId = null;
        this.state.selectedCulpritId = null;
        this.state.selectedAcuId = null;
        this.state.selectedMesh = null;
        this.state.highlightedMeshes.clear();
        this.state.relatedAcuIds = [];
        this.state.hiddenMeshes.clear();
        this.hudView.updateHiddenCounter(0);
        this.hudView.closeDrawer();
        await this.sceneView.loadLocalGLB(file);
        this.sceneView.updateAllMaterials(this.state);
    }

    resetAll() {
        this.state.selectedPainZoneId = null;
        this.state.selectedCulpritId = null;
        this.state.selectedAcuId = null;
        this.state.selectedMesh = null;
        this.state.preferredSideSign = null;
        this.state.originPainPoint = null;
        this.state.originPainNormal = null;
        this.state.highlightedMeshes.clear();
        this.state.relatedAcuIds = [];
        this.state.xrayPercent = 0;

        this.sceneView.hideAllPinsAndLine();
        this.hudView.updateXrayDisplay(0);
        this.restoreHiddenStructures();
        this.sceneView.updateAllMaterials(this.state);
        this.hudView.closeDrawer();
        this.sceneView.setCameraView('front');
    }
}
