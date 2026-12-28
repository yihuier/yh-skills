#!/usr/bin/env python3
"""WeChat Official Account draft & material relay (stdlib only).

Runs on a server with a fixed public IPv4. That IP goes into the
Official Account API IP whitelist. AppSecret lives only in this
server's environment; callers authenticate with RELAY_TOKEN.

Endpoints (all except GET /health require `Authorization: Bearer <RELAY_TOKEN>`):
  GET  /health            -> {"ok": true, "configured": bool}
  POST /draft             -> create draft (cover_image_base64 or thumb_media_id)
  GET  /draft/count       -> {"ok": true, "total_count": int}
  POST /draft/list        -> list drafts (offset, count, no_content)
  POST /draft/get         -> fetch single draft by media_id
  POST /draft/update      -> update draft by media_id + index
  POST /media/uploadimg   -> upload inline article image -> {"ok": true, "url": "..."}
  POST /material/image    -> upload permanent image -> {"ok": true, "media_id": "...", "url": "..."}
  GET  /material/count    -> permanent material counts
  POST /material/list     -> list permanent materials (type, offset, count)

No delete, publish, or mass-send endpoints are exposed.
"""
import base64
import binascii
import hmac
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APPID = os.environ.get("WECHAT_APPID", "")
SECRET = os.environ.get("WECHAT_APPSECRET", "")
RELAY_TOKEN = os.environ.get("RELAY_TOKEN", "")
HOST = os.environ.get("RELAY_HOST", "127.0.0.1")
PORT = int(os.environ.get("RELAY_PORT", "8787"))
MAX_BODY = 25 * 1024 * 1024
MAX_CONTENT_IMAGES = 100
MAX_CONCURRENT_REQUESTS = 32
MAX_CHUNK_TRAILERS = 64
REQUEST_TIMEOUT = 30
API = "https://api.weixin.qq.com"

TOKEN_RETRY_ERRCODES = frozenset({40001, 40014, 42001})
ALLOWED_MATERIAL_TYPES = frozenset({"image", "video", "voice", "news"})
DATA_URI_PREFIX_RE = re.compile(r"^data:image/[a-zA-Z0-9.+-]+;base64,", re.IGNORECASE)

_token_lock = threading.Lock()
_token = {"value": "", "refresh_at": 0.0}
_upstream_semaphore = threading.BoundedSemaphore(MAX_CONCURRENT_REQUESTS)


class BadRequestError(Exception):
    pass


class PayloadTooLargeError(Exception):
    pass


class UpstreamError(Exception):
    pass


class WeChatError(Exception):
    def __init__(self, payload):
        self.payload = payload
        super().__init__(str(payload))


def sanitize_filename(filename, default="image.jpg"):
    if not isinstance(filename, str):
        return default
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r'[\x00-\x1f\x7f"\\;]', "", name).strip()
    if name in ("", ".", ".."):
        return default
    if "." not in name or name.endswith("."):
        default_ext = default.rsplit(".", 1)[-1] if "." in default else "jpg"
        name = f"{name.rstrip('.')}.{default_ext}"
    return name


def decode_base64(value, field_name):
    if not isinstance(value, str) or not value.strip():
        raise BadRequestError(f"invalid {field_name}")
    stripped = DATA_URI_PREFIX_RE.sub("", value.strip())
    cleaned = re.sub(r"\s+", "", stripped)
    if not cleaned:
        raise BadRequestError(f"invalid {field_name}")
    try:
        blob = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError) as e:
        raise BadRequestError(f"invalid {field_name}") from e
    if not blob:
        raise BadRequestError(f"empty {field_name}")
    return blob


def require_str(spec, field_name):
    value = spec.get(field_name)
    if not isinstance(value, str) or not value.strip():
        raise BadRequestError(f"missing {field_name}")
    return value


def optional_str(spec, field_name):
    value = spec.get(field_name)
    if value is None:
        return ""
    if not isinstance(value, str):
        raise BadRequestError(f"invalid {field_name}")
    return value


def parse_int(spec, field_name, default, min_val=None, max_val=None):
    value = spec.get(field_name)
    if value is None:
        return default
    if isinstance(value, bool):
        raise BadRequestError(f"invalid {field_name}")
    if isinstance(value, float):
        raise BadRequestError(f"invalid {field_name}")
    try:
        parsed = int(value)
    except (TypeError, ValueError) as e:
        raise BadRequestError(f"invalid {field_name}") from e
    if min_val is not None and parsed < min_val:
        raise BadRequestError(f"invalid {field_name}")
    if max_val is not None and parsed > max_val:
        raise BadRequestError(f"invalid {field_name}")
    return parsed


def http_json(url, payload=None, timeout=30):
    data = (
        json.dumps(payload, ensure_ascii=False).encode("utf-8")
        if payload is not None
        else None
    )
    headers = {"Content-Type": "application/json; charset=utf-8"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def http_multipart(url, filename, blob, timeout=60):
    safe_name = sanitize_filename(filename)
    boundary = "----relay" + uuid.uuid4().hex
    ext = safe_name.rsplit(".", 1)[-1].lower() if "." in safe_name else "jpg"
    mime = {
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "png": "image/png",
        "gif": "image/gif",
    }.get(ext, "image/jpeg")
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="media"; filename="{safe_name}"\r\n'
        f"Content-Type: {mime}\r\n\r\n"
    ).encode("utf-8") + blob + f"\r\n--{boundary}--\r\n".encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _fetch_stable_token(force_refresh):
    r = http_json(f"{API}/cgi-bin/stable_token", {
        "grant_type": "client_credential",
        "appid": APPID,
        "secret": SECRET,
        "force_refresh": force_refresh,
    })
    if not isinstance(r, dict):
        raise UpstreamError("non-object stable_token response")
    if "access_token" not in r:
        if r.get("errcode"):
            raise WeChatError(r)
        raise UpstreamError("missing access_token in stable_token response")
    expires_in = int(r.get("expires_in", 7200))
    margin = min(300, max(1, expires_in // 2))
    refresh_at = time.monotonic() + max(1, expires_in - margin)
    return r["access_token"], refresh_at


def _clear_token_if_matches(failed_token):
    if failed_token is None or _token["value"] == failed_token:
        _token["value"] = ""
        _token["refresh_at"] = 0.0


def access_token(force=False, failed_token=None):
    with _token_lock:
        now = time.monotonic()
        if not force and _token["value"] and now < _token["refresh_at"]:
            return _token["value"]
        if (
            force
            and failed_token is not None
            and _token["value"]
            and _token["value"] != failed_token
            and now < _token["refresh_at"]
        ):
            return _token["value"]

        try:
            if force:
                # Try non-forced stable_token first to avoid burning WeChat's strict force_refresh quota.
                value, refresh_at = _fetch_stable_token(False)
                if failed_token is not None and value == failed_token:
                    value, refresh_at = _fetch_stable_token(True)
            else:
                value, refresh_at = _fetch_stable_token(False)
        except Exception:
            if force:
                _clear_token_if_matches(failed_token)
            raise

        _token["value"] = value
        _token["refresh_at"] = refresh_at
        return value


def check(r, required_key=None):
    if not isinstance(r, dict):
        raise UpstreamError("non-object wechat response")
    if r.get("errcode"):
        raise WeChatError(r)
    if required_key is not None and required_key not in r:
        raise UpstreamError(f"missing {required_key} in wechat response")
    return r


def call_with_token(fn, required_key=None):
    token = access_token()
    try:
        return check(fn(token), required_key=required_key)
    except WeChatError as e:
        if e.payload.get("errcode") not in TOKEN_RETRY_ERRCODES:
            raise
        refreshed = access_token(force=True, failed_token=token)
        return check(fn(refreshed), required_key=required_key)


def _upload_permanent_image(filename, blob):
    r = call_with_token(
        lambda token: http_multipart(
            f"{API}/cgi-bin/material/add_material?access_token={token}&type=image",
            filename,
            blob,
        ),
        required_key="media_id",
    )
    if not r.get("media_id"):
        raise UpstreamError("empty media_id in add_material response")
    return r


def _upload_inline_image(filename, blob):
    r = call_with_token(
        lambda token: http_multipart(
            f"{API}/cgi-bin/media/uploadimg?access_token={token}",
            filename,
            blob,
        ),
        required_key="url",
    )
    if not r.get("url"):
        raise UpstreamError("empty url in uploadimg response")
    return r


def _build_article_payload(spec):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    title = spec.get("title")
    if not isinstance(title, str) or not title:
        raise BadRequestError("missing title")
    content_html = spec.get("content_html")
    if not isinstance(content_html, str) or not content_html:
        raise BadRequestError("missing content_html")

    has_cover_b64 = spec.get("cover_image_base64") is not None and spec.get("cover_image_base64") != ""
    has_thumb_id = spec.get("thumb_media_id") is not None and spec.get("thumb_media_id") != ""
    if not has_cover_b64 and not has_thumb_id:
        raise BadRequestError("missing cover_image_base64")

    cover_blob = None
    cover_filename = sanitize_filename(spec.get("cover_filename"), "cover.jpg")
    thumb_media_id = None
    if has_cover_b64:
        cover_blob = decode_base64(spec["cover_image_base64"], "cover_image_base64")
    else:
        thumb_media_id = require_str(spec, "thumb_media_id").strip()

    author = optional_str(spec, "author")
    digest = optional_str(spec, "digest")
    content_source_url = optional_str(spec, "content_source_url")
    need_open_comment = parse_int(spec, "need_open_comment", 0, min_val=0, max_val=1)
    only_fans_can_comment = parse_int(spec, "only_fans_can_comment", 0, min_val=0, max_val=1)

    raw_images = spec.get("content_images")
    if raw_images is None:
        raw_images = []
    elif not isinstance(raw_images, list):
        raise BadRequestError("content_images must be a list")
    if len(raw_images) > MAX_CONTENT_IMAGES:
        raise BadRequestError("too many content_images")

    parsed_images = []
    for i, img in enumerate(raw_images):
        if not isinstance(img, dict):
            raise BadRequestError(f"invalid content_images[{i}]")
        blob = decode_base64(img.get("base64"), f"content_images[{i}].base64")
        fname = sanitize_filename(img.get("filename"), f"img{i}.jpg")
        parsed_images.append((fname, blob))

    if cover_blob is not None:
        thumb_media_id = _upload_permanent_image(cover_filename, cover_blob)["media_id"]

    content = content_html
    for i, (fname, blob) in enumerate(parsed_images):
        url = _upload_inline_image(fname, blob)["url"]
        content = content.replace("{{IMG:%d}}" % i, url)

    return {
        "title": title,
        "author": author,
        "digest": digest,
        "content": content,
        "content_source_url": content_source_url,
        "thumb_media_id": thumb_media_id,
        "need_open_comment": need_open_comment,
        "only_fans_can_comment": only_fans_can_comment,
    }


def create_draft(spec):
    article = _build_article_payload(spec)
    r = call_with_token(
        lambda token: http_json(
            f"{API}/cgi-bin/draft/add?access_token={token}",
            {"articles": [article]},
        ),
        required_key="media_id",
    )
    if not r.get("media_id"):
        raise UpstreamError("empty media_id in draft/add response")
    return {"ok": True, "media_id": r["media_id"]}


def get_draft_count():
    r = call_with_token(
        lambda token: http_json(f"{API}/cgi-bin/draft/count?access_token={token}"),
        required_key="total_count",
    )
    return {"ok": True, "total_count": r["total_count"]}


def _normalize_item_list(r):
    items = r.get("item")
    if items is None:
        return []
    if not isinstance(items, list):
        raise UpstreamError("invalid item in wechat response")
    return items


def list_drafts(spec):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    offset = parse_int(spec, "offset", 0, min_val=0)
    count = parse_int(spec, "count", 20, min_val=1, max_val=20)
    no_content = parse_int(spec, "no_content", 1, min_val=0, max_val=1)
    r = call_with_token(
        lambda token: http_json(
            f"{API}/cgi-bin/draft/batchget?access_token={token}",
            {"offset": offset, "count": count, "no_content": no_content},
        ),
        required_key="total_count",
    )
    items = _normalize_item_list(r)
    return {
        "ok": True,
        "total_count": r["total_count"],
        "item_count": r.get("item_count", len(items)),
        "item": items,
    }


def get_draft(spec):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    media_id = require_str(spec, "media_id").strip()
    r = call_with_token(
        lambda token: http_json(
            f"{API}/cgi-bin/draft/get?access_token={token}",
            {"media_id": media_id},
        ),
        required_key="news_item",
    )
    return {"ok": True, "news_item": r["news_item"]}


def update_draft(spec):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    media_id = require_str(spec, "media_id").strip()
    index = parse_int(spec, "index", 0, min_val=0)
    article = _build_article_payload(spec)
    r = call_with_token(
        lambda token: http_json(
            f"{API}/cgi-bin/draft/update?access_token={token}",
            {"media_id": media_id, "index": index, "articles": article},
        ),
        required_key="errcode",
    )
    if r["errcode"] != 0:
        raise UpstreamError("unexpected errcode in draft/update response")
    return {"ok": True, "media_id": media_id}


def _extract_image_upload(spec, default_filename):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    b64 = spec.get("image_base64")
    field_name = "image_base64"
    if b64 is None:
        b64 = spec.get("base64")
        field_name = "base64"
    if b64 is None:
        raise BadRequestError("missing image_base64")
    blob = decode_base64(b64, field_name)
    filename = sanitize_filename(spec.get("filename"), default_filename)
    return filename, blob


def upload_inline_image(spec):
    filename, blob = _extract_image_upload(spec, "image.jpg")
    r = _upload_inline_image(filename, blob)
    return {"ok": True, "url": r["url"]}


def upload_material_image(spec):
    filename, blob = _extract_image_upload(spec, "cover.jpg")
    r = _upload_permanent_image(filename, blob)
    return {"ok": True, "media_id": r["media_id"], "url": r.get("url", "")}


def get_material_count():
    r = call_with_token(
        lambda token: http_json(f"{API}/cgi-bin/material/get_materialcount?access_token={token}"),
        required_key="image_count",
    )
    return {
        "ok": True,
        "voice_count": r.get("voice_count", 0),
        "video_count": r.get("video_count", 0),
        "image_count": r.get("image_count", 0),
        "news_count": r.get("news_count", 0),
    }


def list_materials(spec):
    if not isinstance(spec, dict):
        raise BadRequestError("body must be a JSON object")
    material_type = spec.get("type", "image")
    if material_type is None:
        material_type = "image"
    if not isinstance(material_type, str) or material_type not in ALLOWED_MATERIAL_TYPES:
        raise BadRequestError("invalid type")
    offset = parse_int(spec, "offset", 0, min_val=0)
    count = parse_int(spec, "count", 20, min_val=1, max_val=20)
    r = call_with_token(
        lambda token: http_json(
            f"{API}/cgi-bin/material/batchget_material?access_token={token}",
            {"type": material_type, "offset": offset, "count": count},
        ),
        required_key="total_count",
    )
    items = _normalize_item_list(r)
    return {
        "ok": True,
        "total_count": r["total_count"],
        "item_count": r.get("item_count", len(items)),
        "item": items,
    }


HINTS = {
    40164: "relay server IP is not in the Official Account IP whitelist",
    48001: "account has no permission for this API (personal-subject accounts cannot use publish APIs; draft/material APIs should work)",
    40001: "access_token invalid; check AppID/AppSecret",
    40007: "invalid media_id",
    40014: "invalid access_token",
    40125: "invalid AppSecret",
    42001: "access_token expired",
    45009: "daily API quota exceeded",
}

GET_ROUTES = {
    "/draft/count": get_draft_count,
    "/material/count": get_material_count,
}

# Maps POST path -> (handler_fn, allow_empty_body)
POST_ROUTES = {
    "/draft": (create_draft, False),
    "/draft/list": (list_drafts, True),
    "/draft/get": (get_draft, False),
    "/draft/update": (update_draft, False),
    "/media/uploadimg": (upload_inline_image, False),
    "/material/image": (upload_material_image, False),
    "/material/list": (list_materials, True),
}


class Handler(BaseHTTPRequestHandler):
    timeout = REQUEST_TIMEOUT

    def log_message(self, fmt, *args):  # never log headers/bodies
        command = getattr(self, "command", "-")
        raw_path = getattr(self, "path", "-")
        path = raw_path.split("?")[0] if isinstance(raw_path, str) else "-"
        print("%s %s" % (command, path))

    def send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _is_authorized(self):
        auth = self.headers.get("Authorization", "")
        expected = f"Bearer {RELAY_TOKEN}"
        return bool(RELAY_TOKEN) and hmac.compare_digest(
            auth.encode("utf-8", errors="surrogateescape"),
            expected.encode("utf-8"),
        )

    def _read_chunked_body(self, allow_empty=False):
        chunks = []
        total = 0
        deadline = time.monotonic() + REQUEST_TIMEOUT
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError("chunked body read timeout")
            size_line = self.rfile.readline(1024)
            if not size_line:
                raise BadRequestError("incomplete chunked body")
            size_token = size_line.split(b";", 1)[0].strip()
            try:
                chunk_size = int(size_token, 16)
            except ValueError as e:
                raise BadRequestError("invalid chunk size") from e
            if chunk_size < 0:
                raise BadRequestError("invalid chunk size")
            if chunk_size == 0:
                trailer_lines = 0
                while True:
                    if time.monotonic() > deadline:
                        raise TimeoutError("chunked trailer read timeout")
                    trailer = self.rfile.readline(1024)
                    if not trailer or trailer in (b"\r\n", b"\n"):
                        break
                    trailer_lines += 1
                    if trailer_lines > MAX_CHUNK_TRAILERS:
                        raise BadRequestError("too many chunk trailers")
                break
            total += chunk_size
            if total > MAX_BODY:
                raise PayloadTooLargeError("bad body size")
            data = self.rfile.read(chunk_size)
            if len(data) != chunk_size:
                raise BadRequestError("incomplete chunked body")
            crlf = self.rfile.read(2)
            if crlf != b"\r\n":
                raise BadRequestError("invalid chunk terminator")
            chunks.append(data)
        if total <= 0 and not allow_empty:
            raise BadRequestError("empty body")
        return b"".join(chunks)

    def _read_body(self, allow_empty=False):
        te = self.headers.get("Transfer-Encoding", "")
        if "chunked" in te.lower():
            return self._read_chunked_body(allow_empty=allow_empty)

        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            if allow_empty:
                return b""
            raise BadRequestError("missing Content-Length")
        try:
            length = int(raw_length)
        except ValueError as e:
            raise BadRequestError("invalid Content-Length") from e
        if length < 0:
            raise BadRequestError("invalid Content-Length")
        if length == 0:
            if allow_empty:
                return b""
            raise BadRequestError("empty body")
        if length > MAX_BODY:
            raise PayloadTooLargeError("bad body size")

        raw = self.rfile.read(length)
        if len(raw) != length:
            raise BadRequestError("incomplete body")
        return raw

    def _read_json_body(self, allow_empty=False):
        raw = self._read_body(allow_empty=allow_empty)
        if not raw and allow_empty:
            return {}
        return json.loads(raw.decode("utf-8"))

    def _run_upstream_locked(self, action):
        try:
            self.send_json(200, action())
        except BadRequestError as e:
            self.send_json(400, {"ok": False, "error": str(e)})
        except WeChatError as e:
            code = e.payload.get("errcode")
            self.send_json(200, {"ok": False, "errcode": code,
                                 "errmsg": e.payload.get("errmsg", ""),
                                 "hint": HINTS.get(code, "")})
        except Exception as e:  # noqa: BLE001 - report, don't crash the relay
            detail = f"http={e.code}" if isinstance(e, urllib.error.HTTPError) else ""
            print(
                f"relay error: {type(e).__name__}" + (f" ({detail})" if detail else ""),
                file=sys.stderr,
            )
            self.send_json(500, {"ok": False, "error": type(e).__name__})

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/health":
            return self.send_json(200, {"ok": True,
                                        "configured": bool(APPID and SECRET and RELAY_TOKEN)})
        handler = GET_ROUTES.get(path)
        if handler is None:
            return self.send_json(404, {"ok": False, "error": "not found"})
        if not self._is_authorized():
            return self.send_json(401, {"ok": False, "error": "unauthorized"})
        if not _upstream_semaphore.acquire(blocking=False):
            return self.send_json(503, {"ok": False, "error": "busy"})
        try:
            self._run_upstream_locked(handler)
        finally:
            _upstream_semaphore.release()

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        route = POST_ROUTES.get(path)
        if route is None:
            return self.send_json(404, {"ok": False, "error": "not found"})
        if not self._is_authorized():
            return self.send_json(401, {"ok": False, "error": "unauthorized"})
        if not _upstream_semaphore.acquire(blocking=False):
            return self.send_json(503, {"ok": False, "error": "busy"})

        handler, allow_empty = route
        try:
            try:
                spec = self._read_json_body(allow_empty=allow_empty)
            except PayloadTooLargeError as e:
                return self.send_json(413, {"ok": False, "error": str(e)})
            except (UnicodeDecodeError, json.JSONDecodeError):
                return self.send_json(400, {"ok": False, "error": "invalid json"})
            except BadRequestError as e:
                return self.send_json(400, {"ok": False, "error": str(e)})
            except TimeoutError:
                return self.send_json(408, {"ok": False, "error": "request timeout"})

            self._run_upstream_locked(lambda: handler(spec))
        finally:
            _upstream_semaphore.release()


if __name__ == "__main__":
    if not (APPID and SECRET and RELAY_TOKEN):
        raise SystemExit("set WECHAT_APPID, WECHAT_APPSECRET, RELAY_TOKEN")
    print(f"wechat relay on {HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
