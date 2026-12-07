import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { resetDeckyEventBus } from "./test-utils/decky-api-mock";

// A React `act(...)` warning is a defect, but Vitest's default reporter prints no
// console output for a *passing* test — so a suite that emits stays green, and any
// grep over that stream proves only that the reporter said nothing. Buffer every
// console.error and fail the test that emitted it: the attribution is the test's
// own failure, which no reporter choice can suppress.
//
// A test that installs its own vi.spyOn(console, "error") replaces this handler
// for its duration — that is the sanctioned way to assert on an expected error,
// and restoring the spy lands back here rather than on the bare console.
let emittedConsoleErrors: string[] = [];
let forwardConsoleError: ((...args: unknown[]) => void) | null = null;

// Applies console's own %s-style substitution so the recorded first line reads
// as printed — React passes the component name as a trailing argument, and a
// plain join would strand it after the warning's multi-line body. node:util's
// format() would do this, but it needs @types/node in the typecheck config.
const formatConsoleArgs = (args: unknown[]): string => {
  const [template, ...rest] = args;
  if (typeof template !== "string" || rest.length === 0) return args.map(String).join(" ");
  let next = 0;
  const filled = template.replace(/%[sdifoOj]/g, (token) => (next < rest.length ? String(rest[next++]) : token));
  return [filled, ...rest.slice(next).map(String)].join(" ");
};

const consoleErrorGuard = (...args: unknown[]) => {
  emittedConsoleErrors.push(formatConsoleArgs(args));
  // Forwarded, not swallowed: silencing it here would make a `--reporter=dot`
  // stderr sweep vacuously clean, which is the blindness this guard exists to remove.
  forwardConsoleError?.(...args);
};

beforeEach(() => {
  emittedConsoleErrors = [];
  // Captured on first use rather than at module scope: Vitest installs its own
  // per-test-framing console after this file evaluates, and binding the raw one
  // would strip every forwarded warning of its `stderr | <test>` header.
  forwardConsoleError ??= console.error.bind(console);
  // Re-armed per test, and by assignment rather than vi.spyOn: many test files
  // call vi.restoreAllMocks() / vi.resetAllMocks() in their own beforeEach, which
  // runs after this one and would otherwise leave the guard disarmed for the file.
  console.error = consoleErrorGuard;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetDeckyEventBus();

  // Drained before the throw so one emitting test cannot fail its successors.
  // Checked after cleanup(), so an unmount-time warning counts too.
  const emitted = emittedConsoleErrors;
  emittedConsoleErrors = [];
  if (emitted.length > 0) {
    const summary = emitted.map((msg, i) => `  ${i + 1}. ${msg.split("\n")[0]}`).join("\n");
    throw new Error(
      `This test emitted ${emitted.length} console.error call(s):\n${summary}\n\n` +
        "Fix the cause (wrap the state update in act(...), or await the pending work). " +
        'To assert on an expected error, install vi.spyOn(console, "error").mockImplementation(() => {}) in the test.',
    );
  }
});

// Steam Deck ambient globals — minimal stubs; individual tests refine via vi.mocked.
vi.stubGlobal("SteamClient", {
  Apps: {
    AddShortcut: vi.fn(),
    SetShortcutName: vi.fn(),
    SetShortcutExe: vi.fn(),
    SetShortcutStartDir: vi.fn(),
    SetAppLaunchOptions: vi.fn(),
    RemoveShortcut: vi.fn(),
  },
  GameSessions: {
    RegisterForAppLifetimeNotifications: vi.fn(() => ({ unregister: vi.fn() })),
  },
  System: {
    GetSystemInfo: vi.fn().mockResolvedValue({ sHostname: "test" }),
  },
  User: {
    StartRestart: vi.fn(),
  },
});
vi.stubGlobal("appStore", { GetAppOverviewByAppID: vi.fn(), allApps: [] });
vi.stubGlobal("appDetailsStore", { GetAppDetails: vi.fn() });
vi.stubGlobal("appDetailsCache", { GetAppData: vi.fn() });
vi.stubGlobal("collectionStore", { userCollections: [] });

// @decky/api — callable returns a vi.fn that resolves to undefined by default.
// Tests opt into specific behavior via vi.mocked(<callable>).mockResolvedValue(...).
// addEventListener / removeEventListener route through the in-memory event bus
// in src/test-utils/decky-api-mock.ts so tests can drive Decky-loader events
// via emitDeckyEvent(). Async factory + dynamic import is required because
// vi.mock factories are hoisted above top-level imports.
vi.mock("@decky/api", async () => {
  const bus = await import("./test-utils/decky-api-mock");
  return {
    callable: <T>(_name: string) => vi.fn().mockResolvedValue(undefined) as unknown as T,
    toaster: { toast: vi.fn() },
    definePlugin: (fn: unknown) => fn,
    addEventListener: bus.mockAddEventListener,
    removeEventListener: bus.mockRemoveEventListener,
    routerHook: {
      addPatch: vi.fn((_path: string, patch: unknown) => patch),
      removePatch: vi.fn(),
      addRoute: vi.fn(),
      removeRoute: vi.fn(),
    },
  };
});

// @decky/ui — explicit pass-through stubs. Auto-mock yields undefined components
// and breaks RTL render() with "Element type is invalid".
//
// Component coverage targets the union of what frontend components actually
// render. Test files that need richer per-component behavior (e.g. capturing
// `rgOptions` off a DropdownItem) may locally re-mock `@decky/ui` — Vitest's
// per-file mock hoisting wins over this global stub.
vi.mock("@decky/ui", () => {
  type AnyProps = Record<string, unknown> & { children?: unknown };
  // A ref that keeps exactly one DOM listener for *eventName* on the element,
  // calling *handler*: the stand-in for a Steam gamepad callback prop.
  const domListener = (eventName: string, handler: ((evt: unknown) => void) | undefined) => (el: Element | null) => {
    if (!el) return;
    const slot = el as unknown as Record<string, EventListener | undefined>;
    const key = `_mock_${eventName}`;
    if (slot[key]) el.removeEventListener(eventName, slot[key]);
    slot[key] = undefined;
    if (!handler) return;
    const listener = ((e: Event) => handler(e)) as EventListener;
    slot[key] = listener;
    el.addEventListener(eventName, listener);
  };
  // Steam fills a `navRef` with the element's navigation node. The stand-in's
  // TakeFocus gives the element the DOM focus and marks it `data-nav-focus`, so a
  // test can tell Steam's focus engine was asked rather than `focus()` alone.
  const navNode =
    (navRef: { current: unknown } | undefined, inner: (el: Element | null) => void) => (el: Element | null) => {
      inner(el);
      if (!navRef) return;
      navRef.current = el
        ? {
            TakeFocus: () => {
              el.setAttribute("data-nav-focus", "true");
              (el as HTMLElement).focus();
              return true;
            },
          }
        : null;
    };
  const dataAttrs = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([k]) => k.startsWith("data-")));
  const passthrough = (tag: string) => (props: AnyProps) => createElement(tag, props, props.children as never);
  // The modal shells take Steam's own prop vocabulary — closeModal, onOK,
  // strTitle, bAlertDialog. React puts none of it on a host element: it drops
  // each one and logs a warning, and a warning on every modal render buries the
  // next real one. Forwarding only the children leaves the rendered tree
  // identical, since React was already dropping the rest. Neither shell is ever
  // handed className or style — every caller wraps its own body in a div.
  const modalShell = (props: AnyProps) => createElement("div", null, props.children as never);
  return {
    ConfirmModal: modalShell,
    ModalRoot: modalShell,
    DialogButton: ({
      children,
      onClick,
      disabled,
      className,
      preferredFocus,
      onGamepadFocus,
      navRef,
      ...rest
    }: AnyProps & {
      disabled?: boolean;
      className?: string;
      preferredFocus?: boolean;
      onGamepadFocus?: (evt: unknown) => void;
      navRef?: { current: unknown };
    }) =>
      // Forward className, data-* and the a11y/identity attrs (aria-label,
      // title, …) so icon-only buttons (no text child) stay queryable in tests.
      // `preferredFocus` lands in `data-preferred-focus`, and `onGamepadFocus`
      // listens for a DOM "decky-gamepad-focus" event, so a test can stand in
      // for Steam's focus engine. style and the other FooterLegend-only props
      // are dropped — no DOM effect under happy-dom.
      createElement(
        "button",
        {
          onClick,
          disabled,
          className,
          "aria-label": rest["aria-label"],
          title: rest.title,
          "data-preferred-focus": preferredFocus ? "true" : undefined,
          ...dataAttrs(rest),
          // `ref` reaches the button, as Steam's DialogButton forwards it (React 19 hands it over as a prop).
          ref: navNode(navRef, (el) => {
            domListener("decky-gamepad-focus", onGamepadFocus)(el);
            const outer = rest.ref as ((el: Element | null) => void) | { current: unknown } | undefined;
            if (typeof outer === "function") outer(el);
            else if (outer) outer.current = el;
          }),
        },
        children as never,
      ),
    DialogButtonPrimary: ({ children, onClick }: AnyProps) => createElement("button", { onClick }, children as never),
    // The optional `description` renders into a sibling span (mirroring Field), so a
    // test can assert on the description a ButtonItem shows — including its ABSENCE,
    // which a dropped prop would make vacuously true.
    ButtonItem: ({
      children,
      onClick,
      disabled,
      description,
    }: AnyProps & { onClick?: () => void; disabled?: boolean; description?: unknown }) =>
      createElement(
        "div",
        null,
        createElement("button", { onClick, disabled }, children as never),
        description == null ? null : createElement("span", { "data-testid": "button-desc" }, description as never),
      ),
    Field: (p: AnyProps & { label?: unknown; description?: unknown }) =>
      createElement(
        "div",
        { "data-testid": "field" },
        createElement("span", { "data-testid": "field-label" }, p.label as never),
        createElement("span", { "data-testid": "field-desc" }, p.description as never),
        p.children as never,
      ),
    // Focusable forwards onButtonDown as a real DOM "decky-button-down"
    // listener so tests can drive gamepad input via
    // fireEvent(el, new CustomEvent("decky-button-down", { detail: { button } })),
    // and its className, which page layout and scroll code select on. The
    // navigation props Steam's focus engine reads land in data attributes
    // (`data-flow-children`, `data-nav-entry`, `data-preferred-focus`) so a test
    // can assert where focus enters a container. Other FooterLegend-only props
    // (actionDescriptionMap, …) are dropped — no DOM effect under happy-dom.
    // A `navRef` gets the navigation-node stand-in (`navNode`); `ref` reaches the div, as Steam's forwards it.
    Focusable: ({
      children,
      className,
      style,
      onButtonDown,
      role,
      tabIndex,
      "aria-label": ariaLabel,
      "flow-children": flowChildren,
      navEntryPreferPosition,
      preferredFocus,
      navRef,
      ref,
    }: AnyProps & {
      ref?: { current: unknown } | ((el: Element | null) => void);
      className?: string;
      style?: unknown;
      onButtonDown?: (evt: unknown) => void;
      "flow-children"?: string;
      navEntryPreferPosition?: number;
      preferredFocus?: boolean;
      navRef?: { current: unknown };
    }) =>
      createElement(
        "div",
        {
          "data-testid": "focusable",
          className,
          style,
          role,
          tabIndex,
          "aria-label": ariaLabel,
          "data-flow-children": flowChildren,
          "data-nav-entry": navEntryPreferPosition,
          "data-preferred-focus": preferredFocus ? "true" : undefined,
          ref: navNode(navRef, (el) => {
            domListener("decky-button-down", onButtonDown)(el);
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }),
        },
        children as ReactNode,
      ),
    NavEntryPositionPreferences: { FIRST: 0, LAST: 1, MAINTAIN_X: 2, MAINTAIN_Y: 3, PREFERRED_CHILD: 4 },
    GamepadButton: {
      OK: 1,
      CANCEL: 2,
      SECONDARY: 3,
      BUMPER_LEFT: 5,
      BUMPER_RIGHT: 6,
      TRIGGER_RIGHT: 8,
      DIR_UP: 9,
      DIR_DOWN: 10,
    },
    PanelSection: passthrough("section"),
    PanelSectionRow: passthrough("div"),
    TextField: (p: AnyProps & { value?: string; onChange?: (e: unknown) => void; onKeyDown?: (e: unknown) => void }) =>
      createElement("input", {
        "data-testid": "text-field",
        value: p.value ?? "",
        onChange: (e: unknown) => p.onChange?.(e),
        onKeyDown: (e: unknown) => p.onKeyDown?.(e),
      }),
    ToggleField: (
      p: AnyProps & { checked?: boolean; onChange?: (v: boolean) => void; label?: unknown; description?: unknown },
    ) =>
      createElement(
        "div",
        { "data-testid": "toggle" },
        createElement("input", {
          type: "checkbox",
          "data-testid": "toggle-input",
          checked: p.checked ?? false,
          onChange: (e: { target: { checked: boolean } }) => p.onChange?.(e.target.checked),
        }),
        typeof p.label === "string" ? p.label : null,
        // Mirrors the ButtonItem stub: a toggle's description carries real
        // user-facing copy, so it has to be assertable rather than dropped.
        p.description == null ? null : createElement("span", { "data-testid": "toggle-desc" }, p.description as never),
      ),
    Dropdown: passthrough("select"),
    DropdownItem: (p: AnyProps) => createElement("select", {}, p.children as never),
    // Per-prop testids so bar wiring (nProgress / indeterminate) is assertable
    // without a local re-mock; mirrors DownloadProgressRow's own stub.
    ProgressBar: (p: AnyProps & { nProgress?: number; indeterminate?: boolean }) =>
      createElement(
        "div",
        { "data-testid": "progress" },
        createElement("span", { "data-testid": "progress-progress" }, String(p.nProgress)),
        createElement("span", { "data-testid": "progress-indeterminate" }, String(p.indeterminate)),
      ),
    Spinner: () => createElement("div", { "data-testid": "spinner" }),
    showModal: vi.fn(),
    showContextMenu: vi.fn(),
    Menu: passthrough("div"),
    // `disabled` is forwarded: dropping it would let a test click an item the
    // component deliberately disabled and assert the resulting call, i.e. pass
    // against behavior the real UI does not have.
    MenuItem: ({ children, onClick, disabled }: AnyProps) =>
      createElement("button", { type: "button", onClick, disabled }, children as never),
    Navigation: { NavigateToExternalWeb: vi.fn(), Navigate: vi.fn() },
    useParams: vi.fn(() => ({})),
    // findSP locates Steam's <SteamRoot> iframe document for stylesheet
    // injection. Tests run in happy-dom — no Steam, no iframe — so the
    // safe stub returns undefined and the consumer's `!sp?.window?.document`
    // guard short-circuits any DOM mutation.
    findSP: vi.fn(() => undefined),
    appActionButtonClasses: undefined,
    basicAppDetailsSectionStylerClasses: undefined,
    appDetailsClasses: undefined,
    playSectionClasses: undefined,
  };
});
