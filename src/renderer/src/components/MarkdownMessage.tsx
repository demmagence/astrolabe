import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

interface MarkdownMessageProps {
  content: string
  streaming?: boolean
  animateTyping?: boolean
  onTypingProgress?: () => void
}

export function MarkdownMessage({
  content,
  animateTyping = false,
  onTypingProgress
}: MarkdownMessageProps) {
  const [shownLength, setShownLength] = useState(() => (animateTyping ? 0 : content.length))

  useEffect(() => {
    if (!animateTyping) {
      setShownLength(content.length)
      return
    }
    if (shownLength >= content.length) return

    const timer = setInterval(() => {
      setShownLength((prev) => {
        if (prev >= content.length) return prev
        const remaining = content.length - prev
        const step = remaining > 240 ? 6 : remaining > 90 ? 4 : 2
        return Math.min(content.length, prev + step)
      })
    }, 16)

    return () => clearInterval(timer)
  }, [animateTyping, content.length, shownLength >= content.length])

  useEffect(() => {
    if (animateTyping && shownLength > 0) {
      onTypingProgress?.()
    }
  }, [animateTyping, shownLength, onTypingProgress])

  const visibleContent = animateTyping ? content.slice(0, shownLength) : content

  return (
    <div className="text-[13.5px] leading-relaxed text-ink-secondary break-words space-y-2.5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="leading-relaxed last:mb-0">{children}</p>,
          strong: ({ children }) => (
            <strong className="font-semibold text-ink-primary">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-ink-primary/90">{children}</em>,
          h1: ({ children }) => (
            <h1 className="font-display text-[19px] font-normal text-ink-primary pt-1">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display text-[17px] font-normal text-ink-primary pt-1">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-[14.5px] font-semibold text-ink-primary pt-1">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-[13.5px] font-semibold text-ink-primary pt-0.5">{children}</h4>
          ),
          ul: ({ children }) => (
            <ul className="list-disc pl-5 space-y-1 text-ink-secondary">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-5 space-y-1 text-ink-secondary">{children}</ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-brass/60 pl-3 py-0.5 text-ink-secondary/90 italic">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="border-hairline my-3" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-brass hover:text-brass-hover underline underline-offset-2"
            >
              {children}
            </a>
          ),
          code: ({ className, children, ...props }) => {
            const isBlock = Boolean(className)
            if (!isBlock) {
              return (
                <code
                  className="px-1.5 py-0.5 rounded bg-composer-inner border border-composer-border text-[12px] text-ink-primary font-mono"
                  {...props}
                >
                  {children}
                </code>
              )
            }
            return (
              <code className="text-[12px] font-mono text-ink-primary" {...props}>
                {children}
              </code>
            )
          },
          pre: ({ children }) => (
            <pre className="rounded-xl bg-composer-inner border border-composer-border p-3 overflow-x-auto text-[12px] leading-relaxed">
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-xl border border-hairline bg-floating/60 my-1">
              <table className="w-full border-collapse text-left text-[12.5px] tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-composer-inner border-b border-hairline text-ink-muted text-[11px] uppercase tracking-[0.05em]">
              {children}
            </thead>
          ),
          th: ({ children }) => <th className="py-2 px-3 font-medium">{children}</th>,
          td: ({ children }) => (
            <td className="py-2 px-3 border-t border-hairline/70 text-ink-secondary">{children}</td>
          )
        }}
      >
        {visibleContent}
      </ReactMarkdown>
    </div>
  )
}
