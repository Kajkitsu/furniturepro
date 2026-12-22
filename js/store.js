/* ═══════════════════════════════════════════════════════
   FurniturePro — Global State Store with Undo/Redo
   ═══════════════════════════════════════════════════════ */

window.FP = window.FP || {};

(function(FP) {
    'use strict';

    // ─── Material & Edge Presets ───
    // Defaults taken from the user's own set (export "materialy_fp (2).json", 2026-11-22),
    // names and codes exactly as exported.
    // 'lam_bialy_18' and 'hdf_bialy_3' are referenced by the generators and the new-furniture
    // form as fallbacks, so those ids must stay in the list. Edge bands have no such id:
    // the default band is simply the first one (Store.defaultEdgeBand).
    // `grain: true` = wood decor: the grain direction matters when cutting (Export.grainLayout).
    const MATERIALS = [
        { id: 'lam_bialy_18',        name: 'EGGER W960 SM Biały klasyczny',   thickness: 18, color: '#F5F5F0', code: 'LAM_BIALY_18',      type: 'laminate' },
        { id: 'lam_dab_craft_18',    name: 'EGGER H3154 ST36 Dąb Charleston', thickness: 18, color: '#8b4d32', code: 'LAM_DAB_CRAFT_18',  type: 'laminate', grain: true },
        { id: 'lam_dab_sonoma_18',   name: 'EGGER H3395 ST12 Dąb Corbridge',  thickness: 18, color: '#D4B98A', code: 'LAM_DAB_SONOMA_18', type: 'laminate', grain: true },
        { id: 'lam_czarny_18',       name: 'Czarny 18mm',                     thickness: 18, color: '#2D2D2D', code: 'LAM_CZARNY_18',     type: 'laminate' },
        { id: 'hdf_bialy_3',         name: 'HDF Biały 3mm',                   thickness: 3,  color: '#EFEFEF', code: 'HDF_BIALY_3',       type: 'hdf'      },
        { id: 'hdf_czarny_3',        name: 'HDF Czarny 3mm',                  thickness: 3,  color: '#333333', code: 'HDF_CZARNY_3',      type: 'hdf'      },
        { id: 'mat_mrthddp6kmy3vrb4', name: 'Jodla zielona 18mm',             thickness: 18, color: '#007031', code: 'GREEN',             type: 'laminate' },
    ];

    const EDGE_BANDS = [
        { id: 'edge_bialy_04',        name: 'Biały 0.mmm',          thickness: 0.8, color: '#F5F5F0', code: 'BIALY_08' },
        { id: 'edge_mwrpovz6eipkw5fb', name: 'Dąb Charleston 0.8mm', thickness: 0.8, color: '#8b4d32', code: 'NEW_EDGE' },
        { id: 'edge_mwrpqd2tvxl9afgi', name: 'Dąb Corbridge 0.8',    thickness: 0.8, color: '#d4b98a', code: 'NEW_EDGE' },
        { id: 'none',                 name: 'Brak',                 thickness: 0,   color: 'transparent', code: 'NONE' },   // must stay last
    ];

    // Ids of the defaults above, captured before the lists can be edited at runtime.
    // A project file stores only materials that are NOT in these sets.
    const BUILTIN_MATERIAL_IDS = new Set(MATERIALS.map(m => m.id));
    const BUILTIN_EDGE_BAND_IDS = new Set(EDGE_BANDS.map(e => e.id));
    // Built-in wood decors. A materials file saved before the `grain` field existed has no
    // flag at all, so for those ids the answer comes from here (Store.materialHasGrain).
    const BUILTIN_GRAIN_IDS = new Set(MATERIALS.filter(m => m.grain).map(m => m.id));

    const BRACKET_TYPES = [
        { id: 'shelf_pin',    name: 'Kołek półkowy',     icon: 'fa-circle',       size: { w: 5, h: 5, d: 15 } },
        { id: 'angle',        name: 'Kątownik',          icon: 'fa-angle-right',  size: { w: 30, h: 30, d: 15 } },
        { id: 'cam_lock',     name: 'Zamek mimośrodowy',  icon: 'fa-lock',         size: { w: 15, h: 15, d: 12 } },
        { id: 'dowel',        name: 'Kołek drewniany',    icon: 'fa-grip-lines-vertical', size: { w: 8, h: 8, d: 30 } },
        { id: 'confirmat',    name: 'Konfirmat',          icon: 'fa-screwdriver',  size: { w: 7, h: 7, d: 50 } },
        { id: 'hinge',        name: 'Zawias',             icon: 'fa-door-open',    size: { w: 35, h: 25, d: 12 } },
        { id: 'slide',        name: 'Prowadnica szuflady', icon: 'fa-arrows-alt-h', size: { w: 12, h: 40, d: 350 } },
    ];

    // ─── Helpers ───
    function uid() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 8);
    }

    function deepClone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    // ─── State ───
    const MAX_HISTORY = 80;
    let _state = {
        project: {
            name: 'Mój projekt',
            room: '',
            createdAt: new Date().toISOString(),
        },
        furniture: [],           // array of Furniture objects
        activeFurnitureId: null,
        selectedElementId: null,
        showBackPanels: true,
        showLabels: false,
        showGrid: true,
        explodedView: false,
        doorsOpen: false,
    };

    let _history = [];
    let _future = [];
    let _listeners = [];
    let _batchUpdate = false;

    // ─── Snapshot for undo ───
    function snapshot() {
        _history.push(deepClone(_state));
        if (_history.length > MAX_HISTORY) _history.shift();
        _future = [];
    }

    // ─── Notify listeners ───
    // `meta` carries extra facts about the change, e.g. { stageStarted: true }.
    function notify(changeType, meta) {
        if (_batchUpdate) return;
        _listeners.forEach(fn => {
            try { fn(_state, changeType, meta); } catch(e) { console.error('Store listener error:', e); }
        });
    }

    // ─── Furniture definition stage ───
    // 'params' = elements are generated from furniture parameters,
    // 'manual' = elements were hand-tuned and parameters are frozen until a reset.
    // Returns true when this call moved the furniture into the manual stage.
    function markManual(furniture) {
        if (!furniture || furniture.stage === 'manual') return false;
        furniture.stage = 'manual';
        return true;
    }

    // Regeneration keeps hand-edited edges, so edge-only updates don't end the params stage.
    function isRegenSafe(updates) {
        return Object.keys(updates).every(k => k === 'edges');
    }

    // ─── Public API ───
    const Store = {
        // Getters
        getState()           { return _state; },
        getMaterials()       { return MATERIALS; },
        getEdgeBands()       { return EDGE_BANDS; },
        getBracketTypes()    { return BRACKET_TYPES; },
        getMaterial(id)      { return MATERIALS.find(m => m.id === id); },
        // Does the board have a wood grain whose direction matters when cutting?
        materialHasGrain(mat) {
            if (!mat) return false;
            return mat.grain !== undefined ? !!mat.grain : BUILTIN_GRAIN_IDS.has(mat.id);
        },
        getEdgeBand(id)      { return EDGE_BANDS.find(e => e.id === id); },

        // The band used when nothing else is chosen — the first real one on the list
        defaultEdgeBand()    { return EDGE_BANDS.find(e => e.id !== 'none' && e.thickness > 0) || null; },
        defaultEdgeBandId()  { const band = Store.defaultEdgeBand(); return band ? band.id : 'none'; },

        // The band actually on an element edge ({ has, bandId }); null = edge not banded.
        // An edge pointing at a band that was removed from the list gets the default band, so
        // the 3D view, the cut size in the panel and the cutting list always agree.
        resolveEdgeBand(edge) {
            if (!edge || !edge.has || !edge.bandId || edge.bandId === 'none') return null;
            return Store.getEdgeBand(edge.bandId) || Store.defaultEdgeBand();
        },

        // Band id to put on a newly banded edge of this furniture
        edgeBandIdFor(furniture) {
            const band = Store.resolveEdgeBand({ has: true, bandId: furniture && furniture.edgeBandId });
            return band ? band.id : Store.defaultEdgeBandId();
        },

        getActiveFurniture() {
            return _state.furniture.find(f => f.id === _state.activeFurnitureId) || null;
        },
        getSelectedElement() {
            const f = Store.getActiveFurniture();
            if (!f) return null;
            return f.elements.find(e => e.id === _state.selectedElementId) || null;
        },
        getFurniture(id) {
            return _state.furniture.find(f => f.id === id) || null;
        },

        // Subscriptions
        subscribe(fn) {
            _listeners.push(fn);
            return () => { _listeners = _listeners.filter(l => l !== fn); };
        },

        // ─── Batch updates (suppress notifications until done) ───
        batch(fn) {
            _batchUpdate = true;
            fn();
            _batchUpdate = false;
            notify('batch');
        },

        // ─── Project ───
        setProjectName(name) {
            _state.project.name = name;
            notify('project');
        },
        setProjectRoom(room) {
            _state.project.room = room;
            notify('project');
        },

        // ─── Furniture CRUD ───
        addFurniture(furniture) {
            snapshot();
            furniture.id = furniture.id || uid();
            furniture.createdAt = new Date().toISOString();
            furniture.version = 1;
            furniture.stage = furniture.stage || 'params';
            _state.furniture.push(furniture);
            _state.activeFurnitureId = furniture.id;
            _state.selectedElementId = null;
            notify('furniture-add');
        },

        removeFurniture(id) {
            snapshot();
            _state.furniture = _state.furniture.filter(f => f.id !== id);
            if (_state.activeFurnitureId === id) {
                _state.activeFurnitureId = _state.furniture[0]?.id || null;
                _state.selectedElementId = null;
            }
            notify('furniture-remove');
        },

        duplicateFurniture(id) {
            const src = Store.getFurniture(id);
            if (!src) return;
            snapshot();
            const copy = deepClone(src);
            copy.id = uid();
            copy.name = src.name + ' (kopia)';
            copy.elements.forEach(e => e.id = uid());
            copy.brackets = (copy.brackets || []).map(b => ({ ...b, id: uid() }));
            copy.version = 1;
            copy.createdAt = new Date().toISOString();
            _state.furniture.push(copy);
            _state.activeFurnitureId = copy.id;
            _state.selectedElementId = null;
            notify('furniture-add');
        },

        setActiveFurniture(id) {
            if (_state.activeFurnitureId === id) return;
            _state.activeFurnitureId = id;
            _state.selectedElementId = null;
            notify('active-change');
        },

        updateFurniture(id, updates) {
            snapshot();
            const f = Store.getFurniture(id);
            if (!f) return;
            Object.assign(f, updates);
            f.version = (f.version || 1) + 1;
            notify('furniture-update');
        },

        toggleFurnitureLock(id) {
            const f = Store.getFurniture(id);
            if (!f) return;
            f.locked = !f.locked;
            notify('furniture-update');
        },

        // ─── Elements CRUD ───
        selectElement(elementId) {
            _state.selectedElementId = elementId;
            notify('selection');
        },

        updateElement(furnitureId, elementId, updates) {
            snapshot();
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            const el = f.elements.find(e => e.id === elementId);
            if (!el) return;
            Object.assign(el, updates);
            const stageStarted = !isRegenSafe(updates) && markManual(f);
            notify('element-update', { stageStarted });
        },

        addElement(furnitureId, element) {
            snapshot();
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            element.id = element.id || uid();
            f.elements.push(element);
            _state.selectedElementId = element.id;
            notify('element-add', { stageStarted: markManual(f) });
        },

        removeElement(furnitureId, elementId) {
            snapshot();
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            const el = f.elements.find(e => e.id === elementId);
            if (el) el.deleted = true;
            if (_state.selectedElementId === elementId) _state.selectedElementId = null;
            notify('element-remove', { stageStarted: markManual(f) });
        },

        // Several element changes as ONE undo step and ONE notification.
        //   updates: [{ id, changes }]      patch elements in place
        //   replace: [{ id, with: [els] }]  swap one element for others, keeping list order
        //   remove:  [id]                   drop elements entirely
        //   add:     [el]                   append new elements
        //   select:  id | null              selection afterwards (default: keep if it still exists)
        commitElements(furnitureId, ops = {}) {
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            snapshot();
            (ops.updates || []).forEach(u => {
                const el = f.elements.find(e => e.id === u.id);
                if (el) Object.assign(el, u.changes);
            });
            (ops.replace || []).forEach(r => {
                const i = f.elements.findIndex(e => e.id === r.id);
                if (i !== -1) f.elements.splice(i, 1, ...r.with);
            });
            (ops.remove || []).forEach(id => {
                const i = f.elements.findIndex(e => e.id === id);
                if (i !== -1) f.elements.splice(i, 1);
            });
            (ops.add || []).forEach(el => {
                el.id = el.id || uid();
                f.elements.push(el);
            });
            if (ops.select !== undefined) {
                _state.selectedElementId = ops.select;
            } else if (!f.elements.some(e => e.id === _state.selectedElementId && !e.deleted)) {
                _state.selectedElementId = null;
            }
            notify('element-update', { stageStarted: markManual(f) });
        },

        toggleElementVisibility(furnitureId, elementId) {
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            const el = f.elements.find(e => e.id === elementId);
            if (el) {
                el.visible = !el.visible;
                notify('element-update');
            }
        },

        // ─── Brackets ───
        addBracket(furnitureId, bracket) {
            snapshot();
            const f = Store.getFurniture(furnitureId);
            if (!f) return;
            if (!f.brackets) f.brackets = [];
            bracket.id = bracket.id || uid();
            f.brackets.push(bracket);
            notify('bracket-add');
        },

        removeBracket(furnitureId, bracketId) {
            snapshot();
            const f = Store.getFurniture(furnitureId);
            if (!f || !f.brackets) return;
            f.brackets = f.brackets.filter(b => b.id !== bracketId);
            notify('bracket-remove');
        },

        // ─── View toggles ───
        toggleBackPanels() {
            _state.showBackPanels = !_state.showBackPanels;
            notify('view');
        },
        toggleLabels() {
            _state.showLabels = !_state.showLabels;
            notify('view');
        },
        toggleGrid() {
            _state.showGrid = !_state.showGrid;
            notify('view');
        },
        toggleExploded() {
            _state.explodedView = !_state.explodedView;
            notify('view');
        },
        toggleDoors() {
            _state.doorsOpen = !_state.doorsOpen;
            notify('view');
        },

        // ─── Undo / Redo ───
        undo() {
            if (_history.length === 0) return;
            _future.push(deepClone(_state));
            _state = _history.pop();
            notify('undo');
        },
        redo() {
            if (_future.length === 0) return;
            _history.push(deepClone(_state));
            _state = _future.pop();
            notify('redo');
        },
        canUndo() { return _history.length > 0; },
        canRedo() { return _future.length > 0; },

        // ─── Import / Export project ───
        exportProject() {
            // Built-in materials/edge bands are not written to the file — only the ones
            // the user added on top of the defaults.
            const customMaterials = MATERIALS.filter(m => !BUILTIN_MATERIAL_IDS.has(m.id));
            const customEdgeBands = EDGE_BANDS.filter(e => !BUILTIN_EDGE_BAND_IDS.has(e.id));
            return JSON.stringify({
                version: '2.0',
                exportedAt: new Date().toISOString(),
                project: _state.project,
                furniture: _state.furniture,
                customMaterials,
                customEdgeBands,
            }, null, 2);
        },

        importProject(json) {
            try {
                const data = typeof json === 'string' ? JSON.parse(json) : json;
                if (!data.furniture || !Array.isArray(data.furniture)) throw new Error('Brak danych mebli');
                snapshot();
                _state.project = data.project || { name: 'Import', room: '' };
                _state.furniture = data.furniture;
                _state.activeFurnitureId = _state.furniture[0]?.id || null;
                _state.selectedElementId = null;
                // Restore custom materials
                if (Array.isArray(data.customMaterials)) {
                    data.customMaterials.forEach(m => {
                        if (!MATERIALS.find(x => x.id === m.id)) MATERIALS.push(m);
                    });
                }
                // Restore custom edge bands (insert before 'none')
                if (Array.isArray(data.customEdgeBands)) {
                    const noneIdx = EDGE_BANDS.findIndex(e => e.id === 'none');
                    data.customEdgeBands.forEach(e => {
                        if (!EDGE_BANDS.find(x => x.id === e.id)) {
                            if (noneIdx !== -1) EDGE_BANDS.splice(noneIdx, 0, e);
                            else EDGE_BANDS.push(e);
                        }
                    });
                }
                notify('import');
                return true;
            } catch(e) {
                console.error('Import error:', e);
                return false;
            }
        },

        // ─── Reset ───
        reset() {
            snapshot();
            _state.furniture = [];
            _state.activeFurnitureId = null;
            _state.selectedElementId = null;
            notify('reset');
        },

        // ─── Custom Materials & Edge Bands ───
        addCustomMaterial(name, color, thickness) {
            const id = 'custom_' + uid();
            const code = 'CUSTOM_' + name.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase() + '_' + thickness;
            const fullName = name + ' ' + thickness + 'mm';
            MATERIALS.push({ id, name: fullName, thickness, color, code, type: 'laminate' });
            return id;
        },

        findOrCreateEdgeBand(color, thickness) {
            const normColor = color.toUpperCase();
            const existing = EDGE_BANDS.find(e =>
                e.id !== 'none' && e.color.toUpperCase() === normColor && Math.abs(e.thickness - thickness) < 0.01
            );
            if (existing) return existing.id;
            const id = 'edge_custom_' + uid();
            const name = 'Obrzeże ' + thickness + 'mm';
            const code = 'EDGE_CUSTOM_' + uid().toUpperCase();
            EDGE_BANDS.splice(EDGE_BANDS.length - 1, 0, { id, name, thickness, color, code });
            return id;
        },

        // ─── Full Materials CRUD ───
        addMaterial(m) {
            const id = m.id || ('mat_' + uid());
            const entry = {
                id,
                name: m.name || 'Nowa płyta',
                thickness: parseFloat(m.thickness) || 18,
                color: m.color || '#CCCCCC',
                code: m.code || ('MAT_' + uid().toUpperCase()),
                type: m.type || 'laminate',
                grain: !!m.grain,
            };
            MATERIALS.push(entry);
            return id;
        },

        updateMaterial(id, updates) {
            const m = MATERIALS.find(m => m.id === id);
            if (!m) return;
            Object.assign(m, updates);
        },

        removeMaterial(id) {
            const idx = MATERIALS.findIndex(m => m.id === id);
            if (idx !== -1) MATERIALS.splice(idx, 1);
        },

        // ─── Full Edge Bands CRUD ───
        addEdgeBand(e) {
            const id = e.id || ('edge_' + uid());
            const entry = {
                id,
                name: e.name || 'Nowe obrzeże',
                thickness: parseFloat(e.thickness) || 2,
                color: e.color || '#CCCCCC',
                code: e.code || ('EDGE_' + uid().toUpperCase()),
            };
            // Insert before 'none'
            const noneIdx = EDGE_BANDS.findIndex(eb => eb.id === 'none');
            if (noneIdx !== -1) EDGE_BANDS.splice(noneIdx, 0, entry);
            else EDGE_BANDS.push(entry);
            return id;
        },

        updateEdgeBand(id, updates) {
            const e = EDGE_BANDS.find(e => e.id === id);
            if (!e) return;
            Object.assign(e, updates);
        },

        removeEdgeBand(id) {
            if (id === 'none') return;
            const idx = EDGE_BANDS.findIndex(e => e.id === id);
            if (idx !== -1) EDGE_BANDS.splice(idx, 1);
        },

        // ─── Export / Import Materials config ───
        exportMaterials() {
            return JSON.stringify({
                version: '1.0',
                exportedAt: new Date().toISOString(),
                materials: MATERIALS,
                edgeBands: EDGE_BANDS,
            }, null, 2);
        },

        importMaterials(json) {
            try {
                const data = typeof json === 'string' ? JSON.parse(json) : json;
                if (!Array.isArray(data.materials) || !Array.isArray(data.edgeBands))
                    throw new Error('Nieprawidłowy format pliku');
                MATERIALS.length = 0;
                data.materials.forEach(m => MATERIALS.push(m));
                EDGE_BANDS.length = 0;
                data.edgeBands.forEach(e => EDGE_BANDS.push(e));
                return true;
            } catch(e) {
                console.error('Import materials error:', e);
                return false;
            }
        },

        // Expose uid
        uid,
        deepClone,
    };

    FP.Store = Store;
    FP.MATERIALS = MATERIALS;
    FP.EDGE_BANDS = EDGE_BANDS;
    FP.BRACKET_TYPES = BRACKET_TYPES;

})(window.FP);
