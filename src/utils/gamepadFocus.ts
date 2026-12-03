/**
 * Gamepad focus through Steam's focus engine.
 *
 * Steam's `Focusable` and `DialogButton` take a `navRef` prop (not in
 * `@decky/ui`'s typings) and fill it with the element's navigation node. Its
 * `TakeFocus()` is how Steam's own pages place the gamepad focus: a DOM
 * `focus()` on an element whose page has never had the gamepad focus only
 * marks it, and the first press on the pad is then spent activating the page.
 */

import { useState } from "react";

/** The part of Steam's navigation node this plugin uses. */
export interface NavNode {
  TakeFocus: (button?: number) => boolean;
}

/** A holder Steam fills with one element's navigation node, and the props that hand it over. */
export interface NavNodeHolder {
  node: { current: NavNode | null };
  props: Record<string, unknown>;
}

/** One stable holder per component: spread `props` on the `Focusable` / `DialogButton`, read `node` in effects. */
export function useNavNode(): NavNodeHolder {
  const [holder] = useState<NavNodeHolder>(() => {
    const node = { current: null as NavNode | null };
    return { node, props: { navRef: node } };
  });
  return holder;
}

/**
 * Gives *element* the gamepad focus: through its navigation node when Steam
 * filled one, else (an older client, or a node that refused) the DOM focus with
 * Steam's focus class. Answers whether either was possible; a disconnected or
 * disabled element is left alone.
 */
export function takeGamepadFocus(element: HTMLElement | null | undefined, node: NavNode | null | undefined): boolean {
  if (!element?.isConnected || element.matches(":disabled, [aria-disabled='true']")) return false;
  if (node?.TakeFocus()) return true;
  element.focus();
  element.classList.add("gpfocus");
  return true;
}
