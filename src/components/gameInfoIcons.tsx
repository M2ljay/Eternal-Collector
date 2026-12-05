/**
 * Line icons for the Game Info feature list, in the style of Steam's own game
 * info list as Core restyles it: monochrome strokes on a 24px grid, drawn in
 * `currentColor` so the stylesheet sets the colour (platinum at reduced opacity)
 * and one size for every row. Drawn for this plugin; no outside artwork.
 */

import type { FC, ReactNode } from "react";

export type GameFeatureIcon = "platform" | "player" | "players" | "achievements" | "saveSync" | "controller";

const PATHS: Record<GameFeatureIcon, ReactNode> = {
  platform: (
    <>
      <path d="M6 3h12v10.5l-2 2V21H8v-5.5l-2-2z" />
      <path d="M9 7h6M9 10h6" />
    </>
  ),
  player: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
    </>
  ),
  players: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19.5c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5" />
      <path d="M15.5 5.3a3 3 0 0 1 0 5.4" />
      <path d="M17 14.2c2.4.6 4 2.5 4 5.3" />
    </>
  ),
  achievements: (
    <>
      <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
      <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4" />
      <path d="M12 13v4M8.5 20h7M10 17h4" />
    </>
  ),
  saveSync: (
    <>
      <path d="M7 19h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 10.1 4.5 4.5 0 0 0 7 19z" />
      <path d="M12 17v-5M10 14l2-2 2 2" />
    </>
  ),
  controller: (
    <>
      <path d="M7.5 7h9a4.5 4.5 0 0 1 4.4 3.6l.9 4.6a2.6 2.6 0 0 1-4.6 2.1L15.5 15h-7l-1.7 2.3a2.6 2.6 0 0 1-4.6-2.1l.9-4.6A4.5 4.5 0 0 1 7.5 7z" />
      <path d="M7.5 9.5v3.5M5.75 11.25h3.5" />
      <circle cx="15.5" cy="10.5" r="0.9" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="12.5" r="0.9" fill="currentColor" stroke="none" />
    </>
  ),
};

export const GameFeatureIconSvg: FC<{ icon: GameFeatureIcon }> = ({ icon }) => (
  <svg
    className="romm-gi-feature-icon"
    data-icon={icon}
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {PATHS[icon]}
  </svg>
);
