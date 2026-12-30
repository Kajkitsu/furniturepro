/* ═══════════════════════════════════════════════════════
   FurniturePro — UI Module (all panels rendering)
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Models, Ops, Export, Labels, MATERIALS } = FP;

    // ─── Notification system ───
    const MAX_VALIDATION_TOASTS = 3;   // more than that at once only covers the screen

    function notify(message, type = 'info') {
        const container = document.getElementById('notifications');
        if (!container) return;
        const el = document.createElement('div');
        el.className = `notif ${type}`;
        el.innerHTML = `<i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : type === 'warn' ? 'exclamation-triangle' : 'info-circle'}"></i> ${message}`;
        container.appendChild(el);
        setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3000);
    }

    // ═══════════════════════════════════════════════════════
    // TABS
    // ═══════════════════════════════════════════════════════
    function renderTabs() {
        const tabsEl = document.getElementById('furniture-tabs');
        if (!tabsEl) return;
        const state = Store.getState();
        const furniture = state.furniture;

        tabsEl.innerHTML = furniture.map((f, i) => {
            const mat = Store.getMaterial(f.materialId);
            const active = f.id === state.activeFurnitureId ? 'active' : '';
            return `<div class="tab-item ${active}" data-fid="${f.id}">
                <span class="tab-icon" style="background:${mat ? mat.color : '#ccc'}"></span>
                <span class="tab-name"><span class="f-no">${i + 1}</span>${f.name}</span>
                <button class="tab-close" data-close-tab="${f.id}"><i class="fas fa-times"></i></button>
            </div>`;
        }).join('');

        // Events
        tabsEl.querySelectorAll('.tab-item').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.closest('.tab-close')) return;
                Store.setActiveFurniture(el.dataset.fid);
            });
        });
        tabsEl.querySelectorAll('.tab-close').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = el.dataset.closeTab;
                if (confirm('Usunąć mebel z projektu?')) {
                    Store.removeFurniture(id);
                    notify('Mebel usunięty', 'info');
                }
            });
        });
    }

    // ═══════════════════════════════════════════════════════
    // SIDEBAR — Furniture list
    // ═══════════════════════════════════════════════════════
    function renderSidebar() {
        const listEl = document.getElementById('furniture-list');
        const countEl = document.getElementById('furniture-count');
        if (!listEl) return;

        const state = Store.getState();
        const furniture = state.furniture;

        if (countEl) countEl.textContent = `(${furniture.length})`;

        if (furniture.length === 0) {
            listEl.innerHTML = '<div style="text-align:center;color:#8690a2;padding:20px;font-size:12px">Brak mebli w projekcie</div>';
            return;
        }

        listEl.innerHTML = furniture.map((f, i) => {
            const mat = Store.getMaterial(f.materialId);
            const active = f.id === state.activeFurnitureId ? 'active' : '';
            const locked = f.locked ? 'locked' : '';
            const typeLabel = { cabinet: 'Szafka', niche_cabinet: 'Szafka z regałem', nightstand: 'Szafka nocna', shelf: 'Regał', drawer_unit: 'Komoda', panel: 'Płyta' }[f.type] || f.type;
            const validation = Models.validateFurniture(f);
            const hasBadge = validation.errors.length > 0 || validation.warnings.length > 0;
            const badgeColor = validation.errors.length > 0 ? '#ef4444' : '#f59e0b';
            const badgeTitle = [...validation.errors, ...validation.warnings].join('\n');
            const badge = hasBadge ? `<span class="fl-validation-badge" title="${badgeTitle.replace(/"/g, '&quot;')}" style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;background:${badgeColor};color:#fff;font-size:9px;font-weight:700;flex-shrink:0;margin-right:4px"><i class="fas fa-${validation.errors.length > 0 ? 'times' : 'exclamation'}"></i></span>` : '';
            // Real outer size (box around the boards), not the parameters it was generated from
            const outer = Models.outerSize(f);
            const dimsTitle = outer.tuned ? `Wymiar zewnętrzny mebla. Parametry: ${f.width}×${f.height}×${f.depth}` : 'Wymiar zewnętrzny mebla';
            // The number is the furniture's place in this list and the first part of every
            // formatka name; dragging an item changes both
            return `<div class="fl-item ${active} ${locked}" data-fid="${f.id}" draggable="true">
                <span class="fl-grip" title="Przeciągnij, aby zmienić kolejność mebli"><i class="fas fa-grip-vertical"></i></span>
                <div class="fl-color" style="background:${mat ? mat.color : '#ccc'}"></div>
                <div class="fl-info">
                    <div class="fl-name">${badge}<span class="f-no" title="Numer mebla w nazwach formatek">${i + 1}</span>${f.name}</div>
                    <div class="fl-dims" title="${dimsTitle}">${typeLabel} • ${outer.width}×${outer.height}×${outer.depth}</div>
                </div>
                <div class="fl-actions">
                    <button class="fl-act" title="Duplikuj" data-dup="${f.id}"><i class="fas fa-copy"></i></button>
                    <button class="fl-act" title="Zablokuj" data-lock="${f.id}"><i class="fas fa-${f.locked ? 'lock' : 'lock-open'}"></i></button>
                    <button class="fl-act danger" title="Usuń" data-del="${f.id}"><i class="fas fa-trash"></i></button>
                </div>
            </div>`;
        }).join('');

        // Events
        listEl.querySelectorAll('.fl-item').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.closest('.fl-act')) return;
                Store.setActiveFurniture(el.dataset.fid);
            });
        });
        bindFurnitureReorder(listEl);
        listEl.querySelectorAll('[data-dup]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                Store.duplicateFurniture(el.dataset.dup);
                notify('Mebel zduplikowany', 'success');
            });
        });
        listEl.querySelectorAll('[data-lock]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                Store.toggleFurnitureLock(el.dataset.lock);
            });
        });
        listEl.querySelectorAll('[data-del]').forEach(el => {
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm('Usunąć ten mebel?')) {
                    Store.removeFurniture(el.dataset.del);
                    notify('Mebel usunięty', 'info');
                }
            });
        });
    }

    // ─── Reordering furniture by dragging ───
    // The item under the cursor shows a line on the half the dragged one would land on;
    // dropping moves it there. One undo step (Store.moveFurniture).
    function bindFurnitureReorder(listEl) {
        let draggedId = null;
        const clearMarks = () => listEl.querySelectorAll('.drop-before, .drop-after, .dragging')
            .forEach(n => n.classList.remove('drop-before', 'drop-after', 'dragging'));
        const dropsAfter = (item, e) => {
            const box = item.getBoundingClientRect();
            return e.clientY > box.top + box.height / 2;
        };

        listEl.querySelectorAll('.fl-item').forEach(item => {
            item.addEventListener('dragstart', (e) => {
                draggedId = item.dataset.fid;
                item.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', draggedId);
            });
            item.addEventListener('dragend', () => {
                draggedId = null;
                clearMarks();
            });
            item.addEventListener('dragover', (e) => {
                if (!draggedId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const after = dropsAfter(item, e);
                listEl.querySelectorAll('.drop-before, .drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after'));
                if (item.dataset.fid !== draggedId) item.classList.add(after ? 'drop-after' : 'drop-before');
            });
            item.addEventListener('drop', (e) => {
                if (!draggedId) return;
                e.preventDefault();
                const id = draggedId;
                const list = Store.getState().furniture;
                const from = list.findIndex(f => f.id === id);
                const over = list.findIndex(f => f.id === item.dataset.fid);
                draggedId = null;
                clearMarks();
                if (from === -1 || over === -1 || from === over) return;
                // slot in the list as it is now, then shifted by one if the dragged item
                // leaves a place above it
                const slot = over + (dropsAfter(item, e) ? 1 : 0);
                const to = slot > from ? slot - 1 : slot;
                if (to === from) return;
                Store.moveFurniture(id, to);
                notify(`Mebel przeniesiony na pozycję ${to + 1} — numery w nazwach formatek przeliczone`, 'info');
            });
        });
    }

    // ═══════════════════════════════════════════════════════
    // PROPERTIES PANEL
    // ═══════════════════════════════════════════════════════
    function renderProperties() {
        const body = document.getElementById('props-body');
        const header = document.getElementById('props-header');
        const headerActions = document.getElementById('props-header-actions');
        if (!body) return;

        const state = Store.getState();
        const furniture = Store.getActiveFurniture();
        const selEl = Store.getSelectedElement();

        if (selEl && furniture) {
            renderElementProperties(body, headerActions, furniture, selEl);
        } else if (furniture) {
            renderFurnitureProperties(body, headerActions, furniture);
        } else {
            body.innerHTML = '<div class="props-empty"><i class="fas fa-mouse-pointer"></i><p>Zaznacz element w widoku 3D lub dodaj mebel</p></div>';
            if (headerActions) headerActions.innerHTML = '';
        }
    }

    // ─── Furniture Properties ───
    function renderFurnitureProperties(body, headerActions, furniture) {
        // Stage 1 (params): parameters regenerate the elements.
        // Stage 2 (manual): elements were hand-tuned, parameters are frozen until a reset.
        const isManual = furniture.stage === 'manual';

        if (headerActions) {
            headerActions.innerHTML = isManual
                ? ''
                : `<button class="btn-sm btn-ghost" id="btn-regen" title="Przebuduj mebel"><i class="fas fa-sync"></i></button>`;
        }

        const typeLabel = { cabinet: 'Szafka z półkami', niche_cabinet: 'Szafka z regałem', nightstand: 'Szafka nocna', shelf: 'Regał', drawer_unit: 'Komoda z szufladami', panel: 'Pojedyncza płyta' }[furniture.type] || furniture.type;
        const mat = Store.getMaterial(furniture.materialId);
        const validation = Models.validateFurniture(furniture);
        // What the furniture contributes to the names of its formatki (FP.Labels)
        const nameCheck = Labels.furnitureName(furniture.name);
        const furnitureNo = Store.furnitureNumber(furniture.id);
        const labels = Labels.forFurniture(furniture, furnitureNo);

        let html = '';

        // ── Definition stage ──
        html += `<div class="stage-bar ${isManual ? 'manual' : ''}">
            <div class="stage-steps">
                <span class="stage-step ${isManual ? 'done' : 'active'}"><b>1</b> Parametry</span>
                <i class="fas fa-chevron-right"></i>
                <span class="stage-step ${isManual ? 'active' : ''}"><b>2</b> Dostrajanie</span>
            </div>
            ${isManual
                ? `<p class="stage-note">Parametry mebla są zablokowane, bo elementy zostały ręcznie zmienione. Reset odbuduje mebel z parametrów i usunie ręczne zmiany.</p>
                   <button class="btn-sm btn-ghost" id="btn-stage-reset"><i class="fas fa-undo"></i> Reset do parametrów</button>`
                : `<p class="stage-note">Ustaw parametry mebla. Ręczna zmiana elementu (przesunięcie, rozmiar, podział) rozpocznie etap dostrajania.</p>
                   <button class="btn-sm btn-ghost" id="btn-stage-manual"><i class="fas fa-arrow-right"></i> Przejdź do dostrajania</button>`}
        </div>`;

        // ── Info section ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-cube"></i> Informacje</div>
            <div class="prop-row">
                <span class="prop-label" title="Najwyżej ${Labels.MAX_FURNITURE_NAME} liter i cyfr — nazwa trafia do nazw formatek">Nazwa</span>
                <div class="prop-value"><input class="prop-input" type="text" value="${furniture.name}" data-fp="name"></div>
            </div>
            <div class="prop-row">
                <span class="prop-label" title="Początek nazwy każdej formatki tego mebla: numer mebla / numer elementu / nazwa mebla / element">W nazwach formatek</span>
                <span class="prop-value"><code class="label-code ${nameCheck.tooLong ? 'warn' : ''}">${furnitureNo}/…/${nameCheck.short}/…</code>
                    <span class="label-count ${nameCheck.tooLong ? 'warn' : ''}">${nameCheck.full.length}/${Labels.MAX_FURNITURE_NAME}</span></span>
            </div>
            <div class="prop-row">
                <span class="prop-label">Typ</span>
                <span class="prop-value" style="font-size:12px">${typeLabel}</span>
            </div>
        </div>`;

        // ── Dimensions ──
        // The fields are the parameters; after hand-tuning the real outer size can differ
        const outer = Models.outerSize(furniture);
        const outerNote = outer.tuned
            ? `<div class="prop-cut-dims" title="Obrys wszystkich płyt mebla w obecnym stanie"><i class="fas fa-expand" style="font-size:10px;margin-right:4px;color:#6b7280"></i>
                <span>Wymiar zewnętrzny:</span> <strong>${outer.width} × ${outer.height} × ${outer.depth} mm</strong></div>`
            : '';
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-ruler-combined"></i> Wymiary</div>
            <div class="prop-dims">
                <div class="prop-dim-item"><label>Szer.</label><input type="number" value="${furniture.width}" data-fp="width" min="100" max="3000"></div>
                <div class="prop-dim-item"><label>Wys.</label><input type="number" value="${furniture.height}" data-fp="height" min="100" max="3000"></div>
                <div class="prop-dim-item"><label>Głęb.</label><input type="number" value="${furniture.depth}" data-fp="depth" min="100" max="1200"></div>
            </div>
            ${outerNote}
        </div>`;

        // ── Material ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-palette"></i> Materiał</div>
            <div class="prop-row">
                <span class="prop-label">Płyta</span>
                <div class="prop-value">
                    <select class="prop-input" data-fp="materialId">
                        ${MATERIALS.filter(m => m.type !== 'hdf').map(m => `<option value="${m.id}" ${m.id === furniture.materialId ? 'selected' : ''}>${m.name}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="prop-row">
                <span class="prop-label">Grubość płyty</span>
                <span class="prop-value" style="font-size:12px">${furniture.thickness} mm</span>
            </div>
            <div class="prop-row">
                <span class="prop-label">Obrzeże</span>
                <span class="prop-value" style="font-size:12px" title="Obrzeże jest zawsze w kolorze płyty. Wymiary formatek są podawane z obrzeżem">w kolorze płyty</span>
            </div>
        </div>`;

        // ── Construction options ──
        const isNiche = furniture.type === 'niche_cabinet';
        // divider and door layout of a cabinet (null for other types)
        const cabinet = Models.isCabinetType(furniture.type) ? Models.cabinetLayout(furniture) : null;
        if (furniture.type !== 'panel') {
            const bbType = furniture.baseboardType || (furniture.hasBaseboard ? 'maskownica' : 'none');
            const topOpt = furniture.topOption || 'none';
            const sideOpt = furniture.sideOption || 'none';
            // Cabinet standing on an open shelf unit: its clear height is the parameter, the rest follows
            let nicheRows = '';
            if (isNiche) {
                const N = Models.nicheLayout(furniture);
                nicheRows = `<div class="prop-row">
                    <span class="prop-label" title="Wysokość otwartego regału pod szafką, w świetle">Wysokość regału</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.nicheHeight}" data-fp="nicheHeight" min="50" max="1000"> mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="szerokość × wysokość × głębokość">Regał w świetle</span>
                    <span class="prop-value" style="font-size:12px">${N.nicheWidth} × ${N.nicheHeight} × ${N.nicheDepth} mm</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="Korpus szafki stojący na regale, od spodu jego dna do góry">Wysokość szafki</span>
                    <span class="prop-value" style="font-size:12px">${N.cabinetHeight} mm</span>
                </div>`;
            }
            // Cabinets: an optional vertical divider splitting the inside into two compartments
            let dividerRows = '';
            if (cabinet) {
                const mode = furniture.divider || 'none';
                dividerRows = `<div class="prop-row">
                    <span class="prop-label" title="Pionowa płyta dzieląca wnętrze szafki na lewą i prawą komorę">Przegroda pionowa</span>
                    <div class="prop-value"><select class="prop-input" data-fp="divider">
                        <option value="none" ${mode === 'none' ? 'selected' : ''}>Brak</option>
                        <option value="center" ${mode === 'center' ? 'selected' : ''}>Na środku</option>
                        <option value="custom" ${mode === 'custom' ? 'selected' : ''}>W podanym miejscu</option>
                    </select></div>
                </div>
                ${mode === 'custom' ? `<div class="prop-row">
                    <span class="prop-label" title="Szerokość lewej komory w świetle, od boku do przegrody">Lewa komora</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${cabinet.divider.leftClear}" data-fp="dividerPos" min="50" max="3000"> mm</div>
                </div>` : ''}
                ${cabinet.divider ? `<div class="prop-row">
                    <span class="prop-label">Komory w świetle</span>
                    <span class="prop-value" style="font-size:12px">${cabinet.divider.leftClear} + ${cabinet.divider.rightClear} mm</span>
                </div>` : ''}`;
            }
            html += `<div class="prop-section">
                <div class="prop-section-title"><i class="fas fa-cog"></i> Konstrukcja</div>
                ${nicheRows}
                <div class="prop-row">
                    <span class="prop-label">Plecy</span>
                    <div class="prop-value"><select class="prop-input" data-fp="backMaterial">
                        <option value="none" ${!furniture.hasBack ? 'selected' : ''}>Brak</option>
                        <option value="hdf3" ${furniture.hasBack && furniture.backMaterial === 'hdf3' ? 'selected' : ''}>HDF 3mm</option>
                        <option value="plate18" ${furniture.hasBack && furniture.backMaterial === 'plate18' ? 'selected' : ''}>Płyta 18mm</option>
                    </select></div>
                </div>
                ${furniture.hasBack && furniture.backMaterial === 'hdf3' ? `<div class="prop-row">
                    <span class="prop-label" title="O ile plecy HDF są mniejsze od obrysu korpusu z każdej krawędzi">Plecy mniejsze o</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.backInset || 0}" data-fp="backInset" min="0" max="10" step="0.5"> mm / krawędź</div>
                </div>` : ''}
                ${furniture.type !== 'drawer_unit' ? `<div class="prop-row">
                    <span class="prop-label">Cofnięcie półek</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.backOffset || 0}" data-fp="backOffset" min="0" max="100"> mm</div>
                </div>` : ''}
                <div class="prop-row">
                    <span class="prop-label">Maskownica górna</span>
                    <div class="prop-value"><select class="prop-input" data-fp="topOption">
                        <option value="none" ${topOpt === 'none' ? 'selected' : ''}>Brak</option>
                        <option value="maskownica" ${topOpt === 'maskownica' ? 'selected' : ''}>Maskownica</option>
                    </select></div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Maskownica boczna</span>
                    <div class="prop-value"><select class="prop-input" data-fp="sideOption">
                        <option value="none" ${sideOpt === 'none' ? 'selected' : ''}>Brak</option>
                        <option value="left" ${sideOpt === 'left' ? 'selected' : ''}>Lewa</option>
                        <option value="right" ${sideOpt === 'right' ? 'selected' : ''}>Prawa</option>
                        <option value="both" ${sideOpt === 'both' ? 'selected' : ''}>Obie</option>
                    </select></div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Cokół / mask. dolna</span>
                    <div class="prop-value"><select class="prop-input" data-fp="baseboardType">
                        <option value="none" ${bbType === 'none' ? 'selected' : ''}>Brak</option>
                        <option value="maskownica" ${bbType === 'maskownica' ? 'selected' : ''}>Maskownica</option>
                        <option value="cokol" ${bbType === 'cokol' ? 'selected' : ''}>Cokół</option>
                    </select></div>
                </div>
                ${bbType === 'cokol' ? `<div class="prop-row">
                    <span class="prop-label">Wys. cokołu</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.baseboardHeight || 100}" data-fp="baseboardHeight" min="50" max="200"> mm</div>
                </div>` : ''}
                ${dividerRows}
                ${Models.hasShelves(furniture.type) ? `<div class="prop-row">
                    <span class="prop-label">${cabinet && cabinet.divider ? 'Półki lewa komora' : 'Półki'}</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.shelfCount || 0}" data-fp="shelfCount" min="0" max="20"></div>
                </div>` : ''}
                ${cabinet && cabinet.divider ? `<div class="prop-row">
                    <span class="prop-label">Półki prawa komora</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.shelfCountRight ?? furniture.shelfCount ?? 0}" data-fp="shelfCountRight" min="0" max="20"></div>
                </div>` : ''}
            </div>`;
        }

        // ── Drawer and niche (nightstand) ──
        if (furniture.type === 'nightstand') {
            const dg = furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 };
            const L = Models.nightstandLayout(furniture);
            const gapInput = (side) => `<input class="prop-input-sm" type="number" value="${dg[side]}" data-fp-door-gap="${side}" min="0" max="10" step="0.5" style="width:50px">`;
            html += `<div class="prop-section">
                <div class="prop-section-title"><i class="fas fa-inbox"></i> Wnęka i szuflada</div>
                <div class="prop-row">
                    <span class="prop-label" title="Czoło jest wpuszczane: siedzi między bokami, równo z licem korpusu">Wys. czoła</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.drawerFrontH}" data-fp="drawerFrontH" min="60" max="600"> mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="Miejsce na prowadnicę z każdej strony skrzynki (kulkowa: 13 mm)">Luz na prowadnicę</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.slideClearance || 13}" data-fp="slideClearance" min="5" max="30" step="0.5"> mm / stronę</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="Do wieńca nad szufladą / do dołu korpusu">Fuga czoła G/D</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">${gapInput('top')} / ${gapInput('bottom')} mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="Do boków korpusu">Fuga czoła L/P</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">${gapInput('left')} / ${gapInput('right')} mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Czoło</span>
                    <span class="prop-value" style="font-size:12px">${L.frontW} × ${L.frontH} mm</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="szerokość × głębokość × wysokość">Skrzynka</span>
                    <span class="prop-value" style="font-size:12px">${L.boxW} × ${L.boxD} × ${L.boxH} mm</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Prowadnice</span>
                    <span class="prop-value" style="font-size:12px">${L.slideLength ? `1 kpl. kulkowe ${L.slideLength} mm` : 'brak pasującej długości'}</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="szerokość × wysokość × głębokość">Wnęka w świetle</span>
                    <span class="prop-value" style="font-size:12px">${L.nicheWidth} × ${L.nicheHeight} × ${L.nicheDepth} mm</span>
                </div>
            </div>`;
        }

        // ── Drawers (drawer unit) ──
        if (furniture.type === 'drawer_unit') {
            const dg = furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 };
            const L = Models.drawerLayout(furniture);
            const gapInput = (side) => `<input class="prop-input-sm" type="number" value="${dg[side]}" data-fp-door-gap="${side}" min="0" max="10" step="0.5" style="width:50px">`;
            html += `<div class="prop-section">
                <div class="prop-section-title"><i class="fas fa-inbox"></i> Szuflady</div>
                <div class="prop-row">
                    <span class="prop-label">Liczba</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.drawerCount || 3}" data-fp="drawerCount" min="1" max="10"></div>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="Miejsce na prowadnicę z każdej strony skrzynki (kulkowa: 13 mm)">Luz na prowadnicę</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.slideClearance || 13}" data-fp="slideClearance" min="5" max="30" step="0.5"> mm / stronę</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Fuga czół G/D</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">${gapInput('top')} / ${gapInput('bottom')} mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Fuga czół L/P</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">${gapInput('left')} / ${gapInput('right')} mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Między czołami</span>
                    <div class="prop-value">${gapInput('between')} mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Czoło</span>
                    <span class="prop-value" style="font-size:12px">${L.frontW} × ${L.frontH} mm</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label" title="szerokość × głębokość × wysokość">Skrzynka</span>
                    <span class="prop-value" style="font-size:12px">${L.boxW} × ${L.boxD} × ${L.boxH} mm</span>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Prowadnice</span>
                    <span class="prop-value" style="font-size:12px">${L.slideLength ? `${L.n} kpl. kulkowe ${L.slideLength} mm` : 'brak pasującej długości'}</span>
                </div>
            </div>`;
        }

        // ── Door options (cabinet) ──
        if (Models.isCabinetType(furniture.type)) {
            const dg = furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 };
            html += `<div class="prop-section">
                <div class="prop-section-title"><i class="fas fa-door-open"></i> Drzwiczki</div>
                <div class="prop-row">
                    <span class="prop-label">Drzwi</span>
                    <div class="prop-value"><label class="check-label"><input type="checkbox" data-fp="hasDoors" ${furniture.hasDoors ? 'checked' : ''}> Włączone</label></div>
                </div>
                ${furniture.hasDoors ? `
                <div class="prop-row">
                    <span class="prop-label">Liczba</span>
                    <div class="prop-value"><select class="prop-input" data-fp="doorCount">
                        <option value="1" ${(furniture.doorCount || 1) === 1 ? 'selected' : ''}>1 drzwi</option>
                        <option value="2" ${(furniture.doorCount || 1) === 2 ? 'selected' : ''}>2 drzwi</option>
                    </select></div>
                </div>
                ${(furniture.doorCount || 1) >= 2 ? `<div class="prop-row">
                    <span class="prop-label" title="Szerokość lewych drzwi; prawe dostają resztę. Puste lub 0 = automatycznie: po równo, a przy przegrodzie do jej osi">Lewe drzwi</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${furniture.doorLeftWidth || ''}" placeholder="auto" data-fp="doorLeftWidth" min="0" max="3000" step="0.5"> mm</div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Szerokości drzwi</span>
                    <span class="prop-value" style="font-size:12px">${cabinet.doors.map(d => d.width).join(' + ')} mm</span>
                </div>` : ''}
                <div class="prop-row">
                    <span class="prop-label">Luz G/D</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">
                        <input class="prop-input-sm" type="number" value="${dg.top}" data-fp-door-gap="top" min="0" max="10" step="0.5" style="width:50px"> /
                        <input class="prop-input-sm" type="number" value="${dg.bottom}" data-fp-door-gap="bottom" min="0" max="10" step="0.5" style="width:50px"> mm
                    </div>
                </div>
                <div class="prop-row">
                    <span class="prop-label">Luz L/P</span>
                    <div class="prop-value" style="display:flex;gap:4px;align-items:center">
                        <input class="prop-input-sm" type="number" value="${dg.left}" data-fp-door-gap="left" min="0" max="10" step="0.5" style="width:50px"> /
                        <input class="prop-input-sm" type="number" value="${dg.right}" data-fp-door-gap="right" min="0" max="10" step="0.5" style="width:50px"> mm
                    </div>
                </div>
                ${(furniture.doorCount || 1) >= 2 ? `<div class="prop-row">
                    <span class="prop-label">Między</span>
                    <div class="prop-value"><input class="prop-input-sm" type="number" value="${dg.between}" data-fp-door-gap="between" min="0" max="10" step="0.5"> mm</div>
                </div>` : ''}
                ` : ''}
            </div>`;
        }

        // ── Validation ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-shield-alt"></i> Walidacja</div>
            ${validation.errors.length === 0 && validation.warnings.length === 0
                ? `<div class="badge success" style="margin-bottom:4px;display:flex"><i class="fas fa-check-circle"></i> Brak problemów — mebel poprawny</div>`
                : `${validation.errors.map(e => `<div class="badge danger" style="margin-bottom:4px;display:flex"><i class="fas fa-times-circle"></i> ${e}</div>`).join('')}${validation.warnings.map(w => `<div class="badge warn" style="margin-bottom:4px;display:flex"><i class="fas fa-exclamation-triangle"></i> ${w}</div>`).join('')}`
            }
        </div>`;

        // ── Elements list ──
        const activeElements = furniture.elements.filter(e => !e.deleted);
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-layer-group"></i> Elementy (${activeElements.length})
                ${Models.hasShelves(furniture.type) ? '<button class="btn-sm btn-ghost" style="margin-left:auto;font-size:10px" id="btn-add-shelf-prop"><i class="fas fa-plus"></i> Półka</button>' : ''}
            </div>
            <div class="elem-list">
                ${activeElements.map(el => {
                    const hidden = !el.visible ? 'hidden-el' : '';
                    const label = labels.get(el.id);   // number and name as on the cut board
                    return `<div class="elem-item ${hidden}" data-eid="${el.id}" title="Nazwa formatki: ${label.label}">
                        <span class="elem-color" style="background:${Store.elementColor(el)}"></span>
                        <span class="elem-name">${label.number}. ${el.name}${(el.cutEdges || []).length ? ' <i class="fas fa-cut elem-cut" title="Część po podziale płyty"></i>' : ''}</span>
                        <span class="elem-short ${label.cut ? 'warn' : ''}">${label.short}</span>
                        <span class="elem-dims">${el.length}×${el.width}</span>
                        <div class="elem-acts">
                            <button class="elem-act" title="Zaznacz" data-sel="${el.id}"><i class="fas fa-crosshairs"></i></button>
                            <button class="elem-act" title="${el.visible ? 'Ukryj' : 'Pokaż'}" data-vis="${el.id}"><i class="fas fa-${el.visible ? 'eye' : 'eye-slash'}"></i></button>
                            <button class="elem-act" title="Usuń" data-rem="${el.id}"><i class="fas fa-trash"></i></button>
                        </div>
                    </div>`;
                }).join('')}
            </div>
        </div>`;

        body.innerHTML = html;

        // Options that define the "Szafka z regałem" type are shown but cannot be changed
        if (isNiche) {
            body.querySelectorAll('[data-fp="sideOption"], [data-fp="baseboardType"], [data-fp="hasDoors"]').forEach(input => {
                input.disabled = true;
                input.title = 'Stałe w tym typie mebla';
            });
        }

        // In the manual stage every parameter except the name is read-only
        if (isManual) {
            body.querySelectorAll('[data-fp]:not([data-fp="name"]), [data-fp-door-gap]').forEach(input => {
                if (!input.disabled) input.title = 'Zablokowane w etapie dostrajania — użyj „Reset do parametrów”';
                input.disabled = true;
            });
        }

        // ── Bind events ──
        bindFurniturePropertyEvents(body, furniture);
    }

    function bindFurniturePropertyEvents(body, furniture) {
        // Stage switches
        document.getElementById('btn-stage-manual')?.addEventListener('click', () => {
            Store.updateFurniture(furniture.id, { stage: 'manual' });
            notify('Etap dostrajania: parametry mebla zablokowane', 'info');
        });
        document.getElementById('btn-stage-reset')?.addEventListener('click', () => {
            if (!confirm('Reset odbuduje mebel z parametrów i usunie ręczne zmiany elementów (przesunięcia, zmiany rozmiaru, podziały). Kontynuować?')) return;
            const f = Store.getFurniture(furniture.id);
            if (!f) return;
            const regen = Models.regenerateFurniture(f);
            Store.updateFurniture(furniture.id, { elements: regen.elements, stage: 'params' });
            notify('Mebel odbudowany z parametrów', 'success');
        });

        // Text/number inputs
        body.querySelectorAll('[data-fp]').forEach(input => {
            const prop = input.dataset.fp;
            const handler = () => {
                let val = input.type === 'checkbox' ? input.checked : input.value;
                if (input.type === 'number') val = parseFloat(val) || 0;

                // The name goes into the formatka names, so it has a length limit
                if (prop === 'name') {
                    val = val.trim();
                    const check = Labels.checkFurnitureName(val);
                    if (!check.ok) {
                        notify(check.error, 'error');
                        input.value = furniture.name;
                        return;
                    }
                }

                const updates = { [prop]: val };

                // When backMaterial changes, derive hasBack from it
                if (prop === 'backMaterial') {
                    updates.hasBack = val !== 'none';
                    if (val === 'none') updates.backMaterial = 'hdf3';
                }
                // When baseboardType changes, also update hasBaseboard flag
                if (prop === 'baseboardType') {
                    updates.hasBaseboard = val !== 'none';
                }

                // When material changes, also update thickness and edge band to match
                if (prop === 'materialId') {
                    const newMat = Store.getMaterial(val);
                    if (newMat) {
                        updates.thickness = newMat.thickness;
                    }
                }

                // When doorCount changes, convert from string to number
                if (prop === 'doorCount') {
                    updates.doorCount = parseInt(val) || 1;
                }

                Store.updateFurniture(furniture.id, updates);

                // Regenerate geometry for structural changes
                const structural = ['width', 'height', 'depth', 'thickness', 'materialId',
                    'shelfCount', 'hasBack', 'backMaterial', 'backOffset', 'backInset', 'hasBaseboard', 'baseboardType', 'baseboardHeight', 'topOption', 'sideOption', 'nicheHeight',
                    'divider', 'dividerPos', 'shelfCountRight', 'doorLeftWidth',
                    'drawerCount', 'slideClearance', 'drawerFrontH', 'hasTop', 'hasBottom', 'hasDoors', 'doorCount', 'doorGap'];
                if (structural.includes(prop)) {
                    const updated = Store.getFurniture(furniture.id);
                    const regen = Models.regenerateFurniture(updated);
                    Store.updateFurniture(furniture.id, { elements: regen.elements });
                }
            };
            if (input.type === 'checkbox') {
                input.addEventListener('change', handler);
            } else {
                input.addEventListener('change', handler);
            }
        });

        // Door gap inputs
        body.querySelectorAll('[data-fp-door-gap]').forEach(input => {
            input.addEventListener('change', () => {
                const side = input.dataset.fpDoorGap;
                const currentGap = furniture.doorGap || { top: 2, bottom: 2, left: 2, right: 2, between: 3 };
                const newGap = { ...currentGap, [side]: parseFloat(input.value) || 0 };
                Store.updateFurniture(furniture.id, { doorGap: newGap });
                const updated = Store.getFurniture(furniture.id);
                const regen = Models.regenerateFurniture(updated);
                Store.updateFurniture(furniture.id, { elements: regen.elements });
            });
        });

        // Element list interactions
        body.querySelectorAll('[data-sel]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                Store.selectElement(btn.dataset.sel);
            });
        });
        body.querySelectorAll('[data-vis]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                Store.toggleElementVisibility(furniture.id, btn.dataset.vis);
            });
        });
        body.querySelectorAll('[data-rem]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                Store.removeElement(furniture.id, btn.dataset.rem);
                notify('Element usunięty', 'info');
            });
        });
        body.querySelectorAll('.elem-item').forEach(el => {
            el.addEventListener('click', () => {
                Store.selectElement(el.dataset.eid);
            });
            // Same menu as a right click on the element in 3D
            el.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const id = el.dataset.eid;
                Store.selectElement(id);
                FP.ContextMenu.openForElement(e.clientX, e.clientY, id, null);
            });
        });

        // Add shelf button
        const addShelfBtn = document.getElementById('btn-add-shelf-prop');
        if (addShelfBtn) {
            addShelfBtn.addEventListener('click', () => {
                Store.addElement(furniture.id, Ops.makeShelf(furniture));
                notify('Półka dodana', 'success');
            });
        }

        // Regen button
        const regenBtn = document.getElementById('btn-regen');
        if (regenBtn) {
            regenBtn.addEventListener('click', () => {
                const f = Store.getFurniture(furniture.id);
                if (!f) return;
                const regen = Models.regenerateFurniture(f, false); // false = reset edges
                Store.updateFurniture(furniture.id, { elements: regen.elements });
                notify('Mebel przebudowany', 'success');
            });
        }
    }

    // ─── Element Properties ───
    function renderElementProperties(body, headerActions, furniture, el) {
        if (headerActions) {
            headerActions.innerHTML = `<button class="btn-sm btn-ghost" id="btn-back-to-furniture" title="Wróć do mebla"><i class="fas fa-arrow-left"></i></button>`;
        }

        // The name this board is cut under — the same one the cutting file carries
        const label = Labels.forFurniture(furniture).get(el.id);
        const longName = Labels.furnitureName(furniture.name).tooLong;
        const labelNote = label.cut
            ? `<div class="prop-grain-note"><i class="fas fa-cut"></i> Nazwa elementu nie zmieściła się w ${Labels.MAX_LABEL} znakach i jest ucięta — skróć nazwę elementu.</div>`
            : longName
                ? `<div class="prop-grain-note"><i class="fas fa-tag"></i> Nazwa mebla jest za długa i została ucięta — skróć ją w panelu mebla.</div>`
                : '';

        let html = '';

        // ── Element info ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-vector-square"></i> ${el.name}
                <span class="badge ${el.visible ? 'success' : 'warn'}" style="margin-left:auto;font-size:9px">${el.visible ? 'Widoczny' : 'Ukryty'}</span>
            </div>
            <div class="prop-row">
                <span class="prop-label">Nazwa</span>
                <div class="prop-value"><input class="prop-input" type="text" value="${el.name}" data-ep="name"></div>
            </div>
            <div class="prop-row">
                <span class="prop-label" title="Nazwa w pliku rozkroju meble.pl: numer mebla / numer elementu / mebel / element (najwyżej ${Labels.MAX_LABEL} znaków)">Nazwa formatki</span>
                <span class="prop-value"><code class="label-code ${label.cut || longName ? 'warn' : ''}">${label.label}</code>
                    <span class="label-count">${label.label.length}/${Labels.MAX_LABEL}</span></span>
            </div>
            ${labelNote}
            <div class="prop-row">
                <span class="prop-label">Typ</span>
                <span class="prop-value" style="font-size:12px">${el.type}</span>
            </div>
        </div>`;

        // ── Dimensions ──
        // Finished size of the formatka, edge bands included — the size meble.pl is given
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-ruler-combined"></i> Wymiary formatki
                <span class="prop-section-hint" title="Wymiar gotowej formatki, razem z obrzeżem — taki trafia do rozkroju meble.pl">z obrzeżem</span>
            </div>
            <div class="prop-dims">
                <div class="prop-dim-item"><label>Długość</label><input type="number" value="${el.length}" data-ep="length" min="10" max="3000"></div>
                <div class="prop-dim-item"><label>Szerokość</label><input type="number" value="${el.width}" data-ep="width" min="10" max="3000"></div>
                <div class="prop-dim-item">
                    <label>Grubość</label>
                    <input type="number" value="${el.thickness}" data-ep="thickness" min="1" max="50" step="0.5" disabled title="Grubość wynika z wybranego materiału">
                </div>
            </div>
        </div>`;

        // ── Position ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-arrows-alt"></i> Pozycja (mm)</div>
            <div class="prop-dims">
                <div class="prop-dim-item"><label>X</label><input type="number" value="${el.x}" data-ep="x"></div>
                <div class="prop-dim-item"><label>Y</label><input type="number" value="${el.y}" data-ep="y"></div>
                <div class="prop-dim-item"><label>Z</label><input type="number" value="${el.z}" data-ep="z"></div>
            </div>
        </div>`;

        // ── Material ──
        // Wood decor: more than 2000 mm across the grain does not fit the sheet, so the
        // cutting list swaps length and width (same rule as Export.generateCuttingList)
        const grain = Export.grainLayout(el);
        const grainNote = grain.status === 'swapped'
            ? `<div class="prop-grain-note"><i class="fas fa-exchange-alt"></i> W rozkroju: <strong>${el.width} × ${el.length} mm</strong> — długość zamieniona z szerokością, słoje wzdłuż ${el.width} mm.</div>`
            : grain.status === 'blocked'
                ? `<div class="prop-grain-note danger"><i class="fas fa-exclamation-circle"></i> ${grain.across} mm w poprzek słojów — ponad ${Export.MAX_ACROSS_GRAIN} mm, meble.pl odrzuci tę formatkę.</div>`
                : '';

        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-palette"></i> Materiał</div>
            <div class="prop-row">
                <span class="prop-label">Płyta</span>
                <div class="prop-value">
                    <select class="prop-input" data-ep="materialId">
                        ${MATERIALS.map(m => `<option value="${m.id}" ${m.id === el.materialId ? 'selected' : ''}>${m.name}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="prop-row">
                <span class="prop-label">Usłojenie</span>
                <div class="prop-value">
                    <select class="prop-input" data-ep="grain">
                        <option value="R" ${el.grain === 'R' ? 'selected' : ''}>R — wzdłuż długości</option>
                        <option value="N" ${el.grain === 'N' ? 'selected' : ''}>N — brak</option>
                    </select>
                </div>
            </div>
            <div class="prop-row">
                <span class="prop-label" title="Zamiana długości z szerokością w liście formatek i rozkroju">Zamiana dł./szer.</span>
                <div class="prop-value">
                    <select class="prop-input" data-ep="cutSwap" ${grain.wood ? '' : 'disabled title="Tylko dla płyt ze słojami (pole „Słoje” w materiałach) i usłojenia R"'}>
                        <option value="auto" ${grain.mode === 'auto' ? 'selected' : ''}>Auto — powyżej ${Export.MAX_ACROSS_GRAIN} mm</option>
                        <option value="yes" ${grain.mode === 'yes' ? 'selected' : ''}>Zawsze zamieniaj</option>
                        <option value="no" ${grain.mode === 'no' ? 'selected' : ''}>Nie zamieniaj</option>
                    </select>
                </div>
            </div>
            ${grainNote}
        </div>`;

        // ── Edge bands ──
        // An edge is only on or off: the band always matches the board
        const renderEdge = (side, label) => {
            const edge = el.edges[side] || { has: false };
            return `<label class="edge-item ${edge.has ? 'active' : ''}" data-edge-side="${side}">
                <input type="checkbox" ${edge.has ? 'checked' : ''} data-edge-toggle="${side}">
                <span class="edge-item-label">${label}</span>
            </label>`;
        };

        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-border-style"></i> Obrzeża
                <span class="prop-section-hint">w kolorze płyty</span>
            </div>
            <div class="edge-grid">
                ${renderEdge('front', 'Przód')}
                ${renderEdge('back', 'Tył')}
                ${renderEdge('left', 'Lewo')}
                ${renderEdge('right', 'Prawo')}
            </div>
        </div>`;

        // ── Notes ──
        html += `<div class="prop-section">
            <div class="prop-section-title"><i class="fas fa-sticky-note"></i> Notatki</div>
            <textarea class="prop-input" data-ep="notes" rows="2" style="resize:vertical">${el.notes || ''}</textarea>
        </div>`;

        // ── Actions ──
        html += `<div class="prop-section">
            <div style="display:flex;gap:6px">
                <button class="btn-sm btn-ghost" id="btn-toggle-vis-el"><i class="fas fa-${el.visible ? 'eye-slash' : 'eye'}"></i> ${el.visible ? 'Ukryj' : 'Pokaż'}</button>
                <button class="btn-sm btn-danger" id="btn-delete-el"><i class="fas fa-trash"></i> Usuń element</button>
            </div>
        </div>`;

        body.innerHTML = html;

        // ── Bind events ──
        bindElementPropertyEvents(body, furniture, el);
    }

    function bindElementPropertyEvents(body, furniture, el) {
        // Back to furniture view
        const backBtn = document.getElementById('btn-back-to-furniture');
        if (backBtn) {
            backBtn.addEventListener('click', () => Store.selectElement(null));
        }

        // Property inputs
        body.querySelectorAll('[data-ep]').forEach(input => {
            const prop = input.dataset.ep;
            const handler = () => {
                let val = input.value;
                if (input.type === 'number') val = parseFloat(val) || 0;

                const updates = { [prop]: val };

                // The board decides the thickness (its colour is looked up, not stored)
                if (prop === 'materialId') {
                    const newMat = Store.getMaterial(val);
                    if (newMat) updates.thickness = newMat.thickness;
                }

                Store.updateElement(furniture.id, el.id, updates);
            };
            input.addEventListener('change', handler);
        });

        // Edge toggles
        body.querySelectorAll('[data-edge-toggle]').forEach(cb => {
            cb.addEventListener('change', () => {
                const side = cb.dataset.edgeToggle;
                const newEdges = JSON.parse(JSON.stringify(el.edges));
                newEdges[side] = { has: cb.checked };
                Store.updateElement(furniture.id, el.id, { edges: newEdges });
            });
        });

        // Visibility toggle
        const visBtn = document.getElementById('btn-toggle-vis-el');
        if (visBtn) {
            visBtn.addEventListener('click', () => {
                Store.toggleElementVisibility(furniture.id, el.id);
            });
        }

        // Delete
        const delBtn = document.getElementById('btn-delete-el');
        if (delBtn) {
            delBtn.addEventListener('click', () => {
                Store.removeElement(furniture.id, el.id);
                notify('Element usunięty', 'info');
            });
        }
    }

    // ═══════════════════════════════════════════════════════
    // Empty state toggle
    // ═══════════════════════════════════════════════════════
    function updateEmptyState() {
        const el = document.getElementById('vp-empty');
        if (!el) return;
        const state = Store.getState();
        el.style.display = state.furniture.length === 0 ? 'block' : 'none';
    }

    // ═══════════════════════════════════════════════════════
    // Undo/redo button states
    // ═══════════════════════════════════════════════════════
    function updateUndoRedo() {
        const undoBtn = document.getElementById('btn-undo');
        const redoBtn = document.getElementById('btn-redo');
        if (undoBtn) undoBtn.disabled = !Store.canUndo();
        if (redoBtn) redoBtn.disabled = !Store.canRedo();
    }

    // ═══════════════════════════════════════════════════════
    // Full UI refresh
    // ═══════════════════════════════════════════════════════
    function refreshAll(changeType, meta) {
        renderTabs();
        renderSidebar();
        renderProperties();
        updateEmptyState();
        updateUndoRedo();

        // First manual edit of an element moved the furniture into the tuning stage
        if (meta && meta.stageStarted) {
            notify('Rozpoczęto ręczne dostrajanie — parametry mebla zablokowane (Reset w panelu mebla)', 'info');
        }

        // Rebuild 3D scene for structural changes
        const sceneChanges = ['furniture-add', 'furniture-remove', 'furniture-update', 'element-add',
            'element-remove', 'element-update', 'active-change', 'view', 'import', 'undo', 'redo', 'reset', 'batch',
            'materials'];   // a board changed colour or thickness
        if (!changeType || sceneChanges.includes(changeType)) {
            if (FP.Viewport) FP.Viewport.buildScene();
        }
        // For selection-only changes, just refresh highlight
        if (changeType === 'selection') {
            if (FP.Viewport) FP.Viewport.refreshHighlight();
        }

        // Show toast notifications for validation issues — only when errors change (deduped)
        const notifyChanges = ['furniture-add', 'furniture-update', 'element-update', 'undo', 'redo'];
        if (!changeType || notifyChanges.includes(changeType)) {
            const active = Store.getActiveFurniture();
            if (active) {
                const v = Models.validateFurniture(active);
                const key = active.id + ':' + v.errors.join('|') + '~' + v.warnings.join('|');
                if (key !== refreshAll._lastValidationKey) {
                    // Only what is new since the last look at this furniture, and at most
                    // MAX_VALIDATION_TOASTS of it — the full list is always in the furniture panel
                    const seen = refreshAll._lastValidationFor === active.id ? refreshAll._lastValidationSet : new Set();
                    const fresh = [
                        ...v.errors.filter(m => !seen.has(m)).map(m => [m, 'error']),
                        ...v.warnings.filter(m => !seen.has(m)).map(m => [m, 'warn']),
                    ];
                    fresh.slice(0, MAX_VALIDATION_TOASTS).forEach(([m, type]) => notify(m, type));
                    if (fresh.length > MAX_VALIDATION_TOASTS) {
                        notify(`…i jeszcze ${fresh.length - MAX_VALIDATION_TOASTS} — pełna lista w panelu mebla`, fresh.some(([, t]) => t === 'error') ? 'error' : 'warn');
                    }
                    refreshAll._lastValidationKey = key;
                    refreshAll._lastValidationFor = active.id;
                    refreshAll._lastValidationSet = new Set([...v.errors, ...v.warnings]);
                }
            } else {
                refreshAll._lastValidationKey = null;
                refreshAll._lastValidationFor = null;
            }
        }
    }

    // Export
    FP.UI = {
        notify,
        renderTabs,
        renderSidebar,
        renderProperties,
        updateEmptyState,
        updateUndoRedo,
        refreshAll,
    };

})(window.FP);
