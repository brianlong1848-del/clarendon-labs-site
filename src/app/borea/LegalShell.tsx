// Shared shell for Borea's legal pages, in the site's daylight look. It carries its own
// copy of the colors, so a design change on the marketing page can't reflow a document
// people rely on.
export const LEGAL_STYLE = `
  @font-face { font-family:'Borea Fraunces'; src:url('/borea/v2/fraunces.woff2') format('woff2'); font-weight:400 600; font-display:swap; }
  .bl { background:#f6f9fc; color:#0b1220; min-height:100vh; font:400 17px/1.62 -apple-system,BlinkMacSystemFont,'SF Pro Text','Inter','Segoe UI',Roboto,sans-serif; letter-spacing:0; }
  .bl a { color:inherit; text-decoration:underline; text-underline-offset:4px; text-decoration-thickness:1px; }
  .bl a:hover { text-decoration-thickness:2px; }
  .bl a:focus-visible { outline:3px solid #1e8fd0; outline-offset:3px; border-radius:6px; }
  .bl-wrap { max-width:760px; margin:0 auto; padding:0 24px; }
  .bl-nav { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:4px 24px; padding:20px 0; font-size:15px; }
  .bl .bl-nav a { text-decoration:none; padding:10px 0; }
  .bl .bl-nav .links a:hover { text-decoration:underline; }
  .bl-nav .mark { display:flex; align-items:center; gap:11px; font:500 24px/1 'Borea Fraunces',Georgia,serif; }
  .bl-nav .mark img { width:36px; height:36px; border-radius:9px; box-shadow:0 1px 5px rgba(11,18,32,.16); }
  .bl-nav .links { display:flex; gap:20px; font-weight:500; }
  .bl-head { padding:64px 0 20px; }
  .bl-head h1 { margin:0; font:400 clamp(44px,7vw,72px)/1 'Borea Fraunces',Georgia,serif; letter-spacing:-.03em; }
  .bl-meta { margin:18px 0 0; font-size:15px; color:#4a5568; }
  .bl-lede { margin:18px 0 0; font-size:20px; line-height:1.5; color:#4a5568; }
  .bl-body { padding:8px 0 72px; }
  .bl-body h2 { margin:52px 0 12px; font:400 30px/1.15 'Borea Fraunces',Georgia,serif; letter-spacing:-.018em; }
  .bl-body h3 { margin:28px 0 6px; font-size:18px; font-weight:600; }
  .bl-body p { margin:0 0 14px; }
  .bl-body ul { margin:0 0 16px; padding-left:22px; list-style:disc; }
  .bl-body li { margin-bottom:9px; }
  .bl-body strong { font-weight:650; }
  .bl-callout { margin:26px 0; padding:22px 24px; border-radius:22px; background:#fff; }
  .bl-foot { border-top:1px solid rgba(11,18,32,.14); padding:24px 0 44px; display:flex; justify-content:space-between; gap:8px 16px; flex-wrap:wrap; font-size:15px; color:#4a5568; }
  .bl-foot .links { display:flex; gap:20px; }
`

export function shell(title: string, updated: string, lede: string, body: string) {
  return `
<div class="bl">
  <div class="bl-wrap">
    <nav class="bl-nav">
      <a href="/" class="mark"><img src="/icons/borea.png" alt="" width="28" height="28"/>Borea</a>
      <div class="links"><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a></div>
    </nav>
    <header class="bl-head">
      <h1>${title}</h1>
      <p class="bl-meta">${updated}</p>
      <p class="bl-lede">${lede}</p>
    </header>
    <article class="bl-body">${body}</article>
    <footer class="bl-foot">
      <span>&copy; 2026 <a href="https://clarendon.dev">Clarendon Labs LLC</a> &middot; Chicago</span>
      <div class="links"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a></div>
    </footer>
  </div>
</div>`
}
