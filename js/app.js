/* ═══════════════════════════════════════════════════════
   FurniturePro — Main App Entry Point
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Models, Viewport, Gizmo, ContextMenu, Export, UI, MATERIALS, EDGE_BANDS } = FP;

    // ═══════════════════════════════════════════════════════
    // INITIALIZATION
    // ═══════════════════════════════════════════════════════
    document.addEventListener('DOMContentLoaded', () => {
        console.log('FurniturePro v2.0 — initializing...');

        // 1. Init 3D viewport, its tools (gizmo) and the context menu
        Viewport.init();
        Gizmo.init();
        ContextMenu.init();

        // 2. Subscribe store -> UI refresh
        Store.subscribe((state, changeType, meta) => {
            UI.refreshAll(changeType, meta);
        });

        // 3. Populate form dropdowns
        populateFormDropdowns();

        // 4. Bind all top-level events
        bindTopbarEvents();
        bindSidebarEvents();
        bindViewportEvents();
        bindModalEvents();
        bindKeyboardShortcuts();

        // 5. Initial UI render
        UI.refreshAll();

        // 6. Handle resize
        window.addEventListener('resize', () => Viewport.onResize());

        // 7. Auto-save to localStorage
        Store.subscribe(() => {
            try {
                localStorage.setItem('fp_autosave', Store.exportProject());
            } catch(e) {}
        });

        // 8. Try restore autosave
        try {
            const saved = localStorage.getItem('fp_autosave');
            if (saved) {
                const data = JSON.parse(saved);
                if (data.furniture && data.furniture.length > 0) {
                    Store.importProject(data);
                    UI.notify('Projekt przywrócony z autosave', 'info');
                }
            }
        } catch(e) {}

        console.log('FurniturePro ready.');
    });

    // ═══════════════════════════════════════════════════════
    // POPULATE DROPDOWNS
    // ═══════════════════════════════════════════════════════
    function populateFormDropdowns() {
        // Material select in new furniture form
        const matSel = document.getElementById('nf-material');
        if (matSel) {
            matSel.innerHTML = MATERIALS.filter(m => m.type !== 'hdf').map(m =>
                `<option value="${m.id}" ${m.id === 'lam_bialy_18' ? 'selected' : ''}>${m.name}</option>`
            ).join('');
        }

        // Edge band select in new furniture form
        const edgeSel = document.getElementById('nf-edge-band');
        if (edgeSel) {
            edgeSel.innerHTML = EDGE_BANDS.filter(e => e.id !== 'none').map(e =>
                `<option value="${e.id}" ${e.id === Store.defaultEdgeBandId() ? 'selected' : ''}>${e.name} — ${e.code}</option>`
            ).join('');
        }
    }

    // ═══════════════════════════════════════════════════════
    // TOPBAR EVENTS
    // ═══════════════════════════════════════════════════════
    function bindTopbarEvents() {
        // Undo/Redo
        document.getElementById('btn-undo')?.addEventListener('click', () => {
            Store.undo();
            UI.notify('Cofnięto', 'info');
        });
        document.getElementById('btn-redo')?.addEventListener('click', () => {
            Store.redo();
            UI.notify('Ponowiono', 'info');
        });

        // Save project
        document.getElementById('btn-save-project')?.addEventListener('click', () => {
            const json = Store.exportProject();
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            const name = Store.getState().project.name || 'projekt';
            a.download = `${name.replace(/\s+/g, '_')}.json`;
            a.click();
            URL.revokeObjectURL(url);
            UI.notify('Projekt zapisany do pliku JSON', 'success');
        });

        // Import project
        document.getElementById('btn-load-project')?.addEventListener('click', () => {
            document.getElementById('file-import')?.click();
        });
        document.getElementById('file-import')?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                const ok = Store.importProject(ev.target.result);
                if (ok) {
                    UI.notify('Projekt zaimportowany pomyślnie', 'success');
                    Viewport.fitView();
                } else {
                    UI.notify('Błąd importu - nieprawidłowy format', 'error');
                }
            };
            reader.readAsText(file);
            e.target.value = '';
        });

        // Cutting list modal
        document.getElementById('btn-cutting-list')?.addEventListener('click', () => {
            openCuttingListModal();
        });

        // Materials modal
        document.getElementById('btn-materials')?.addEventListener('click', () => {
            openMaterialsModal();
        });

        // Materials import file
        document.getElementById('file-import-materials')?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (Store.importMaterials(ev.target.result)) {
                    UI.notify('Materiały zaimportowane', 'success');
                    renderMaterialsLists();
                } else {
                    UI.notify('Błąd importu materiałów', 'error');
                }
            };
            reader.readAsText(file);
            e.target.value = '';
        });

        // Export CSV — removed (moved to Formatki modal)
    }

    // ═══════════════════════════════════════════════════════
    // SIDEBAR EVENTS
    // ═══════════════════════════════════════════════════════
    function bindSidebarEvents() {
        // Quick add buttons (sole add furniture entry points)
        document.getElementById('btn-add-cabinet')?.addEventListener('click', () => {
            openNewFurnitureModal('cabinet');
        });
        document.getElementById('btn-add-nightstand')?.addEventListener('click', () => {
            openNewFurnitureModal('nightstand');
        });
        document.getElementById('btn-add-niche')?.addEventListener('click', () => {
            openNewFurnitureModal('niche_cabinet');
        });
        document.getElementById('btn-add-shelf')?.addEventListener('click', () => {
            openNewFurnitureModal('shelf');
        });
        document.getElementById('btn-add-drawer')?.addEventListener('click', () => {
            openNewFurnitureModal('drawer_unit');
        });
        document.getElementById('btn-add-panel')?.addEventListener('click', () => {
            openNewFurnitureModal('panel');
        });

        // Empty state new button
        document.getElementById('btn-empty-new')?.addEventListener('click', () => {
            openNewFurnitureModal();
        });

        // Project name/room
        document.getElementById('project-name')?.addEventListener('change', (e) => {
            Store.setProjectName(e.target.value);
        });
        document.getElementById('project-room')?.addEventListener('change', (e) => {
            Store.setProjectRoom(e.target.value);
        });
    }

    // ═══════════════════════════════════════════════════════
    // VIEWPORT EVENTS
    // ═══════════════════════════════════════════════════════
    function bindViewportEvents() {
        // View buttons
        document.querySelectorAll('[data-view]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-view]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                Viewport.setView(btn.dataset.view);
            });
        });

        // Toggle grid
        document.getElementById('btn-toggle-grid')?.addEventListener('click', () => {
            Store.toggleGrid();
        });

        // Toggle labels
        document.getElementById('btn-toggle-labels')?.addEventListener('click', () => {
            Store.toggleLabels();
        });

        // Toggle back panels
        document.getElementById('btn-toggle-back')?.addEventListener('click', () => {
            Store.toggleBackPanels();
        });

        // Exploded view
        document.getElementById('btn-exploded')?.addEventListener('click', () => {
            Store.toggleExploded();
        });

        // Toggle doors open/closed
        document.getElementById('btn-toggle-doors')?.addEventListener('click', () => {
            Store.toggleDoors();
        });

        // Fit view
        document.getElementById('btn-fit-view')?.addEventListener('click', () => {
            Viewport.fitView();
        });

        // 3D tools: move / resize / split (clicking the active tool turns it off)
        document.querySelectorAll('[data-tool]').forEach(btn => {
            btn.addEventListener('click', () => Gizmo.toggleTool(btn.dataset.tool));
        });
    }

    // ═══════════════════════════════════════════════════════
    // MODAL EVENTS
    // ═══════════════════════════════════════════════════════
    function bindModalEvents() {
        // Close buttons
        document.querySelectorAll('[data-close-modal]').forEach(btn => {
            btn.addEventListener('click', () => {
                const modal = btn.closest('.modal-overlay');
                if (modal) modal.style.display = 'none';
            });
        });

        // Close on overlay click
        document.querySelectorAll('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) overlay.style.display = 'none';
            });
        });

        // Type change in new furniture form
        document.getElementById('nf-type')?.addEventListener('change', updateFormVisibility);

        document.getElementById('nf-depth')?.addEventListener('input', updateCabinetCarcassDepth);
        document.getElementById('nf-material')?.addEventListener('change', updateCabinetCarcassDepth);
        document.getElementById('nf-back-material')?.addEventListener('change', updateBackInsetVisibility);
        ['nf-height', 'nf-niche-height'].forEach(id => document.getElementById(id)?.addEventListener('input', updateNicheCabinetHeight));
        ['nf-material', 'nf-top-option'].forEach(id => document.getElementById(id)?.addEventListener('change', updateNicheCabinetHeight));

        // Baseboard type change — show/hide height field
        document.getElementById('nf-baseboard-type')?.addEventListener('change', () => {
            const val = document.getElementById('nf-baseboard-type')?.value;
            const hGroup = document.getElementById('nf-baseboard-h-group');
            if (hGroup) hGroup.style.display = val === 'cokol' ? '' : 'none';
        });

        // Door count — show/hide "between" gap field
        document.getElementById('nf-door-count')?.addEventListener('change', () => {
            const doorCount = parseInt(document.getElementById('nf-door-count')?.value) || 1;
            const betweenRow = document.getElementById('nf-door-between-row');
            if (betweenRow) betweenRow.style.display = doorCount >= 2 ? '' : 'none';
            const leftGroup = document.getElementById('nf-door-left-group');   // asymmetric doors need two of them
            if (leftGroup) leftGroup.style.display = doorCount >= 2 ? '' : 'none';
        });

        // Create furniture button
        document.getElementById('btn-create-furniture')?.addEventListener('click', createFurnitureFromForm);

        // Cutting list modal events
        document.getElementById('cl-aggregate')?.addEventListener('change', () => refreshCuttingList());
        document.getElementById('cl-furniture-filter')?.addEventListener('change', () => refreshCuttingList());

        // Order button
        document.getElementById('btn-download-order')?.addEventListener('click', () => exportMeblePl());
    }

    // ═══════════════════════════════════════════════════════
    // KEYBOARD SHORTCUTS
    // ═══════════════════════════════════════════════════════
    function bindKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Don't capture when typing in inputs
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                Store.undo();
            }
            if (e.ctrlKey && e.key === 'y') {
                e.preventDefault();
                Store.redo();
            }
            if (e.ctrlKey && e.key === 'n') {
                e.preventDefault();
                openNewFurnitureModal();
            }
            if (e.ctrlKey && e.key === 's') {
                e.preventDefault();
                document.getElementById('btn-save-project')?.click();
            }
            if (e.key === 'Delete') {
                const state = Store.getState();
                if (state.selectedElementId && state.activeFurnitureId) {
                    Store.removeElement(state.activeFurnitureId, state.selectedElementId);
                    UI.notify('Element usunięty', 'info');
                }
            }
            if (e.key === 'Escape') {
                // Innermost thing first: menu, running drag, active tool, then selection/modals
                if (ContextMenu.isOpen()) {
                    ContextMenu.close();
                } else if (Gizmo.isDragging()) {
                    Gizmo.cancelDrag();
                } else if (Gizmo.getTool() !== 'select') {
                    Gizmo.setTool('select');
                } else {
                    Store.selectElement(null);
                    document.querySelectorAll('.modal-overlay').forEach(m => m.style.display = 'none');
                }
            }
            if (e.key === 'f' || e.key === 'F') {
                Viewport.fitView();
            }
            // 3D tools, same keys as Bambu Studio: Move / Scale / Cut / measUre
            if (!e.ctrlKey && !e.metaKey && !e.altKey) {
                const toolKey = { m: 'move', s: 'resize', c: 'split', u: 'measure' }[e.key.toLowerCase()];
                if (toolKey) Gizmo.toggleTool(toolKey);
            }
        });
    }

    // ═══════════════════════════════════════════════════════
    // MODAL HELPERS
    // ═══════════════════════════════════════════════════════
    function openModal(id) {
        const modal = document.getElementById(id);
        if (modal) modal.style.display = 'flex';
    }

    function closeModal(id) {
        const modal = document.getElementById(id);
        if (modal) modal.style.display = 'none';
    }

    // Open the new furniture modal with optional pre-selected type
    function openNewFurnitureModal(type) {
        populateFormDropdowns();

        if (type) {
            const typeEl = document.getElementById('nf-type');
            if (typeEl) typeEl.value = type;
            updateFormVisibility();
        }
        openModal('modal-new-furniture');
    }

    function updateFormVisibility() {
        const type = document.getElementById('nf-type')?.value;
        const cabinetOpts = document.getElementById('nf-cabinet-opts');
        const drawerOpts = document.getElementById('nf-drawer-opts');
        const depthEl = document.getElementById('nf-depth');
        const depthGroup = depthEl?.closest('.form-group');
        const carcassDepthGroup = document.getElementById('nf-carcass-depth-group');
        const baseboardTypeEl = document.getElementById('nf-baseboard-type');
        const baseboardHGroup = document.getElementById('nf-baseboard-h-group');

        const isDrawerUnit = type === 'drawer_unit';
        const isCabinet = Models.isCabinetType(type);           // plain cabinet or cabinet on a niche
        const isNiche = type === 'niche_cabinet';
        const isNightstand = type === 'nightstand';             // an open niche over one inset drawer
        const hasFronts = isCabinet || isDrawerUnit || isNightstand;   // doors or drawer fronts
        const show = (id, visible, display = '') => {
            const node = document.getElementById(id);
            if (node) node.style.display = visible ? display : 'none';
        };

        // Carcass options (back, cokół, maskownice) apply to every carcass; shelves only where there are any
        if (cabinetOpts) cabinetOpts.style.display = type === 'panel' ? 'none' : 'block';
        show('nf-shelves-row', !isDrawerUnit);
        if (drawerOpts) drawerOpts.style.display = (isDrawerUnit || isNightstand) ? 'block' : 'none';
        show('nf-drawers-count-group', isDrawerUnit);          // the nightstand always has one drawer…
        show('nf-drawer-front-h-group', isNightstand);         // …whose front height is given instead
        if (depthGroup) depthGroup.style.display = type === 'panel' ? 'none' : '';
        // only overlay fronts take depth away from the carcass; the nightstand's front is inset
        if (carcassDepthGroup) carcassDepthGroup.style.display = (isCabinet || isDrawerUnit) ? '' : 'none';

        // Front gaps: the same fields serve cabinet doors and drawer fronts
        show('nf-door-opts', hasFronts, 'block');
        show('nf-door-count-row', isCabinet);
        show('nf-divider-group', isCabinet);   // vertical divider: cabinets only
        const gapsTitle = document.getElementById('nf-door-opts-title');
        if (gapsTitle) gapsTitle.textContent = isDrawerUnit ? 'Fugi czół szuflad' : (isNightstand ? 'Fugi czoła szuflady' : 'Drzwiczki');
        const betweenLabel = document.getElementById('nf-door-between-label');
        if (betweenLabel) betweenLabel.textContent = isDrawerUnit ? 'Luz między czołami (mm)' : 'Luz między drzwiami (mm)';
        const doorCount = parseInt(document.getElementById('nf-door-count')?.value) || 1;
        show('nf-door-between-row', isDrawerUnit || (isCabinet && doorCount >= 2));
        show('nf-door-left-group', isCabinet && doorCount >= 2);

        // "Szafka z regałem": niche fields, and the maskownice that define the type are fixed.
        // Leaving the type hands those selects back, reset to "Brak".
        show('nf-niche-opts', isNiche, 'block');
        const lockSelect = (id, lockedValue) => {
            const sel = document.getElementById(id);
            if (!sel) return;
            if (isNiche) {
                sel.value = lockedValue;
                sel.disabled = true;
                sel.dataset.locked = '1';
                sel.title = 'Stałe w tym typie mebla';
            } else if (sel.dataset.locked) {
                sel.value = 'none';
                sel.disabled = false;
                sel.title = '';
                delete sel.dataset.locked;
            }
        };
        lockSelect('nf-side-option', 'both');
        lockSelect('nf-baseboard-type', 'maskownica');
        // Show baseboard height only for cokół
        if (baseboardHGroup && baseboardTypeEl) {
            baseboardHGroup.style.display = (baseboardTypeEl.value === 'cokol') ? '' : 'none';
        }

        // Update default dimensions based on type
        const widthEl = document.getElementById('nf-width');
        const heightEl = document.getElementById('nf-height');
        const nameEl = document.getElementById('nf-name');

        // setback = shelf front behind the carcass front; a cabinet has doors, so its shelves
        // start 10 mm back, an open shelf unit keeps them flush
        const defaults = {
            cabinet:     { w: 800, h: 720, d: 560, setback: 10, name: 'Szafka' },
            niche_cabinet: { w: 800, h: 920, d: 560, setback: 10, name: 'Szafka z regałem' },
            // open niche → no shelves by default and a back in the furniture colour
            nightstand:  { w: 450, h: 550, d: 400, setback: 0,  name: 'Szafka nocna', shelves: 0, back: 'plate18' },
            shelf:       { w: 800, h: 300, d: 250, setback: 0,  name: 'Regał' },
            drawer_unit: { w: 600, h: 720, d: 500, setback: 0,  name: 'Komoda' },
            panel:       { w: 800, h: 400, d: 18,  setback: 0,  name: 'Płyta' },
        };
        const d = defaults[type] || defaults.cabinet;
        if (widthEl) widthEl.value = d.w;
        if (heightEl) heightEl.value = d.h;
        if (depthEl) depthEl.value = d.d;
        const setbackEl = document.getElementById('nf-back-offset');
        if (setbackEl) setbackEl.value = d.setback;
        const shelvesEl = document.getElementById('nf-shelves');
        if (shelvesEl) shelvesEl.value = d.shelves ?? 2;
        const backEl = document.getElementById('nf-back-material');
        if (backEl) backEl.value = d.back || 'hdf3';
        updateBackInsetVisibility();
        if (nameEl && Object.values(defaults).some(def => def.name === nameEl.value)) {
            nameEl.value = d.name;
        }

        updateCabinetCarcassDepth();
        updateNicheCabinetHeight();
    }

    // "Szafka z regałem": height of the cabinet carcass = total − bottom maskownica − the
    // shelf unit below (clear height + its bottom and top panel) − top maskownica if any
    function updateNicheCabinetHeight() {
        const out = document.getElementById('nf-niche-cabinet-height');
        if (!out) return;
        const T = Store.getMaterial(document.getElementById('nf-material')?.value)?.thickness || 18;
        const height = parseInt(document.getElementById('nf-height')?.value, 10) || 0;
        const niche = parseInt(document.getElementById('nf-niche-height')?.value, 10) || 0;
        const topOffset = document.getElementById('nf-top-option')?.value === 'maskownica' ? T : 0;
        out.value = Math.max(0, height - topOffset - 3 * T - niche);
    }

    function updateCabinetCarcassDepth() {
        const carcassDepthEl = document.getElementById('nf-carcass-depth');
        const depthEl = document.getElementById('nf-depth');
        const materialId = document.getElementById('nf-material')?.value;
        const material = Store.getMaterial(materialId);
        const totalDepth = parseInt(depthEl?.value, 10) || 0;
        const doorThickness = material?.thickness || 18;

        if (carcassDepthEl) {
            // door + the fixed 1 mm it stands off the carcass
            carcassDepthEl.value = Math.max(0, totalDepth - doorThickness - Models.DOOR_STANDOFF);
        }
    }

    // The HDF inset only applies to a nailed-on HDF back
    function updateBackInsetVisibility() {
        const group = document.getElementById('nf-back-inset-group');
        const backMaterial = document.getElementById('nf-back-material')?.value;
        if (group) group.style.display = backMaterial === 'hdf3' ? '' : 'none';
    }

    // ═══════════════════════════════════════════════════════
    // CREATE FURNITURE FROM FORM
    // ═══════════════════════════════════════════════════════
    function createFurnitureFromForm() {
        const type = document.getElementById('nf-type')?.value || 'cabinet';

        // ── Resolve material ──
        const matSelectVal = document.getElementById('nf-material')?.value || 'lam_bialy_18';
        const materialId = matSelectVal;
        const mat = Store.getMaterial(materialId);
        const materialColor = mat?.color || '#CCCCCC';
        const materialThickness = mat?.thickness || 18;

        // ── Resolve edge band (user picks from dropdown) ──
        const edgeBandId = document.getElementById('nf-edge-band')?.value || Store.defaultEdgeBandId();

        const params = {
            name:            document.getElementById('nf-name')?.value || 'Mebel',
            width:           parseInt(document.getElementById('nf-width')?.value) || 800,
            height:          parseInt(document.getElementById('nf-height')?.value) || 720,
            depth:           parseInt(document.getElementById('nf-depth')?.value) || 560,
            materialId:      materialId,
            edgeBandId:      edgeBandId,
            thickness:       materialThickness,
            shelfCount:      parseInt(document.getElementById('nf-shelves')?.value) || 0,
            hasBack:         (document.getElementById('nf-back-material')?.value || 'hdf3') !== 'none',
            backMaterial:    (() => { const v = document.getElementById('nf-back-material')?.value || 'hdf3'; return v !== 'none' ? v : 'hdf3'; })(),
            topOption:       document.getElementById('nf-top-option')?.value || 'none',
            sideOption:      document.getElementById('nf-side-option')?.value || 'none',
            backOffset:      parseInt(document.getElementById('nf-back-offset')?.value) || 0,
            // 0 is a valid inset (flush back), so only fall back to 2 when the field is empty
            backInset:       (() => { const v = parseFloat(document.getElementById('nf-back-inset')?.value); return Number.isFinite(v) ? Math.max(0, v) : 2; })(),
            hasBaseboard:    (document.getElementById('nf-baseboard-type')?.value || 'none') !== 'none',
            baseboardType:   document.getElementById('nf-baseboard-type')?.value || 'none',
            baseboardHeight: parseInt(document.getElementById('nf-baseboard-h')?.value) || 100,
            hasTop:          true,
            hasBottom:       true,
            hasDoors:        true,
            doorCount:       parseInt(document.getElementById('nf-door-count')?.value) || 1,
            doorLeftWidth:   Models.isCabinetType(type) ? (parseFloat(document.getElementById('nf-door-left-width')?.value) || 0) : undefined,
            divider:         Models.isCabinetType(type) ? (document.getElementById('nf-divider')?.value || 'none') : undefined,
            doorGap: {
                top:     parseFloat(document.getElementById('nf-door-gap-top')?.value) || 2,
                bottom:  parseFloat(document.getElementById('nf-door-gap-bottom')?.value) || 2,
                left:    parseFloat(document.getElementById('nf-door-gap-left')?.value) || 2,
                right:   parseFloat(document.getElementById('nf-door-gap-right')?.value) || 2,
                between: parseFloat(document.getElementById('nf-door-gap-between')?.value) || 3,
            },
            drawerCount:     parseInt(document.getElementById('nf-drawers-count')?.value) || 3,
            slideClearance:  parseFloat(document.getElementById('nf-slide-clearance')?.value) || 13,
            drawerFrontH:    type === 'nightstand' ? (parseInt(document.getElementById('nf-drawer-front-h')?.value) || 140) : undefined,
            nicheHeight:     type === 'niche_cabinet' ? (parseInt(document.getElementById('nf-niche-height')?.value) || 200) : undefined,
        };

        // Validate
        if (params.width < 100 || params.width > 3000) {
            UI.notify('Szerokość musi być między 100 a 3000 mm', 'error');
            return;
        }
        if (params.height < 100 || params.height > 3000) {
            UI.notify('Wysokość musi być między 100 a 3000 mm', 'error');
            return;
        }

        let furniture;
        switch (type) {
            case 'cabinet':     furniture = Models.generateCabinet(params); break;
            case 'niche_cabinet': furniture = Models.generateNicheCabinet(params); break;
            case 'shelf':       furniture = Models.generateShelf(params); break;
            case 'drawer_unit': furniture = Models.generateDrawerUnit(params); break;
            case 'nightstand':  furniture = Models.generateNightstand(params); break;
            case 'panel':       furniture = Models.generatePanel(params); break;
            default:            furniture = Models.generateCabinet(params);
        }

        Store.addFurniture(furniture);
        closeModal('modal-new-furniture');
        UI.notify(`Mebel "${params.name}" utworzony (${furniture.elements.length} elementów)`, 'success');

        // Fit view after short delay (allow scene to build)
        setTimeout(() => Viewport.fitView(), 100);
    }

    // ═══════════════════════════════════════════════════════
    // MATERIALS MODAL
    // ═══════════════════════════════════════════════════════
    function openMaterialsModal() {
        renderMaterialsLists();
        openModal('modal-materials');

        // Tab switching
        document.querySelectorAll('.mat-tab').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.mat-tab').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const tab = btn.dataset.matTab;
                document.getElementById('mat-tab-materials').style.display = tab === 'materials' ? '' : 'none';
                document.getElementById('mat-tab-edges').style.display = tab === 'edges' ? '' : 'none';
            };
        });

        document.getElementById('btn-add-material').onclick = () => {
            Store.addMaterial({ name: 'Nowa płyta', thickness: 18, color: '#CCCCCC', code: 'NEW_MAT', priceM2: 50 });
            renderMaterialsLists();
        };
        document.getElementById('btn-add-edge').onclick = () => {
            Store.addEdgeBand({ name: 'Nowe obrzeże', thickness: 2, color: '#CCCCCC', code: 'NEW_EDGE', priceM: 3 });
            renderMaterialsLists();
        };

        document.getElementById('btn-mat-export').onclick = () => {
            const json = Store.exportMaterials();
            const blob = new Blob([json], { type: 'application/json' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'materialy_fp.json';
            a.click();
            UI.notify('Konfiguracja materiałów wyeksportowana', 'success');
        };

        document.getElementById('btn-mat-import').onclick = () => {
            document.getElementById('file-import-materials').click();
        };
    }

    function renderMaterialsLists() {
        // ── Plates ──
        const matContainer = document.getElementById('mat-list-materials');
        if (matContainer) {
            const header = `<div class="mat-list-header">
                <span></span>
                <span>Nazwa</span>
                <span>Grub. (mm)</span>
                <span>Kod</span>
                <span>Typ</span>
                <span title="Dekor drewniany: kierunek słojów ma znaczenie przy rozkroju">Słoje</span>
                <span></span>
            </div>`;
            const rows = Store.getMaterials().map(m => {

                return `<div class="mat-list-row" data-mat-id="${m.id}">
                    <input type="color" class="mat-swatch" value="${m.color}" data-field="color" data-id="${m.id}" title="Kolor">
                    <input class="mat-input" type="text" value="${m.name}" data-field="name" data-id="${m.id}" placeholder="Nazwa">
                    <input class="mat-input" type="number" value="${m.thickness}" data-field="thickness" data-id="${m.id}" min="1" max="60" step="0.5">
                    <input class="mat-input" type="text" value="${m.code}" data-field="code" data-id="${m.id}" placeholder="Kod">
                    <select class="mat-input" data-field="type" data-id="${m.id}">
                        <option value="laminate" ${m.type==='laminate'?'selected':''}>Laminat</option>
                        <option value="hdf" ${m.type==='hdf'?'selected':''}>HDF</option>
                        <option value="particle" ${m.type==='particle'?'selected':''}>Wiórowa</option>
                    </select>
                    <label class="mat-check" title="Dekor drewniany: kierunek słojów ma znaczenie przy rozkroju">
                        <input type="checkbox" data-field="grain" data-id="${m.id}" ${Store.materialHasGrain(m) ? 'checked' : ''}>
                    </label>
                    <div class="mat-cell-actions">
                        <button class="mat-btn-del" data-del-mat="${m.id}" title="Usuń"><i class="fas fa-trash"></i></button>
                    </div>
                </div>`;
            }).join('');
            matContainer.innerHTML = header + rows;

            matContainer.querySelectorAll('input[data-field], select[data-field]').forEach(inp => {
                inp.addEventListener('change', () => {
                    const id = inp.dataset.id;
                    const field = inp.dataset.field;
                    let val = inp.type === 'number' ? parseFloat(inp.value)
                        : inp.type === 'checkbox' ? inp.checked : inp.value;
                    Store.updateMaterial(id, { [field]: val });
                    // Update swatch background for color input
                    if (field === 'color') {
                        const row = matContainer.querySelector(`[data-mat-id="${id}"]`);
                        if (row) row.querySelector('.mat-swatch').style.backgroundColor = val;
                    }
                });
                // Live swatch preview
                if (inp.type === 'color') {
                    inp.addEventListener('input', () => {
                        inp.style.backgroundColor = inp.value;
                    });
                    inp.style.backgroundColor = inp.value;
                }
            });

            matContainer.querySelectorAll('[data-del-mat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    Store.removeMaterial(btn.dataset.delMat);
                    renderMaterialsLists();
                });
            });
        }

        // ── Edge Bands ──
        const edgeContainer = document.getElementById('mat-list-edges');
        if (edgeContainer) {
            const header = `<div class="mat-list-header edges">
                <span></span>
                <span>Nazwa</span>
                <span>Grub. (mm)</span>
                <span>Kod</span>
                <span></span>
            </div>`;
            const rows = Store.getEdgeBands().filter(e => e.id !== 'none').map(e => {
                return `<div class="mat-list-row edges" data-edge-id="${e.id}">
                    <input type="color" class="mat-swatch" value="${e.color === 'transparent' ? '#ffffff' : e.color}" data-field="color" data-id="${e.id}" title="Kolor">
                    <input class="mat-input" type="text" value="${e.name}" data-field="name" data-id="${e.id}" placeholder="Nazwa">
                    <input class="mat-input" type="number" value="${e.thickness}" data-field="thickness" data-id="${e.id}" min="0.1" max="5" step="0.1">
                    <input class="mat-input" type="text" value="${e.code}" data-field="code" data-id="${e.id}" placeholder="Kod">
                    <div class="mat-cell-actions">
                        <button class="mat-btn-del" data-del-edge="${e.id}" title="Usuń"><i class="fas fa-trash"></i></button>
                    </div>
                </div>`;
            }).join('');
            edgeContainer.innerHTML = header + rows;

            edgeContainer.querySelectorAll('input[data-field], select[data-field]').forEach(inp => {
                inp.addEventListener('change', () => {
                    const id = inp.dataset.id;
                    const field = inp.dataset.field;
                    let val = inp.type === 'number' ? parseFloat(inp.value) : inp.value;
                    Store.updateEdgeBand(id, { [field]: val });
                });
                if (inp.type === 'color') {
                    inp.addEventListener('input', () => { inp.style.backgroundColor = inp.value; });
                    inp.style.backgroundColor = inp.value;
                }
            });

            edgeContainer.querySelectorAll('[data-del-edge]').forEach(btn => {
                btn.addEventListener('click', () => {
                    Store.removeEdgeBand(btn.dataset.delEdge);
                    renderMaterialsLists();
                });
            });
        }
    }

    // ═══════════════════════════════════════════════════════
    // CUTTING LIST MODAL
    // ═══════════════════════════════════════════════════════
    function openCuttingListModal() {
        // Populate furniture filter dropdown
        const filterSel = document.getElementById('cl-furniture-filter');
        if (filterSel) {
            const state = Store.getState();
            const currentVal = filterSel.value;
            filterSel.innerHTML = '<option value="">Wszystkie meble</option>' +
                state.furniture.map(f =>
                    `<option value="${f.id}" ${f.id === currentVal ? 'selected' : ''}>${f.name}</option>`
                ).join('');
        }

        refreshCuttingList();
        openModal('modal-cutting-list');
    }

    function refreshCuttingList() {
        const aggregate = document.getElementById('cl-aggregate')?.checked ?? true;
        const filterVal = document.getElementById('cl-furniture-filter')?.value || '';

        const state = Store.getState();
        const furnitureId = filterVal || null;

        const cuttingList = Export.generateCuttingList(state.furniture, { aggregate, furnitureId });
        const summary = Export.generateMaterialSummary(cuttingList);

        const contentEl = document.getElementById('cutting-list-content');
        if (contentEl) contentEl.innerHTML = Export.renderCuttingListHTML(cuttingList);

        const summaryEl = document.getElementById('cl-summary');
        if (summaryEl) summaryEl.innerHTML = Export.renderSummaryHTML(summary);

        // Generate per-material export buttons
        const exportBtns = document.getElementById('cl-export-buttons');
        if (exportBtns) {
            const groups = Export.generateMeblePlPerMaterial(cuttingList);
            if (groups.length === 0) {
                exportBtns.innerHTML = '';
            } else {
                exportBtns.innerHTML = groups.map(g =>
                    `<button class="btn-primary cl-export-mat" data-mat-code="${g.materialCode}" title="Pobierz rozkrój dla: ${g.materialName}">
                        <i class="fas fa-file-csv"></i> ${g.materialName}
                    </button>`
                ).join('');
                exportBtns.querySelectorAll('.cl-export-mat').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const code = btn.dataset.matCode;
                        const group = groups.find(g => g.materialCode === code);
                        if (!group) return;
                        const projectName = Store.getState().project.name || 'projekt';
                        const safeName = (projectName + '_' + group.materialName).replace(/[\s/\\:*?"<>|]+/g, '_');
                        Export.downloadCSV(group.csv, `rozkroj_${safeName}.csv`);
                        UI.notify(`Pobrano rozkrój: ${group.materialName}`, 'success');
                    });
                });
            }
        }
    }

    // ═══════════════════════════════════════════════════════
    // MEBLE.PL EXPORT
    // ═══════════════════════════════════════════════════════
    function exportMeblePl() {
        const state = Store.getState();
        if (state.furniture.length === 0) { UI.notify('Brak mebli do eksportu', 'warn'); return; }
        const filterVal = document.getElementById('cl-furniture-filter')?.value || '';
        const aggregate = document.getElementById('cl-aggregate')?.checked ?? true;
        const cuttingList = Export.generateCuttingList(state.furniture, { aggregate, furnitureId: filterVal || null });
        const groups = Export.generateMeblePlPerMaterial(cuttingList);
        const projectName = state.project.name || 'projekt';
        groups.forEach(g => {
            const safeName = (projectName + '_' + g.materialName).replace(/[\s/\\:*?"<>|]+/g, '_');
            Export.downloadCSV(g.csv, `rozkroj_${safeName}.csv`);
        });
        UI.notify(`Wyeksportowano rozkrój (${groups.length} plików)`, 'success');
    }

})(window.FP);
