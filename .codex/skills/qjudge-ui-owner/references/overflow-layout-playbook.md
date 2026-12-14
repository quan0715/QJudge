# Overflow Layout Playbook (QJudge)

Use when a page shows unintended double scrollbars, clipped content, split-pane height problems or mobile viewport jumps.

## Fix procedure

1. Reproduce the page and viewport. Find which element actually scrolls and which content is clipped (see "DevTools 快速定位" below).
2. Trace height constraints from the shell down to that element. Add `min-height: 0` or `min-width: 0` where a flex/grid item must shrink; don't apply them mechanically to every ancestor.
3. Choose scroll ownership per content region. Independent panes, editors and lists may each scroll; avoid a parent and child scrolling the same content.
4. Keep the existing shell unless its geometry causes the bug. Use `100dvh` when dynamic viewport height matters; fixed positioning is an option, not the default fix.
5. Verify content stays reachable, keyboard focus is visible, and headers or footers don't cover it. Test the reproduced viewport and one neighbouring breakpoint; add theme or virtual-keyboard checks when affected.

Don't hide overflow indiscriminately: it clips menus, focus rings and content. Lock body scroll only for shells and dialogs that need it, and restore the previous value on unmount.

## Shells in use

- Edu teacher screens: kit `AppShell` (`100dvh`, `overflow: hidden` on the frame, the content viewport scrolls; on mobile the drawer slides the viewport aside).
- Student answering: `features/contest/components/workspace/StudentExamWorkspace`.
- System admin and AI workspace: `shared/layout/AdminShellLayout` (Pattern A below).

## Pattern A: Full-bleed Admin Shell（避免 page + panel 雙捲動）

適用：
- `AdminShellLayout` 這類固定 header / rail sidenav 的殼層

```scss
.layout {
  position: fixed;
  inset: 0;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
}

.content {
  position: absolute;
  top: 3rem;   // header
  left: 3rem;  // rail
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
}

.contentViewport {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
```

若固定殼層仍讓 body 產生多餘捲動，可在掛載期間鎖定並還原：

```tsx
// AdminShellLayout.tsx
useEffect(() => {
  const prev = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => { document.body.style.overflow = prev; };
}, []);
```

原因：互動元件（例如 Carbon `Toggle`）的 `focus()` 呼叫會觸發瀏覽器 `scrollIntoView()`。若 body 未鎖定，browser 會找到 `document` 並移動 `window.scrollY`，造成 fixed 版面位移。

Panel 可用 flex scroll 模式；是否需要由 panel 自己捲動取決於內容：

```css
/* 面板根元素 — 而非 height: 100% */
.panelRoot {
  flex: 1 1 auto;
  min-height: 0;    /* 允許 flex item 縮小至可用高度 */
  overflow-y: auto;
  overflow-x: hidden;
}
```

要點：
- `body` 不捲，panel 自己決定是否捲。
- 內容區用幾何定位鎖住可視範圍。

## Pattern B: Split Pane（左側清單 + 右側內容）

```scss
.root {
  display: flex;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.leftPane {
  width: 260px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.rightPane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto; // 唯一 scroll owner
}
```

要點：
- 左右 pane 都先 `min-height: 0`。
- 左右內容都需要時可各自 `overflow-y: auto`，避免外層重複捲動即可。

## Pattern C: Header + Body + Footer（中段獨立捲動）

```scss
.panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.panelHeader,
.panelFooter {
  flex-shrink: 0;
}

.panelBody {
  flex: 1;
  min-height: 0;
  overflow-y: auto; // 唯一 scroll owner
}
```

## 常見反模式（避免）

1. 父層 `overflow-y: auto` + 子層 `overflow-y: auto`
2. 只寫 `height: 100%`，但祖先沒有明確高度
3. **flex 子元素漏掉 `min-height: 0`，導致內容把父層撐爆**（最常見！flex item 預設 `min-height: auto`，忽略 `overflow-y: auto`）
4. 用 `margin/padding` 模擬 header 高度，卻沒鎖定內容區邊界
5. 在 `.cds--*` 內部 class 硬改 overflow，造成 Carbon 行為不可預期
6. **`position: fixed; inset: 0` 的 shell 沒有鎖定 body scroll** → 元件的 `focus()` 呼叫觸發瀏覽器 `scrollIntoView()`，移動 `window.scrollY` 並造成版面位移
7. Mobile shell 只使用 `100vh`，瀏覽器 chrome、safe area 或虛擬鍵盤改變可視高度後造成 footer 跳動

## DevTools 快速定位

1. 先找哪個元素在滾：
- Console:
```js
[...document.querySelectorAll('*')].filter((el) => {
  const s = getComputedStyle(el);
  return /(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight;
});
```
2. 看主視窗是否也在捲：
- `document.documentElement.scrollHeight > window.innerHeight`
3. 用 Elements 面板沿 DOM 往上檢查是否缺 `min-height: 0`。

## 驗收標準
- 僅保留預期的一條垂直捲軸。
- 內容切換時，捲動行為穩定不跳動。
- Light/Dark 下沒有層次錯位或裁切。
- `390x844`、`393x852`、`1366x768` 與 200% zoom 下都能抵達最後一個 focusable element。
