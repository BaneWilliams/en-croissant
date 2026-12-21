import { beforeEach, expect, test } from "vitest";
import { applyLiveFeedEvent } from "@/state/liveFeed";
import { createTreeStore } from "@/state/store/tree";
import { getMainLine } from "@/utils/chess";
import { defaultTree, getNodeAtPath } from "@/utils/treeReducer";

const store = createTreeStore();

beforeEach(() => {
    store.setState(defaultTree());
});

const mainline = () => getMainLine(store.getState().root);
const sanAt = (path: number[]) => getNodeAtPath(store.getState().root, path)?.san;

test("moves are added to the main line and the board follows", () => {
    applyLiveFeedEvent(store, { type: "reset", moves: ["e4"] });
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5"] });
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nf3"] });
    expect(mainline()).toHaveLength(3);
    expect(store.getState().position).toEqual([0, 0, 0]);
    expect(sanAt([0, 0, 0])).toBe("Nf3");
});

test("board jumps to the latest move even after stepping back", () => {
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5"] });
    store.getState().goToMove([]);
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nf3"] });
    expect(store.getState().position).toEqual([0, 0, 0]);
});

test("a corrected move becomes the main line and the old one is kept as a side line", () => {
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nc3"] });
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nf3"] });
    expect(sanAt([0, 0, 0])).toBe("Nf3");
    expect(sanAt([0, 0, 1])).toBe("Nc3");
    expect(store.getState().position).toEqual([0, 0, 0]);
});

test("a user's own side line survives new feed moves", () => {
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5"] });
    store.getState().goToMove([0]);
    store.getState().makeMove({ payload: "c5" });
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nf3"] });
    expect(sanAt([0, 0])).toBe("e5");
    expect(sanAt([0, 1])).toBe("c5");
    expect(sanAt([0, 0, 0])).toBe("Nf3");
});

test("reset replaces the game", () => {
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Nf3"] });
    applyLiveFeedEvent(store, { type: "reset", moves: ["d4"] });
    expect(mainline()).toHaveLength(1);
    expect(store.getState().root.children).toHaveLength(1);
    expect(sanAt([0])).toBe("d4");
});

test("an illegal detection stops at the last legal move", () => {
    applyLiveFeedEvent(store, { type: "move", moves: ["e4", "e5", "Ke3", "Nf3"] });
    expect(mainline()).toHaveLength(2);
    expect(store.getState().position).toEqual([0, 0]);
});

test("castling and checks in the feed are accepted", () => {
    const moves = ["e4", "e5", "Nf3", "Nc6", "Bc4", "Nf6", "O-O", "Bc5", "Bxf7+"];
    applyLiveFeedEvent(store, { type: "move", moves });
    expect(mainline()).toHaveLength(moves.length);
});
