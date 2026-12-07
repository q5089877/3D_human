export class AnatomySceneView {
    constructor(containerEl, dataModel, callbacks) {
        this.container = containerEl;
        this.model = dataModel;
        this.callbacks = callbacks;

        this.isDebugMode = new URLSearchParams(window.location.search).get('debug') === '1';
        this.mobileSheetStage = 'closed'; // 'closed' | 'peek' | 'half' | 'full'

        this.interactiveObjects = [];
        this.bodyMeshesOnly = [];
        this.acupointWorldMarkers = [];
        this._visibleCandidatesCache = null;

        this.baseMaterialPools = {
            muscle: new Map(),
            fascia: new Map(),
            skeleton: new Map()
        };
        this.hoverMaterialCache = new Map();
        this.activeHighlightMeshes = new Set();

        this.humanBodyCenter = new THREE.Vector3(0, 0.1, 0);
        this.humanBodyBounds = new THREE.Box3();

        this.targetCameraPos = null;
        this.targetControlsLookAt = null;
        this.totalLoadedMeshes = 0;
        this.hoveredMesh = null;
        this.pointerDownPos = { x: 0, y: 0 };
        this.pointerDownTime = 0;

        this._pendingPointerEvent = null;
        this._hoverRafId = null;
        this._renderRafId = null;
        this._pulseTimerId = null;
        this._sharedDracoLoader = null;
        this._sharedAcuGeo = new THREE.SphereGeometry(0.02, 16, 16);
        this._sharedAcuHitGeo = new THREE.SphereGeometry(0.058, 10, 10);
        this._sharedAcuHitMat = new THREE.MeshBasicMaterial({
            transparent: true,
            opacity: 0,
            depthWrite: false
        });
        this._tmpToCam = new THREE.Vector3();

        // 穴道正反面材質（背面自動淡化，消除前後穿透視覺混淆）
        this.acuMats = {
            dim: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, emissive: 0xd97706, emissiveIntensity: 0.8 }),
            active: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf59e0b, emissiveIntensity: 1.5 }),
            related: new THREE.MeshStandardMaterial({ color: 0x6ee7b7, emissive: 0x10b981, emissiveIntensity: 1.3 }),
            dimBack: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, emissive: 0xd97706, emissiveIntensity: 0.4, transparent: true, opacity: 0.22, depthWrite: false }),
            activeBack: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf59e0b, emissiveIntensity: 0.9, transparent: true, opacity: 0.42, depthWrite: false }),
            relatedBack: new THREE.MeshStandardMaterial({ color: 0x6ee7b7, emissive: 0x10b981, emissiveIntensity: 0.7, transparent: true, opacity: 0.32, depthWrite: false })
        };

        this.highlightMat = new THREE.MeshStandardMaterial({
            color: 0xfb7185,
            roughness: 0.42,
            metalness: 0.05,
            emissive: 0xff2a55,
            emissiveIntensity: 0.65,
            side: THREE.DoubleSide
        });

        this._initThree();
        this._bindEvents();
    }

    _initThree() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x090d16);
        this.scene.fog = new THREE.FogExp2(0x090d16, 0.032);

        this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.02, 100);
        this.camera.position.set(0, 0.6, 5.8);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.container.appendChild(this.renderer.domElement);

        this.scene.add(new THREE.AmbientLight(0xffffff, 0.68));
        const keyLight = new THREE.DirectionalLight(0xfffaf8, 1.15);
        keyLight.position.set(3.5, 6.0, 5.5);
        this.scene.add(keyLight);
        const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
        fillLight.position.set(-4.5, 2.5, 3.5);
        this.scene.add(fillLight);
        const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.8);
        rimLight.position.set(0, 4.5, -5.5);
        this.scene.add(rimLight);

        const gridHelper = new THREE.GridHelper(10, 24, 0x1e293b, 0x131b2b);
        gridHelper.position.y = -2.1;
        this.scene.add(gridHelper);

        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.07;
        this.controls.target.set(0, 0.1, 0);
        this.controls.minDistance = 0.4;
        this.controls.maxDistance = 10;
        this.controls.touches = {
            ONE: THREE.TOUCH.ROTATE,
            TWO: THREE.TOUCH.DOLLY_PAN
        };

        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.clock = new THREE.Clock();

        this.skeletonGroup = new THREE.Group();
        this.muscleGroup = new THREE.Group();
        this.fasciaGroup = new THREE.Group();
        this.fasciaGroup.visible = false;
        this.allAcupointGroup = new THREE.Group();
        this.allAcupointGroup.visible = false;
        this.scene.add(this.skeletonGroup, this.muscleGroup, this.fasciaGroup, this.allAcupointGroup);

        // 金色光標：實際該按壓的兇手 / 穴道位置
        this.activePinGroup = new THREE.Group();
        const pinCore = new THREE.Mesh(
            new THREE.SphereGeometry(0.018, 20, 20),
            new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })
        );
        const pinRingOuter = new THREE.Mesh(
            new THREE.RingGeometry(0.026, 0.044, 32),
            new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthTest: false })
        );
        this.activePinGroup.add(pinCore, pinRingOuter);
        this.activePinGroup.visible = false;
        this.activePinGroup.renderOrder = 1000;
        this.scene.add(this.activePinGroup);

        // 紅色光標：使用者原本點擊的「體感痛處」（轉移痛對照用）
        this.originPainPinGroup = new THREE.Group();
        const originCore = new THREE.Mesh(
            new THREE.SphereGeometry(0.016, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0xf43f5e, depthTest: false })
        );
        const originRing = new THREE.Mesh(
            new THREE.RingGeometry(0.024, 0.038, 24),
            new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthTest: false })
        );
        this.originPainPinGroup.add(originCore, originRing);
        this.originPainPinGroup.visible = false;
        this.originPainPinGroup.renderOrder = 999;
        this.scene.add(this.originPainPinGroup);

        // 3D 轉移痛虛線：連接「紅點（痛處）➔ 金點（真兇）」
        const lineGeo = new THREE.BufferGeometry();
        const lineMat = new THREE.LineDashedMaterial({
            color: 0x38bdf8,
            dashSize: 0.04,
            gapSize: 0.025,
            transparent: true,
            opacity: 0.88,
            depthTest: false
        });
        this.referralLine = new THREE.Line(lineGeo, lineMat);
        this.referralLine.visible = false;
        this.referralLine.renderOrder = 998;
        this.scene.add(this.referralLine);
    }

    _bindEvents() {
        window.addEventListener('resize', () => this.onWindowResize());
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) this.requestRender();
        });
        this.renderer.domElement.addEventListener('pointermove', (e) => this.onPointerMove(e));
        this.renderer.domElement.addEventListener('pointerdown', (e) => this.onPointerDown(e));
        this.renderer.domElement.addEventListener('pointerup', (e) => this.onPointerUp(e));
        this.controls.addEventListener('start', () => {
            this.targetCameraPos = null;
            this.targetControlsLookAt = null;
            this.requestRender();
        });
        this.controls.addEventListener('change', () => {
            this.requestRender();
        });
    }

    /**
     * 按需渲染（On-Demand Rendering）：
     * - 操作/阻尼/運鏡期間以 60fps 渲染
     * - 僅剩光標脈動時降至 ~16fps 省電模式
     * - 完全靜止或分頁背景化時停止 RAF，降低手機發熱與耗電
     */
    requestRender() {
        if (document.hidden) return;
        if (this._pulseTimerId !== null) {
            clearTimeout(this._pulseTimerId);
            this._pulseTimerId = null;
        }
        if (this._renderRafId !== null) return;
        this._renderRafId = requestAnimationFrame(() => this._renderFrame());
    }

    startRenderLoop() {
        this.requestRender();
    }

    _renderFrame() {
        this._renderRafId = null;
        const t = this.clock.getElapsedTime();

        const hasPinPulse = (this.activePinGroup && this.activePinGroup.visible) ||
            (this.originPainPinGroup && this.originPainPinGroup.visible);

        if (this.activePinGroup && this.activePinGroup.visible) {
            const pulse = 1 + Math.sin(t * 6) * 0.22;
            this.activePinGroup.children[1].scale.set(pulse, pulse, 1);
        }
        if (this.originPainPinGroup && this.originPainPinGroup.visible) {
            const pulseOrigin = 1 + Math.cos(t * 5) * 0.18;
            this.originPainPinGroup.children[1].scale.set(pulseOrigin, pulseOrigin, 1);
        }

        let isLerping = false;
        if (this.targetCameraPos && this.targetControlsLookAt) {
            this.camera.position.lerp(this.targetCameraPos, 0.1);
            this.controls.target.lerp(this.targetControlsLookAt, 0.1);
            if (this.camera.position.distanceTo(this.targetCameraPos) < 0.035 &&
                this.controls.target.distanceTo(this.targetControlsLookAt) < 0.02) {
                this.camera.position.copy(this.targetCameraPos);
                this.controls.target.copy(this.targetControlsLookAt);
                this.targetCameraPos = null;
                this.targetControlsLookAt = null;
            } else {
                isLerping = true;
            }
        }

        const controlsMoved = this.controls.update();

        if (this.allAcupointGroup.visible && this.acupointWorldMarkers.length > 0) {
            this._updateAcupointFacing();
        }

        this.renderer.render(this.scene, this.camera);

        if (isLerping || controlsMoved) {
            this.requestRender();
        } else if (hasPinPulse && !document.hidden) {
            this._pulseTimerId = setTimeout(() => {
                this._pulseTimerId = null;
                this.requestRender();
            }, 60);
        }
    }

    _updateAcupointFacing() {
        for (let i = 0; i < this.acupointWorldMarkers.length; i++) {
            const marker = this.acupointWorldMarkers[i];
            this._tmpToCam.subVectors(this.camera.position, marker.pos).normalize();
            const isFront = marker.normal.dot(this._tmpToCam) >= -0.05;
            const role = marker.role || 'dim';
            const targetMat = isFront ? this.acuMats[role] : this.acuMats[`${role}Back`];
            if (marker.mesh.material !== targetMat) {
                marker.mesh.material = targetMat;
            }
        }
    }

    _getGLTFLoader() {
        if (!this._sharedDracoLoader) {
            this._sharedDracoLoader = new THREE.DRACOLoader();
            const decoderPath = (this.model.config && this.model.config.assets && this.model.config.assets.dracoDecoderPath) ||
                'https://www.gstatic.com/draco/versioned/decoders/1.4.1/';
            this._sharedDracoLoader.setDecoderPath(decoderPath);
        }
        const loader = new THREE.GLTFLoader();
        loader.setDRACOLoader(this._sharedDracoLoader);
        return loader;
    }

    _getOrCreatePooledMaterial(origMat, effectiveType) {
        const pool = this.baseMaterialPools[effectiveType] || this.baseMaterialPools.muscle;
        const key = origMat ? origMat.uuid : 'default';
        if (pool.has(key)) return pool.get(key);

        const cloned = origMat ? origMat.clone() : new THREE.MeshStandardMaterial({ color: 0xcc6666 });
        cloned.transparent = false;
        cloned.opacity = 1.0;
        cloned.depthWrite = true;
        cloned.side = THREE.DoubleSide;
        pool.set(key, cloned);
        return cloned;
    }

    _getHoverMaterial(baseMat) {
        if (!baseMat) return this.highlightMat;
        if (this.hoverMaterialCache.has(baseMat)) return this.hoverMaterialCache.get(baseMat);

        const hoverMat = baseMat.clone();
        hoverMat.transparent = false;
        hoverMat.opacity = 1.0;
        hoverMat.depthWrite = true;
        if (hoverMat.emissive) {
            hoverMat.emissive.setHex(0xe11d48);
            hoverMat.emissiveIntensity = 0.35;
        }
        this.hoverMaterialCache.set(baseMat, hoverMat);
        return hoverMat;
    }

    _disposeMaterialPools() {
        const disposeMat = (m) => {
            if (!m) return;
            if (m.map) m.map.dispose();
            if (m.normalMap) m.normalMap.dispose();
            if (m.roughnessMap) m.roughnessMap.dispose();
            m.dispose();
        };
        Object.values(this.baseMaterialPools).forEach(pool => {
            pool.forEach(disposeMat);
            pool.clear();
        });
        this.hoverMaterialCache.forEach(disposeMat);
        this.hoverMaterialCache.clear();
    }

    _disposeGroupGeometries(group) {
        group.traverse((child) => {
            if (child.isMesh && child.geometry) {
                child.geometry.dispose();
            }
        });
        group.clear();
    }

    invalidateVisibleCandidates() {
        this._visibleCandidatesCache = null;
    }

    setMobileSheetStage(stage) {
        this.mobileSheetStage = stage || 'closed';
    }

    _isFloatingLabelMesh(mesh) {
        const nameLower = (mesh.name || '').toLowerCase();
        return nameLower.includes('system') || nameLower.includes('text') || nameLower.includes('label') || nameLower.includes('title');
    }

    _computeCleanHumanBounds(rootObj) {
        const cleanBox = new THREE.Box3();
        rootObj.updateMatrixWorld(true);
        rootObj.traverse((child) => {
            if (child.isMesh && !this._isFloatingLabelMesh(child)) {
                child.geometry.computeBoundingBox();
                const meshBox = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld);
                cleanBox.union(meshBox);
            }
        });
        return cleanBox;
    }

    async loadCloudAssets() {
        this.callbacks.onLoadProgress(12, '正在下載中文解剖學資料庫', '載入標準中文解剖學對照表...', this.totalLoadedMeshes);
        await this.model.loadExternalDictionary();

        const assets = this.model.config.assets;
        const loader = this._getGLTFLoader();
        const loadGLBAsync = (url, onProgress) => new Promise((resolve, reject) => {
            loader.load(url, resolve, onProgress, reject);
        });

        let hasSharedTransform = false;
        let sharedScale = 1;
        let sharedCenter = new THREE.Vector3();

        this.callbacks.onLoadProgress(24, '正在載入 Z-Anatomy 骨骼系統', '下載並解壓縮骨骼網格 (skeleton.glb)...', this.totalLoadedMeshes);
        try {
            const skelGltf = await loadGLBAsync(assets.skeletonGLB, (xhr) => {
                if (xhr.total > 0) {
                    this.callbacks.onLoadProgress(24 + (xhr.loaded / xhr.total) * 24, null, null, this.totalLoadedMeshes);
                }
            });
            const skelScene = skelGltf.scene;
            const box = this._computeCleanHumanBounds(skelScene);
            const size = box.getSize(new THREE.Vector3());
            sharedCenter = box.getCenter(new THREE.Vector3());
            sharedScale = 4.2 / Math.max(size.x, size.y, size.z);
            hasSharedTransform = true;
            this._normalizeAndIndexModel(skelScene, 'skeleton', sharedScale, sharedCenter, this.skeletonGroup);
            this.requestRender();
        } catch (err) {
            console.warn('[Scene] 骨骼模型載入失敗:', err);
        }

        this.callbacks.onLoadProgress(50, '正在載入 Z-Anatomy 肌肉系統', '下載並解壓縮精細肌肉網格 (muscular.glb)...', this.totalLoadedMeshes);
        const loadMusclesFrom = async (url) => {
            const muscGltf = await loadGLBAsync(url, (xhr) => {
                if (xhr.total > 0) {
                    this.callbacks.onLoadProgress(50 + (xhr.loaded / xhr.total) * 45, null, null, this.totalLoadedMeshes);
                }
            });
            const muscScene = muscGltf.scene;
            if (!hasSharedTransform) {
                const box = this._computeCleanHumanBounds(muscScene);
                const size = box.getSize(new THREE.Vector3());
                sharedCenter = box.getCenter(new THREE.Vector3());
                sharedScale = 4.2 / Math.max(size.x, size.y, size.z);
                hasSharedTransform = true;
            }
            this._normalizeAndIndexModel(muscScene, 'muscle', sharedScale, sharedCenter, this.muscleGroup);
            this.snapAcupointsToAnatomyMeshes();
            this.invalidateVisibleCandidates();
            this.model.validateData(this.bodyMeshesOnly, this.acupointWorldMarkers, this.humanBodyBounds);
            this.requestRender();
        };

        try {
            await loadMusclesFrom(assets.muscularGLB);
            this.callbacks.onLoadProgress(100, '3D 痛點診斷系統準備完成', '點擊不舒服的位置，系統自動幫你找深層兇手與按法！', this.totalLoadedMeshes);
        } catch (err) {
            try {
                await loadMusclesFrom(assets.fallbackMusclesGLB);
                this.callbacks.onLoadProgress(100, '3D 痛點診斷系統準備完成', '已透過備援線路載入肌肉模型', this.totalLoadedMeshes);
            } catch (err2) {
                console.error('[Scene] 肌肉模型載入失敗:', err2);
                this.callbacks.onLoadProgress(100, '雲端連線受限', '請點擊右上角「匯入本地 .GLB」載入模型檔', this.totalLoadedMeshes);
            }
        }
    }

    async loadLocalGLB(file) {
        if (!file) return;
        const url = URL.createObjectURL(file);
        this.callbacks.onLoadProgress(25, '正在解析本地 3D 模型', `載入檔案：${file.name}...`, 0);

        try {
            const loader = this._getGLTFLoader();
            const gltf = await new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));

            this._disposeGroupGeometries(this.skeletonGroup);
            this._disposeGroupGeometries(this.muscleGroup);
            this._disposeGroupGeometries(this.fasciaGroup);
            this.allAcupointGroup.clear();
            this._disposeMaterialPools();

            this.interactiveObjects.length = 0;
            this.bodyMeshesOnly.length = 0;
            this.acupointWorldMarkers.length = 0;
            this.activeHighlightMeshes.clear();
            this.hoveredMesh = null;
            this.totalLoadedMeshes = 0;
            this.hideAllPinsAndLine();

            const rootScene = gltf.scene;
            const box = this._computeCleanHumanBounds(rootScene);
            const size = box.getSize(new THREE.Vector3());
            const center = box.getCenter(new THREE.Vector3());
            const scale = 4.2 / Math.max(size.x, size.y, size.z);

            this._normalizeAndIndexModel(rootScene, 'muscle', scale, center, this.muscleGroup);
            this.snapAcupointsToAnatomyMeshes();
            this.invalidateVisibleCandidates();
            this.model.validateData(this.bodyMeshesOnly, this.acupointWorldMarkers, this.humanBodyBounds);
            this.requestRender();
            this.callbacks.onLoadProgress(100, '本地模型載入完成', `已成功解析 ${this.totalLoadedMeshes} 個網格`, this.totalLoadedMeshes);
        } catch (err) {
            console.error('[Scene] 本地 GLB 載入失敗:', err);
            this.callbacks.onLoadProgress(100, '模型格式解析失敗', '請確認檔案為標準 .glb 或 .gltf 格式', this.totalLoadedMeshes);
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    _normalizeAndIndexModel(rootObj, layerType, scale, center, targetGroup) {
        rootObj.scale.setScalar(scale);
        rootObj.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
        rootObj.updateMatrixWorld(true);

        const fasciaMeshesToReparent = [];

        rootObj.traverse((child) => {
            if (!child.isMesh) return;

            if (this._isFloatingLabelMesh(child)) {
                child.visible = false;
                return;
            }

            this.totalLoadedMeshes++;

            const rawName = child.name || `Structure_${this.totalLoadedMeshes}`;
            const isFascia = layerType === 'muscle' && this.model.isFasciaMesh(rawName);
            const effectiveType = isFascia ? 'fascia' : layerType;
            const pooledMat = this._getOrCreatePooledMaterial(child.material, effectiveType);
            child.material = pooledMat;

            const displayInfo = this.model.resolveAnatomyDisplayInfo(rawName);

            child.geometry.computeBoundingBox();
            const worldBox = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld);
            const worldCenter = worldBox.getCenter(new THREE.Vector3());
            const worldSize = worldBox.getSize(new THREE.Vector3());

            child.userData = {
                type: effectiveType,
                zone: this.model.classifyAnatomicalZone(rawName),
                rawName: rawName,
                normName: this.model.normalizeToken(rawName),
                cleanEnName: displayInfo.cleanEnName,
                zhTitle: displayInfo.zhTitle,
                latin: displayInfo.latin,
                funcDesc: displayInfo.funcDesc,
                worldBox: worldBox,
                worldCenter: worldCenter,
                worldSize: worldSize,
                baseMaterial: pooledMat
            };

            if (isFascia) {
                fasciaMeshesToReparent.push(child);
            }

            this.interactiveObjects.push(child);
            this.bodyMeshesOnly.push(child);
        });

        targetGroup.add(rootObj);

        fasciaMeshesToReparent.forEach(mesh => {
            this.fasciaGroup.attach(mesh);
        });
    }

    snapAcupointsToAnatomyMeshes() {
        this.allAcupointGroup.clear();
        this.acupointWorldMarkers.length = 0;

        for (let i = this.interactiveObjects.length - 1; i >= 0; i--) {
            if (this.interactiveObjects[i].userData && this.interactiveObjects[i].userData.type === 'acupoint') {
                this.interactiveObjects.splice(i, 1);
            }
        }

        this.scene.updateMatrixWorld(true);
        const snapRay = new THREE.Raycaster();

        this.humanBodyBounds = new THREE.Box3();
        this.bodyMeshesOnly.forEach(m => {
            if (m.userData.type !== 'fascia') {
                this.humanBodyBounds.union(m.userData.worldBox);
            }
        });
        this.humanBodyCenter = this.humanBodyBounds.getCenter(new THREE.Vector3());

        this.bodyMeshesOnly.forEach(m => {
            m.userData.zone = this.model.classifyAnatomicalZone(m.userData.rawName, m.userData.worldCenter, this.humanBodyBounds);
        });

        const nonFasciaMeshes = this.bodyMeshesOnly.filter(m => m.userData.type !== 'fascia');

        this.model.acupoints.forEach(acu => {
            const normKeywords = (acu.meshKeywords || []).map(kw => this.model.normalizeToken(kw));

            const matchedMeshes = nonFasciaMeshes.filter(m => {
                if (m.userData.zone !== acu.zone) return false;
                return normKeywords.some(kw => m.userData.normName.includes(kw));
            });

            if (matchedMeshes.length === 0) return;

            const sideGroups = acu.bilateral
                ? [
                    matchedMeshes.filter(m => m.userData.worldCenter.x < this.humanBodyCenter.x - 0.01),
                    matchedMeshes.filter(m => m.userData.worldCenter.x > this.humanBodyCenter.x + 0.01)
                ].filter(g => g.length > 0)
                : [matchedMeshes];

            const sameZoneMeshes = nonFasciaMeshes.filter(m => m.userData.zone === acu.zone);

            sideGroups.forEach(groupMeshes => {
                const targetBox = new THREE.Box3();
                groupMeshes.forEach(m => targetBox.union(m.userData.worldBox));
                const tCenter = targetBox.getCenter(new THREE.Vector3());
                const tSize = targetBox.getSize(new THREE.Vector3());

                const sideSign = tCenter.x >= this.humanBodyCenter.x ? 1 : -1;
                const [ox, oy, oz] = acu.offsetRatio || [0, 0, 0];

                const idealPoint = new THREE.Vector3(
                    tCenter.x + ox * tSize.x * sideSign,
                    tCenter.y + oy * tSize.y,
                    tCenter.z + oz * tSize.z
                );

                const [rx, ry, rz] = acu.rayDir || [0, 0, 1];
                const rayDirVec = new THREE.Vector3(rx * sideSign, ry, rz).normalize();
                const rayOrigin = idealPoint.clone().addScaledVector(rayDirVec, 1.2);
                const rayTowardBody = rayDirVec.clone().negate();

                snapRay.set(rayOrigin, rayTowardBody);
                const hits = snapRay.intersectObjects(sameZoneMeshes, false);

                let finalSurfacePos = idealPoint;
                let surfaceNormal = rayDirVec.clone();

                if (hits.length > 0) {
                    if (hits[0].face) {
                        surfaceNormal = hits[0].face.normal.clone().transformDirection(hits[0].object.matrixWorld).normalize();
                        if (surfaceNormal.dot(rayDirVec) < 0) {
                            surfaceNormal.negate();
                        }
                    }
                    finalSurfacePos = hits[0].point.clone().addScaledVector(surfaceNormal, 0.008);
                }

                // 視覺球體（小巧 r=0.02）+ 透明放大碰撞盒（r=0.058，解決手機點不中問題）
                const visualMesh = new THREE.Mesh(this._sharedAcuGeo, this.acuMats.dim);
                visualMesh.position.copy(finalSurfacePos);

                const hitProxyMesh = new THREE.Mesh(this._sharedAcuHitGeo, this._sharedAcuHitMat);
                hitProxyMesh.position.copy(finalSurfacePos);
                hitProxyMesh.userData = {
                    type: 'acupoint',
                    acuId: acu.id,
                    zhTitle: acu.name,
                    sideSign,
                    visualMesh
                };

                this.allAcupointGroup.add(visualMesh, hitProxyMesh);
                this.interactiveObjects.push(hitProxyMesh);
                this.acupointWorldMarkers.push({
                    acuId: acu.id,
                    zone: acu.zone,
                    sideSign,
                    role: 'dim',
                    pos: finalSurfacePos,
                    normal: surfaceNormal,
                    mesh: visualMesh,
                    hitProxy: hitProxyMesh
                });
            });
        });

        this.invalidateVisibleCandidates();
    }

    findMeshesForCulprit(culprit, preferredSideSign = null) {
        if (!culprit || !culprit.meshKeywords) return [];
        const normKeywords = culprit.meshKeywords.map(k => this.model.normalizeToken(k));
        let matches = this.bodyMeshesOnly.filter(m => {
            if (m.userData.type === 'fascia') return false;
            return normKeywords.some(kw => m.userData.normName.includes(kw));
        });

        if (preferredSideSign !== null && matches.length > 1) {
            const sided = matches.filter(m => {
                const s = m.userData.worldCenter.x >= this.humanBodyCenter.x ? 1 : -1;
                return s === preferredSideSign;
            });
            if (sided.length > 0) matches = sided;
        }
        return matches;
    }

    getCenterOfMeshes(meshes) {
        if (!meshes || meshes.length === 0) return null;
        const box = new THREE.Box3();
        meshes.forEach(m => box.union(m.userData.worldBox));
        return box.getCenter(new THREE.Vector3());
    }

    getVisibleCandidates() {
        if (this._visibleCandidatesCache) return this._visibleCandidatesCache;

        this._visibleCandidatesCache = this.interactiveObjects.filter(obj => {
            if (!obj.visible || !obj.userData) return false;
            if (obj.userData.type === 'acupoint') return this.allAcupointGroup.visible;
            if (obj.userData.type === 'muscle') return this.muscleGroup.visible;
            if (obj.userData.type === 'fascia') return this.fasciaGroup.visible;
            if (obj.userData.type === 'skeleton') return this.skeletonGroup.visible;
            return true;
        });
        return this._visibleCandidatesCache;
    }

    _updateMouseNDC(event) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    }

    onPointerDown(event) {
        this.pointerDownPos = { x: event.clientX, y: event.clientY };
        this.pointerDownTime = performance.now();
        this.requestRender();
    }

    onPointerMove(event) {
        if (event.pointerType === 'touch') return;
        this._pendingPointerEvent = event;
        if (this._hoverRafId !== null) return;

        this._hoverRafId = requestAnimationFrame(() => {
            this._hoverRafId = null;
            const e = this._pendingPointerEvent;
            if (!e) return;

            this._updateMouseNDC(e);
            this.raycaster.setFromCamera(this.mouse, this.camera);

            const intersects = this.raycaster.intersectObjects(this.getVisibleCandidates(), false);
            const nextHovered = intersects.length > 0 ? intersects[0].object : null;

            if (nextHovered !== this.hoveredMesh) {
                const prevHovered = this.hoveredMesh;
                this.hoveredMesh = nextHovered;
                this.renderer.domElement.style.cursor = nextHovered ? 'pointer' : 'grab';
                this.callbacks.onHoverChange(prevHovered, nextHovered, e.clientX, e.clientY);
            } else if (nextHovered) {
                this.callbacks.onHoverPosition(e.clientX, e.clientY);
            }
        });
    }

    onPointerUp(event) {
        // 雙重防誤觸門檻：位移 < 6px(桌機)/8px(觸控) 且按壓時間 < 280ms 才判定為點擊
        const moveThreshold = event.pointerType === 'touch' ? 8 : 6;
        const dist = Math.hypot(event.clientX - this.pointerDownPos.x, event.clientY - this.pointerDownPos.y);
        const elapsed = performance.now() - this.pointerDownTime;
        if (dist > moveThreshold || elapsed > 280) return;

        this._updateMouseNDC(event);
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const intersects = this.raycaster.intersectObjects(this.getVisibleCandidates(), false);

        if (intersects.length > 0) {
            const hit = intersects[0];
            if (hit.object.userData.type === 'acupoint') {
                this.callbacks.onAcupointMarkerClicked(hit.object.userData.acuId, hit.object.userData.sideSign);
            } else {
                if (this.isDebugMode && this.callbacks.onDebugPick) {
                    this._emitDebugPick(hit);
                }
                this.callbacks.onBodySurfaceClicked(hit);
            }
        }
    }

    _emitDebugPick(hit) {
        const mesh = hit.object;
        const ud = mesh.userData || {};
        const p = hit.point;
        let normal = new THREE.Vector3(0, 0, 1);
        if (hit.face) {
            normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld).normalize();
        }
        const c = ud.worldCenter || new THREE.Vector3();
        const s = ud.worldSize || new THREE.Vector3(1, 1, 1);
        const sideSign = c.x >= this.humanBodyCenter.x ? 1 : -1;
        const offsetRatio = [
            Number((((p.x - c.x) / Math.max(s.x, 0.001)) * sideSign).toFixed(2)),
            Number(((p.y - c.y) / Math.max(s.y, 0.001)).toFixed(2)),
            Number(((p.z - c.z) / Math.max(s.z, 0.001)).toFixed(2))
        ];
        const rayDir = [
            Number((normal.x * sideSign).toFixed(2)),
            Number(normal.y.toFixed(2)),
            Number(normal.z.toFixed(2))
        ];

        this.callbacks.onDebugPick({
            rawName: ud.rawName || mesh.name,
            normName: ud.normName || '',
            zhTitle: ud.zhTitle || '',
            zone: ud.zone || 'torso',
            worldPoint: [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))],
            worldNormal: [Number(normal.x.toFixed(2)), Number(normal.y.toFixed(2)), Number(normal.z.toFixed(2))],
            offsetRatio,
            rayDir
        });
    }

    placeSurfacePin(pos, normal) {
        this.activePinGroup.position.copy(pos);
        if (normal) {
            this.activePinGroup.position.addScaledVector(normal, 0.008);
            this.activePinGroup.lookAt(this.activePinGroup.position.clone().add(normal));
        }
        this.activePinGroup.visible = true;
        this.requestRender();
    }

    placeOriginPainPin(pos, normal) {
        if (!pos) {
            this.originPainPinGroup.visible = false;
            this.requestRender();
            return;
        }
        this.originPainPinGroup.position.copy(pos);
        if (normal) {
            this.originPainPinGroup.position.addScaledVector(normal, 0.01);
            this.originPainPinGroup.lookAt(this.originPainPinGroup.position.clone().add(normal));
        }
        this.originPainPinGroup.visible = true;
        this.requestRender();
    }

    updateReferralLine(fromPos, toPos) {
        if (!fromPos || !toPos || fromPos.distanceTo(toPos) < 0.14) {
            this.referralLine.visible = false;
            this.requestRender();
            return;
        }

        const mid = new THREE.Vector3().addVectors(fromPos, toPos).multiplyScalar(0.5);
        const outward = new THREE.Vector3(mid.x - this.humanBodyCenter.x, 0.08, mid.z - this.humanBodyCenter.z);
        if (outward.lengthSq() > 0.0001) {
            outward.normalize().multiplyScalar(0.12);
            mid.add(outward);
        }

        const curve = new THREE.QuadraticBezierCurve3(fromPos.clone(), mid, toPos.clone());
        const points = curve.getPoints(28);

        this.referralLine.geometry.dispose();
        this.referralLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
        this.referralLine.computeLineDistances();
        this.referralLine.visible = true;
        this.requestRender();
    }

    hideAllPinsAndLine() {
        if (this.activePinGroup) this.activePinGroup.visible = false;
        if (this.originPainPinGroup) this.originPainPinGroup.visible = false;
        if (this.referralLine) this.referralLine.visible = false;
        this.requestRender();
    }

    hideSurfacePin() {
        this.hideAllPinsAndLine();
    }

    findAcupointMarkerById(acuId, preferredSideSign = null) {
        const matches = this.acupointWorldMarkers.filter(m => m.acuId === acuId);
        if (matches.length === 0) return null;
        if (preferredSideSign !== null) {
            const sided = matches.find(m => m.sideSign === preferredSideSign);
            if (sided) return sided;
        }
        return matches[0];
    }

    _resolveMeshMaterial(mesh, state) {
        if (!mesh || !mesh.userData || mesh.userData.type === 'acupoint') return;
        const isHighlighted = state.highlightedMeshes.has(mesh) || mesh === state.selectedMesh;
        if (isHighlighted) {
            mesh.material = this.highlightMat;
        } else if (mesh === this.hoveredMesh) {
            mesh.material = this._getHoverMaterial(mesh.userData.baseMaterial);
        } else {
            mesh.material = mesh.userData.baseMaterial;
        }
    }

    updateHoverMaterialOnly(prevMesh, nextMesh, state) {
        if (prevMesh) this._resolveMeshMaterial(prevMesh, state);
        if (nextMesh) this._resolveMeshMaterial(nextMesh, state);
        this.requestRender();
    }

    updateAllMaterials(state) {
        const muscleOpacity = Math.max(0.08, 1 - (state.xrayPercent / 100) * 0.92);
        const shouldBeTransparent = muscleOpacity < 0.99;

        const updatePoolOpacity = (pool) => {
            pool.forEach(mat => {
                if (mat.transparent !== shouldBeTransparent) {
                    mat.transparent = shouldBeTransparent;
                    mat.needsUpdate = true;
                }
                mat.opacity = muscleOpacity;
                mat.depthWrite = !shouldBeTransparent;
            });
        };
        updatePoolOpacity(this.baseMaterialPools.muscle);
        updatePoolOpacity(this.baseMaterialPools.fascia);

        this.activeHighlightMeshes.forEach(mesh => {
            this._resolveMeshMaterial(mesh, state);
        });
        this.activeHighlightMeshes.clear();

        state.highlightedMeshes.forEach(mesh => {
            this._resolveMeshMaterial(mesh, state);
            this.activeHighlightMeshes.add(mesh);
        });
        if (state.selectedMesh) {
            this._resolveMeshMaterial(state.selectedMesh, state);
            this.activeHighlightMeshes.add(state.selectedMesh);
        }
        if (this.hoveredMesh) {
            this._resolveMeshMaterial(this.hoveredMesh, state);
        }

        for (let i = 0; i < this.acupointWorldMarkers.length; i++) {
            const marker = this.acupointWorldMarkers[i];
            if (marker.acuId === state.selectedAcuId) marker.role = 'active';
            else if (state.relatedAcuIds.includes(marker.acuId)) marker.role = 'related';
            else marker.role = 'dim';
        }
        this._updateAcupointFacing();
        this.requestRender();
    }

    focusOnPoint(point, viewSide = 'front') {
        if (!point) return;
        const isMobile = window.innerWidth < 640;
        let yLookOffset = 0;
        if (isMobile) {
            if (this.mobileSheetStage === 'half') yLookOffset = -0.45;
            else if (this.mobileSheetStage === 'peek') yLookOffset = -0.15;
            else if (this.mobileSheetStage === 'full') yLookOffset = -0.65;
            else yLookOffset = -0.4;
        }
        const dist = isMobile ? 2.65 : 2.3;

        this.targetControlsLookAt = new THREE.Vector3(point.x, point.y + yLookOffset, point.z);

        if (viewSide === 'side' || viewSide === 'left' || viewSide === 'right') {
            const sideSign = viewSide === 'left' ? -1 : (viewSide === 'right' ? 1 : (point.x >= this.humanBodyCenter.x ? 1 : -1));
            this.targetCameraPos = new THREE.Vector3(
                point.x + sideSign * dist,
                point.y + yLookOffset + 0.12,
                point.z + 0.25
            );
        } else if (viewSide === 'back') {
            this.targetCameraPos = new THREE.Vector3(
                point.x * 0.4 - 0.2,
                point.y + yLookOffset + 0.12,
                point.z - dist
            );
        } else {
            this.targetCameraPos = new THREE.Vector3(
                point.x * 0.4 + 0.2,
                point.y + yLookOffset + 0.12,
                point.z + dist
            );
        }
        this.requestRender();
    }

    focusActivePin() {
        if (this.activePinGroup && this.activePinGroup.visible) {
            const pos = this.activePinGroup.position;
            const side = pos.z < this.humanBodyCenter.z ? 'back' : 'front';
            this.focusOnPoint(pos, side);
        }
    }

    setCameraView(side) {
        this.targetControlsLookAt = new THREE.Vector3(0, 0.1, 0);
        if (side === 'front') this.targetCameraPos = new THREE.Vector3(0, 0.6, 5.8);
        else if (side === 'back') this.targetCameraPos = new THREE.Vector3(0, 0.6, -5.8);
        else if (side === 'left') this.targetCameraPos = new THREE.Vector3(-5.8, 0.6, 0);
        else if (side === 'right' || side === 'side') this.targetCameraPos = new THREE.Vector3(5.8, 0.6, 0);
        this.requestRender();
    }

    zoomCamera(delta) {
        const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
        const dist = THREE.MathUtils.clamp(this.camera.position.distanceTo(this.controls.target) + delta, 0.4, 10);
        this.targetCameraPos = new THREE.Vector3().copy(this.controls.target).addScaledVector(dir, dist);
        this.targetControlsLookAt = this.controls.target.clone();
        this.requestRender();
    }

    setLayerVisibility(layerName, isVisible) {
        if (layerName === 'skeleton') this.skeletonGroup.visible = isVisible;
        else if (layerName === 'muscles') this.muscleGroup.visible = isVisible;
        else if (layerName === 'fascia') this.fasciaGroup.visible = isVisible;
        else if (layerName === 'allAcupoints') this.allAcupointGroup.visible = isVisible;
        this.invalidateVisibleCandidates();
        this.requestRender();
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.requestRender();
    }
}
