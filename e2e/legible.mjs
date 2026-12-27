export async function faults(page) {
  return page.evaluate(() => {
    const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const read = (colour) => {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = colour;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
    const light = (rgb) => {
      const [r, g, b] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
      const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const line = (el) => (el ? [el, ...line(el.parentElement)] : []);
    const ground = (el) => {
      const layers = [];
      for (const at of line(el)) {
        const style = getComputedStyle(at);
        if (style.backgroundImage.includes("url(") || style.backgroundImage.includes("conic")) return null;
        const colour = read(style.backgroundColor);
        layers.push(colour);
        if (colour[3] === 1) break;
      }
      return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255, 1]);
    };
    const seen = (el, box) => {
      if (box.width < 2 || box.height < 2 || box.right > innerWidth || box.bottom > innerHeight || box.left < 0 || box.top < 0) return false;
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return Boolean(hit) && (el.contains(hit) || hit.contains(el));
    };
    const strength = (el) => line(el).reduce((all, at) => all * Number(getComputedStyle(at).opacity), 1);
    const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ").join(".")}`;
    const found = new Set();
    const judge = (el, colour, least, what) => {
      const under = ground(el);
      if (!under) return;
      const ink = read(colour);
      ink[3] *= strength(el);
      const got = ratio(over(ink, under), under);
      if (got < least) found.add(`${what} ${got.toFixed(2)} < ${least} ${name(el)}`);
    };
    const off = (el) => el.closest(":disabled, [aria-disabled='true']");

    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) {
      const text = words.currentNode.textContent.trim();
      const el = words.currentNode.parentElement;
      if (!text || !el || el.closest("script, style") || off(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(words.currentNode);
      if (seen(el, range.getBoundingClientRect())) judge(el, getComputedStyle(el).color, 4.5, `"${text.slice(0, 24)}"`);
    }
    for (const el of document.querySelectorAll("svg.lucide")) {
      if (!off(el) && seen(el, el.getBoundingClientRect())) judge(el, getComputedStyle(el).color, 3, "icon");
    }
    for (const el of document.querySelectorAll('.check input:not(:checked), input[type="radio"]:not(:checked)')) {
      if (!off(el) && seen(el, el.getBoundingClientRect())) judge(el, getComputedStyle(el).borderTopColor, 3, "choice box");
    }
    for (const el of document.querySelectorAll('input[type="radio"], input[type="checkbox"]:not(.switch)')) {
      const { width, height } = el.getBoundingClientRect();
      if (Math.abs(width - height) > 1) found.add(`choice box ${Math.round(width)}x${Math.round(height)} is not even ${name(el)}`);
    }
    for (const el of document.querySelectorAll("button, h1, h2, h3, label")) {
      const shortened = [el, ...el.querySelectorAll("*")].some((at) => getComputedStyle(at).textOverflow === "ellipsis");
      if (!shortened && el.clientWidth > 2 && el.scrollWidth > el.clientWidth + 1 && seen(el, el.getBoundingClientRect())) found.add(`cut off ${name(el)} "${el.textContent.trim().slice(0, 24)}"`);
    }
    return [...found];
  });
}
