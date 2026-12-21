import { notifications } from "@mantine/notifications";
import { error } from "@tauri-apps/plugin-log";
import { getDefaultStore } from "jotai";
import { enginesAtom, tabEngineSettingsFamily, tabFamily, tabsAtom } from "@/state/atoms";
import { LIVE_TAB_NAME, type LiveFeedEvent, liveFeedAtom, liveTabIdAtom } from "@/state/liveFeed";
import { parsePGN } from "./chess";
import { openFile } from "./files";
import { getGameFromUrl } from "./import";
import { createTab, type Tab } from "./tabs";
import { getGameName } from "./treeReducer";

export async function openCommandLineFile(
    file: string,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    navigateToBoard: () => Promise<unknown>,
) {
    if (/^encroissant:/i.test(file)) return;
    try {
        await openFile(file, setTabs, setActiveTab);
        await navigateToBoard();
    } catch (e) {
        error(`Failed to open command-line file: ${file} - ${e}`);
        notifications.show({
            title: "Failed to open file",
            message: e instanceof Error ? e.message : String(e),
            color: "red",
        });
    }
}

export const handleDeepLink = async (
    urlStr: string,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    navigateToBoard: () => Promise<unknown>,
) => {
    let notificationShown = false;
    try {
        const url = new URL(urlStr);
        if (url.protocol !== "encroissant:") return;

        if (url.host === "import") {
            const gameUrl = url.searchParams.get("url");
            if (!gameUrl) {
                throw new Error("No URL parameter provided in encroissant://import");
            }

            notifications.show({
                title: "Importing game",
                message: `Loading game from ${gameUrl}...`,
                loading: true,
                autoClose: false,
                id: "importing-game-link",
            });
            notificationShown = true;

            const pgn = await getGameFromUrl(gameUrl);
            if (!pgn) {
                throw new Error("No PGN data found");
            }

            const tree = await parsePGN(pgn);
            const name = getGameName(tree.headers);

            await createTab({
                tab: {
                    name,
                    type: "analysis",
                },
                setTabs,
                setActiveTab,
                pgn,
            });

            await navigateToBoard();

            notifications.update({
                id: "importing-game-link",
                title: "Import successful",
                message: "Game imported successfully",
                color: "green",
                autoClose: 3000,
                loading: false,
            });
        }
    } catch (e) {
        error(`Failed to handle deep link URL: ${urlStr} - ${e}`);
        const errorMessage = e instanceof Error ? e.message : String(e);
        if (notificationShown) {
            notifications.update({
                id: "importing-game-link",
                title: "Import failed",
                message: errorMessage,
                color: "red",
                autoClose: 5000,
                loading: false,
            });
        } else {
            notifications.show({
                title: "Import error",
                message: errorMessage,
                color: "red",
            });
        }
    }
};

let liveFeedSeq = 0;
let creatingLiveTab: Promise<void> | null = null;

/** Records a live feed event and makes sure a tab exists to show it. */
export async function handleLiveFeedEvent(
    event: LiveFeedEvent,
    setTabs: React.Dispatch<React.SetStateAction<Tab[]>>,
    setActiveTab: React.Dispatch<React.SetStateAction<string | null>>,
    navigateToBoard: () => Promise<unknown>,
) {
    const store = getDefaultStore();
    liveFeedSeq += 1;
    store.set(liveFeedAtom, { ...event, seq: liveFeedSeq });

    const liveId = store.get(liveTabIdAtom);
    const exists = store
        .get(tabsAtom)
        .some((tab) => tab.value === liveId && tab.type === "analysis");
    if (exists && liveId && event.type === "reset") {
        void prepareLiveTab(liveId);
    }
    if (exists || creatingLiveTab) return;

    creatingLiveTab = (async () => {
        try {
            const id = await createTab({
                tab: { name: LIVE_TAB_NAME, type: "analysis" },
                setTabs,
                setActiveTab,
            });
            store.set(liveTabIdAtom, id);
            await prepareLiveTab(id);
            await navigateToBoard();
        } catch (e) {
            error(`Failed to open live feed tab: ${e}`);
        } finally {
            creatingLiveTab = null;
        }
    })();
    await creatingLiveTab;
}

/** Shows the Analysis panel in the live tab and turns on the first engine in the list. */
async function prepareLiveTab(tabId: string) {
    const store = getDefaultStore();
    store.set(tabFamily(tabId), "analysis");

    // The engine list is read from disk at startup; give it a moment if it isn't in yet.
    let engines = store.get(enginesAtom);
    for (let i = 0; !engines && i < 20; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        engines = store.get(enginesAtom);
    }
    const engine = engines?.find((e) => e.loaded);
    if (!engine) return;

    const settings = tabEngineSettingsFamily({
        tab: tabId,
        engineId: engine.id,
        defaultSettings: engine.type === "local" ? engine.settings || [] : undefined,
        defaultGo: engine.go ?? undefined,
    });
    store.set(settings, { ...store.get(settings), enabled: true });
}
