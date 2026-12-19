/* Extract MakeCode source embedded in a micro:bit .hex file. */
(function (root) {
  const MAGIC = [0x41, 0x14, 0x0e, 0x2f, 0xb8, 0x2f, 0xa2, 0xbb];

  function parseHexPayload(hexText) {
    const chunks = [];
    const lines = hexText.split(/\r?\n/);
    for (const line of lines) {
      if (!line.startsWith(":")) continue;
      const n = parseInt(line.slice(1, 3), 16);
      const type = parseInt(line.slice(7, 9), 16);
      if (type !== 0x0e) continue;
      const bytes = [];
      for (let i = 0; i < n; i++) {
        bytes.push(parseInt(line.slice(9 + i * 2, 11 + i * 2), 16));
      }
      chunks.push(bytes);
    }
    const payload = [];
    for (const chunk of chunks) payload.push(...chunk);
    return payload;
  }

  function findMagic(payload) {
    outer: for (let i = 0; i <= payload.length - MAGIC.length; i++) {
      for (let j = 0; j < MAGIC.length; j++) {
        if (payload[i + j] !== MAGIC[j]) continue outer;
      }
      return i;
    }
    return -1;
  }

  function u16(payload, offset) {
    return payload[offset] | (payload[offset + 1] << 8);
  }

  function u32(payload, offset) {
    return (
      (payload[offset] |
        (payload[offset + 1] << 8) |
        (payload[offset + 2] << 16) |
        (payload[offset + 3] << 24)) >>>
      0
    );
  }

  function bytesToString(bytes) {
    return new TextDecoder("utf-8").decode(Uint8Array.from(bytes));
  }

  function decompressLzma(bytes) {
    return new Promise((resolve, reject) => {
      const lzma = root.LZMA_WORKER || root.LZMA;
      if (!lzma || typeof lzma.decompress !== "function") {
        reject(new Error("面板缺少解压程序，读不出 hex 里的源代码。"));
        return;
      }
      lzma.decompress(bytes, (result, error) => {
        if (error) reject(error instanceof Error ? error : new Error(String(error)));
        else if (typeof result === "string") resolve(result);
        else resolve(bytesToString(result));
      });
    });
  }

  async function extractProjectFromHex(hexText) {
    const payload = parseHexPayload(hexText);
    const magicAt = findMagic(payload);
    if (magicAt < 0) {
      throw new Error("这个 hex 里没有 MakeCode 源程序。请用 MakeCode 下载的文件。");
    }
    const metaLen = u16(payload, magicAt + 8);
    const textLen = u32(payload, magicAt + 10);
    const metaStart = magicAt + 16;
    const textStart = metaStart + metaLen;
    const meta = JSON.parse(bytesToString(payload.slice(metaStart, metaStart + metaLen)));
    const compressed = payload.slice(textStart, textStart + textLen);
    let text = meta.compression === "LZMA" ? await decompressLzma(compressed) : bytesToString(compressed);
    const headerSize = meta.headerSize || 0;
    if (headerSize) {
      Object.assign(meta, JSON.parse(text.slice(0, headerSize)));
      text = text.slice(headerSize);
    }
    const files = JSON.parse(text);
    if (!files["main.ts"]) {
      throw new Error("hex 里没有 main.ts，面板跑不了这份程序。");
    }
    return { meta, files, source: files["main.ts"] };
  }

  root.MicrobitHex = { extractProjectFromHex };
})(typeof window !== "undefined" ? window : globalThis);
