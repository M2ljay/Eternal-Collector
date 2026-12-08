import type { Ref } from "react";
import { Focusable } from "@decky/ui";
import type { NavNodeHolder } from "../utils/gamepadFocus";
import { pressOnce } from "../utils/nativeLook";
import { fitSlotLabel, labelRoomPx, type SlotLabel } from "../utils/playSlot";

/** The slot's class names; `utils/corePageStyles.ts` draws them. */
export const PLAY_SLOT_CLASS = "romm-play-slot";
export const PLAY_SLOT_MAIN_CLASS = "romm-play-slot-main";
export const PLAY_SLOT_MENU_CLASS = "romm-play-slot-menu";
/** The row holding the slot and the stop button beside it (a running game). */
export const PLAY_GROUP_CLASS = "romm-play-group";
export const PLAY_STOP_CLASS = "romm-play-stop";

export type PlaySlotMenuKind = "chevron" | "cancel" | "busy";

export interface PlaySlotMenu {
  kind: PlaySlotMenuKind;
  label: string;
  onPress?: (e: Event) => void;
}

/** The stop button beside the slot (a running game): its own control, the slot's height, 8px away. */
export interface PlaySlotStop {
  label: string;
  onPress: () => void;
  /** A stop is in flight: drawn with a throbber and not pressable. */
  busy?: boolean;
}

export interface PlaySlotProps {
  /** Ways to say the state, longest first; the first that fits is drawn. */
  labels: SlotLabel[];
  /** 0..1 draws Core's crimson fill from the left behind the label; absent draws none. */
  progress?: number | null;
  onPress?: () => void;
  disabled?: boolean;
  menu?: PlaySlotMenu | null;
  /** Focused, the main part is Core's primary (flat crimson, white short line) instead of the grey plate: Resume. */
  primary?: boolean;
  /** A stop button beside the slot; the slot and it then sit in one row (`.romm-play-group`). */
  stop?: PlaySlotStop | null;
  /** Which state the slot shows (`data-slot`), for the page's own checks and tests. */
  state: string;
  nav?: NavNodeHolder;
  containerRef?: Ref<HTMLDivElement>;
  onFocus?: (e: { currentTarget: EventTarget | null }) => void;
}

const Chevron = () => (
  <svg width="12" height="8" viewBox="0 0 12 8" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 1.5L6 6.5L11 1.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const Cross = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M1 1L11 11M11 1L1 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/**
 * Every non-Play state of the ROM page's play button on Windows, in Core 3.4.19's Play slot (126 x 42, gunmetal,
 * white text). A running game's Resume is a primary (crimson when focused) with its stop X as a separate button
 * beside the slot, the slot's height, 8px away (Core 3.4.23's decision); the slot itself never grows. Focusables, not `DialogButton`s: Core's Play rules lock any `.DialogButton` under the play panel to
 * 126 x 42 each and clear everything inside it (Eternal Core `coreUiStyles.ts`, "game-actions" and
 * "game-play-parity"), which split a download into two 126px halves and hid its progress fill.
 */
export function PlaySlot({
  labels,
  progress,
  onPress,
  disabled,
  menu,
  primary,
  stop,
  state,
  nav,
  containerRef,
  onFocus,
}: PlaySlotProps) {
  const label = fitSlotLabel(labels, labelRoomPx(Boolean(menu)));
  const press = pressOnce(() => {
    if (!disabled) onPress?.();
  }, onPress ?? null);
  const menuPress = pressOnce((e: unknown) => {
    menu?.onPress?.(e as Event);
  }, menu?.onPress ?? null);
  const stopPress = pressOnce(() => {
    if (!stop?.busy) stop?.onPress();
  }, stop?.onPress ?? null);
  const fill = progress == null ? null : Math.max(0, Math.min(1, progress));
  const slot = (
    <Focusable
      ref={stop ? undefined : containerRef}
      className={[PLAY_SLOT_CLASS, menu && "romm-play-slot-split"].filter(Boolean).join(" ")}
      data-slot={state}
      flow-children="row"
    >
      <Focusable
        {...(nav?.props ?? {})}
        className={[PLAY_SLOT_MAIN_CLASS, primary && "romm-play-slot-primary", disabled && "romm-play-slot-disabled"]
          .filter(Boolean)
          .join(" ")}
        aria-disabled={disabled ? "true" : undefined}
        onActivate={press}
        onClick={press}
        onFocus={onFocus}
      >
        {fill !== null && <div className="romm-play-slot-fill" style={{ width: `${fill * 100}%` }} />}
        {label.throbber && <span className="romm-play-slot-throbber" />}
        <span className="romm-play-slot-label">{label.text}</span>
      </Focusable>
      {menu?.kind === "busy" && (
        <div className={`${PLAY_SLOT_MENU_CLASS} romm-play-slot-menu-busy`} aria-label={menu.label} title={menu.label}>
          <span className="romm-play-slot-throbber" />
        </div>
      )}
      {menu && menu.kind !== "busy" && (
        <Focusable
          className={`${PLAY_SLOT_MENU_CLASS} romm-play-slot-menu-${menu.kind}`}
          aria-label={menu.label}
          title={menu.label}
          onActivate={menuPress}
          onClick={menuPress}
        >
          {menu.kind === "chevron" ? <Chevron /> : <Cross />}
        </Focusable>
      )}
    </Focusable>
  );
  if (!stop) return slot;
  return (
    <Focusable ref={containerRef} className={PLAY_GROUP_CLASS} flow-children="row">
      {slot}
      <Focusable
        className={[PLAY_STOP_CLASS, stop.busy && "romm-play-stop-busy"].filter(Boolean).join(" ")}
        aria-label={stop.label}
        title={stop.label}
        aria-disabled={stop.busy ? "true" : undefined}
        onActivate={stopPress}
        onClick={stopPress}
      >
        {stop.busy ? <span className="romm-play-slot-throbber" /> : <Cross />}
      </Focusable>
    </Focusable>
  );
}
