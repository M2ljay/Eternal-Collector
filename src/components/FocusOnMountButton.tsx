/**
 * A `DialogButton` that takes Steam's gamepad focus when it mounts, if asked to.
 *
 * For a button that replaces the one the focus was on (Game Info's Properties
 * button and the Properties view's way back): the pressed button leaves the
 * page with the view it belonged to, and without this the focus would leave
 * with it.
 */

import { useEffect, useRef, type FC, type ReactNode } from "react";
import { DialogButton } from "@decky/ui";
import { takeGamepadFocus, useNavNode } from "../utils/gamepadFocus";

interface FocusOnMountButtonProps {
  takeFocus: boolean;
  onClick: () => void;
  children: ReactNode;
}

export const FocusOnMountButton: FC<FocusOnMountButtonProps> = ({ takeFocus, onClick, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const nav = useNavNode();
  // Read once: a later render with `takeFocus` set must not pull the focus back.
  const takeOnMount = useRef(takeFocus);
  useEffect(() => {
    if (takeOnMount.current) takeGamepadFocus(ref.current, nav.node.current);
  }, [nav]);
  return (
    <DialogButton ref={ref} {...nav.props} onClick={onClick}>
      {children}
    </DialogButton>
  );
};
