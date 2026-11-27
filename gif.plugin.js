/**
 * @name ImageToGif
 * @author Assistant
 * @description Quickly converts images into GIF files right inside Discord before sending or via context menu.
 * @version 1.5.2
 */

class ImageToGif {
    constructor() {
        this.interval = null;
        this.styleId = "ImageToGif-Styles";
    }

    start() {
        this.injectStyles();
        this.scanAll();
        this.interval = setInterval(() => this.scanAll(), 1500);
        BdApi.UI.showToast("ImageToGif 1.5.2 запущен!", { type: "success" });
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        const style = document.getElementById(this.styleId);
        if (style) style.remove();
        document.querySelectorAll(".img-to-gif-btn").forEach(btn => btn.remove());
    }

    injectStyles() {
        const css = `
            .img-to-gif-btn {
                position: absolute !important;
                bottom: 8px !important;
                right: 8px !important;
                background-color: rgba(17, 18, 20, 0.85) !important;
                color: #ffffff !important;
                border: 1px solid rgba(255, 255, 255, 0.25) !important;
                border-radius: 6px !important;
                padding: 4px 9px !important;
                font-size: 11px !important;
                font-weight: 700 !important;
                cursor: pointer !important;
                z-index: 99999 !important;
                opacity: 0 !important;
                pointer-events: auto !important;
                transition: opacity 0.15s ease, background-color 0.15s ease !important;
            }
            .img-to-gif-container:hover .img-to-gif-btn {
                opacity: 1 !important;
            }
            .img-to-gif-btn:hover {
                opacity: 1 !important;
                background-color: #5865F2 !important;
            }
            .img-to-gif-btn.loading {
                opacity: 1 !important;
                pointer-events: none !important;
                background-color: #4f545c !important;
            }
        `;
        const style = document.createElement("style");
        style.id = this.styleId;
        style.textContent = css;
        document.head.appendChild(style);
    }

    hasParentWithClass(el, keywords) {
        let curr = el.parentElement;
        while (curr && curr !== document.body) {
            const cls = typeof curr.className === "string" ? curr.className.toLowerCase() : "";
            for (let i = 0; i < keywords.length; i++) {
                if (cls.includes(keywords.at(i))) return true;
            }
            curr = curr.parentElement;
        }
        return false;
    }

    findWrapper(el) {
        const targets = ["visualmediaitemcontainer", "imagecontainer", "imagewrapper", "messageattachment"];
        let curr = el.parentElement;
        while (curr && curr !== document.body) {
            const cls = typeof curr.className === "string" ? curr.className.toLowerCase() : "";
            for (let i = 0; i < targets.length; i++) {
                if (cls.includes(targets.at(i))) return curr;
            }
            curr = curr.parentElement;
        }
        return el.parentElement;
    }

    isAlreadyGif(img, container) {
        const lowerSrc = img.src.toLowerCase();
        const cleanPath = lowerSrc.split("?").at(0);

        if (cleanPath.endsWith(".gif")) return true;
        if (lowerSrc.includes("format=gif")) return true;

        // Проверяем бейдж "GIF" внутри контейнера (актуально для Tenor/Giphy/медиа-превью)
        if (container) {
            const text = (container.innerText || "").toUpperCase();
            if (text.includes("GIF")) return true;
        }
        return false;
    }

    scanAll() {
        const images = document.querySelectorAll("img");
        const ignoreParents = ["avatar", "banner", "sticker"];

        for (let idx = 0; idx < images.length; idx++) {
            const img = images.item(idx);
            if (!img || !img.src) continue;

            const isMedia = img.src.includes("://discordapp.com") ||
                            img.src.includes("discordapp.net/attachments") ||
                            img.src.includes("discordapp.net/external");
            if (!isMedia) continue;

            if (img.classList.contains("emoji")) continue;
            if (this.hasParentWithClass(img, ignoreParents)) continue;
            if (img.clientWidth < 80 || img.clientHeight < 80) continue;

            const container = this.findWrapper(img);
            if (!container || container.querySelector(".img-to-gif-btn")) continue;

            if (this.isAlreadyGif(img, container)) continue;

            container.classList.add("img-to-gif-container");
            if (getComputedStyle(container).position === "static") {
                container.style.position = "relative";
            }

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "img-to-gif-btn";
            btn.textContent = "В GIF";

            btn.addEventListener("click", async (e) => {
                e.preventDefault();
                e.stopPropagation();
                await this.convertAndUpload(img.src, btn);
            }, true);

            container.appendChild(btn);
        }
    }

    async fetchImageBlob(url) {
        const fetcher = (BdApi.Net && BdApi.Net.fetch) ? BdApi.Net.fetch : window.fetch;
        const res = await fetcher(url);
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.blob();
    }

    async convertAndUpload(imageUrl, btn) {
        const originalText = btn.textContent;
        btn.textContent = "Ждите...";
        btn.classList.add("loading");

        try {
            const urlObj = new URL(imageUrl);
            urlObj.searchParams.delete("width");
            urlObj.searchParams.delete("height");

            let blob;
            try {
                blob = await this.fetchImageBlob(urlObj.toString());
            } catch (e) {
                blob = await this.fetchImageBlob(imageUrl);
            }

            const bitmap = await createImageBitmap(blob);

            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(bitmap, 0, 0);

            await new Promise(r => setTimeout(r, 20));

            const gifBlob = await this.encodeHighQualityGif(canvas);
            const file = new File([gifBlob], "hq_" + Date.now() + ".gif", { type: "image/gif" });

            this.attachFileToDiscord(file);
            BdApi.UI.showToast("Качественный GIF прикреплён!", { type: "success" });
        } catch (err) {
            console.error("[ImageToGif] Ошибка:", err);
            BdApi.UI.showToast("Ошибка: " + err.message, { type: "error" });
        } finally {
            btn.textContent = originalText;
            btn.classList.remove("loading");
        }
    }

    attachFileToDiscord(file) {
        const inputs = document.querySelectorAll("input");
        let fileInput = null;
        for (let i = 0; i < inputs.length; i++) {
            if (inputs.item(i).type === "file") {
                fileInput = inputs.item(i);
                break;
            }
        }
        if (!fileInput) {
            BdApi.UI.showToast("Откройте текстовый канал для отправки.", { type: "warning" });
            return;
        }
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        fileInput.files = dataTransfer.files;
        fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    }

    async encodeHighQualityGif(canvas) {
        const width = canvas.width;
        const height = canvas.height;
        const ctx = canvas.getContext("2d");
        const srcData = ctx.getImageData(0, 0, width, height).data;

        const pixels = [];
        const step = Math.max(1, Math.floor((width * height) / 15000));
        for (let i = 0; i < srcData.length; i += 4 * step) {
            pixels.push({
                r: srcData.at(i),
                g: srcData.at(i + 1),
                b: srcData.at(i + 2)
            });
        }

        let buckets = [pixels];
        while (buckets.length < 256) {
            let maxRange = -1;
            let splitIdx = -1;
            let splitChannel = "r";

            for (let i = 0; i < buckets.length; i++) {
                const b = buckets.at(i);
                if (b.length < 2) continue;
                let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
                for (let j = 0; j < b.length; j++) {
                    const p = b.at(j);
                    if (p.r < minR) minR = p.r;
                    if (p.r > maxR) maxR = p.r;
                    if (p.g < minG) minG = p.g;
                    if (p.g > maxG) maxG = p.g;
                    if (p.b < minB) minB = p.b;
                    if (p.b > maxB) maxB = p.b;
                }
                const rRange = maxR - minR;
                const gRange = maxG - minG;
                const bRange = maxB - minB;
                const range = Math.max(rRange, gRange, bRange);
                if (range > maxRange) {
                    maxRange = range;
                    splitIdx = i;
                    splitChannel = (range === rRange) ? "r" : (range === gRange ? "g" : "b");
                }
            }

            if (splitIdx === -1) break;
            const target = buckets.at(splitIdx);
            target.sort((a, b) => a[splitChannel] - b[splitChannel]);
            const mid = target.length >> 1;
            buckets.splice(splitIdx, 1, target.slice(0, mid), target.slice(mid));
        }

        const palette = new Uint8Array(256 * 3);
const paletteList = [];
for (let i = 0; i < 256; i++) {
const b = buckets.at(i);
if (b && b.length > 0) {
let r = 0, g = 0, bl = 0;
for (let j = 0; j < b.length; j++) {
r += b.at(j).r;
g += b.at(j).g;
bl += b.at(j).b;
}
const avgR = Math.round(r / b.length);
const avgG = Math.round(g / b.length);
const avgB = Math.round(bl / b.length);
palette.set([avgR, avgG, avgB], i * 3);
paletteList.push({ r: avgR, g: avgG, b: avgB });
} else {
paletteList.push({ r: 0, g: 0, b: 0 });
}
}
const colorCache = new Map();
const findNearestColor = (r, g, b) => {
const cr = r < 0 ? 0 : (r > 255 ? 255 : r | 0);
const cg = g < 0 ? 0 : (g > 255 ? 255 : g | 0);
const cb = b < 0 ? 0 : (b > 255 ? 255 : b | 0);
const key = ((cr >> 2) << 12) | ((cg >> 2) << 6) | (cb >> 2);
if (colorCache.has(key)) return colorCache.get(key);
let minDist = Infinity;
let bestIdx = 0;
for (let i = 0; i < paletteList.length; i++) {
const p = paletteList.at(i);
const dr = cr - p.r;
const dg = cg - p.g;
const db = cb - p.b;
const dist = dr * dr + dg * dg + db * db;
if (dist < minDist) {
minDist = dist;
bestIdx = i;
}
}
colorCache.set(key, bestIdx);
return bestIdx;
};
const workBuf = new Float32Array(width * height * 3);
for (let i = 0, j = 0; i < srcData.length; i += 4, j += 3) {
workBuf.set([srcData.at(i), srcData.at(i + 1), srcData.at(i + 2)], j);
}
const indexedPixels = new Uint8Array(width * height);
for (let y = 0; y < height; y++) {
for (let x = 0; x < width; x++) {
const idx = y * width + x;
const pIdx = idx * 3;
const oldR = workBuf.at(pIdx);
const oldG = workBuf.at(pIdx + 1);
const oldB = workBuf.at(pIdx + 2);
const palIdx = findNearestColor(oldR, oldG, oldB);
indexedPixels.set([palIdx], idx);
const newColor = paletteList.at(palIdx);
const errR = oldR - newColor.r;
const errG = oldG - newColor.g;
const errB = oldB - newColor.b;
if (x + 1 < width) {
const n = pIdx + 3;
workBuf.set([
workBuf.at(n) + errR * 0.4375,
workBuf.at(n + 1) + errG * 0.4375,
workBuf.at(n + 2) + errB * 0.4375
], n);
}
if (y + 1 < height) {
if (x > 0) {
const n = pIdx + (width - 1) * 3;
workBuf.set([
workBuf.at(n) + errR * 0.1875,
workBuf.at(n + 1) + errG * 0.1875,
workBuf.at(n + 2) + errB * 0.1875
], n);
}
const n2 = pIdx + width * 3;
workBuf.set([
workBuf.at(n2) + errR * 0.3125,
workBuf.at(n2 + 1) + errG * 0.3125,
workBuf.at(n2 + 2) + errB * 0.3125
], n2);
if (x + 1 < width) {
const n3 = pIdx + (width + 1) * 3;
workBuf.set([
workBuf.at(n3) + errR * 0.0625,
workBuf.at(n3 + 1) + errG * 0.0625,
workBuf.at(n3 + 2) + errB * 0.0625
], n3);
}
}
}
}
const bytes = [];
const writeStr = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
const writeU16 = (v) => { bytes.push(v & 0xff, (v >> 8) & 0xff); };
writeStr("GIF89a");
writeU16(width);
writeU16(height);
bytes.push(0xF7, 0x00, 0x00);
for (let i = 0; i < palette.length; i++) bytes.push(palette.at(i));
bytes.push(0x2C);
writeU16(0); writeU16(0);
writeU16(width); writeU16(height);
bytes.push(0x00);
const minCodeSize = 8;
bytes.push(minCodeSize);
const clearCode = 1 << minCodeSize;
const eoiCode = clearCode + 1;
let bitBuffer = 0;
let bitCount = 0;
const subBlock = [];
const pushBits = (code, size) => {
bitBuffer |= (code << bitCount);
bitCount += size;
while (bitCount >= 8) {
subBlock.push(bitBuffer & 0xff);
bitBuffer >>= 8;
bitCount -= 8;
if (subBlock.length === 255) {
bytes.push(255, ...subBlock);
subBlock.length = 0;
}
}
};
let codeSize = minCodeSize + 1;
let nextCode = eoiCode + 1;
let dict = new Map();
pushBits(clearCode, codeSize);
let prefix = indexedPixels.at(0);
for (let i = 1; i < indexedPixels.length; i++) {
const k = indexedPixels.at(i);
const key = (prefix << 8) | k;
if (dict.has(key)) {
prefix = dict.get(key);
} else {
pushBits(prefix, codeSize);
if (nextCode < 4096) {
dict.set(key, nextCode++);
if (nextCode > (1 << codeSize) && codeSize < 12) {
codeSize++;
}
} else {
pushBits(clearCode, codeSize);
dict.clear();
codeSize = minCodeSize + 1;
nextCode = eoiCode + 1;
}
prefix = k;
}
}
pushBits(prefix, codeSize);
pushBits(eoiCode, codeSize);
if (bitCount > 0) subBlock.push(bitBuffer & 0xff);
if (subBlock.length > 0) bytes.push(subBlock.length, ...subBlock);
bytes.push(0x00);
bytes.push(0x3B);
return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}
}
module.exports = ImageToGif;