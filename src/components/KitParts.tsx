/**
 * The Collector's Quick Access and settings rows on Core's plugin kit (`utils/eternalKit.ts`, contract in
 * docs/architecture/plugin-kit.md). Each part takes the props of the `@decky/ui` control it stands in for and draws
 * the kit's piece when Core publishes it and the props are plain text; otherwise it draws that `@decky/ui` control,
 * so the plugin keeps working without Core (the Deck, an older Core) and a row whose content is not text (a spinner, a
 * dropdown, a coloured status) keeps its own markup.
 */

import { ButtonItem, Field, ToggleField } from "@decky/ui";
import type { ComponentProps, FC, FocusEvent, ReactNode } from "react";
import { eternalKit, isKitText, kitComponent, kitCss } from "../utils/eternalKit";

interface KitRowProps {
  label: string | number;
  description?: string | number;
  value?: string | number;
  disabled?: boolean;
  onActivate?: () => void;
  testId?: string;
}

interface KitToggleProps {
  label: string | number;
  description?: string | number;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  testId?: string;
}

const optionalText = (value: unknown): value is string | number | undefined | null =>
  value === undefined || value === null || isKitText(value);

/** The kit's stylesheet once at the top of the Quick Access panel; nothing without the kit. */
export const KitStyle: FC = () => {
  const css = kitCss(eternalKit());
  return css ? <style data-romm-kit-styles="">{css}</style> : null;
};

/**
 * A row through the kit's `Row` component, or null when the kit does not offer it. `onFocus` lands on a wrapper:
 * the kit's row takes no focus handler, and React's focus events bubble to the wrapper from the row inside it.
 */
export function kitRow(props: KitRowProps & { onFocus?: (e: FocusEvent<HTMLElement>) => void }): ReactNode {
  const Row = kitComponent<KitRowProps>(eternalKit(), "row");
  if (!Row) return null;
  const { onFocus, ...rowProps } = props;
  const row = <Row {...rowProps} />;
  return onFocus ? <div onFocus={onFocus}>{row}</div> : row;
}

/** A toggle through the kit's `Toggle` component, or null when the kit does not offer it. */
export function kitToggle(props: KitToggleProps): ReactNode {
  const Toggle = kitComponent<KitToggleProps>(eternalKit(), "toggle");
  return Toggle ? <Toggle {...props} /> : null;
}

/** A focusable plate around the plugin's own content through the kit's `Plate`, or null without it. */
export function kitPlate(children: ReactNode, onActivate?: () => void, testId?: string): ReactNode {
  const Plate = kitComponent<{ children: ReactNode; onActivate?: () => void; testId?: string }>(eternalKit(), "plate");
  if (!Plate) return null;
  return (
    <Plate {...(onActivate ? { onActivate } : {})} {...(testId ? { testId } : {})}>
      {children}
    </Plate>
  );
}

type ToggleFieldProps = ComponentProps<typeof ToggleField>;

/** `ToggleField` on the kit: Core's switch (crimson when on, the plate grey when off). */
export const KitToggleField: FC<ToggleFieldProps> = (props) => {
  const { label, description, checked, disabled, onChange } = props;
  if (isKitText(label) && optionalText(description)) {
    const drawn = kitToggle({
      label,
      checked: checked === true,
      ...(description != null ? { description } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(onChange ? { onChange } : {}),
    });
    if (drawn) return <>{drawn}</>;
  }
  return <ToggleField {...props} />;
};

type ButtonItemProps = ComponentProps<typeof ButtonItem>;

/**
 * `ButtonItem` on the kit: a wide row whose label is the button's text (or the item's `label`, with the button's text
 * as the row's value). A handler that reads the click event keeps Steam's button, since the kit's row hands none over.
 */
export const KitButtonItem: FC<ButtonItemProps> = (props) => {
  const { children, label, description, disabled, onClick } = props;
  const { onFocus } = props as { onFocus?: (e: FocusEvent<HTMLElement>) => void };
  const handlerTakesNoEvent = !onClick || onClick.length === 0;
  const rowLabel = label ?? children;
  const rowValue = label != null ? children : undefined;
  if (handlerTakesNoEvent && isKitText(rowLabel) && optionalText(rowValue) && optionalText(description)) {
    const drawn = kitRow({
      label: rowLabel,
      ...(rowValue != null ? { value: rowValue } : {}),
      ...(description != null ? { description } : {}),
      ...(disabled !== undefined ? { disabled } : {}),
      ...(onClick ? { onActivate: () => (onClick as () => void)() } : {}),
      ...(onFocus ? { onFocus } : {}),
    });
    if (drawn) return <>{drawn}</>;
  }
  return <ButtonItem {...props} />;
};

type FieldProps = ComponentProps<typeof Field>;

/** The props a `Field` may carry and still be drawn by the kit's row; anything else keeps Steam's Field. */
const KIT_FIELD_PROPS = new Set([
  "label",
  "description",
  "children",
  "focusable",
  "bottomSeparator",
  "childrenContainerWidth",
  "onClick",
  "onActivate",
]);

/** `Field` on the kit: a row with the label, a line under it and the value (the Field's text) on the right. */
export const KitField: FC<FieldProps> = (props) => {
  const { label, description, children, onClick, onActivate } = props;
  const plainProps = Object.keys(props).every((key) => KIT_FIELD_PROPS.has(key));
  const handler = (onActivate ?? onClick) as ((...args: unknown[]) => void) | undefined;
  const handlerTakesNoEvent = !handler || handler.length === 0;
  if (plainProps && handlerTakesNoEvent && isKitText(label) && optionalText(description) && optionalText(children)) {
    const drawn = kitRow({
      label,
      ...(description != null ? { description } : {}),
      ...(children != null ? { value: children } : {}),
      ...(handler ? { onActivate: () => handler() } : {}),
    });
    if (drawn) return <>{drawn}</>;
  }
  return <Field {...props} />;
};
