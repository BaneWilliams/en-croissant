import { atom } from "jotai";
import { atomWithStorage, createJSONStorage } from "jotai/utils";
import type { TreeStore } from "@/state/store/tree";
import { defaultTree } from "@/utils/treeReducer";

/** An event received from the external move feed (see src-tauri/src/live_feed.rs). */
export interface LiveFeedEvent {
    type: "move" | "reset";
    moves: string[];
}

/** The latest event, tagged with a sequence number so repeats are still noticed. */
export const liveFeedAtom = atom<(LiveFeedEvent & { seq: number }) | null>(null);

/** The id of the tab that mirrors the feed. */
export const liveTabIdAtom = atomWithStorage<string | null>(
    "liveTabId",
    null,
    createJSONStorage(() => sessionStorage),
);

export const LIVE_TAB_NAME = "Live feed";

/**
 * Make the tab's main line match the feed and move the board to the latest move.
 *
 * - "reset" starts a fresh game in the tab.
 * - "move" replays the feed from the start position. Moves already in the tree
 *   are reused; new ones go in as the main line. If the feed disagrees with what
 *   was there before (a corrected detection, or the video was rewound), the old
 *   continuation is kept as a side line rather than deleted.
 */
export function applyLiveFeedEvent(store: TreeStore, event: LiveFeedEvent) {
    const state = store.getState();

    if (event.type === "reset") {
        const fresh = defaultTree();
        fresh.headers.event = LIVE_TAB_NAME;
        state.setState(fresh);
    }

    store.getState().goToMove([]);
    store.getState().makeMoves({ payload: event.moves, mainline: true });

    const played = store.getState().position.length;
    if (played < event.moves.length) {
        console.warn(
            `Live feed: stopped at illegal or unreadable move ${played + 1} (${event.moves[played]})`,
        );
    }

    store.getState().promoteToMainline(store.getState().position);
    store.getState().goToMove(new Array(played).fill(0));
}
