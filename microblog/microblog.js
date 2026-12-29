const API_BASE = 'https://microblog.2652589.xyz';

// --- Markdown ------------------------------------------------------------
// Wait for the marked CDN script to actually load before rendering so
// markdown is converted to HTML instead of being shown raw.
const markedReady = new Promise((resolve) => {
    if (window.marked) {
        resolve(window.marked);
        return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/marked/marked.min.js';
    script.onload = () => resolve(window.marked);
    script.onerror = () => resolve(null);
    document.head.appendChild(script);
});

const IMAGE_RE = /!\[([^\]]*)\]\(\s*<?([^>\s)]+)>?\s*\)/g;

function splitImages(raw) {
    const images = [];
    const cleaned = (raw || '').replace(IMAGE_RE, (match, alt, url) => {
        images.push({ alt: alt || '', url });
        return '';
    });
    return {
        images,
        text: cleaned.replace(/\n{3,}/g, '\n\n').trim()
    };
}

function renderMarkdown(raw) {
    if (!window.marked) return { html: raw || '', images: [] };
    const { images, text } = splitImages(raw);
    return { html: window.marked.parse(text || ''), images };
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text === null || text === undefined ? '' : text;
    return div.innerHTML;
}

// --- Voter id (persisted so a visitor's likes stay attached to them) -----
let voterId = localStorage.getItem('mb_voter_id');
if (!voterId) {
    voterId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
    localStorage.setItem('mb_voter_id', voterId);
}

const likedPosts = new Set();

// --- Styles --------------------------------------------------------------
const style = document.createElement('style');
style.textContent = `
    #page { max-width: 598px; margin: 0 auto; padding: 2rem 1rem 5rem; font-family: 'Maple', 'Space Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif; }
    #page h1 {
        font-size: 1.75rem;
        font-weight: 600;
        letter-spacing: -0.02em;
        margin: 0 0 0.25rem;
        color: var(--ink);
    }
    .mb-header {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 1rem;
        margin-bottom: 0.25rem;
    }
    .mb-home {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
        font-size: 0.8rem;
        font-weight: 600;
        color: var(--ink);
        background: var(--bg-raised);
        border: 1px solid var(--line);
        padding: 0.2rem 0.6rem;
        border-radius: 6px;
        transition: background var(--duration) var(--ease), border-color var(--duration) var(--ease), color var(--duration) var(--ease);
    }
    .mb-home:hover {
        background: var(--accent);
        border-color: var(--accent);
        color: #fff;
    }
    #page .subtitle {
        font-size: 0.85rem;
        color: var(--ink-muted);
        margin: 0 0 2rem;
    }
    #feed { display: flex; flex-direction: column; gap: 0; }
    .post-entry {
        display: flex;
        flex-direction: column;
        padding: 1rem 0;
        border-bottom: 1px solid var(--line);
    }
    .post-entry:last-child { border-bottom: none; }
    .post-header {
        display: flex;
        align-items: center;
        gap: 1rem;
    }
    .author-avatar {
        width: 44px;
        height: 44px;
        border-radius: 50%;
        object-fit: cover;
        border: 1px solid var(--line);
        flex-shrink: 0;
        background: var(--line);
    }
    .author-meta {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .author-name {
        font-weight: 600;
        font-size: 0.95rem;
        color: var(--ink);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .author-handle {
        font-size: 0.85rem;
        color: var(--ink-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .post-meta {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
        font-size: 0.78rem;
        color: var(--ink-muted);
    }
    .post-date { white-space: nowrap; }
    .post-sep {
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--ink-muted);
        opacity: 0.4;
    }
    .post-content {
        line-height: 1.55;
        font-size: 0.98rem;
        color: var(--ink);
        margin-top: 0.85rem;
        min-width: 0;
    }
    .post-content p { margin: 0 0 0.6rem; }
    .post-content p:last-child { margin-bottom: 0; }
    .post-content a { color: var(--accent); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 2px; }
    .post-gallery {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 8px;
        margin-top: 0.85rem;
    }
    .post-gallery img {
        width: 100%;
        height: 170px;
        object-fit: cover;
        border-radius: 10px;
        background: var(--line);
        display: block;
        cursor: pointer;
    }
    .post-gallery img:hover { opacity: 0.92; }
    .post-footer {
        display: flex;
        align-items: center;
        gap: 1rem;
        padding: 0.75rem 0 0;
        min-width: 0;
    }
    .like-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        background: none;
        border: none;
        color: var(--ink-2);
        padding: 0.3rem 0.6rem;
        border-radius: 8px;
        font: inherit;
        font-size: 0.9rem;
        cursor: pointer;
        min-width: 0;
    }
    .like-btn:hover { background: rgba(0,0,0,0.05); color: var(--accent); }
    .like-btn.liked { color: var(--accent); }
    .like-icon { font-size: 1.1rem; line-height: 1; }
    .like-count { font-size: 0.9rem; }

    /* Reply */
    .reply-btn {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        background: none;
        border: none;
        color: var(--ink-2);
        padding: 0.3rem 0.6rem;
        border-radius: 8px;
        font: inherit;
        font-size: 0.9rem;
        cursor: pointer;
        min-width: 0;
    }
    .reply-btn:hover { background: rgba(0,0,0,0.05); color: var(--accent); }
    .reply-wrap {
        margin-top: 0.85rem;
        padding: 0.85rem 0 0;
        border-top: 1px solid var(--line);
        display: none;
        flex-direction: column;
        gap: 0.75rem;
    }
    .reply-wrap.open { display: flex; }
    .reply-label {
        font-size: 0.78rem;
        color: var(--ink-muted);
        display: flex;
        align-items: center;
        gap: 0.5rem;
    }
    .reply-textarea {
        width: 100%;
        min-height: 96px;
        resize: vertical;
        font: inherit;
        font-size: 0.95rem;
        color: var(--ink);
        background: transparent;
        border: none;
        outline: none;
        padding: 0.35rem 0;
        line-height: 1.5;
    }
    .reply-textarea::placeholder { color: var(--ink-muted); opacity: 0.6; }
    .reply-actions {
        display: flex;
        justify-content: space-between;
        align-items: center;
        font-size: 0.78rem;
        color: var(--ink-muted);
    }
    .reply-count { font-variant-numeric: tabular-nums; }
    .reply-copy, .reply-send { cursor: pointer; font-size: 0.8rem; }
    .reply-copy:hover { color: var(--ink); }
    .reply-send { color: var(--accent); font-weight: 600; }
    .reply-send:hover { color: var(--accent-alt); text-decoration: underline; }

    .log-item { color: var(--ink-muted); font-size: 0.9rem; text-align: center; padding: 3rem; }

    /* Lightbox */
    #mb-lightbox {
        display: none;
        position: fixed;
        inset: 0;
        z-index: 100;
        background: rgba(0, 0, 0, 0.88);
        align-items: center;
        justify-content: center;
        padding: 1rem;
        opacity: 0;
        transition: opacity 180ms ease;
    }
    #mb-lightbox.open {
        display: flex;
        opacity: 1;
    }
    #mb-lightbox .mb-backdrop {
        position: absolute;
        inset: 0;
        cursor: zoom-out;
    }
    #mb-lightbox .mb-close {
        position: absolute;
        top: 1rem;
        right: 1rem;
        z-index: 110;
        background: rgba(0, 0, 0, 0.6);
        border: none;
        color: #fff;
        width: 42px;
        height: 42px;
        border-radius: 50%;
        font-size: 1.6rem;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        line-height: 1;
        padding: 0;
    }
    #mb-lightbox img.mb-img {
        position: relative;
        z-index: 105;
        max-width: 92vw;
        max-height: 88vh;
        object-fit: contain;
        border-radius: 10px;
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
        cursor: zoom-out;
    }
`;
document.head.appendChild(style);

const lightbox = document.createElement('div');
lightbox.id = 'mb-lightbox';
lightbox.innerHTML = `
    <div class="mb-backdrop" aria-hidden="true"></div>
    <button class="mb-close" aria-label="close">✕</button>
    <img class="mb-img" alt="enlarged" src="" />
`;
document.body.appendChild(lightbox);

const lbImg = lightbox.querySelector('.mb-img');
const lbClose = lightbox.querySelector('.mb-close');

function openLightbox(src) {
    lbImg.src = src;
    lightbox.classList.add('open');
    document.body.style.overflow = 'hidden';
}

function closeLightbox() {
    lightbox.classList.remove('open');
    lbImg.src = '';
    document.body.style.overflow = '';
}

lbClose.addEventListener('click', closeLightbox);
lightbox.querySelector('.mb-backdrop').addEventListener('click', closeLightbox);
lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) closeLightbox();
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lightbox.classList.contains('open')) closeLightbox();
});

// --- Fetch & render ------------------------------------------------------
async function fetchMicroblogFeed() {
    await markedReady; // make sure markdown is ready before rendering

    try {
        const response = await fetch(`${API_BASE}/api/posts?limit=50&offset=0`);
        if (!response.ok) throw new Error('Network response was not ok');
        const data = await response.json();

        const container = document.getElementById('feed');
        if (!container) return;

        if (!data.success || !data.posts) {
            container.innerHTML = '<div class="log-item" style="opacity: 0.5;">no posts found</div>';
            return;
        }

        container.innerHTML = '';

        // Sort posts by created_at (newest first) and show every post the API returns.
        const posts = [...data.posts].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

        posts.forEach(post => {
            const date = new Date(post.created_at).toLocaleDateString(undefined, {
                year: 'numeric', month: 'short', day: 'numeric'
            });
            const authorName = post.author_name || 'anonymous';
            const authorHandle = post.author_handle || '';
            const avatar = post.author_avatar || '';
            const content = post.content_markdown || '';
            const likes = post.likes_count || 0;
            const { html, images } = renderMarkdown(content);
            const gallery = [post.image_url, ...images.map(i => i.url)].filter(Boolean);

            const postEl = document.createElement('div');
            postEl.className = 'post-entry';
            postEl.dataset.postId = post.id;
            postEl.innerHTML = `
                <div class="post-header">
                    ${avatar ? `<img src="${escapeHtml(avatar)}" alt="${escapeHtml(authorName)}" class="author-avatar">` : ''}
                    <div class="author-meta">
                        <span class="author-name">${escapeHtml(authorName)}</span>
                        ${authorHandle ? `<span class="author-handle">${escapeHtml(authorHandle)}</span>` : ''}
                    </div>
                    <div class="post-meta">
                        <span class="post-sep"></span>
                        <span class="post-date">${date}</span>
                    </div>
                </div>
                ${html ? `<div class="post-content">${html}</div>` : ''}
                ${gallery.length ? `
                    <div class="post-gallery">
                        ${gallery.map(src => `<img src="${escapeHtml(src)}" alt="post image" loading="lazy">`).join('')}
                    </div>
                ` : ''}
                <div class="post-footer">
                    <button class="like-btn ${likedPosts.has(post.id) ? 'liked' : ''}" aria-label="toggle like" type="button">
                        <span class="like-icon">★</span>
                        <span class="like-count">${likes}</span>
                    </button>
                    <button class="reply-btn" aria-label="reply" type="button"
                        data-post-id="${escapeHtml(post.id)}"
                        data-post-handle="${escapeHtml(authorHandle || '')}">
                        <span class="reply-icon">↳</span>
                        <span>Reply</span>
                    </button>
                </div>
                <div class="reply-wrap" data-post-id="${escapeHtml(post.id)}"></div>
            `;
            container.appendChild(postEl);
        });
    } catch (e) {
        const container = document.getElementById('feed');
        if (container) container.innerHTML = '<div class="log-item" style="opacity: 0.5;">connection lost.</div>';
    }
}

// --- Image click: open lightbox ------------------------------------------
document.getElementById('feed')?.addEventListener('click', (e) => {
    const img = e.target.closest('img:not(.author-avatar)');
    if (!img) return;
    openLightbox(img.src);
});

// --- Like toggle (POST /api/like) ----------------------------------------
document.getElementById('feed')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.like-btn');
    if (!btn) return;
    const postEl = btn.closest('.post-entry');
    if (!postEl) return;
    const postId = postEl.dataset.postId;
    if (!postId) return;

    const countEl = btn.querySelector('.like-count');
    const wasLiked = btn.classList.contains('liked');

    try {
        const response = await fetch(`${API_BASE}/api/like`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ post_id: postId, voter_id: voterId })
        });
        const data = await response.json();
        if (!data.success) return;

        const nowLiked = data.liked !== undefined ? data.liked : !wasLiked;
        const count = data.likes_count !== undefined
            ? data.likes_count
            : (nowLiked ? (parseInt(countEl.textContent, 10) || 0) + 1 : Math.max(0, (parseInt(countEl.textContent, 10) || 0) - 1));

        btn.classList.toggle('liked', nowLiked);
        if (nowLiked) likedPosts.add(postId); else likedPosts.delete(postId);
        countEl.textContent = count;
    } catch (err) {
        console.error('like failed', err);
    }
});

// --- Reply (mailto) --------------------------------------------------------
function toggleReply(postId, handle) {
    const wrap = document.querySelector(`.reply-wrap[data-post-id="${escapeHtml(postId)}"]`);
    if (!wrap) return;
    if (wrap.classList.contains('open')) {
        wrap.classList.remove('open');
        wrap.innerHTML = '';
        return;
    }
    // Close any other open reply wraps
    document.querySelectorAll('.reply-wrap.open').forEach(w => {
        w.classList.remove('open');
        w.innerHTML = '';
    });

    wrap.classList.add('open');
    wrap.innerHTML = `
        <div class="reply-label">
            <span class="reply-icon">↳</span>
            <span>Replying to ${handle || 'author'}</span>
        </div>
        <textarea class="reply-textarea" placeholder="Your reply message..."></textarea>
        <div class="reply-actions">
            <span class="reply-count">0 / 1800</span>
            <div style="display:flex;gap:0.6rem;">
                <button class="reply-copy" type="button" title="Copy mailto link">Copy Email</button>
                <a class="reply-send" style="display:inline-flex;align-items:center;gap:0.3rem;">Send in Mail</a>
            </div>
        </div>
    `;

    const txt = wrap.querySelector('.reply-textarea');
    const count = wrap.querySelector('.reply-count');
    const copyBtn = wrap.querySelector('.reply-copy');
    const sendLink = wrap.querySelector('.reply-send');

    txt.oninput = () => {
        count.textContent = `${txt.value.length} / 1800`;
    };

    const getMailLink = () => {
        const link = `${window.location.origin}${window.location.pathname}#post-${postId}`;
        const subject = `Reply: ${handle || 'author'} (${link})`;
        const body = `Replying to your update:\n\n---\n${txt.value}\n\n---\nSent from Microblog`;
        return `mailto:korry@2652589.xyz?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    };

    copyBtn.onclick = () => {
        navigator.clipboard.writeText(getMailLink()).then(() => {
            const original = copyBtn.textContent;
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = original; }, 1500);
        });
    };

    sendLink.onclick = (e) => {
        e.preventDefault();
        window.location.href = getMailLink();
    };

    txt.focus();
}

document.getElementById('feed')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.reply-btn');
    if (!btn) return;
    const postId = btn.dataset.postId;
    const handle = btn.dataset.postHandle;
    toggleReply(postId, handle);
});

// Fetch on load
fetchMicroblogFeed();
