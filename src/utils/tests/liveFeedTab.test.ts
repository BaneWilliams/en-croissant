import { atom, getDefaultStore } from "jotai";
import { expect, test, vi } from "vitest";

const fakeEngines = atom([
    { id: "not-loaded", name: "Off", type: "local", loaded: false, settings: [] },
    { id: "stockfish", name: "Stockfish", type: "local", loaded: true, settings: [] },
    { id: "second", name: "Second", type: "local", loaded: true, settings: [] },
]);

vi.mock("@/state/atoms", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/state/atoms")>();
    return { ...actual, enginesAtom: fakeEngines };
});
vi.mock("@/utils/tabs", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/utils/tabs")>();
    return { ...actual, createTab: vi.fn(async () => "live1") };
});
vi.mock("@tauri-apps/plugin-log", () => ({ error: vi.fn() }));

test("new live tab opens on Analysis with the first listed engine on", async () => {
    const { handleLiveFeedEvent } = await import("@/utils/launch");
    const { tabEngineSettingsFamily, tabFamily } = await import("@/state/atoms");
    const store = getDefaultStore();
    const settings = (engineId: string) =>
        store.get(tabEngineSettingsFamily({ tab: "live1", engineId })).enabled;

    await handleLiveFeedEvent({ type: "reset", moves: ["e4"] }, vi.fn(), vi.fn(), async () => {});

    expect(store.get(tabFamily("live1"))).toBe("analysis");
    expect(settings("stockfish")).toBe(true);
    expect(settings("second")).toBe(false);
    expect(settings("not-loaded")).toBe(false);
});
