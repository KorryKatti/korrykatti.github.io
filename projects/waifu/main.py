from pyscript import document, fetch, window

API_BASE = "https://waifu-cdn.waifu-api.workers.dev"

grid = document.getElementById("grid")
empty = document.getElementById("empty")
status_el = document.getElementById("status")
load_more_btn = document.getElementById("load-more-btn")
tag_chips = document.getElementById("tag-chips")
selected_tags_count = document.getElementById("selected-tags-count")
nsfw_mode = document.getElementById("nsfw-mode")
order_by = document.getElementById("order-by")
page_size_el = document.getElementById("page-size")
orientation_el = document.getElementById("orientation")
apply_btn = document.getElementById("apply-btn")
random_btn = document.getElementById("random-btn")
refresh_btn = document.getElementById("refresh-btn")
clear_tags_btn = document.getElementById("clear-tags-btn")

dialog = document.getElementById("image-dialog")
dialog_image = document.getElementById("dialog-image")
dialog_title = document.getElementById("dialog-title")
dialog_tags = document.getElementById("dialog-tags")
dialog_artist = document.getElementById("dialog-artist")
dialog_size = document.getElementById("dialog-size")
dialog_nsfw = document.getElementById("dialog-nsfw")
dialog_source = document.getElementById("dialog-source")
dialog_open = document.getElementById("dialog-open")
dialog_source_link = document.getElementById("dialog-source-link")
dialog_close = document.getElementById("dialog-close")

SIMPLE_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.~"

selected_tags = []
chip_buttons = []
page = 1
has_next_page = False
loading = False
request_seq = 0
shown = 0
cache_bust = 0


def set_status(text, is_error=False):
    status_el.textContent = str(text)
    status_el.classList.toggle("error", is_error)


def escape_html(value):
    return (
        str(value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def encode(value):
    out = []
    for ch in str(value):
        if ch in SIMPLE_CHARS:
            out.append(ch)
        else:
            for byte in ch.encode("utf-8"):
                out.append("%%%02X" % byte)
    return "".join(out)


def join_names(items, fallback):
    if not isinstance(items, list) or len(items) == 0:
        return fallback
    names = []
    for item in items:
        if isinstance(item, dict):
            names.append(str(item.get("name") or ""))
        else:
            names.append(str(item))
    return ", ".join(names)


def update_selected_count():
    selected_tags_count.textContent = str(len(selected_tags)) + " selected"


async def fetch_json(url):
    res = await fetch(url, headers={"Accept": "application/json"})
    if not res.ok:
        detail = "Request failed (" + str(res.status) + ")"
        try:
            err = await res.json()
            if isinstance(err, dict) and err.get("detail"):
                detail = str(err.get("detail"))
        except Exception:
            pass
        raise Exception(detail)
    return await res.json()


def build_images_url(target_page, bust_cache):
    parts = [
        "Page=" + str(target_page),
        "PageSize=" + str(page_size_el.value),
        "IsNsfw=" + str(nsfw_mode.value),
        "OrderBy=" + str(order_by.value),
    ]
    orientation = str(orientation_el.value or "")
    if orientation:
        parts.append("Orientation=" + encode(orientation))
    for slug in selected_tags:
        parts.append("IncludedTags=" + encode(slug))
    if bust_cache:
        parts.append("_=" + str(cache_bust))
    return API_BASE + "/images?" + "&".join(parts)


def make_tag_handler(slug, btn):
    def handler(event):
        if slug in selected_tags:
            selected_tags.remove(slug)
            btn.setAttribute("aria-pressed", "false")
        else:
            selected_tags.append(slug)
            btn.setAttribute("aria-pressed", "true")
        update_selected_count()

    return handler


def render_tags(tags):
    tag_chips.innerHTML = ""
    chip_buttons.clear()
    for tag in tags:
        slug = str(tag.get("slug") or "")
        btn = document.createElement("button")
        btn.type = "button"
        btn.className = "tag-chip"
        btn.textContent = slug
        btn.title = str(tag.get("description") or tag.get("name") or "")
        btn.setAttribute("aria-pressed", "true" if slug in selected_tags else "false")
        btn.addEventListener("click", make_tag_handler(slug, btn))
        tag_chips.appendChild(btn)
        chip_buttons.append((slug, btn))


async def load_tags():
    try:
        data = await fetch_json(API_BASE + "/tags?PageSize=100")
        raw = data.get("items") if isinstance(data, dict) else None
        items = list(raw) if isinstance(raw, list) else []
        items.sort(key=lambda tag: str(tag.get("name") or "").lower())
        render_tags(items)
        set_status("ready")
    except Exception:
        set_status("could not load tags", True)
        tag_chips.innerHTML = (
            '<span style="color:var(--text-faint);font-size:0.8rem;">'
            "Tag filters unavailable. Browsing still works.</span>"
        )


def open_dialog(image):
    image_id = image.get("id", "")
    source = str(image.get("source") or "")
    url = str(image.get("url") or "")

    dialog_image.src = url
    dialog_image.alt = "Image " + str(image_id)
    dialog_title.textContent = "image #" + str(image_id)
    dialog_tags.textContent = join_names(image.get("tags"), "none")
    dialog_artist.textContent = join_names(image.get("artists"), "unknown")

    size_text = str(image.get("width", "")) + " × " + str(image.get("height", ""))
    byte_size = image.get("byteSize")
    if byte_size:
        size_text += " · " + str(round(int(byte_size) / 1024)) + " KB"
    dialog_size.textContent = size_text
    dialog_nsfw.textContent = "yes" if image.get("isNsfw") else "no"
    dialog_source.textContent = source or "none"
    dialog_open.href = url

    if source:
        dialog_source_link.href = source
        dialog_source_link.hidden = False
    else:
        dialog_source_link.hidden = True
        dialog_source_link.removeAttribute("href")

    try:
        dialog.showModal()
    except Exception:
        window.open(url, "_blank", "noopener")


def image_card(image):
    image_id = image.get("id", "")
    tags = join_names(image.get("tags"), "no tags")
    card = document.createElement("article")
    card.className = "card"
    card.tabIndex = 0
    card.setAttribute("role", "button")
    card.setAttribute("aria-label", "Open image " + str(image_id))
    card.innerHTML = (
        '<div class="thumb"><img loading="lazy" src="'
        + escape_html(image.get("url") or "")
        + '" alt="Image '
        + escape_html(image_id)
        + '"></div><div class="card-body"><div class="card-id">#'
        + escape_html(image_id)
        + (" · animated" if image.get("isAnimated") else "")
        + '</div><div class="card-tags">'
        + escape_html(tags)
        + "</div></div>"
    )

    def activate(event):
        open_dialog(image)

    def on_key(event):
        key = str(event.key)
        if key == "Enter" or key == " ":
            event.preventDefault()
            open_dialog(image)

    card.addEventListener("click", activate)
    card.addEventListener("keydown", on_key)
    return card


async def load_images(reset):
    global page, has_next_page, loading, request_seq, shown, cache_bust

    request_seq += 1
    seq = request_seq
    loading = True
    load_more_btn.hidden = True
    set_status("loading images..." if reset else "loading more...")

    if reset:
        page = 1
        grid.innerHTML = ""
        shown = 0
        empty.hidden = True
        empty.textContent = "No images found for these filters."
        cache_bust += 1

    try:
        data = await fetch_json(build_images_url(page, reset))
        if seq != request_seq:
            return
        items = data.get("items") if isinstance(data, dict) else None
        if not isinstance(items, list):
            items = []
        has_next_page = bool(data.get("hasNextPage")) if isinstance(data, dict) else False

        for image in items:
            grid.appendChild(image_card(image))
            shown += 1

        empty.hidden = shown > 0
        load_more_btn.hidden = not has_next_page
        if shown:
            suffix = "" if shown == 1 else "s"
            set_status("showing " + str(shown) + " image" + suffix)
        else:
            set_status("no results")
    except Exception as err:
        if seq != request_seq:
            return
        if reset:
            empty.hidden = shown > 0
            if shown == 0:
                empty.textContent = "Could not load images. " + str(err)
        set_status(str(err) or "failed to load images", True)
    finally:
        if seq == request_seq:
            loading = False


async def on_apply(event):
    await load_images(True)


async def on_random(event):
    order_by.value = "Random"
    await load_images(True)


async def on_refresh(event):
    await load_images(True)


def on_clear_tags(event):
    selected_tags.clear()
    for slug, btn in chip_buttons:
        btn.setAttribute("aria-pressed", "false")
    update_selected_count()


async def on_load_more(event):
    global page
    if not has_next_page or loading:
        return
    page += 1
    await load_images(False)


def on_dialog_close(event):
    dialog.close()


def on_dialog_backdrop(event):
    if str(getattr(event.target, "id", "")) == "image-dialog":
        dialog.close()


apply_btn.addEventListener("click", on_apply)
random_btn.addEventListener("click", on_random)
refresh_btn.addEventListener("click", on_refresh)
clear_tags_btn.addEventListener("click", on_clear_tags)
load_more_btn.addEventListener("click", on_load_more)
dialog_close.addEventListener("click", on_dialog_close)
dialog.addEventListener("click", on_dialog_backdrop)

window.waifuPythonReady = True
update_selected_count()
await load_tags()
await load_images(True)
