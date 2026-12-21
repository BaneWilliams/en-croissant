import { useAtomValue } from "jotai";
import { useContext, useEffect, useRef } from "react";
import { applyLiveFeedEvent, liveFeedAtom, liveTabIdAtom } from "@/state/liveFeed";
import type { Tab } from "@/utils/tabs";
import { TreeStateContext } from "../common/TreeStateContext";

/** Keeps the live tab's board in step with the external move feed. */
export function LiveFeedSync({ tab }: { tab: Tab }) {
  const store = useContext(TreeStateContext);
  const liveTabId = useAtomValue(liveTabIdAtom);
  const event = useAtomValue(liveFeedAtom);
  const appliedSeq = useRef<number | null>(null);

  useEffect(() => {
    if (!store || !event || liveTabId !== tab.value) return;
    if (appliedSeq.current === event.seq) return;
    appliedSeq.current = event.seq;
    applyLiveFeedEvent(store, event);
  }, [store, event, liveTabId, tab.value]);

  return null;
}
