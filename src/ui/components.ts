// Lightweight To-C UI Component Enhancement Layer (Zero-breakage for vanilla TS templates)

const CHEVRON_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.25 6.25 8 10l3.75-3.75"/></svg>`;
const CHECK_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.25 8.5 6.5 11.75 12.75 4.75"/></svg>`;

interface OpenPopoverState {
  select: HTMLSelectElement;
  trigger: HTMLButtonElement;
  popover: HTMLDivElement;
  options: HTMLButtonElement[];
  activeIdx: number;
  cleanup: () => void;
}

let openState: OpenPopoverState | null = null;
let initialized = false;
let pendingRaf = 0;

function closeOpenSelect(restoreFocus = false): void {
  const cur = openState;
  if (!cur) return;
  openState = null;
  cur.trigger.setAttribute("aria-expanded", "false");
  cur.trigger.classList.remove("is-open");
  cur.cleanup();

  const pop = cur.popover;
  pop.classList.remove("is-visible");
  pop.classList.add("is-closing");
  window.setTimeout(() => {
    pop.remove();
  }, 150);

  if (restoreFocus && cur.trigger.isConnected) {
    cur.trigger.focus({ preventScroll: true });
  }
}

function getSelectedLabel(select: HTMLSelectElement): string {
  const opt = select.selectedOptions?.[0] ?? select.options[select.selectedIndex];
  return (opt?.textContent ?? "").trim() || (select.getAttribute("placeholder") ?? "请选择");
}

function syncSelectTrigger(select: HTMLSelectElement): void {
  const wrap = select.closest<HTMLElement>(".dh-select-wrap");
  if (!wrap) return;
  const trigger = wrap.querySelector<HTMLButtonElement>(".dh-select-trigger");
  if (!trigger) return;
  const labelEl = trigger.querySelector<HTMLElement>(".dh-select-label");
  const label = getSelectedLabel(select);
  if (labelEl) {
    labelEl.textContent = label;
    labelEl.classList.toggle("is-placeholder", !select.value && select.options[select.selectedIndex]?.disabled);
  }
  trigger.disabled = select.disabled;
  trigger.classList.toggle("is-disabled", select.disabled);
  trigger.setAttribute("title", label);
  const id = select.id;
  if (id) {
    trigger.dataset.forSelect = id;
  }
  // Copy compact/inline state if present on native select
  trigger.classList.toggle("is-compact", select.classList.contains("mini-select") || select.classList.contains("compact-select"));
}

function positionPopover(trigger: HTMLButtonElement, popover: HTMLDivElement): void {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 6;
  const margin = 8;

  const minWidth = Math.max(rect.width, 168);
  const maxWidth = Math.min(Math.max(rect.width + 64, 340), vw - margin * 2);
  popover.style.minWidth = `${Math.round(minWidth)}px`;
  popover.style.maxWidth = `${Math.round(maxWidth)}px`;

  // Measure natural height after setting width constraints
  const popRect = popover.getBoundingClientRect();
  const spaceBelow = vh - rect.bottom - margin - gap;
  const spaceAbove = rect.top - margin - gap;
  const openUp = spaceBelow < Math.min(popRect.height, 220) && spaceAbove > spaceBelow;
  const availableHeight = Math.max(120, Math.min(288, openUp ? spaceAbove : spaceBelow));

  popover.style.maxHeight = `${Math.round(availableHeight)}px`;
  const finalRect = popover.getBoundingClientRect();

  let left = rect.left;
  if (left + finalRect.width > vw - margin) {
    left = rect.right - finalRect.width;
  }
  if (left < margin) {
    left = margin;
  }

  let top = openUp ? rect.top - finalRect.height - gap : rect.bottom + gap;
  if (top < margin) top = margin;
  if (top + finalRect.height > vh - margin) {
    top = Math.max(margin, vh - margin - finalRect.height);
  }

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
  popover.classList.toggle("is-above", openUp);
}

function highlightOption(state: OpenPopoverState, idx: number): void {
  if (!state.options.length) return;
  const clamped = ((idx % state.options.length) + state.options.length) % state.options.length;
  state.options.forEach((btn, i) => {
    btn.classList.toggle("is-highlighted", i === clamped);
  });
  state.activeIdx = clamped;
  const target = state.options[clamped];
  target?.scrollIntoView({ block: "nearest" });
}

function openSelectPopover(select: HTMLSelectElement, trigger: HTMLButtonElement): void {
  if (select.disabled) return;
  if (openState?.select === select) {
    closeOpenSelect(false);
    return;
  }
  closeOpenSelect(false);

  const popover = document.createElement("div");
  popover.className = "dh-select-popover";
  popover.setAttribute("role", "listbox");
  if (select.id) popover.setAttribute("data-owner-select", select.id);

  const optionButtons: HTMLButtonElement[] = [];
  let selectedButtonIdx = -1;

  const appendOption = (opt: HTMLOptionElement, parent: HTMLElement) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dh-select-option";
    btn.setAttribute("role", "option");
    const isSelected = opt.value === select.value && opt.selected;
    btn.setAttribute("aria-selected", isSelected ? "true" : "false");
    if (isSelected) btn.classList.add("is-selected");
    if (opt.disabled) {
      btn.disabled = true;
      btn.classList.add("is-disabled");
    }
    const textSpan = document.createElement("span");
    textSpan.className = "dh-select-option-label";
    textSpan.textContent = (opt.textContent ?? "").trim();

    const checkSpan = document.createElement("span");
    checkSpan.className = "dh-select-option-check";
    checkSpan.innerHTML = CHECK_SVG;

    btn.appendChild(textSpan);
    btn.appendChild(checkSpan);

    const optIdx = optionButtons.length;
    if (!opt.disabled) {
      optionButtons.push(btn);
      if (isSelected) selectedButtonIdx = optionButtons.length - 1;
      btn.addEventListener("mouseenter", () => {
        if (openState?.popover === popover) {
          highlightOption(openState, optIdx);
        }
      });
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const changed = select.value !== opt.value || !opt.selected;
        opt.selected = true;
        select.value = opt.value;
        syncSelectTrigger(select);
        closeOpenSelect(true);
        if (changed) {
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    }
    parent.appendChild(btn);
  };

  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      const groupLabel = document.createElement("div");
      groupLabel.className = "dh-select-group-label";
      groupLabel.textContent = child.label;
      popover.appendChild(groupLabel);
      for (const opt of Array.from(child.children)) {
        if (opt instanceof HTMLOptionElement) {
          appendOption(opt, popover);
        }
      }
    } else if (child instanceof HTMLOptionElement) {
      appendOption(child, popover);
    }
  }

  document.body.appendChild(popover);
  positionPopover(trigger, popover);

  const onPointerDown = (ev: MouseEvent) => {
    const target = ev.target as Node | null;
    if (!target) return;
    if (popover.contains(target) || trigger.contains(target)) return;
    closeOpenSelect(false);
  };

  const onScroll = (ev: Event) => {
    const target = ev.target as Node | null;
    if (target && popover.contains(target)) return;
    closeOpenSelect(false);
  };

  const onResize = () => closeOpenSelect(false);

  const onKeyDown = (ev: KeyboardEvent) => {
    const cur = openState;
    if (!cur || cur.popover !== popover) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      closeOpenSelect(true);
    } else if (ev.key === "Tab") {
      closeOpenSelect(false);
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      ev.stopPropagation();
      highlightOption(cur, cur.activeIdx + 1);
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      ev.stopPropagation();
      highlightOption(cur, cur.activeIdx - 1);
    } else if (ev.key === "Home") {
      ev.preventDefault();
      highlightOption(cur, 0);
    } else if (ev.key === "End") {
      ev.preventDefault();
      highlightOption(cur, cur.options.length - 1);
    } else if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      const btn = cur.options[cur.activeIdx];
      btn?.click();
    }
  };

  // Use capture phase so modal overlays or inner listeners don't swallow Escape/outside clicks
  document.addEventListener("mousedown", onPointerDown, true);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", onResize);
  document.addEventListener("keydown", onKeyDown, true);

  const state: OpenPopoverState = {
    select,
    trigger,
    popover,
    options: optionButtons,
    activeIdx: selectedButtonIdx >= 0 ? selectedButtonIdx : 0,
    cleanup: () => {
      document.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKeyDown, true);
    },
  };
  openState = state;
  trigger.setAttribute("aria-expanded", "true");
  trigger.classList.add("is-open");

  if (state.options.length > 0) {
    highlightOption(state, state.activeIdx);
  }

  requestAnimationFrame(() => {
    popover.classList.add("is-visible");
  });
}

function shouldEnhanceSelect(select: HTMLSelectElement): boolean {
  if (select.dataset.dhSelectEnhanced === "1") return false;
  if (select.dataset.nativeSelect === "1") return false;
  if (select.multiple) return false;
  if (select.size > 1) return false;
  return true;
}

export function enhanceNativeSelect(select: HTMLSelectElement): void {
  if (!shouldEnhanceSelect(select)) {
    if (select.dataset.dhSelectEnhanced === "1") {
      syncSelectTrigger(select);
    }
    return;
  }

  const parent = select.parentNode;
  if (!parent) return;

  const wrap = document.createElement("span");
  wrap.className = "dh-select-wrap";
  if (select.classList.contains("setting-select")) {
    wrap.classList.add("is-setting-select");
  }
  if (select.style.width) {
    wrap.style.width = select.style.width;
  }
  if (select.style.flex) {
    wrap.style.flex = select.style.flex;
  }
  if (select.style.minWidth) {
    wrap.style.minWidth = select.style.minWidth;
  }
  if (select.style.maxWidth) {
    wrap.style.maxWidth = select.style.maxWidth;
  }

  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "dh-select-trigger";
  trigger.setAttribute("aria-haspopup", "listbox");
  trigger.setAttribute("aria-expanded", "false");

  const labelEl = document.createElement("span");
  labelEl.className = "dh-select-label";

  const chevronEl = document.createElement("span");
  chevronEl.className = "dh-select-chevron";
  chevronEl.innerHTML = CHEVRON_SVG;

  trigger.appendChild(labelEl);
  trigger.appendChild(chevronEl);

  parent.insertBefore(wrap, select);
  wrap.appendChild(select);
  wrap.appendChild(trigger);

  select.dataset.dhSelectEnhanced = "1";
  select.classList.add("dh-select-native");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  syncSelectTrigger(select);

  trigger.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    openSelectPopover(select, trigger);
  });

  trigger.addEventListener("keydown", (ev) => {
    if (select.disabled) return;
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp" || ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      openSelectPopover(select, trigger);
    }
  });

  // Redirect focus if a <label for="..."> or script tries to focus the hidden select
  select.addEventListener("focus", () => {
    if (trigger.isConnected && !trigger.disabled) {
      trigger.focus({ preventScroll: true });
    }
  });

  select.addEventListener("change", () => {
    syncSelectTrigger(select);
  });
}

export function syncUiComponents(root: ParentNode = document): void {
  // Close popover if its anchor select got detached by a re-render
  if (openState && !openState.trigger.isConnected) {
    closeOpenSelect(false);
  }
  const selects = root.querySelectorAll<HTMLSelectElement>("select");
  selects.forEach((sel) => enhanceNativeSelect(sel));
}

function scheduleSync(): void {
  if (pendingRaf) return;
  pendingRaf = window.requestAnimationFrame(() => {
    pendingRaf = 0;
    syncUiComponents(document);
  });
}

export function initUiComponents(): void {
  if (initialized || typeof document === "undefined") return;
  initialized = true;
  document.documentElement.classList.add("dh-ui-kit");
  syncUiComponents(document);

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === "childList" && (m.addedNodes.length || m.removedNodes.length)) {
        scheduleSync();
        return;
      }
      if (m.type === "attributes" && m.target instanceof HTMLSelectElement) {
        syncSelectTrigger(m.target);
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["disabled"],
  });
}
