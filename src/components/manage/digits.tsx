import { Fragment } from "react";

const NUMBER_RUN = /(₹?\d[\d,.:]*)/;

/**
 * Sets the numbers inside a translated sentence ("15 usual items · last order 2 days ago") in the
 * tabular Latin face, leaving the words in their own script's font.
 */
export function Digits({ text }: { text: string }) {
  const parts = text.split(NUMBER_RUN);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="num">
            {part}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
