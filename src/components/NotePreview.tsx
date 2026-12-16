import Markdown from "react-markdown";
import math from "remark-math";
import katex from "rehype-katex";
import highlight from "rehype-highlight";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
export default function NotePreview({ text }: { text: string }) {
  return (
    <div className="note-preview">
      <Markdown
        remarkPlugins={[math]}
        rehypePlugins={[[katex, { trust: false, maxSize: 10 }], highlight]}
        components={{
          img: () => null,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
