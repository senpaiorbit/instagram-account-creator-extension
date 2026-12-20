"""Free country proxy discovery with validation and fallbacks."""

from __future__ import annotations

import asyncio
import random
import re
import time

import aiohttp

COUNTRY_CODES = {
    "United": "GB",
    "Germany": "DE",
    "Italy": "IT",
    "Guinea": "GN",
    "Namibia": "NA",
    "Yemen": "YE",
    "France": "FR",
    "Spain": "ES",
    "Netherlands": "NL",
    "Poland": "PL",
    "Portugal": "PT",
    "Sweden": "SE",
    "Norway": "NO",
    "Denmark": "DK",
    "Finland": "FI",
    "Austria": "AT",
    "Belgium": "BE",
    "Switzerland": "CH",
    "Ireland": "IE",
    "Canada": "CA",
    "Australia": "AU",
    "India": "IN",
    "Pakistan": "PK",
    "Nigeria": "NG",
    "Kenya": "KE",
    "South Africa": "ZA",
    "Brazil": "BR",
    "Mexico": "MX",
    "Argentina": "AR",
    "Turkey": "TR",
    "Egypt": "EG",
    "Morocco": "MA",
    "Algeria": "DZ",
    "Tunisia": "TN",
    "Indonesia": "ID",
    "Philippines": "PH",
    "Vietnam": "VN",
    "Thailand": "TH",
    "Malaysia": "MY",
    "Singapore": "SG",
    "Japan": "JP",
    "South Korea": "KR",
    "Bangladesh": "BD",
}

COUNTRY_RE = re.compile(
    r"\b(" + "|".join(sorted(COUNTRY_CODES, key=len, reverse=True)) + r")\b",
    re.I,
)
PROXY_RE = re.compile(r"^[a-z0-9.-]+:\d{2,5}$", re.I)


def country_code(label: str) -> str:
    match = COUNTRY_RE.search(label or "")
    if not match:
        return ""
    name = match.group(1).lower()
    for key, code in COUNTRY_CODES.items():
        if key.lower() == name:
            return code
    return ""


def normalize_proxy(raw: str) -> str:
    value = (raw or "").strip()
    if not value or value.startswith("#"):
        return ""
    if "://" in value:
        scheme, rest = value.split("://", 1)
    else:
        scheme, rest = "http", value
    scheme = scheme.lower()
    if scheme != "http":
        return ""
    rest = rest.split("/", 1)[0].strip()
    if not PROXY_RE.match(rest):
        return ""
    return f"{scheme}://{rest}"


class ProxyPool:
    def __init__(
        self,
        *,
        timeout: float = 8.0,
        max_candidates: int = 120,
        concurrency: int = 20,
        cache_seconds: int = 600,
    ) -> None:
        self.timeout = timeout
        self.max_candidates = max_candidates
        self.concurrency = concurrency
        self.cache_seconds = cache_seconds
        self._cache: dict[str, tuple[str, float]] = {}
        self._bad: dict[str, float] = {}
        self._lists: dict[str, tuple[list[str], float]] = {}
        self._session: aiohttp.ClientSession | None = None

    async def _client(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            timeout = aiohttp.ClientTimeout(total=self.timeout)
            self._session = aiohttp.ClientSession(timeout=timeout)
        return self._session

    async def _fetch_text(self, url: str) -> str:
        try:
            session = await self._client()
            headers = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"}
            async with session.get(
                url,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=20),
            ) as response:
                if response.status != 200:
                    return ""
                return await response.text()
        except Exception:
            return ""

    async def _fetch_lines(self, url: str) -> list[str]:
        return (await self._fetch_text(url)).splitlines()

    async def _candidates(self, code: str) -> list[str]:
        now = time.monotonic()
        cached = self._lists.get(code)
        if cached and cached[1] > now:
            return list(cached[0])
        geonode = (
            "https://proxylist.geonode.com/api/proxy-list"
            f"?limit=100&page=1&sort_by=lastChecked&sort_type=desc&country={code}"
            "&protocols=http%2Chttps"
        )
        urls = [
            f"https://api.proxyscrape.com/v4/free-proxy-list/get?request=display_proxies&country={code.lower()}&protocol=http&proxy_format=protocolipport&format=text",
            f"https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/{code}/data.txt",
            "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt",
        ]
        proxies: list[str] = []
        seen: set[str] = set()

        raw = await self._fetch_text(geonode)
        if raw:
            try:
                import json
                for item in json.loads(raw).get("data") or []:
                    ip = str(item.get("ip") or "").strip()
                    port = str(item.get("port") or "").strip()
                    if ip and port:
                        proxy = normalize_proxy(f"{ip}:{port}")
                        if proxy and proxy not in seen:
                            seen.add(proxy)
                            proxies.append(proxy)
            except Exception:
                pass

        for url in urls:
            for line in await self._fetch_lines(url):
                proxy = normalize_proxy(line)
                if not proxy or proxy in seen:
                    continue
                seen.add(proxy)
                proxies.append(proxy)
            if len(proxies) >= 300:
                break
        self._lists[code] = (proxies, now + self.cache_seconds)
        return proxies

    async def _country_for_ip(self, ip: str) -> str:
        session = await self._client()
        for url in (
            f"https://ipapi.co/{ip}/country/",
            f"http://ip-api.com/json/{ip}?fields=countryCode",
        ):
            try:
                async with session.get(url, timeout=aiohttp.ClientTimeout(total=6)) as response:
                    if response.status != 200:
                        continue
                    text = (await response.text()).strip()
                    if text.startswith("{"):
                        import json
                        text = str(json.loads(text).get("countryCode") or "")
                    if re.fullmatch(r"[A-Za-z]{2}", text):
                        return text.upper()
            except Exception:
                continue
        return ""

    async def _validate(self, proxy: str, code: str, gate: asyncio.Semaphore) -> bool:
        if self._bad.get(proxy, 0) > time.monotonic():
            return False
        async with gate:
            try:
                session = await self._client()
                async with session.get(
                    "https://api.ipify.org?format=json",
                    proxy=proxy,
                    ssl=False,
                    timeout=aiohttp.ClientTimeout(total=self.timeout),
                ) as response:
                    if response.status != 200:
                        raise RuntimeError(f"ipify HTTP {response.status}")
                    data = await response.json(content_type=None)
                    ip = str((data or {}).get("ip") or "")
                if not ip:
                    raise RuntimeError("ipify returned no ip")
                actual = await self._country_for_ip(ip)
                if actual and actual != code:
                    raise RuntimeError(f"proxy country {actual} != {code}")
                return True
            except Exception:
                self._bad[proxy] = time.monotonic() + self.cache_seconds
                return False

    def mark_bad(self, proxy: str) -> None:
        self._bad[proxy] = time.monotonic() + self.cache_seconds

    async def acquire(self, code: str, exclude: set[str] | None = None) -> str | None:
        if not code:
            return None
        now = time.monotonic()
        cached = self._cache.get(code)
        if (
            cached
            and cached[1] > now
            and cached[0] not in (exclude or set())
            and self._bad.get(cached[0], 0) <= now
        ):
            return cached[0]
        candidates = await self._candidates(code)
        exclude = exclude or set()
        pool = [proxy for proxy in candidates if proxy not in exclude and self._bad.get(proxy, 0) <= now]
        random.shuffle(pool)
        pool = pool[: self.max_candidates]
        if not pool:
            return None
        gate = asyncio.Semaphore(self.concurrency)
        tasks = [asyncio.create_task(self._validate(proxy, code, gate)) for proxy in pool]
        pending = set(tasks)
        try:
            while pending:
                done, pending = await asyncio.wait(pending, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    if task.cancelled():
                        continue
                    try:
                        ok = task.result()
                    except Exception:
                        ok = False
                    if ok:
                        winner = pool[tasks.index(task)]
                        self._cache[code] = (winner, time.monotonic() + self.cache_seconds)
                        return winner
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
        return None
