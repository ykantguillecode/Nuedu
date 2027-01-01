<script lang="ts">
  import Icon from "./Icon.svelte";
  type Opt = { value: string; label: string };

  let { value, options, onchange, disabled = false, label = "" }: {
    value: string;
    options: Opt[];
    onchange: (v: string) => void;
    disabled?: boolean;
    label?: string;
  } = $props();

  let open = $state(false);
  let btn: HTMLButtonElement;
  let pos = $state({ left: 0, top: 0, width: 0 });
  let active = $state(0);
  const id = $props.id();

  const current = $derived(options.find((o) => o.value === value));

  function show() {
    if (disabled) return;
    const r = btn.getBoundingClientRect();
    const h = Math.min(options.length * 30 + 8, 260);
    const up = r.bottom + h > window.innerHeight - 8 && r.top > h;
    pos = { left: r.left, top: up ? r.top - h - 4 : r.bottom + 4, width: Math.max(r.width, 160) };
    active = Math.max(0, options.findIndex((o) => o.value === value));
    open = true;
  }

  function pick(v: string) {
    open = false;
    if (v !== value) onchange(v);
    btn?.focus();
  }

  function key(e: KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") { e.preventDefault(); show(); }
      return;
    }
    if (e.key === "Tab") open = false;
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); open = false; }
    else if (e.key === "ArrowDown") { e.preventDefault(); active = Math.min(options.length - 1, active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); active = Math.max(0, active - 1); }
    else if (e.key === "Enter") { e.preventDefault(); if (options[active]) pick(options[active].value); }
  }
</script>

<svelte:window
  onclick={(e) => { if (open && !(e.target as HTMLElement).closest(".sel-pop, .sel-btn")) open = false; }}
  onresize={() => (open = false)}
/>

<button
  bind:this={btn}
  class="sel-btn"
  role="combobox"
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-label={label && current && current.label !== label ? `${label}: ${current.label}` : label || undefined}
  aria-controls={open ? `${id}-list` : undefined}
  aria-activedescendant={open ? `${id}-${active}` : undefined}
  {disabled}
  onclick={() => (open ? (open = false) : show())}
  onkeydown={key}
>
  <span class="t">{current?.label ?? label}</span>
  <span class="chev"><Icon name="down" size={13} /></span>
</button>

{#if open}
  <div class="sel-pop" role="listbox" id="{id}-list" aria-label={label || undefined} style:left="{pos.left}px" style:top="{pos.top}px" style:min-width="{pos.width}px">
    {#each options as o, i (o.value)}
      <button
        role="option"
        id="{id}-{i}"
        tabindex="-1"
        aria-selected={o.value === value}
        class:act={i === active}
        class:cur={o.value === value}
        onmousemove={() => (active = i)}
        onclick={() => pick(o.value)}
      >{o.label}</button>
    {/each}
  </div>
{/if}

<style>
  .sel-btn { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-width: 0; height: 28px; padding: 0 8px; background: transparent; border: 1px solid var(--field-border); border-radius: 6px; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; text-align: left; }
  .sel-btn:hover:not(:disabled) { background: var(--raised); }
  .sel-btn:focus-visible { outline: none; border-color: var(--accent); background: var(--raised); }
  .sel-btn:disabled { opacity: .45; cursor: default; }
  .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chev { color: var(--muted); font-size: 11px; flex-shrink: 0; }
  .sel-pop { position: fixed; z-index: 3000; max-height: 260px; overflow: auto; padding: 4px; background: var(--popup); border: 1px solid var(--border); border-radius: 8px; box-shadow: 0 8px 28px var(--shadow); }
  .sel-pop button { display: block; width: 100%; height: 30px; padding: 0 10px; background: none; border: 0; border-radius: 5px; color: var(--text); font: inherit; font-size: 13px; text-align: left; cursor: pointer; white-space: nowrap; }
  .sel-pop button.cur { color: var(--strong); font-weight: 600; }
  .sel-pop button.act { background: var(--accent); color: var(--on-accent); }
</style>