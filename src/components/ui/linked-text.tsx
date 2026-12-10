"use client";

import { Fragment } from "react";
import { joinLabelledLinks, linkSegments } from "@/lib/email-links";
import { cn } from "@/lib/utils";

/**
 * Message or email text shown the way it reads in the email: every address
 * is a named link ("Open your portal"), never the raw address or [name](link)
 * markup. Text stays plain text (React escapes it).
 */
export function LinkedText({ text, className }: { text: string; className?: string }) {
  const lines = joinLabelledLinks(text).replace(/\r\n/g, "\n").split("\n");
  return (
    <p className={cn("whitespace-pre-wrap", className)}>
      {lines.map((line, i) => {
        const { bullet, parts } = linkSegments(line);
        return (
          <Fragment key={i}>
            {i > 0 && "\n"}
            {bullet && "• "}
            {parts.map((p, j) =>
              "href" in p ? (
                <a key={j} href={p.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-gold underline underline-offset-2">
                  {p.label}
                </a>
              ) : (
                <Fragment key={j}>{p.text}</Fragment>
              )
            )}
          </Fragment>
        );
      })}
    </p>
  );
}
