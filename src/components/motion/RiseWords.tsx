import { Fragment, type CSSProperties } from "react";

/** Splits a line into words that rise in one after another on load (globals.css, .rise-word). */
export function RiseWords({ text, from = 0 }: { text: string; from?: number }) {
  return text.split(" ").map((word, i) => (
    <Fragment key={i}>
      <span className="rise-word" style={{ ["--i" as string]: from + i } as CSSProperties}>
        {word}
      </span>{" "}
    </Fragment>
  ));
}
