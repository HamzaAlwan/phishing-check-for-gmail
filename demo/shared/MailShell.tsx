import type { ReactNode } from 'react'
import { Avatar, Bar, Button, Scroll, Window } from '../kit'
import { Sym, type SymName } from './icons'
import './mail.css'

// The mail client every video plays in: a web mail layout people recognise (search bar, Compose, a folder list,
// the message list and the open message), with no Google or Gmail logo, wordmark or name anywhere. Its mark is a
// plain envelope and the word "Mail"; its address is mail.example. Quiet on purpose: real words only where a
// scene's story is (the sender, the subject, the link), bars everywhere else.
//
// Pieces:
//   <MailWindow view>    the browser window, header, folder list and the white panel; holds both views and
//                        crossfades between them (the inbox list and the open message)
//   <InboxList rows>     the message list
//   <MessageView …>      one open message: toolbar, subject, sender row, an extension slot above the body, the body
// Targets for the cursor: "back" (the toolbar's back arrow), "row-<id>" (a list row), "msg-scroll" (the message);
// "panel" (the white panel both views share) for framing a camera move.

export type MailView = 'inbox' | 'message'

export function MailWindow({ view, inbox, message, className }: { view: MailView; inbox: ReactNode; message: ReactNode; className?: string }) {
  return (
    <Window url="mail.example" urlShape="pill" className={`mc-window${className ? ` ${className}` : ''}`}>
      <header className="mc-head">
        <span className="mc-head__brand">
          <span className="mc-round">
            <Sym d="menu" size={20} />
          </span>
          <span className="mc-mark">
            <Sym d="mail" size={22} />
            <span className="mc-mark__word">Mail</span>
          </span>
        </span>
        <span className="mc-search">
          <Sym d="search" size={20} />
          <span className="mc-search__hint">Search mail</span>
          <span className="mc-search__tune">
            <Sym d="tune" size={20} />
          </span>
        </span>
        <span className="mc-head__end">
          <span className="mc-round">
            <Sym d="settings" size={20} />
          </span>
          <span className="mc-round">
            <Sym d="apps" size={20} />
          </span>
          <Avatar name="Alex" size={30} className="mc-avatar" />
        </span>
      </header>
      <div className="mc-main">
        <Nav />
        <section className="mc-panel" data-target="panel">
          <div className="mc-view" data-view="inbox" data-active={view === 'inbox' || undefined}>
            {inbox}
          </div>
          <div className="mc-view" data-view="message" data-active={view === 'message' || undefined}>
            {message}
          </div>
        </section>
      </div>
    </Window>
  )
}

function Nav() {
  const rest: [SymName, number][] = [
    ['star', 52],
    ['clock', 58],
    ['send', 36],
    ['draft', 46],
    ['label', 64],
  ]
  return (
    <nav className="mc-nav" aria-label="Folders">
      <span className="mc-compose">
        <Sym d="edit" size={20} />
        <span className="mc-compose__label">Compose</span>
      </span>
      <span className="mc-item" data-active>
        <Sym d="inbox" size={20} />
        <span className="mc-item__label">Inbox</span>
        <span className="mc-item__count">12</span>
      </span>
      {rest.map(([icon, w]) => (
        <span key={icon} className="mc-item">
          <Sym d={icon} size={20} />
          <Bar w={w} h={6} tone={3} />
        </span>
      ))}
    </nav>
  )
}

// ---- The inbox list ----

/** A list row: real words when `from` is given, bars of the given widths otherwise. */
export interface MailRow {
  id: string
  unread?: boolean
  from?: string
  subject?: string
  date?: string
  /** Something the extension adds after the sender's name (video 3's marker). */
  afterFrom?: ReactNode
  /** Bar widths for a filler row: sender, subject, snippet, date */
  bars?: [number, number, number, number]
  /** The snippet bar beside a real subject */
  snippet?: number
}

export function InboxList({ rows, pressed }: { rows: MailRow[]; pressed?: string }) {
  return (
    <div className="mc-inbox">
      <div className="mc-tools">
        <span className="mc-tools__group">
          <Sym d="box" size={18} />
          <span className="mc-tools__drop">
            <Sym d="drop" size={16} />
          </span>
          <Sym d="refresh" size={20} />
          <Sym d="more" size={20} />
        </span>
        <span className="mc-tools__pager">
          <Bar w={64} h={6} tone={3} />
          <Sym d="left" size={20} />
          <Sym d="right" size={20} />
        </span>
      </div>
      <div className="mc-list">
        {rows.map((r) => (
          <div key={r.id} className="mc-row" data-target={`row-${r.id}`} data-unread={r.unread || undefined} data-pressed-row={pressed === r.id || undefined}>
            <span className="mc-row__icons">
              <Sym d="box" size={18} />
              <Sym d="star" size={18} />
            </span>
            {r.from ? (
              <>
                <span className="mc-row__from">
                  <span className="mc-row__name">{r.from}</span>
                  {r.afterFrom}
                </span>
                <span className="mc-row__text">
                  <span className="mc-row__subject">{r.subject}</span>
                  <span className="mc-row__dash">-</span>
                  <Bar w={r.snippet ?? 180} h={6} tone={2} className="mc-row__snippet" />
                </span>
                <span className="mc-row__date">{r.date}</span>
              </>
            ) : (
              <>
                <span className="mc-row__from">
                  <Bar w={r.bars![0]} h={6} tone={r.unread ? 5 : 4} />
                </span>
                <span className="mc-row__text">
                  <Bar w={r.bars![1]} h={6} tone={r.unread ? 5 : 4} />
                  <Bar w={r.bars![2]} h={6} tone={2} className="mc-row__snippet" />
                </span>
                <span className="mc-row__date">
                  <Bar w={r.bars![3]} h={6} tone={r.unread ? 4 : 3} />
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ---- One open message ----

export interface MessageViewProps {
  subject: string
  sender: { name: string; address: string }
  date: string
  /** The extension's banner: the content script puts it before the message body */
  banner?: ReactNode
  body: ReactNode
  /** The Reply and Forward buttons under the message, as a mail client shows them after its last message */
  replies?: boolean
}

export function MessageView({ subject, sender, date, banner, body, replies = false }: MessageViewProps) {
  return (
    <div className="mc-message">
      <div className="mc-tools">
        <span className="mc-tools__group">
          <span className="mc-tool" data-target="back" data-cursor="pointer">
            <Sym d="back" size={20} />
          </span>
          <span className="mc-tools__sep" />
          <span className="mc-tool">
            <Sym d="archive" size={20} />
          </span>
          <span className="mc-tool">
            <Sym d="report" size={20} />
          </span>
          <span className="mc-tool">
            <Sym d="trash" size={20} />
          </span>
          <span className="mc-tools__sep" />
          <span className="mc-tool">
            <Sym d="mail" size={20} />
          </span>
          <span className="mc-tool">
            <Sym d="clock" size={20} />
          </span>
          <span className="mc-tool">
            <Sym d="more" size={20} />
          </span>
        </span>
        <span className="mc-tools__pager">
          <Bar w={64} h={6} tone={3} />
          <Sym d="left" size={20} />
          <Sym d="right" size={20} />
        </span>
      </div>
      <Scroll name="msg-scroll" className="mc-message__scroll">
        <div className="mc-message__content">
          <div className="mc-subject">
            <span className="mc-subject__text">{subject}</span>
            <span className="mc-subject__chip">Inbox</span>
          </div>
          <div className="mc-sender" data-target="sender">
            <Avatar name={sender.name} size={40} className="mc-sender__avatar" />
            <div className="mc-sender__lines">
              <div className="mc-sender__line">
                <span className="mc-sender__name" data-target="sender-name">
                  {sender.name}
                </span>
                <span className="mc-sender__address" data-target="sender-address">
                  &lt;{sender.address}&gt;
                </span>
              </div>
              <div className="mc-sender__to">
                <span>to me</span>
                <Sym d="drop" size={16} />
              </div>
            </div>
            <div className="mc-sender__end">
              <span className="mc-sender__date">{date}</span>
              <Sym d="star" size={20} />
              <Sym d="reply" size={20} />
              <Sym d="more" size={20} />
            </div>
          </div>
          {banner && <div className="mc-ext">{banner}</div>}
          <div className="mc-body">{body}</div>
          {replies && (
            <div className="mc-replies" data-target="replies">
              <Button size="large" className="mc-reply" icon={<Sym d="reply" size={18} />}>
                Reply
              </Button>
              <Button size="large" className="mc-reply" icon={<Sym d="reply" size={18} className="mc-sym--flip" />}>
                Forward
              </Button>
            </div>
          )}
        </div>
      </Scroll>
    </div>
  )
}

/** Quiet lines under a message's real words: a footer nobody reads. */
export function BodyFiller({ widths }: { widths: number[] }) {
  return (
    <div className="mc-body__filler">
      {widths.map((w, i) => (
        <Bar key={i} w={w} h={6} tone={2} />
      ))}
    </div>
  )
}
