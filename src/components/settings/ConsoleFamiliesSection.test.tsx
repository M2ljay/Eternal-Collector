import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ConsoleFamiliesSection } from "./ConsoleFamiliesSection";

describe("ConsoleFamiliesSection", () => {
  it("draws nothing when every RomM platform is recognised", () => {
    const { container } = render(
      <ConsoleFamiliesSection platforms={[{ slug: "snes", name: "SNES" }]} picks={{}} onPick={vi.fn()} />,
    );
    expect(container.textContent).toBe("");
  });

  it("warns in Core's words and cycles a platform's family on press", () => {
    const onPick = vi.fn();
    render(
      <ConsoleFamiliesSection
        platforms={[{ slug: "ps2-custom", name: "PlayStation 2 Custom" }]}
        picks={{}}
        onPick={onPick}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Core doesn't recognise PlayStation 2 Custom");
    const button = document.querySelector<HTMLElement>('[data-romm-platform-family="ps2-custom"]');
    expect(button?.textContent).toBe("Retro");
    fireEvent.click(button!);
    expect(onPick).toHaveBeenCalledWith("ps2-custom", "playstation");
  });

  it("keeps a picked platform listed without the warning", () => {
    render(
      <ConsoleFamiliesSection
        platforms={[{ slug: "ps2-custom", name: "PlayStation 2 Custom" }]}
        picks={{ "ps2-custom": "playstation" }}
        onPick={vi.fn()}
      />,
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.querySelector('[data-romm-platform-family="ps2-custom"]')?.textContent).toBe("PlayStation");
  });
});
