export class AnatomyDataModel {
    constructor() {
        this.config = null;
        this.commonAnatomyZh = {};
        this.zoneFallbackInfo = {};
        this.externalChineseDict = {};

        this.acupoints = [];
        this.culprits = [];
        this.painZones = [];
        this.exercises = [];

        this.acupointMap = new Map();
        this.culpritMap = new Map();
        this.painZoneMap = new Map();
        this.exerciseMap = new Map();
        this.logStorageKey = '3d_human_relief_logs_v1';
    }

    normalizeToken(str) {
        return (str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    }

    async loadLocalData() {
        const fetchJSON = async (path) => {
            const res = await fetch(path, { cache: 'no-cache' });
            if (!res.ok) {
                throw new Error(`無法載入資料檔 ${path} (HTTP ${res.status})`);
            }
            return res.json();
        };

        const [config, anatomyZh, acupoints, culprits, painZones, exercises] = await Promise.all([
            fetchJSON('./data/config.json'),
            fetchJSON('./data/anatomy-zh.json'),
            fetchJSON('./data/acupoints.json'),
            fetchJSON('./data/culprits.json'),
            fetchJSON('./data/pain-zones.json'),
            fetchJSON('./data/exercises.json')
        ]);

        this.config = config;
        this.commonAnatomyZh = anatomyZh.commonAnatomyZh || {};
        this.zoneFallbackInfo = anatomyZh.zoneFallbackInfo || {};
        this.acupoints = acupoints;
        this.culprits = culprits;
        this.painZones = painZones;
        this.exercises = exercises;

        this.acupointMap.clear();
        this.acupoints.forEach(a => this.acupointMap.set(a.id, a));

        this.culpritMap.clear();
        this.culprits.forEach(c => this.culpritMap.set(c.id, c));

        this.painZoneMap.clear();
        this.painZones.forEach(z => this.painZoneMap.set(z.id, z));

        this.exerciseMap.clear();
        this.exercises.forEach(ex => this.exerciseMap.set(ex.id, ex));
    }

    async loadExternalDictionary() {
        if (!this.config || !this.config.assets || !this.config.assets.anatomyJSON) return;
        try {
            const res = await fetch(this.config.assets.anatomyJSON);
            if (res.ok) {
                const json = await res.json();
                Object.values(json).forEach(entry => {
                    if (entry && entry.en) {
                        const key = this.normalizeToken(entry.en);
                        this.externalChineseDict[key] = entry;
                    }
                });
            }
        } catch (e) {
            console.warn('[Model] 外部中文解剖 JSON 載入略過:', e);
        }
    }

    isFasciaMesh(rawName) {
        const s = this.normalizeToken(rawName);
        return /(fascia|aponeurosis|retinaculum|sheath)/.test(s);
    }

    resolveAnatomyDisplayInfo(rawName) {
        let sideLabel = '';
        let cleanBase = (rawName || '').replace(/_/g, ' ').replace(/\d+$/g, '').trim();

        if (/\b(l|left)\b$/i.test(cleanBase) || /\.l$/i.test(cleanBase)) {
            sideLabel = '（左側）';
            cleanBase = cleanBase.replace(/(\.l|\b(l|left)\b)$/i, '').trim();
        } else if (/\b(r|right)\b$/i.test(cleanBase) || /\.r$/i.test(cleanBase)) {
            sideLabel = '（右側）';
            cleanBase = cleanBase.replace(/(\.r|\b(r|right)\b)$/i, '').trim();
        } else {
            const token = this.normalizeToken(cleanBase);
            if (token.endsWith('l') && (this.commonAnatomyZh[token.slice(0, -1)] || this.externalChineseDict[token.slice(0, -1)])) {
                sideLabel = '（左側）';
                cleanBase = cleanBase.slice(0, -1).trim();
            } else if (token.endsWith('r') && (this.commonAnatomyZh[token.slice(0, -1)] || this.externalChineseDict[token.slice(0, -1)])) {
                sideLabel = '（右側）';
                cleanBase = cleanBase.slice(0, -1).trim();
            }
        }

        const lookupKey = this.normalizeToken(cleanBase);
        const dictEntry = this.externalChineseDict[lookupKey];

        let zhCore = dictEntry ? dictEntry.zh : this.commonAnatomyZh[lookupKey];
        if (!zhCore) {
            const partialKey = Object.keys(this.commonAnatomyZh).find(k => lookupKey.includes(k));
            if (partialKey) zhCore = this.commonAnatomyZh[partialKey];
        }

        return {
            zhTitle: `${zhCore || cleanBase || rawName}${sideLabel}`,
            cleanEnName: cleanBase,
            latin: dictEntry ? (dictEntry.latin || '') : '',
            funcDesc: dictEntry ? (dictEntry.func || dictEntry.desc || '') : ''
        };
    }

    classifyAnatomicalZone(rawName, worldPoint = null, bodyBounds = null) {
        const s = this.normalizeToken(rawName);

        if (/(brachial|antebrachial|brachii|brachioradialis|coracobrachialis|triceps|bicepsbrachii|deltoid|anconeus|cubital|pronator|supinator|extensorcarpi|flexorcarpi|extensordigitorum|flexordigitorum|extensorpollicis|flexorpollicis|abductorpollicis|adductorpollicis|palmar|thenar|hypothenar|lumbrical|interosseous|interossei|humerus|radius|ulna|carpal|metacarpal|olecranon|elbow|wrist|hand)/.test(s)) {
            return 'upper_limb';
        }
        if (/(crural|sural|gastrocnemius|soleus|tibialis|fibularis|peroneus|popliteus|plantar|calcaneal|calcaneus|achilles|flexorhallucis|extensorhallucis|tibia|fibula|tarsal|metatarsal|talus|navicular|cuboid|cuneiform|malleolus|ankle|foot)/.test(s)) {
            return 'calf_foot';
        }
        if (/(fascialata|iliotibial|tensorfasciae|quadriceps|rectusfemoris|vastus|sartorius|bicepsfemoris|semitendinosus|semimembranosus|adductorlongus|adductorbrevis|adductormagnus|gracilis|pectineus|femur|femoral|patella|patellar|meniscus|knee|thigh)/.test(s)) {
            return 'thigh_knee';
        }
        if (/(glute|piriformis|obturator|gemellus|quadratusfemoris|iliacus|psoas|iliopsoas|pelvis|pelvic|ilium|ischium|pubis|sacrum|sacral|coccyx|inguinal|hip)/.test(s)) {
            return 'pelvis_glute';
        }
        if (/(temporalis|temporal|masseter|frontalis|occipit|orbicularis|zygomatic|buccinator|pterygoid|sternocleidomastoid|scalene|splenius|semispinaliscapitis|longuscapitis|longuscolli|platysma|hyoid|cranium|cranial|skull|mandible|maxilla|cervical|atlas|axis|nuchal|neck|facial|nasal|oral|auricular)/.test(s)) {
            return 'head_neck';
        }
        if (/(pectoral|trapezius|latissimus|rhomboid|serratus|infraspinatus|supraspinatus|subscapularis|teres|levatorscapulae|erectorspinae|iliocostalis|longissimus|spinalis|quadratuslumborum|thoracolumbar|rectusabdominis|oblique|transversusabdominis|lineaalba|sternum|rib|costal|thoracic|lumbar|scapula|clavicle|intercostal|diaphragm|abdomin)/.test(s)) {
            return 'torso';
        }

        if (worldPoint && bodyBounds && !bodyBounds.isEmpty()) {
            const size = bodyBounds.getSize(new THREE.Vector3());
            const center = bodyBounds.getCenter(new THREE.Vector3());
            const normY = (worldPoint.y - bodyBounds.min.y) / Math.max(size.y, 0.001);
            const normLat = Math.abs(worldPoint.x - center.x) / Math.max(size.x, 0.001);

            if (normY > 0.82) return 'head_neck';
            if (normY < 0.27) return 'calf_foot';
            if (normY >= 0.27 && normY < 0.48) return normLat > 0.28 ? 'upper_limb' : 'thigh_knee';
            if (normY >= 0.48 && normY < 0.58) return normLat > 0.25 ? 'upper_limb' : 'pelvis_glute';
            if (normY >= 0.58 && normY <= 0.82) return normLat > 0.21 ? 'upper_limb' : 'torso';
        }

        return 'torso';
    }

    resolvePainZoneForMesh(rawName) {
        const norm = this.normalizeToken(rawName);
        for (const pz of this.painZones) {
            const kws = (pz.matchKeywords || []).map(k => this.normalizeToken(k));
            if (kws.some(kw => norm.includes(kw))) {
                return pz;
            }
        }
        return null;
    }

    getQuickSymptoms() {
        return this.painZones.filter(pz => Boolean(pz.quickSymptom));
    }

    getPainZoneById(id) {
        return this.painZoneMap.get(id) || null;
    }

    getCulpritById(id) {
        return this.culpritMap.get(id) || null;
    }

    getAcupointById(id) {
        return this.acupointMap.get(id) || null;
    }

    getExerciseById(id) {
        return this.exerciseMap.get(id) || null;
    }

    getZoneFallback(broadZone) {
        return this.zoneFallbackInfo[broadZone] || this.zoneFallbackInfo.torso;
    }

    getDefaultRedFlag() {
        return (this.config && this.config.defaults && this.config.defaults.defaultRedFlag) ||
            '若疼痛伴隨手腳持續麻木無力、夜間劇痛或外傷腫脹，請勿硬按並就醫評估。';
    }

    searchAll(query) {
        const q = (query || '').trim().toLowerCase();
        if (!q) return [];

        const results = [];

        this.painZones.forEach(pz => {
            const hit = pz.title.toLowerCase().includes(q) ||
                (pz.quickSymptom && pz.quickSymptom.toLowerCase().includes(q)) ||
                (pz.keywords || []).some(k => k.toLowerCase().includes(q));
            if (hit) {
                results.push({
                    type: 'painZone',
                    id: pz.id,
                    title: pz.title,
                    subtitle: (pz.keywords || []).slice(0, 4).join(' · '),
                    badge: '症狀痛區'
                });
            }
        });

        this.culprits.forEach(c => {
            const hit = c.name.toLowerCase().includes(q) ||
                (c.selfTest && c.selfTest.toLowerCase().includes(q)) ||
                (c.why && c.why.toLowerCase().includes(q));
            if (hit) {
                results.push({
                    type: 'culprit',
                    id: c.id,
                    title: c.name,
                    subtitle: c.isDeep ? '深層肌肉（點擊自動透視）' : '表層關鍵肌群',
                    badge: '兇手肌群'
                });
            }
        });

        this.acupoints.forEach(a => {
            const hit = a.name.toLowerCase().includes(q) ||
                a.meridian.toLowerCase().includes(q) ||
                a.location.toLowerCase().includes(q);
            if (hit) {
                results.push({
                    type: 'acupoint',
                    id: a.id,
                    title: a.name,
                    subtitle: a.meridian,
                    badge: '穴道'
                });
            }
        });

        return results.slice(0, 12);
    }

    /**
     * 啟動期資料校驗：檢查 ID 引用、Mesh 關鍵字匹配，以及穴道 3D 座標是否落在身體 Bounding Box 合理範圍內
     */
    validateData(bodyMeshes, acupointWorldMarkers = [], humanBodyBounds = null) {
        const issues = [];

        this.painZones.forEach(pz => {
            (pz.culprits || []).forEach(ref => {
                if (!this.culpritMap.has(ref.id)) {
                    issues.push(`[pain-zones.json] "${pz.id}" 引用了不存在的 culpritId: "${ref.id}"`);
                }
            });
        });

        this.culprits.forEach(c => {
            (c.acupointIds || []).forEach(acuId => {
                if (!this.acupointMap.has(acuId)) {
                    issues.push(`[culprits.json] "${c.id}" 引用了不存在的 acupointId: "${acuId}"`);
                }
            });
            (c.exerciseIds || []).forEach(exId => {
                if (!this.exerciseMap.has(exId)) {
                    issues.push(`[culprits.json] "${c.id}" 引用了不存在的 exerciseId: "${exId}"`);
                }
            });

            if (bodyMeshes && bodyMeshes.length > 0) {
                const kws = (c.meshKeywords || []).map(k => this.normalizeToken(k));
                const matched = bodyMeshes.some(m => kws.some(kw => m.userData.normName.includes(kw)));
                if (!matched) {
                    issues.push(`[culprits.json] "${c.id}" 的 meshKeywords (${c.meshKeywords.join(', ')}) 在目前 3D 模型找不到任何網格`);
                }
            }
        });

        this.acupoints.forEach(a => {
            if (bodyMeshes && bodyMeshes.length > 0) {
                const kws = (a.meshKeywords || []).map(k => this.normalizeToken(k));
                const matched = bodyMeshes.some(m => m.userData.zone === a.zone && kws.some(kw => m.userData.normName.includes(kw)));
                if (!matched) {
                    issues.push(`[acupoints.json] "${a.id}" 在分區 "${a.zone}" 找不到對應網格 (${a.meshKeywords.join(', ')})`);
                }
            }
        });

        // Bounding Box 座標邊界與分區貼合校驗，防止穴道飄移或懸空
        if (acupointWorldMarkers.length > 0 && humanBodyBounds && !humanBodyBounds.isEmpty()) {
            const safeBounds = humanBodyBounds.clone().expandByScalar(0.15);
            const zoneBoxes = new Map();
            bodyMeshes.forEach(m => {
                if (m.userData.type === 'fascia') return;
                const z = m.userData.zone;
                if (!zoneBoxes.has(z)) zoneBoxes.set(z, new THREE.Box3());
                zoneBoxes.get(z).union(m.userData.worldBox);
            });

            acupointWorldMarkers.forEach(marker => {
                if (!safeBounds.containsPoint(marker.pos)) {
                    issues.push(`[BBox校驗] 穴道 "${marker.acuId}" 座標超出人體外框範圍 (${marker.pos.toArray().map(n => n.toFixed(2)).join(', ')})`);
                }
                const zBox = zoneBoxes.get(marker.zone);
                if (zBox && zBox.distanceToPoint(marker.pos) > 0.25) {
                    issues.push(`[BBox校驗] 穴道 "${marker.acuId}" 偏離所屬分區 "${marker.zone}" 超過 0.25 單位`);
                }
            });
        }

        if (issues.length > 0) {
            console.groupCollapsed(`[DataValidator] 發現 ${issues.length} 項資料/座標校驗警告`);
            issues.forEach(msg => console.warn(msg));
            console.groupEnd();
        } else {
            console.info(`[DataValidator] 資料與 3D 座標校驗通過 (${this.painZones.length} 痛區 / ${this.culprits.length} 兇手 / ${this.acupoints.length} 穴道 / ${this.exercises.length} 運動)`);
        }

        return issues;
    }

    // ==================== 純離線舒緩紀錄 (localStorage) ====================

    getReliefLogs() {
        try {
            const raw = window.localStorage.getItem(this.logStorageKey);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    addReliefLog({ painZoneTitle, culpritName, painQualityLabel, beforeScore, afterScore }) {
        const logs = this.getReliefLogs();
        const entry = {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            painZoneTitle: painZoneTitle || '未分類痛區',
            culpritName: culpritName || '局部激痛點',
            painQualityLabel: painQualityLabel || '未指定',
            beforeScore: Number(beforeScore),
            afterScore: Number(afterScore)
        };
        const updated = [entry, ...logs].slice(0, 30);
        try {
            window.localStorage.setItem(this.logStorageKey, JSON.stringify(updated));
        } catch (e) {
            console.warn('[Model] localStorage 寫入失敗:', e);
        }
        return updated;
    }

    deleteReliefLog(id) {
        const updated = this.getReliefLogs().filter(item => item.id !== id);
        try {
            window.localStorage.setItem(this.logStorageKey, JSON.stringify(updated));
        } catch (e) {
            console.warn('[Model] localStorage 更新失敗:', e);
        }
        return updated;
    }

    clearReliefLogs() {
        try {
            window.localStorage.removeItem(this.logStorageKey);
        } catch (e) {
            // ignore
        }
        return [];
    }

    exportReliefSummaryText() {
        const logs = this.getReliefLogs();
        if (logs.length === 0) return '目前尚無舒緩紀錄。';
        const lines = [
            '【自我痠痛與放鬆舒緩紀錄摘要（供醫師／物理治療師參考）】',
            `匯出時間：${new Date().toLocaleString('zh-TW')}`,
            '----------------------------------------'
        ];
        logs.forEach((item, idx) => {
            const dt = new Date(item.timestamp).toLocaleString('zh-TW', {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            });
            const delta = item.beforeScore - item.afterScore;
            const trend = delta > 0 ? `改善 -${delta}` : (delta < 0 ? `加重 +${Math.abs(delta)}` : '無變化');
            lines.push(`${idx + 1}. [${dt}] ${item.painZoneTitle}｜對應：${item.culpritName}｜性質：${item.painQualityLabel}｜痛度：${item.beforeScore} ➔ ${item.afterScore}/10 (${trend})`);
        });
        return lines.join('\n');
    }
}
