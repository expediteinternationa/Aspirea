export default async function run(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:3005/', { waitUntil: 'domcontentloaded', timeout: 90000 }).catch(() => { });
  await page.waitForTimeout(1500);
  const strip = page.locator('.client-strip');
  await strip.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  await strip.screenshot({ path: '.audit/client-strip.png' });
  const info = await page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('.client-marquee-logo'));
    return imgs.slice(0, 4).map((img) => ({ src: img.getAttribute('src'), complete: img.complete, w: img.naturalWidth, h: img.naturalHeight, box: img.getBoundingClientRect().toJSON() }));
  });
  return info;
}
