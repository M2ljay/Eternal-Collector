/**
 * The Quick Access panel's rows in Core's look on Windows (Core 3.4.23 queue, item AA5): Option B rows straight on
 * the panel, a hairline between them, the label on the left and the value or a chevron on the right, instead of
 * Decky's boxed buttons. Focus is Core's row form (the `#4B545D` plate and the crimson bar inside the left edge); the
 * one primary button (Sync Library) is Core's primary (gunmetal at rest, flat crimson with the white short line when
 * focused).
 *
 * With Core's plugin kit published (`utils/eternalKit.ts`), a row whose label, value and note are text is the kit's
 * own `Row`, and the rest keep this markup with the kit's focus rule (`qamCss(kit)`). Every class here is The
 * Collector's own (`romm-qam-`), so Core's Quick Access palette reader leaves them to this stylesheet
 * (`utils/qamStyles.ts`). On the Deck (`nativeLook()` false) the panel keeps Steam's Fields and buttons.
 */

import type { FC, ReactNode } from "react";
import { Focusable } from "@decky/ui";
import { pressOnce } from "../utils/nativePress";
import { qamCss } from "../utils/qamStyles";
import { eternalKit, isKitText } from "../utils/eternalKit";
import { kitRow } from "./KitParts";

/** The panel's stylesheet, rendered once at its top, so nothing is injected while the plugin is unloaded. */
export const QamStyles: FC = () => <style data-romm-qam-styles="">{qamCss(eternalKit())}</style>;

const Chevron = () => (
  <svg width="8" height="12" viewBox="0 0 8 12" fill="none" aria-hidden="true">
    <path d="M1.5 1L6.5 6L1.5 11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export interface QamRowProps {
  label: ReactNode;
  /** The right-aligned value; a pressable row without one shows a chevron. */
  value?: ReactNode;
  /** A second line under the label, in hint grey. */
  note?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  /** The quieter look (smaller steel label): Force Full Sync under the primary Sync Library. */
  quiet?: boolean;
  testId?: string;
}

/**
 * One row. A row with `onPress` opens or does something (A presses it); one without is read-only but still takes the
 * focus, so the D-pad walks every line of the panel as it did with Decky's focusable Fields.
 */
export const QamRow: FC<QamRowProps> = ({ label, value, note, onPress, disabled, quiet, testId }) => {
  if (isKitText(label) && (value == null || isKitText(value)) && (note == null || isKitText(note))) {
    const drawn = kitRow({
      label,
      ...(value != null ? { value } : {}),
      ...(note != null ? { description: note } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(onPress ? { onActivate: onPress } : {}),
      ...(testId ? { testId } : {}),
    });
    if (drawn) return <>{drawn}</>;
  }
  const press = pressOnce(() => {
    if (!disabled) onPress?.();
  }, onPress ?? null);
  const classes = ["romm-qam-row", quiet && "romm-qam-row-quiet", disabled && "romm-qam-row-disabled"]
    .filter(Boolean)
    .join(" ");
  return (
    <Focusable
      className={classes}
      aria-disabled={disabled ? "true" : undefined}
      {...(onPress ? { onActivate: press, onClick: press } : {})}
    >
      <div className="romm-qam-row-text" data-testid={testId}>
        <span className="romm-qam-row-label">{label}</span>
        {note != null && <span className="romm-qam-row-note">{note}</span>}
      </div>
      {value != null ? (
        <span className="romm-qam-row-value">{value}</span>
      ) : onPress ? (
        <span className="romm-qam-row-chevron">
          <Chevron />
        </span>
      ) : null}
    </Focusable>
  );
};

/** The panel's one primary button (Sync Library / Resume Sync), with an optional hint line under it. */
export const QamPrimary: FC<{
  label: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  note?: ReactNode;
  testId?: string;
}> = ({ label, onPress, disabled, note, testId }) => {
  const press = pressOnce(() => {
    if (!disabled) onPress();
  }, onPress);
  return (
    <div className="romm-qam-primary-wrap">
      <Focusable
        className={["romm-qam-primary", disabled && "romm-qam-primary-disabled"].filter(Boolean).join(" ")}
        aria-disabled={disabled ? "true" : undefined}
        onActivate={press}
        onClick={press}
      >
        <span className="romm-qam-primary-label" data-testid={testId}>
          {label}
        </span>
      </Focusable>
      {note != null && <div className="romm-qam-primary-note">{note}</div>}
    </div>
  );
};
