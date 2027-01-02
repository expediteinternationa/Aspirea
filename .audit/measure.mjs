export default async function run(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://localhost:3005/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1500);
  return await page.evaluate(() => {
    const sec = document.querySelector('.about-section');
    const copy = document.querySelector('.about-copy');
    const p = document.querySelector('.about-copy > p:not(.eyebrow)');
    const caps = document.querySelector('.capability-list');
    const r = (el) => el ? { w: Math.round(el.getBoundingClientRect().width), sw: el.scrollWidth, cw: el.clientWidth, left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right) } : null;
    return {
      sec: r(sec), secCols: sec ? getComputedStyle(sec).gridTemplateColumns : null,
      copy: r(copy), p: r(p), caps: r(caps),
      bodySW: document.body.scrollWidth, htmlSW: document.documentElement.scrollWidth,
      vw: window.innerWidth,
      pFont: p ? getComputedStyle(p).fontSize : null,
    };
  });
}
