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
    // form as fallbacks, so those ids must stay in the list.
    // Edge bands are not a list of their own: a banded edge always gets the band matching its
    // board, in the board's colour (Store.edgeBandFor). Band thickness is not modelled at all:
    // every size in the app is the finished size, band included — that is what meble.pl asks for.
    // A board's colour is never copied onto its elements either; they look it up
    // (Store.elementColor), so editing a material repaints every board made of it.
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
    // The material list is part of every snapshot: boards take colour and thickness from it,
    // so undoing a material edit has to bring the list back together with the furniture.
    function capture() {
        return { state: deepClone(_state), materials: deepClone(MATERIALS) };
    }

    function restore(snap) {
        _state = snap.state;
        MATERIALS.splice(0, MATERIALS.length, ...snap.materials);   // in place: modules hold this array
    }

    function snapshot() {
        _history.push(capture());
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

    // Projects saved before bands were tied to the board carried a band id on every edge
    // ({ has, bandId }) and on the furniture. Only "is this edge banded" survives; an edge
    // that pointed at no band ('none') was not banded.
    // Elements also used to carry their own copy of the board colour — dropped, the colour
    // now always comes from the material.
    function migrateFurniture(furniture) {
        delete furniture.edgeBandId;
        (furniture.elements || []).forEach(el => {
            delete el.color;
            Object.keys(el.edges || {}).forEach(side => {
                const edge = el.edges[side] || {};
                const has = 'bandId' in edge ? !!(edge.has && edge.bandId && edge.bandId !== 'none') : !!edge.has;
                el.edges[side] = { has };
            });
        });
        return furniture;
    }

    // Regeneration keeps hand-edited edges, so edge-only updates don't end the params stage.
    function isRegenSafe(updates) {
        return Object.keys(updates).every(k => k === 'edges');
    }

    // A board changed thickness: every element cut from it follows. Furniture built from it
    // that is still in the params stage is regenerated, so its panels move to fit; hand-tuned
    // furniture only gets the new thickness and has to be looked over (validation will show
    // the collisions and gaps). Returns how many pieces of furniture went each way.
    function applyMaterialThickness(mat) {
        const result = { rebuilt: 0, check: 0 };
        _state.furniture.forEach(f => {
            const own = f.elements.filter(e => e.materialId === mat.id);
            const isMain = f.materialId === mat.id;
            if (!isMain && !own.some(e => !e.deleted)) return;
            own.forEach(e => { e.thickness = mat.thickness; });
            if (isMain) f.thickness = mat.thickness;
            if (isMain && f.stage !== 'manual') {
                f.elements = FP.Models.regenerateFurniture(f).elements;
                result.rebuilt++;
            } else {
                result.check++;
            }
            f.version = (f.version || 1) + 1;
        });
        // regeneration makes new elements, so a selected one may be gone
        const active = _state.furniture.find(f => f.id === _state.activeFurnitureId);
        if (!active || !active.elements.some(e => e.id === _state.selectedElementId)) _state.selectedElementId = null;
        return result;
    }

    // ─── Public API ───
    const Store = {
        // Getters
        getState()           { return _state; },
        getMaterials()       { return MATERIALS; },
        getBracketTypes()    { return BRACKET_TYPES; },
        getMaterial(id)      { return MATERIALS.find(m => m.id === id); },
        // Does the board have a wood grain whose direction matters when cutting?
        materialHasGrain(mat) {
            if (!mat) return false;
            return mat.grain !== undefined ? !!mat.grain : BUILTIN_GRAIN_IDS.has(mat.id);
        },

        // Colour of an element = colour of the board it is cut from. Looked up, never stored,
        // so it cannot go stale when the material is edited.
        elementColor(el) {
            const mat = Store.getMaterial(el && el.materialId) || MATERIALS[0];
            return (mat && mat.color) || '#CCCCCC';
        },

        // ─── Edge bands ───
        // The band that goes on a board: always the board's own colour
        edgeBandFor(materialId) {
            const mat = Store.getMaterial(materialId) || MATERIALS[0];
            return { id: 'edge_' + mat.id, name: mat.name, color: mat.color, code: mat.code };
        },

        // The band actually on one edge of an element; null = edge not banded.
        // Shared by the 3D view, the cut size in the panel and the cutting list.
        edgeBandOn(el, side) {
            const edge = el && el.edges ? el.edges[side] : null;
            return edge && edge.has ? Store.edgeBandFor(el.materialId) : null;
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
        // Number of a piece of furniture = its place in the list, from 1 (0 = not in the
        // project). It is the first part of every formatka name (FP.Labels).
        furnitureNumber(id) {
            return _state.furniture.findIndex(f => f.id === id) + 1;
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
            // the name goes into the formatka names, so the copy has to stay within the limit
            copy.name = FP.Labels.copyName(src.name, _state.furniture.map(f => f.name));
            copy.elements.forEach(e => e.id = uid());
            copy.brackets = (copy.brackets || []).map(b => ({ ...b, id: uid() }));
            copy.version = 1;
            copy.createdAt = new Date().toISOString();
            _state.furniture.push(copy);
            _state.activeFurnitureId = copy.id;
            _state.selectedElementId = null;
            notify('furniture-add');
        },

        // Moves a piece of furniture to position `toIndex` (0-based, counted in the list as it
        // is AFTER the move). The order is the numbering used in the formatka names.
        moveFurniture(id, toIndex) {
            const from = _state.furniture.findIndex(f => f.id === id);
            if (from === -1) return;
            const to = Math.max(0, Math.min(_state.furniture.length - 1, Math.round(toIndex)));
            if (to === from) return;
            snapshot();
            const [moved] = _state.furniture.splice(from, 1);
            _state.furniture.splice(to, 0, moved);
            notify('furniture-reorder');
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
            _future.push(capture());
            restore(_history.pop());
            notify('undo');
        },
        redo() {
            if (_future.length === 0) return;
            _history.push(capture());
            restore(_future.pop());
            notify('redo');
        },
        canUndo() { return _history.length > 0; },
        canRedo() { return _future.length > 0; },

        // ─── Import / Export project ───
        exportProject() {
            // The whole material list goes into the file, built-in boards included: their
            // colour, name or thickness may have been edited, and the furniture relies on it.
            return JSON.stringify({
                version: '2.2',
                exportedAt: new Date().toISOString(),
                project: _state.project,
                furniture: _state.furniture,
                materials: MATERIALS,
            }, null, 2);
        },

        importProject(json) {
            try {
                const data = typeof json === 'string' ? JSON.parse(json) : json;
                if (!data.furniture || !Array.isArray(data.furniture)) throw new Error('Brak danych mebli');
                snapshot();
                _state.project = data.project || { name: 'Import', room: '' };
                _state.furniture = data.furniture.map(migrateFurniture);
                _state.activeFurnitureId = _state.furniture[0]?.id || null;
                _state.selectedElementId = null;
                // Materials saved with the project win over the ones in memory (matched by
                // id); boards the file does not know stay as they are.
                // Files up to 2.1 carry only `customMaterials`: the boards added on top of
                // the defaults, never an edited default.
                if (Array.isArray(data.materials)) {
                    data.materials.forEach(m => {
                        if (!m || !m.id) return;
                        const known = MATERIALS.find(x => x.id === m.id);
                        if (known) Object.assign(known, m);
                        else MATERIALS.push(m);
                    });
                } else if (Array.isArray(data.customMaterials)) {
                    data.customMaterials.forEach(m => {
                        if (!MATERIALS.find(x => x.id === m.id)) MATERIALS.push(m);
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

        // ─── Full Materials CRUD ───
        // Every change here is one undo step and one 'materials' notification, so the 3D
        // view, the lists and the autosave all follow.
        addMaterial(m) {
            snapshot();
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
            notify('materials');
            return id;
        },

        // Colour, name, code and grain are read from the material wherever they are shown, so
        // they need nothing more than the notification. Thickness is geometry and is pushed
        // into the furniture (applyMaterialThickness); the result says how much was touched:
        // { rebuilt, check } = furniture regenerated / hand-tuned furniture to look over.
        updateMaterial(id, updates) {
            const m = MATERIALS.find(m => m.id === id);
            if (!m) return null;
            // nothing actually different (a field confirmed unchanged): no undo step
            if (Object.keys(updates).every(k => m[k] === updates[k])) return { rebuilt: 0, check: 0 };
            snapshot();
            const oldThickness = m.thickness;
            Object.assign(m, updates);
            const result = m.thickness !== oldThickness ? applyMaterialThickness(m) : { rebuilt: 0, check: 0 };
            notify('materials');
            return result;
        },

        removeMaterial(id) {
            const idx = MATERIALS.findIndex(m => m.id === id);
            if (idx === -1) return;
            snapshot();
            MATERIALS.splice(idx, 1);
            notify('materials');
        },

        // ─── Export / Import Materials config ───
        exportMaterials() {
            return JSON.stringify({
                version: '1.1',
                exportedAt: new Date().toISOString(),
                materials: MATERIALS,
            }, null, 2);
        },

        importMaterials(json) {
            try {
                const data = typeof json === 'string' ? JSON.parse(json) : json;
                // Older files also carry an `edgeBands` list — ignored, bands now follow the board
                if (!Array.isArray(data.materials) || data.materials.length === 0)
                    throw new Error('Nieprawidłowy format pliku');
                snapshot();
                MATERIALS.length = 0;
                data.materials.forEach(m => MATERIALS.push(m));
                notify('materials');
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
    FP.BRACKET_TYPES = BRACKET_TYPES;

})(window.FP);
