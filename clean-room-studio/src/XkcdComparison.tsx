import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Download, Minus, Plus, Scan, X } from 'lucide-react'

// This sheet contains only the shipped examples. It is independent of the
// user's current draft and is loaded only when the comparison is opened.
export default function XkcdComparison({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(100)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  function resize(next: number) {
    const el = viewport.current!
    const width = el.scrollWidth,
      height = el.scrollHeight
    const center = (el.scrollLeft + el.clientWidth / 2) / width
    const top = el.scrollTop / height
    setZoom(next)
    requestAnimationFrame(() => {
      el.scrollLeft = center * el.scrollWidth - el.clientWidth / 2
      el.scrollTop = top * el.scrollHeight
    })
  }

  return (
    <dialog className="xkcd-dialog" ref={dialog} aria-labelledby="sheet-title" onCancel={close}>
      <header>
        <strong id="sheet-title">Jurassic Park · Layout comparison</strong>
        <nav aria-label="Comparison zoom">
          <button
            className="icon"
            aria-label="Zoom out of comparison"
            disabled={zoom <= 100}
            onClick={() => resize(zoom - 25)}
          >
            <Minus />
          </button>
          <button className="zoom-value" title="Fit width" onClick={() => resize(100)}>
            {zoom ? zoom + '%' : 'Page'}
          </button>
          <button
            className="icon"
            aria-label="Zoom in on comparison"
            disabled={zoom >= 400}
            onClick={() => resize(zoom ? zoom + 25 : 100)}
          >
            <Plus />
          </button>
          <button
            className="icon"
            title="Fit page"
            aria-pressed={zoom === 0}
            onClick={() => resize(zoom ? 0 : 100)}
          >
            <Scan />
          </button>
        </nav>
        <a className="sheet-download" href="/comparisons/jurassic-xkcd.pdf" download="jurassic-xkcd.pdf">
          <Download />
          PDF
        </a>
        <button className="icon" title="Close comparison" onClick={close} autoFocus>
          <X />
        </button>
      </header>
      <div ref={viewport} className="sheet-scroll" tabIndex={0} aria-label="Layout comparison">
        <img
          src="/comparisons/jurassic-xkcd.svg"
          alt="Jurassic Park from xkcd #657 above the authored iStoryline and automatic StoryFlow layouts."
          style={zoom ? { width: zoom + '%' } : { width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </div>
      <footer>
        <a href="https://xkcd.com/657/" target="_blank" rel="noreferrer">
          Randall Munroe · xkcd #657 <ArrowUpRight />
        </a>
        <a href="https://creativecommons.org/licenses/by-nc/2.5/" target="_blank" rel="noreferrer">
          CC BY-NC 2.5
        </a>
        <span>The lower two charts show the original example layouts.</span>
      </footer>
    </dialog>
  )
}
