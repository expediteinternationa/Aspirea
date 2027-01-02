export default async function run(page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const shots = [
    ['/', 'home-desktop'],
    ['/corporate/about-us', 'about-desktop'],
    ['/services', 'services-desktop'],
    ['/projects', 'projects-desktop'],
  ];
  const out = [];
  for (const [path, name] of shots) {
    await page.goto(`http://localhost:3005${path}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => { });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `.audit/${name}.png`, fullPage: true });
    out.push({ path, name });
  }
  return out;
}
