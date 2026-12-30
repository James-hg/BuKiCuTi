"use client";

import { useState } from "react";
import { ignoreHeldEnter } from "../keys";
import type { PanelProps } from "../panels";
import type { PageId } from "../../game/story/story";
import sign from "../SignPanel.module.css";
import { ANSWERS, isNewMatter, luoSays } from "./words";

/**
 * What the story puts on the door sign: a page that waits, and then what to do
 * for those who wait. Nothing for a game without the story.
 */
export function SignStory({
  game,
  dispatch,
  onReadPage,
}: PanelProps & Readonly<{ onReadPage: (page: PageId) => void }>) {
  // Whether an answer was pressed here, so that "leave it" shows as chosen too.
  const [picked, setPicked] = useState(false);
  const { story, shop } = game;
  /** Whether a page waited when the sheet was opened. */
  const [hadPage] = useState(story.pages.length > 0);
  if (!story.joined || shop.phase === "open" || shop.phase === "closing") return null;
  const [page] = story.pages;
  // Her words stay while the sheet on which they were answered is open.
  const fresh = isNewMatter(story) && (picked || story.welcome === "asItIs");
  const marked = fresh && !picked ? null : story.welcome;

  return (
    <>
      {/* Takes the focus of the button that went with the page. Without it, that
          would go to sleep, and a second press of Enter would end the day. */}
      {!page && hadPage && (
        <p tabIndex={-1} data-next>
          The page is in your journal.
        </p>
      )}
      {page && (
        <>
          <p>A new page in your journal</p>
          <button
            type="button"
            className={`${sign.turn} ${sign.quiet}`}
            onClick={(event) => {
              if (event.detail < 2) onReadPage(page);
            }}
            onKeyDown={ignoreHeldEnter}
          >
            <span className={sign.name}>Read the new page</span>
          </button>
        </>
      )}
      {story.mayChoose && (
        <>
          {fresh ? <p>{`Auntie Luo: “${luoSays(game)}”`}</p> : <p>For those who wait</p>}
          {ANSWERS.map(({ welcome, name, about }) => (
            <button
              key={welcome}
              type="button"
              className={welcome === marked ? sign.turn : `${sign.turn} ${sign.quiet}`}
              aria-pressed={welcome === marked}
              onClick={(event) => {
                if (event.detail >= 2) return;
                if (dispatch({ type: "chooseWelcome", welcome }).ok) setPicked(true);
              }}
              onKeyDown={ignoreHeldEnter}
            >
              <span className={sign.name}>{welcome === marked ? `${name} ✓` : name}</span>
              <span>{about}</span>
            </button>
          ))}
        </>
      )}
    </>
  );
}
