/* ═══════════════════════════════════════════════════════
   FurniturePro — Context menu (right click in 3D and on the element list)
   A small generic menu component + the element and scene menus.
   ═══════════════════════════════════════════════════════ */

(function(FP) {
    'use strict';

    const { Store, Ops, Viewport, MATERIALS } = FP;

    const EDGE_LABELS = [['front', 'Przód'], ['back', 'Tył'], ['left', 'Lewo'], ['right', 'Prawo']];
    const VIEW_LABELS = [['perspective', 'Perspektywa'], ['front', 'Przód'], ['top', 'Góra'], ['right', 'Bok']];

    let rootEl = null;
    let current = null;     // { x, y, build, openIndex } — build() returns the item list

    function esc(str) {
        return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    // ═══════════════════════════════════════════════════════
    // GENERIC MENU
    // Item: { label, icon, hint, swatch, checked, disabled, danger, keepOpen, action, children }
    //       { type: 'sep' } | { type: 'header', label, sub }
    // ═══════════════════════════════════════════════════════
    function open(x, y, build) {
        close();
        current = { x, y, build, openIndex: -1 };
        render();
    }

    function close() {
        if (rootEl) rootEl.style.display = 'none';
        current = null;
    }

    function isOpen() {
        return !!current;
    }

    function ensureRoot() {
        if (rootEl) return;
        rootEl = document.createElement('div');
        rootEl.className = 'ctx-menu';
        rootEl.style.display = 'none';
        rootEl.addEventListener('contextmenu', e => e.preventDefault());
        document.body.appendChild(rootEl);

        // Anything pressed outside the menu closes it
        document.addEventListener('pointerdown', e => {
            if (current && !rootEl.contains(e.target)) close();
        }, true);
        window.addEventListener('blur', close);
        window.addEventListener('resize', close);
        document.addEventListener('wheel', e => {
            if (current && !rootEl.contains(e.target)) close();
        }, { capture: true, passive: true });
    }

    function render() {
        ensureRoot();
        // Drop separators that ended up first, last or doubled after optional items were left out
        const items = current.build().filter(Boolean).filter((item, i, arr) => {
            if (item.type !== 'sep') return true;
            return i > 0 && i < arr.length - 1 && arr[i - 1].type !== 'sep' && arr[i - 1].type !== 'header';
        });

        if (items.length === 0) {
            close();
            return;
        }

        rootEl.innerHTML = '';
        fillList(rootEl, items, true);
        rootEl.style.display = 'block';
        rootEl.style.left = '0px';
        rootEl.style.top = '0px';
        const rect = rootEl.getBoundingClientRect();
        rootEl.style.left = `${Math.max(8, Math.min(current.x, window.innerWidth - rect.width - 8))}px`;
        rootEl.style.top = `${Math.max(8, Math.min(current.y, window.innerHeight - rect.height - 8))}px`;

        if (current.openIndex !== -1) {
            const parent = rootEl.querySelector(`:scope > [data-index="${current.openIndex}"]`);
            if (parent) openSub(parent);
        }
    }

    function fillList(container, items, topLevel) {
        items.forEach((item, index) => {
            if (item.type === 'sep') {
                container.appendChild(Object.assign(document.createElement('div'), { className: 'ctx-sep' }));
                return;
            }
            if (item.type === 'header') {
                const header = document.createElement('div');
                header.className = 'ctx-header';
                header.innerHTML = `<strong>${esc(item.label)}</strong>${item.sub ? `<span>${esc(item.sub)}</span>` : ''}`;
                container.appendChild(header);
                return;
            }

            const row = document.createElement('div');
            row.className = 'ctx-item';
            row.dataset.index = index;
            if (item.disabled) row.classList.add('disabled');
            if (item.danger) row.classList.add('danger');
            if (item.checked) row.classList.add('checked');

            let lead = '';
            if (item.swatch) lead = `<span class="ctx-swatch" style="background:${esc(item.swatch)}"></span>`;
            else if (item.checked !== undefined) lead = item.checked ? '<i class="fas fa-check"></i>' : '';
            else if (item.icon) lead = `<i class="fas fa-${item.icon}"></i>`;

            let tail = '';
            if (item.children) tail = '<i class="fas fa-chevron-right ctx-chevron"></i>';
            else if (item.swatch && item.checked) tail = '<i class="fas fa-check ctx-chevron"></i>';
            else if (item.hint) tail = `<span class="ctx-hint">${esc(item.hint)}</span>`;

            row.innerHTML = `<span class="ctx-lead">${lead}</span><span class="ctx-label">${esc(item.label)}</span>${tail}`;

            if (item.children) {
                const sub = document.createElement('div');
                sub.className = 'ctx-menu ctx-sub';
                fillList(sub, item.children.filter(Boolean), false);
                row.appendChild(sub);
                if (!item.disabled) {
                    row.addEventListener('pointerenter', () => openSub(row));
                    row.addEventListener('click', e => {
                        if (e.target.closest('.ctx-sub')) return;
                        openSub(row);
                    });
                }
            } else {
                if (topLevel) row.addEventListener('pointerenter', () => closeSubs());
                row.addEventListener('click', e => {
                    e.stopPropagation();
                    if (item.disabled || !item.action) return;
                    if (item.keepOpen) {
                        item.action();
                        if (current) render();   // rebuild so check marks reflect the new state
                    } else {
                        close();
                        item.action();
                    }
                });
            }
            container.appendChild(row);
        });
    }

    function closeSubs() {
        rootEl.querySelectorAll('.ctx-item.open').forEach(r => r.classList.remove('open'));
        if (current) current.openIndex = -1;
    }

    function openSub(row) {
        if (row.classList.contains('open')) return;
        closeSubs();
        row.classList.add('open');
        if (current) current.openIndex = Number(row.dataset.index);
        // Flip to the left / shift up when the submenu would leave the window
        const sub = row.querySelector(':scope > .ctx-sub');
        sub.classList.remove('flip');
        sub.style.marginTop = '';
        const rect = sub.getBoundingClientRect();
        if (rect.right > window.innerWidth - 8) sub.classList.add('flip');
        const overflow = rect.bottom - (window.innerHeight - 8);
        if (overflow > 0) sub.style.marginTop = `${-overflow}px`;
    }

    // ═══════════════════════════════════════════════════════
    // ELEMENT MENU
    // ═══════════════════════════════════════════════════════
    function findElement(elementId) {
        const furniture = Store.getActiveFurniture();
        const el = furniture ? furniture.elements.find(e => e.id === elementId && !e.deleted) : null;
        return el ? { furniture, el } : null;
    }

    function setEdges(furniture, el, changes) {
        const edges = Store.deepClone(el.edges);
        Object.keys(changes).forEach(side => {
            edges[side] = changes[side]
                ? { has: true, bandId: Store.edgeBandIdFor(furniture) }
                : { has: false, bandId: 'none' };
        });
        Store.updateElement(furniture.id, el.id, { edges });
    }

    function elementItems(elementId, point) {
        const found = findElement(elementId);
        if (!found) return [];
        const { furniture, el } = found;
        const locked = !!furniture.locked;
        const merge = Ops.findMergePartner(furniture, el);
        const canHaveShelves = FP.Models.hasShelves(furniture.type);
        const shelfHere = canHaveShelves && point && ['side_left', 'side_right', 'back_panel'].includes(el.type);
        const allEdges = (value) => Object.fromEntries(EDGE_LABELS.map(([side]) => [side, value]));

        return [
            {
                type: 'header',
                label: `${el.elementNumber ? `${el.elementNumber}. ` : ''}${el.name}`,
                sub: `${el.length} × ${el.width} × ${el.thickness} mm${locked ? ' · mebel zablokowany' : ''}`,
            },
            { label: 'Przesuń', icon: 'arrows-alt', hint: 'M', disabled: locked, action: () => FP.Gizmo.setTool('move') },
            { label: 'Zmień rozmiar', icon: 'expand-alt', hint: 'S', disabled: locked, action: () => FP.Gizmo.setTool('resize') },
            { label: 'Podziel płytę…', icon: 'cut', hint: 'C', disabled: locked, action: () => FP.Gizmo.setTool('split') },
            { label: 'Miara', icon: 'ruler', hint: 'U', action: () => FP.Gizmo.setTool('measure') },
            merge && {
                label: 'Połącz części', icon: 'object-group', disabled: locked,
                action: () => {
                    Store.commitElements(furniture.id, {
                        replace: [{ id: el.id, with: [Ops.mergeElements(el, merge)] }],
                        remove: [merge.partner.id],
                        select: el.id,
                    });
                    FP.UI.notify('Części połączone w jedną płytę', 'success');
                },
            },
            { type: 'sep' },
            {
                label: 'Duplikuj', icon: 'clone', disabled: locked,
                action: () => {
                    Store.addElement(furniture.id, Ops.duplicateElement(furniture, el));
                    FP.Gizmo.setTool('move');   // the copy is selected — let the user place it right away
                    FP.UI.notify('Element zduplikowany — przesuń kopię strzałkami', 'success');
                },
            },
            shelfHere && {
                label: 'Dodaj półkę na tej wysokości', icon: 'grip-lines', disabled: locked,
                action: () => {
                    Store.addElement(furniture.id, Ops.makeShelf(furniture, point.y));
                    FP.UI.notify('Półka dodana', 'success');
                },
            },
            { type: 'sep' },
            {
                label: 'Obrzeża', icon: 'border-style', disabled: locked,
                children: [
                    ...EDGE_LABELS.map(([side, label]) => {
                        const has = !!(el.edges[side] && el.edges[side].has);
                        return { label, checked: has, keepOpen: true, action: () => setEdges(furniture, el, { [side]: !has }) };
                    }),
                    { type: 'sep' },
                    { label: 'Wszystkie', icon: 'border-all', keepOpen: true, action: () => setEdges(furniture, el, allEdges(true)) },
                    { label: 'Żadne', icon: 'border-none', keepOpen: true, action: () => setEdges(furniture, el, allEdges(false)) },
                ],
            },
            {
                label: 'Materiał', icon: 'palette', disabled: locked,
                children: MATERIALS.map(m => ({
                    label: m.name,
                    swatch: m.color,
                    checked: m.id === el.materialId,
                    action: () => Store.updateElement(furniture.id, el.id, { materialId: m.id, color: m.color, thickness: m.thickness }),
                })),
            },
            { type: 'sep' },
            { label: 'Ukryj', icon: 'eye-slash', action: () => Store.toggleElementVisibility(furniture.id, el.id) },
            {
                label: 'Usuń', icon: 'trash', hint: 'Del', danger: true, disabled: locked,
                action: () => {
                    Store.removeElement(furniture.id, el.id);
                    FP.UI.notify('Element usunięty', 'info');
                },
            },
        ];
    }

    // ═══════════════════════════════════════════════════════
    // SCENE MENU (right click on empty space)
    // ═══════════════════════════════════════════════════════
    function sceneItems() {
        const state = Store.getState();
        const furniture = Store.getActiveFurniture();
        const hidden = furniture ? furniture.elements.filter(e => !e.deleted && !e.visible) : [];
        const canHaveShelves = furniture && FP.Models.hasShelves(furniture.type);
        const toggle = (label, checked, action) => ({ label, checked, keepOpen: true, action });

        return [
            canHaveShelves && {
                label: 'Dodaj półkę', icon: 'plus', disabled: !!furniture.locked,
                action: () => {
                    Store.addElement(furniture.id, Ops.makeShelf(furniture));
                    FP.UI.notify('Półka dodana', 'success');
                },
            },
            hidden.length > 0 && {
                label: `Pokaż ukryte elementy (${hidden.length})`, icon: 'eye',
                action: () => Store.batch(() => hidden.forEach(e => Store.toggleElementVisibility(furniture.id, e.id))),
            },
            { type: 'sep' },
            {
                label: 'Widok', icon: 'video', disabled: !furniture,
                children: VIEW_LABELS.map(([view, label]) => ({
                    label,
                    // Reuse the toolbar button so its active state stays in sync
                    action: () => document.querySelector(`[data-view="${view}"]`)?.click(),
                })),
            },
            { label: 'Dopasuj widok', icon: 'compress-arrows-alt', hint: 'F', disabled: !furniture, action: () => Viewport.fitView() },
            { label: 'Miara', icon: 'ruler', hint: 'U', disabled: !furniture, action: () => FP.Gizmo.setTool('measure') },
            { type: 'sep' },
            toggle('Siatka', state.showGrid, () => Store.toggleGrid()),
            toggle('Etykiety elementów', state.showLabels, () => Store.toggleLabels()),
            toggle('Plecy', state.showBackPanels, () => Store.toggleBackPanels()),
            toggle('Widok rozstrzelony', state.explodedView, () => Store.toggleExploded()),
            toggle('Drzwi i szuflady otwarte', state.doorsOpen, () => Store.toggleDoors()),
            { type: 'sep' },
            { label: 'Cofnij', icon: 'undo', hint: 'Ctrl+Z', disabled: !Store.canUndo(), action: () => Store.undo() },
            { label: 'Ponów', icon: 'redo', hint: 'Ctrl+Y', disabled: !Store.canRedo(), action: () => Store.redo() },
        ];
    }

    function openForElement(x, y, elementId, point) {
        open(x, y, () => elementItems(elementId, point));
    }

    function openForScene(x, y) {
        open(x, y, sceneItems);
    }

    function init() {
        Viewport.onContextClick(({ clientX, clientY, elementId, point }) => {
            if (elementId) openForElement(clientX, clientY, elementId, point);
            else openForScene(clientX, clientY);
        });
    }

    FP.ContextMenu = { init, open, close, isOpen, openForElement, openForScene };

})(window.FP);
